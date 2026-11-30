import { Body, Controller, Get, Header, Param, Post } from "@nestjs/common";
import { accountingMonth } from "@veca/content";
import { z } from "zod";
import { RequirePermission } from "../auth/route-access";
import { parse } from "../common/validation";
import { SireProvider } from "./sire-provider";

const book = z.enum(["purchases", "sales"]);
const confirmation = z.strictObject({ confirm: z.literal(true) });
const purchaseConfirmation = confirmation.extend({
  noNonDomiciledOperations: z.literal(true),
});

@Controller("admin/accounting/period/:month/sire/:book/closing")
@RequirePermission("accounting")
export class SireClosingController {
  constructor(private readonly provider: SireProvider) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  status(@Param("month") month: string, @Param("book") name: string) {
    return this.provider.closingStatus(
      parse(accountingMonth, month),
      parse(book, name),
    );
  }

  @Post()
  @RequirePermission("accounting_issue", "accounting")
  @Header("Cache-Control", "private, no-store")
  prepare(
    @Param("month") month: string,
    @Param("book") name: string,
    @Body() body: unknown,
  ) {
    const period = parse(accountingMonth, month);
    const ledger = parse(book, name);
    const confirmed = parse(
      ledger === "purchases" ? purchaseConfirmation : confirmation,
      body,
    );
    return this.provider.prepareClosing(period, ledger, confirmed);
  }
}
