import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export type AuditEntry = {
  adminId?: number | null;
  adminName: string;
  adminEmail: string;
  action: string;
  method?: string;
  path?: string;
  details?: string;
  ipAddress?: string;
  statusCode?: number;
};

export type AuditLogRow = {
  id: number;
  adminId: number | null;
  adminName: string;
  adminEmail: string;
  action: string;
  method: string | null;
  path: string | null;
  details: string | null;
  ipAddress: string | null;
  statusCode: number | null;
  createdAt: Date;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry) {
    try {
      await this.prisma.$executeRaw(Prisma.sql`
        INSERT INTO admin_audit_logs
          (admin_id, admin_name, admin_email, action, method, path, details, ip_address, status_code, created_at)
        VALUES
          (${entry.adminId ?? null}, ${entry.adminName}, ${entry.adminEmail},
           ${entry.action}, ${entry.method ?? null}, ${entry.path ?? null},
           ${entry.details ?? null}, ${entry.ipAddress ?? null},
           ${entry.statusCode ?? null}, NOW())
      `);
    } catch {
      // ne jamais faire échouer la requête métier à cause de l'audit
    }
  }

  async list(limit = 300): Promise<AuditLogRow[]> {
    return this.prisma.$queryRaw<AuditLogRow[]>(Prisma.sql`
      SELECT id, admin_id AS "adminId", admin_name AS "adminName",
             admin_email AS "adminEmail", action, method, path, details,
             ip_address AS "ipAddress", status_code AS "statusCode",
             created_at AS "createdAt"
      FROM admin_audit_logs
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
  }

  async perAdmin() {
    return this.prisma.$queryRaw<
      { adminId: number | null; adminName: string; adminEmail: string; actions: number; lastAt: Date }[]
    >(Prisma.sql`
      SELECT admin_id AS "adminId", admin_name AS "adminName",
             admin_email AS "adminEmail",
             COUNT(*)::int AS actions,
             MAX(created_at) AS "lastAt"
      FROM admin_audit_logs
      GROUP BY admin_id, admin_name, admin_email
      ORDER BY "lastAt" DESC
    `);
  }
}
