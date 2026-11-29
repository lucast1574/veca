import {
  Global,
  Injectable,
  Module,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Db, MongoClient } from "mongodb";
import { isVecaProduction } from "../common/fiscal-config";
import { removeVecaDemo } from "./remove-veca-demo";
import { migrateAccess } from "./access-migration";
import { provisionMobileReview } from "./mobile-review";
import { config } from "../common/config";
@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy {
  readonly client = new MongoClient(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 6000,
  });
  db!: Db;
  async onModuleInit() {
    await this.client.connect();
    this.db = this.client.db(config.MONGODB_DATABASE);
    await Promise.all([
      this.db.collection("labor_employee_accounts").createIndex(
        { issuerRuc: 1, userId: 1 },
        {
          unique: true,
          partialFilterExpression: { userId: { $type: "string" } },
        },
      ),
      this.db
        .collection("work_payroll_incidents")
        .createIndex({ issuerRuc: 1, period: 1, employeeId: 1 }),
      this.db
        .collection("work_payroll_incidents")
        .createIndex({ workId: 1, createdAt: -1 }),
      this.db
        .collection("payroll_deduction_operations")
        .createIndex(
          { issuerRuc: 1, runId: 1 },
          { unique: true, partialFilterExpression: { state: "pending" } },
        ),
      this.db
        .collection("dispatches")
        .createIndex(
          { activeSupplyRequestId: 1 },
          { unique: true, sparse: true },
        ),
      this.db
        .collection("crm_files")
        .createIndex({ leadId: 1, type: 1, createdAt: -1, _id: -1 }),
      this.db.collection("suggestions").createIndex({ createdAt: -1, _id: -1 }),
      this.db
        .collection("suggestions")
        .createIndex({ section: 1, createdAt: -1, _id: -1 }),
      this.db
        .collection("suggestion_comments")
        .createIndex({ suggestionId: 1, createdAt: 1, _id: 1 }),
      this.db
        .collection("notifications")
        .createIndex({ userId: 1, createdAt: -1 }),
      this.db
        .collection("notifications")
        .createIndex({ pushState: 1, nextAttempt: 1 }),
      this.db.collection("push_devices").createIndex({ userId: 1 }),
      this.db
        .collection("push_devices")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db
        .collection("verification_challenges")
        .createIndex({ tokenHash: 1 }, { unique: true, sparse: true }),
      this.db
        .collection("verification_challenges")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db
        .collection("verification_challenges")
        .createIndex({ userId: 1, purpose: 1 }),
      this.db
        .collection("mobile_login_codes")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db
        .collection("mobile_review_gallery_uploads")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db
        .collection("users")
        .createIndex({ firebaseUid: 1 }, { unique: true, sparse: true }),
      this.db
        .collection("mail_deliveries")
        .createIndex({ status: 1, nextAt: 1 }),
      this.db
        .collection("crm_leads")
        .createIndex({ submissionId: 1 }, { unique: true }),
      this.db
        .collection("accounting_invoices")
        .createIndex({ fiscalNumberKey: 1 }, { unique: true, sparse: true }),
      this.db.collection("accounting_invoices").createIndex({ createdAt: -1 }),
      this.db.collection("accounting_invoices").createIndex(
        { workId: 1 },
        {
          unique: true,
          partialFilterExpression: { status: "requested" },
        },
      ),
      this.db
        .collection("accounting_invoices")
        .createIndex({ workId: 1, status: 1 }),
      this.db
        .collection("accounting_invoices")
        .createIndex({ issueDate: 1, status: 1 }),
      this.db.collection("accounting_costs").createIndex({ date: -1 }),
      this.db
        .collection("accounting_costs")
        .createIndex({ warehouseRoutingPending: 1 }),
      this.db.collection("accounting_costs").createIndex({ supplierRuc: 1 }),
      this.db
        .collection("accounting_costs")
        .createIndex({ invoiceKey: 1 }, { unique: true, sparse: true }),
      this.db
        .collection("sire_purchases")
        .createIndex({ issuerRuc: 1, period: 1, date: -1 }),
      this.db
        .collection("accounting_labor_allocations")
        .createIndex({ issuerRuc: 1, period: 1 }),
      this.db
        .collection("accounting_labor_allocations")
        .createIndex({ issuerRuc: 1, "rows.workId": 1 }),
      this.db
        .collection("warehouse_purchases")
        .createIndex({ workId: 1, _id: -1 }),
      this.db
        .collection("supply_requests")
        .createIndex({ workId: 1, neededBy: 1, createdAt: -1, _id: -1 }),
      this.db
        .collection("supply_requests")
        .createIndex({ neededBy: 1, createdAt: -1, _id: -1 }),
      this.db
        .collection("warehouse_equipment")
        .createIndex({ code: 1 }, { unique: true }),
      this.db
        .collection("warehouse_equipment")
        .createIndex({ "assignment.workId": 1 }),
      this.db
        .collection("accounting_costs")
        .createIndex({ "allocations.workId": 1 }),
      this.db
        .collection("dispatches")
        .createIndex({ leadId: 1, updatedAt: -1 }),
      this.db
        .collection("dispatches")
        .createIndex({ status: 1, "data.transferAt": 1 }),
      this.db.collection("crm_leads").createIndex({ stage: 1, createdAt: -1 }),
      this.db
        .collection("inventory_materials")
        .createIndex({ sku: 1 }, { unique: true }),
      this.db
        .collection("inventory_movements")
        .createIndex({ leadId: 1, at: -1 }),
      this.db
        .collection("inventory_movements")
        .createIndex({ materialId: 1, at: -1 }),
      this.db.collection("crm_files").createIndex({ leadId: 1, createdAt: -1 }),
      this.db
        .collection("crm_files")
        .createIndex({ type: 1, createdAt: -1, _id: -1 }),
      this.db.collection("projects").createIndex({ slug: 1 }, { unique: true }),
      this.db
        .collection("projects")
        .createIndex({ sourceOperationId: 1 }, { unique: true, sparse: true }),
      this.db
        .collection("projects")
        .createIndex({ "sourceWork.id": 1, createdAt: -1 }),
      this.db
        .collection("projects")
        .createIndex({ "published.category": 1, "published.publishedAt": -1 }),
      this.db
        .collection("users")
        .createIndex({ username: 1 }, { unique: true }),
      this.db
        .collection("sessions")
        .createIndex({ tokenHash: 1 }, { unique: true }),
      this.db
        .collection("sessions")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db.collection("media").createIndex({ key: 1 }, { unique: true }),
    ]);
    await migrateAccess(this.db);
    if (isVecaProduction) {
      const logger = new Logger(Database.name);
      try {
        const result = await removeVecaDemo(this.db);
        if (result.blocked)
          logger.warn(
            "Se conservaron ejemplos vinculados a registros operativos.",
          );
      } catch {
        logger.error("No se pudo completar la limpieza de ejemplos de VECA.");
      }
    }
    await provisionMobileReview(this.db);
  }
  async onModuleDestroy() {
    await this.client.close();
  }
}
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
