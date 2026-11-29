import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ObjectId } from "mongodb";
import {
  CATEGORIES,
  categoryIds,
  type GalleryUploadPhoto,
} from "@veca/content";
import { Readable } from "node:stream";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AuthService } from "../auth/auth.service";
import { digest } from "../auth/auth.crypto";
import { PublicEndpoint } from "../auth/route-access";
import { config } from "../common/config";
import { parse } from "../common/validation";
import { Database } from "../database/database.module";
import { GalleryService } from "./gallery.service";
import { MediaService } from "../media/media.service";
import { GalleryPhotoFile, GalleryUploads } from "./gallery-uploads";
import {
  MobileGalleryAccess,
  type MobileGalleryUploadRequest,
} from "./mobile-gallery-access";

const secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const photos = [
  ["fachada", "Fachada de vidrio", "facade.webp", "publication"],
  ["interior", "División interior", "interior.webp", "publication"],
  ["mampara", "Mampara corredera", "mamparas.webp", "publication"],
  ["oficina", "Cristalería de oficina", "oficina.webp", "publication"],
  ["detalle", "Detalle de instalación", "detail.webp", "lead"],
  ["ventana", "Ventana residencial", "vivienda.webp", "lead"],
].map(([id, title, file, source]) => ({
  id,
  title,
  source,
  subtitle: "Foto de muestra",
  url: new URL("/assets/" + file, config.SITE_ORIGIN).href,
}));

function mobileUploadPhoto(photo: GalleryUploadPhoto) {
  return {
    id: photo.id,
    url: "/mobile/photos/" + photo.id,
    title: photo.name,
    subtitle: CATEGORIES.find(({ id }) => id === photo.category)?.name || "",
  };
}

@PublicEndpoint()
@Controller("mobile")
export class MobileGalleryController {
  constructor(
    private readonly auth: AuthService,
    private readonly database: Database,
    private readonly gallery: GalleryService,
    private readonly media: MediaService,
    private readonly uploads: GalleryUploads,
    private readonly access: MobileGalleryAccess,
  ) {}

  private get codes() {
    return this.database.db.collection<{
      _id: string;
      challenge: string;
      userId: ObjectId;
      expiresAt: Date;
    }>("mobile_login_codes");
  }

  @Post("auth/login")
  async login(
    @Body() input: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set("Cache-Control", "no-store");
    const { username, password } = parse(
      z
        .object({
          username: z.string().min(1).max(180),
          password: z.string().min(1).max(256),
        })
        .strict(),
      input,
    );
    const result = await this.auth.login(username, password, true);
    if (!("token" in result))
      throw new ForbiddenException(
        "Confirma tu correo en el panel de VECA para continuar.",
      );
    return { token: result.token };
  }

