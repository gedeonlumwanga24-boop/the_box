import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash, randomBytes, scryptSync } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

const hashPassword = (password: string) => {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
};

@Injectable()
export class AdminManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listAdmins() {
    const admins = await this.prisma.user.findMany({
      where: { role: "admin", deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        avatar: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    const activity = await this.audit.perAdmin();
    const lastByAdmin = new Map(
      activity
        .filter((a) => a.adminId != null)
        .map((a) => [a.adminId as number, a.lastAt]),
    );

    return admins.map((admin) => ({
      ...admin,
      lastActivityAt: lastByAdmin.get(admin.id) ?? null,
    }));
  }

  async createAdmin(input: {
    name: string;
    email: string;
    password: string;
  }, actor: { id: number; name: string; email: string }) {
    const email = input.email.trim().toLowerCase();
    if (!input.name?.trim() || !email || !input.password) {
      throw new BadRequestException("Nom, email et mot de passe requis");
    }
    if (input.password.length < 8) {
      throw new BadRequestException(
        "Le mot de passe doit faire 8 caractères minimum",
      );
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new BadRequestException("Un compte existe déjà avec cet email");
    }

    const admin = await this.prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        password: hashPassword(input.password),
        role: "admin",
      },
      select: { id: true, name: true, email: true, createdAt: true },
    });

    await this.audit.log({
      adminId: actor.id,
      adminName: actor.name,
      adminEmail: actor.email,
      action: `Création du compte administrateur ${admin.email}`,
      method: "POST",
      path: "/api/v1/admin/admins",
      details: `Nouvel admin : ${admin.name} <${admin.email}>`,
    });

    return admin;
  }

  async updateAdmin(
    id: number,
    input: { name?: string; role?: string },
    actor: { id: number; name: string; email: string },
  ) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target || target.deletedAt) {
      throw new NotFoundException("Administrateur introuvable");
    }
    if (target.role !== "admin") {
      throw new BadRequestException("Cet utilisateur n'est pas administrateur");
    }
    if (id === actor.id && input.role && input.role !== "admin") {
      throw new BadRequestException(
        "Vous ne pouvez pas retirer vos propres droits admin",
      );
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(input.name?.trim() ? { name: input.name.trim() } : {}),
        ...(input.role ? { role: input.role } : {}),
      },
      select: { id: true, name: true, email: true, role: true },
    });

    await this.audit.log({
      adminId: actor.id,
      adminName: actor.name,
      adminEmail: actor.email,
      action:
        input.role && input.role !== "admin"
          ? `Rétrogradation de ${target.email} (${input.role})`
          : `Modification du compte ${target.email}`,
      method: "PATCH",
      path: `/api/v1/admin/admins/${id}`,
      details: JSON.stringify(input),
    });

    return updated;
  }

  async deleteAdmin(
    id: number,
    actor: { id: number; name: string; email: string },
  ) {
    if (id === actor.id) {
      throw new BadRequestException(
        "Vous ne pouvez pas supprimer votre propre compte",
      );
    }

    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target || target.deletedAt || target.role !== "admin") {
      throw new NotFoundException("Administrateur introuvable");
    }

    // soft delete + révocation de toutes les sessions
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { deletedAt: new Date(), rememberToken: null, tokenExpiresAt: null },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "admin_deleted" },
      }),
    ]);

    await this.audit.log({
      adminId: actor.id,
      adminName: actor.name,
      adminEmail: actor.email,
      action: `Suppression du compte administrateur ${target.email}`,
      method: "DELETE",
      path: `/api/v1/admin/admins/${id}`,
    });

    return { success: true };
  }

  async auditLogs() {
    const [logs, perAdmin] = await Promise.all([
      this.audit.list(300),
      this.audit.perAdmin(),
    ]);
    return { logs, perAdmin };
  }
}
