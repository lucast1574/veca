import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  categoryIds,
  GALLERY_PHOTO_MAX_BYTES,
  GALLERY_PHOTO_NAME_MAX,
  type GalleryUploadPhoto,
} from "@veca/content";
import { Binary, ObjectId } from "mongodb";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { parse } from "../common/validation";
import { Database } from "../database/database.module";
import { StorageService } from "../media/storage.service";

export const GalleryPhotoFile = FileInterceptor("file", {
  limits: {
    fileSize: GALLERY_PHOTO_MAX_BYTES + 1,
    files: 1,
    fields: 3,
    fieldSize: 1024,
  },
});

const uploadSchema = z
  .object({
    submissionId: z.uuid(),
    name: z
      .string()
      .trim()
      .min(1, "Escribe un nombre para la foto.")
      .max(
        GALLERY_PHOTO_NAME_MAX,
        "El nombre debe tener hasta 120 caracteres.",
      ),
    category: z.enum(categoryIds, {
      error: "Selecciona una categoría de VECA.",
    }),
  })
  .strict();

export type GalleryUploadDocument = Omit<
  z.infer<typeof uploadSchema>,
  "submissionId"
> & {
  _id: ObjectId;
  createdAt: string;
  uploadedBy: string;
};

type ReviewUploadDocument = GalleryUploadDocument & {
  owner: ObjectId;
  expiresAt: Date;
  image: Binary;
};

const REVIEW_UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class GalleryUploads {
  constructor(
    private readonly database: Database,
    private readonly storage: StorageService,
  ) {}

  get collection() {
    return this.database.db.collection<GalleryUploadDocument>(
      "gallery_uploads",
    );
  }

  private get reviewCollection() {
    return this.database.db.collection<ReviewUploadDocument>(
      "mobile_review_gallery_uploads",
    );
  }

  view({
    _id,
    name,
    category,
    createdAt,
  }: GalleryUploadDocument): GalleryUploadPhoto {
    const id = _id.toHexString();
    return {
      source: "upload",
      id,
      name,
      category,
      createdAt,
      url: `/admin/gallery/photos/${id}`,
    };
  }

  async create(
    file: Express.Multer.File | undefined,
    body: unknown,
    actor: string,
    reviewOwner?: ObjectId,
  ) {
    const { submissionId, ...data } = parse(uploadSchema, body);
    if (!file) throw new BadRequestException("Selecciona una foto.");
    if (file.size > GALLERY_PHOTO_MAX_BYTES)
      throw new PayloadTooLargeException("La foto debe pesar hasta 12 MB.");
    // A retry uses the same object and document. Changes to the photo or its
    // details get a different ID, even if a client reuses the submission ID.
    const id = new ObjectId(
      createHash("sha256")
        .update(
          JSON.stringify([
            reviewOwner?.toHexString() ?? actor,
            submissionId,
            data.name,
            data.category,
          ]),
        )
        .update(file.buffer)
        .digest()
        .subarray(0, 12),
    );
    const saved = reviewOwner
      ? await this.reviewCollection.findOne(
          { _id: id, owner: reviewOwner, expiresAt: { $gt: new Date() } },
          { projection: { image: 0 } },
        )
      : await this.collection.findOne({ _id: id });
    if (saved) return this.view(saved);
    let buffer: Buffer;
    try {
      const image = sharp(file.buffer, {
        limitInputPixels: 40_000_000,
        failOn: "error",
      });
      const { format, compression } = await image.metadata();
      const avif = format === "heif" && compression === "av1";
      if (!avif && format !== "jpeg" && format !== "png" && format !== "webp")
        throw new Error("Unsupported gallery photo format");
      buffer = await image
        .rotate()
        .resize({
          width: 2400,
          height: 2400,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 86 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        "Sube una foto JPG, PNG, WebP o AVIF de hasta 12 MB y 40 megapíxeles.",
      );
    }
    const doc: GalleryUploadDocument = {
      ...data,
      _id: id,
      createdAt: new Date().toISOString(),
      uploadedBy: actor,
    };
    if (reviewOwner) {
      if (buffer.length > GALLERY_PHOTO_MAX_BYTES)
        throw new PayloadTooLargeException("La foto supera los 12 MB.");
      await this.reviewCollection.updateOne(
        { _id: id, owner: reviewOwner },
        {
          $set: {
            ...data,
            createdAt: doc.createdAt,
            uploadedBy: actor,
            owner: reviewOwner,
            expiresAt: new Date(Date.now() + REVIEW_UPLOAD_TTL_MS),
            image: new Binary(buffer),
          },
        },
        { upsert: true },
      );
      return this.view(doc);
    }
    await this.storage.put(this.key(id), buffer);
    const stored = await this.collection.findOneAndUpdate(
      { _id: id },
      { $setOnInsert: doc },
      { upsert: true, returnDocument: "after" },
    );
    if (!stored) throw new InternalServerErrorException();
    return this.view(stored);
  }

  async read(id: ObjectId) {
    if (
      !(await this.collection.findOne({ _id: id }, { projection: { _id: 1 } }))
    )
      throw new NotFoundException();
    return this.storage.get(this.key(id));
  }

  async listReview(
    owner: ObjectId,
    search: string,
    category: "" | GalleryUploadDocument["category"],
    offset: number,
    limit: number,
  ) {
    const filter = {
      owner,
      expiresAt: { $gt: new Date() },
      ...(search && {
        name: {
          $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        },
      }),
      ...(category && { category }),
    };
    const [items, total] = await Promise.all([
      this.reviewCollection
        .find<GalleryUploadDocument>(filter, { projection: { image: 0 } })
        .sort({ createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(limit)
        .toArray(),
      this.reviewCollection.countDocuments(filter),
    ]);
    return { items: items.map((item) => this.view(item)), total };
  }

  async readReview(owner: ObjectId, id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException();
    const photo = await this.reviewCollection.findOne({
      _id: new ObjectId(id),
      owner,
      expiresAt: { $gt: new Date() },
    });
    if (!photo) throw new NotFoundException();
    const image = photo.image.value();
    return { Body: Readable.from([image]), ContentLength: image.byteLength };
  }

  private key(id: ObjectId) {
    return `veca/gallery/${id.toHexString()}.webp`;
  }
}