  @Post("auth/google")
  async google(
    @Body() input: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.get("origin") !== config.SITE_ORIGIN)
      throw new ForbiddenException();
    res.set("Cache-Control", "no-store");
    const { idToken, challenge } = parse(
      z
        .object({
          idToken: z.string().min(20).max(10000),
          challenge: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .strict(),
      input,
    );
    const userId = await this.auth.googleUser(idToken, true);
    const code = randomBytes(32).toString("base64url");
    await this.codes.insertOne({
      _id: digest(code),
      userId,
      challenge,
      expiresAt: new Date(Date.now() + 120_000),
    });
    return { code };
  }

  @Post("auth/google/native")
  async googleNative(
    @Body() input: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set("Cache-Control", "no-store");
    const { idToken } = parse(
      z.object({ idToken: z.string().min(20).max(10000) }).strict(),
      input,
    );
    const userId = await this.auth.googleUser(idToken, true);
    const user = await this.auth.users.findOne({ _id: userId });
    if (!user) throw new UnauthorizedException();
    await this.access.forUser(await this.auth.view(user), userId);
    const { token } = await this.auth.session(userId, true);
    return { token };
  }

  @Post("auth/exchange")
  async exchange(
    @Body() input: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set("Cache-Control", "no-store");
    const { code, verifier } = parse(
      z.object({ code: secret, verifier: secret }).strict(),
      input,
    );
    const grant = await this.codes.findOneAndDelete({
      _id: digest(code),
      challenge: digest(verifier),
      expiresAt: { $gt: new Date() },
    });
    if (!grant)
      throw new UnauthorizedException(
        "El acceso ha caducado. Vuelve a iniciarlo.",
      );
    const { token } = await this.auth.session(grant.userId, true);
    return { token };
  }

  @Get("auth/me")
  async me(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.set("Cache-Control", "no-store");
    const { user, review, reviewOwner } = await this.access.resolve(req);
    // The shipped app uses this flag to hide staff controls. Authorization
    // still uses the internal review flag and the isolated review collection.
    const viewOnly = review && !reviewOwner;
    return {
      name: user.name,
      email: user.email,
      review: viewOnly,
      hasPassword: user.authMethods.includes("password"),
      photoCategories: viewOnly
        ? []
        : CATEGORIES.map(({ id, name }) => ({ id, name })),
    };
  }

  @Post("auth/logout")
  async logout(@Req() req: Request) {
    const token = this.access.token(req);
    await this.auth.authenticate(token, true);
    await this.auth.logout(token);
    return { ok: true };
  }

  @Post("photos")
  @UseGuards(MobileGalleryAccess)
  @UseInterceptors(GalleryPhotoFile)
  async upload(
    @Req() req: MobileGalleryUploadRequest,
    @Body() body: unknown,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const photo = await this.uploads.create(
      file,
      body,
      req.galleryUser.username,
      req.reviewOwner,
    );
    return { id: photo.id };
  }

  @Get("photos")
  async list(
    @Req() req: Request,
    @Query() input: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set("Cache-Control", "private, no-store");
    const { user, review, reviewOwner } = await this.access.resolve(req);
    const { search, page, source, category } = parse(
      z
        .object({
          search: z.string().trim().max(120).default(""),
          page: z.coerce.number().int().min(1).max(10000).default(1),
          source: z.enum(["", "publication", "lead", "upload"]).default(""),
          category: z.union([z.literal(""), z.enum(categoryIds)]).default(""),
        })
        .strict(),
      input,
    );
    if (review) {
      const samples =
        source === "upload" || category
          ? []
          : photos.filter(
              (p) =>
                (!reviewOwner || !source || p.source === source) &&
                p.title.toLowerCase().includes(search.toLowerCase()),
            );
      const pageSize = 36;
      const offset = (page - 1) * pageSize;
      const uploaded =
        reviewOwner && (!source || source === "upload")
          ? await this.uploads.listReview(
              reviewOwner,
              search,
              category,
              offset,
              pageSize,
            )
          : { items: [], total: 0 };
      const sampleOffset = Math.max(0, offset - uploaded.total);
      const items = [
        ...uploaded.items.map(mobileUploadPhoto),
        ...samples.slice(
          sampleOffset,
          sampleOffset + pageSize - uploaded.items.length,
        ),
      ];
      const total = uploaded.total + samples.length;
      return { items, total, pages: Math.ceil(total / pageSize) };
    }
    const result = await this.gallery.list(
      { search, page, source, category },
      user.permissions.includes("projects"),
    );
    const items = result.items.map((photo) => {
      if (photo.source === "upload") return mobileUploadPhoto(photo);
      if (photo.source === "lead")
        return {
          id: photo.id,
          url: "/mobile/photos/" + photo.id,
          title: photo.caption || photo.name,
          subtitle: photo.lead.district || "Obra",
        };
      const url = new URL(photo.url, config.PUBLIC_API_URL);
      const media =
        url.origin === new URL(config.PUBLIC_API_URL).origin &&
        /^\/media\/[a-f0-9]{24}$/.test(url.pathname);
      return {
        id: photo.id,
        url: media ? "/mobile" + url.pathname : url.href,
        title: photo.caption || photo.alt || photo.publication.title,
        subtitle: [photo.publication.title, photo.publication.location]
          .filter(Boolean)
          .join(" · "),
      };
    });
    return { items, total: result.total, pages: result.pages };
  }

  @Get("photos/:id")
  async photo(
    @Param("id") id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { review, reviewOwner } = await this.access.resolve(req);
    if (reviewOwner) {
      this.send(res, await this.uploads.readReview(reviewOwner, id));
      return;
    }
    if (review) throw new ForbiddenException();
    this.send(res, await this.gallery.read(id));
  }

  @Get("media/:id")
  async publication(
    @Param("id") id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if ((await this.access.resolve(req)).review) throw new ForbiddenException();
    this.send(res, await this.media.read(id, this.access.token(req), true));
  }

  private send(
    res: Response,
    file: { Body?: unknown; ContentLength?: number },
  ) {
    res.set({
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    });
    if (file.ContentLength)
      res.set("Content-Length", String(file.ContentLength));
    (file.Body as Readable).pipe(res);
  }
}
