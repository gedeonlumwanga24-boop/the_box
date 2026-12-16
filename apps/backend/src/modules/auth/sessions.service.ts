import {
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes, randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";

export type SessionMeta = {
  userAgent?: string;
  ipAddress?: string;
};

export type SessionInfo = {
  id: number;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
  userAgent: string | null;
  current: boolean;
};

@Injectable()
export class SessionsService {
  private readonly ttlDays: number;
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.ttlDays = Number(config.get<string>("REFRESH_TOKEN_TTL_DAYS") ?? 30);
    this.pepper =
      config.get<string>("REFRESH_TOKEN_PEPPER") ??
      "thebox-refresh-pepper-change-me";
  }

  private hashToken(token: string) {
    return createHash("sha256")
      .update(`${this.pepper}:${token}`)
      .digest("hex");
  }

  private generateToken() {
    return randomBytes(48).toString("hex"); // 384 bits
  }

  /** Crée une session + refresh token. Retourne le token en clair (à mettre en cookie). */
  async create(userId: number, meta: SessionMeta = {}, familyId?: string) {
    const token = this.generateToken();
    const session = await this.prisma.userSession.create({
      data: {
        userId,
        tokenHash: this.hashToken(token),
        familyId: familyId ?? randomUUID(),
        expiresAt: new Date(Date.now() + this.ttlDays * 86_400_000),
        userAgent: meta.userAgent?.slice(0, 255) ?? null,
        ipAddress: meta.ipAddress ?? null,
      },
    });
    return { token, session };
  }

  /**
   * Rotation atomique : réclame la session (update conditionnel), révoque
   * l'ancien token et crée le nouveau dans la même famille.
   * Détecte la réutilisation d'un token déjà rotourvé/révoqué → famille tuée.
   */
  async rotate(token: string, meta: SessionMeta = {}) {
    const hash = this.hashToken(token);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // Réclamation atomique : seuls les tokens actifs non expirés passent
      const claimed = await tx.userSession.updateMany({
        where: {
          tokenHash: hash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now, revokeReason: "rotated", lastUsedAt: now },
      });

      if (claimed.count === 1) {
        const old = await tx.userSession.findUnique({ where: { tokenHash: hash } });
        const newToken = this.generateToken();
        const created = await tx.userSession.create({
          data: {
            userId: old!.userId,
            tokenHash: this.hashToken(newToken),
            familyId: old!.familyId,
            expiresAt: new Date(Date.now() + this.ttlDays * 86_400_000),
            userAgent: meta.userAgent?.slice(0, 255) ?? null,
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return { ok: true as const, token: newToken, session: created, userId: old!.userId };
      }

      // Token inconnu ou déjà traité : vérifier s'il s'agit d'une réutilisation
      const existing = await tx.userSession.findUnique({ where: { tokenHash: hash } });
      return { ok: false as const, existing };
    });

    if (result.ok) return result;

    const { existing } = result;
    if (existing && existing.revokedAt) {
      // Réutilisation d'un ancien token → compromission probable : tuer la famille
      await this.prisma.userSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "reuse_detected" },
      });
      throw new UnauthorizedException("Session compromise — reconnectez-vous");
    }

    throw new UnauthorizedException("Refresh token invalide ou expiré");
  }

  /** Révoque la session correspondant au refresh token (logout). */
  async revokeByToken(token: string, reason = "logout") {
    const hash = this.hashToken(token);
    await this.prisma.userSession.updateMany({
      where: { tokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  async revokeById(userId: number, sessionId: number) {
    const result = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "user_revoked" },
    });
    return result.count === 1;
  }

  async revokeAllForUser(userId: number, reason = "logout_all") {
    await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  async listForUser(userId: number, currentSessionId?: number): Promise<SessionInfo[]> {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
      take: 50,
    });
    return sessions.map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      lastUsedAt: s.lastUsedAt,
      userAgent: s.userAgent,
      current: s.id === currentSessionId,
    }));
  }

  /** Identifie la session active à partir du refresh token (pour /sessions). */
  async findActiveByToken(token: string) {
    const hash = this.hashToken(token);
    return this.prisma.userSession.findFirst({
      where: { tokenHash: hash, revokedAt: null, expiresAt: { gt: new Date() } },
    });
  }
}
