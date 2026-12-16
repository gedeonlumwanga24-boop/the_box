import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { JwtService } from "./jwt.service";
import { SessionsService, type SessionMeta } from "./sessions.service";

export type IssuedAuth = {
  accessToken: string;
  refreshToken: string;
  user: ReturnType<AuthService["publicUser"]>;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly jwt: JwtService,
    private readonly sessions: SessionsService,
  ) {}

  private get googleClientId() {
    return this.config.get<string>("GOOGLE_CLIENT_ID") ?? "";
  }

  private get googleClientSecret() {
    return this.config.get<string>("GOOGLE_CLIENT_SECRET") ?? "";
  }

  private get googleRedirectUri() {
    return (
      this.config.get<string>("GOOGLE_REDIRECT_URI") ??
      "http://localhost:3001/api/v1/auth/google/callback"
    );
  }

  private get frontendUrl() {
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:4173";
  }

  // ---------- Google OAuth ----------

  googleAuthUrl(state: string) {
    const params = new URLSearchParams({
      client_id: this.googleClientId,
      redirect_uri: this.googleRedirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async googleCallback(code: string, meta: SessionMeta): Promise<IssuedAuth> {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.googleClientId,
        client_secret: this.googleClientSecret,
        redirect_uri: this.googleRedirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokens = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };
    if (!tokens.access_token) {
      throw new BadRequestException(
        `Échange Google échoué : ${tokens.error ?? "code invalide"}`,
      );
    }

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    );
    const googleUser = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!googleUser.email) {
      throw new BadRequestException("Email Google introuvable");
    }

    const user = await this.upsertGoogleUser(googleUser);
    return this.issueAuth(user.id, meta);
  }

  private async upsertGoogleUser(googleUser: {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  }) {
    const email = googleUser.email as string;
    const googleId = googleUser.sub ?? null;

    let user = googleId
      ? await this.prisma.user.findUnique({ where: { googleId } })
      : null;

    if (!user) {
      user = await this.prisma.user.findUnique({ where: { email } });
    }

    if (user) {
      return this.prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId ?? googleId,
          avatar: googleUser.picture ?? user.avatar,
          name: googleUser.name ?? user.name,
        },
      });
    }

    return this.prisma.user.create({
      data: {
        name: googleUser.name ?? email.split("@")[0],
        email,
        googleId,
        avatar: googleUser.picture ?? null,
        role: "client",
        client: { create: {} },
      },
    });
  }

  // ---------- Email / mot de passe ----------

  private hashPassword(password: string) {
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${hash}`;
  }

  private verifyPassword(password: string, stored: string) {
    const [salt, hash] = stored.split(":");
    if (!salt || !hash) return false;
    const candidate = scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  }

  async register(input: { name: string; email: string; password: string }, meta: SessionMeta): Promise<IssuedAuth> {
    const email = input.email.trim().toLowerCase();
    if (!input.name?.trim() || !email || !input.password) {
      throw new BadRequestException("Nom, email et mot de passe requis");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException("Adresse email invalide");
    }
    if (input.password.length < 8) {
      throw new BadRequestException("Le mot de passe doit faire 8 caractères minimum");
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new BadRequestException("Un compte existe déjà avec cet email");
    }

    const user = await this.prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        password: this.hashPassword(input.password),
        role: "client",
        client: { create: {} },
      },
    });

    return this.issueAuth(user.id, meta);
  }

  async login(input: { email: string; password: string }, meta: SessionMeta): Promise<IssuedAuth> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user?.password || !this.verifyPassword(input.password, user.password)) {
      throw new UnauthorizedException("Email ou mot de passe incorrect");
    }
    if (user.deletedAt) {
      throw new UnauthorizedException("Compte désactivé");
    }

    const issued = await this.issueAuth(user.id, meta);

    if (user.role === "admin") {
      void this.audit.log({
        adminId: user.id,
        adminName: user.name,
        adminEmail: user.email,
        action: "Connexion à l'espace administrateur",
        method: "POST",
        path: "/api/v1/auth/login",
        ipAddress: meta.ipAddress,
      });
    }

    return issued;
  }

  // ---------- Sessions & tokens ----------

  /** Émet access JWT + refresh token + session. */
  private async issueAuth(userId: number, meta: SessionMeta): Promise<IssuedAuth> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { client: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("Compte introuvable");
    }

    const { token: refreshToken } = await this.sessions.create(userId, meta);
    return {
      accessToken: this.jwt.signAccessToken(user.id),
      refreshToken,
      user: this.publicUser(user),
    };
  }

  /** Rotation : ancien refresh → nouveau access + refresh. */
  async refresh(refreshToken: string, meta: SessionMeta) {
    const rotated = await this.sessions.rotate(refreshToken, meta);
    const accessToken = this.jwt.signAccessToken(rotated.userId);
    const user = await this.prisma.user.findUnique({
      where: { id: rotated.userId },
      include: { client: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("Compte introuvable");
    }
    return {
      accessToken,
      refreshToken: rotated.token,
      user: this.publicUser(user),
    };
  }

  async logout(refreshToken: string | undefined, legacyToken?: string) {
    if (refreshToken) {
      await this.sessions.revokeByToken(refreshToken, "logout");
    }
    // Transition : un ancien remember_token peut encore être révoqué
    if (legacyToken) {
      const hash = createHash("sha256").update(legacyToken).digest("hex");
      await this.prisma.user.updateMany({
        where: { rememberToken: hash },
        data: { rememberToken: null, tokenExpiresAt: null },
      });
    }
    return { success: true };
  }

  async logoutAll(userId: number, refreshToken?: string) {
    await this.sessions.revokeAllForUser(userId, "logout_all");
    if (refreshToken) {
      // déjà couvert par revokeAllForUser, mais on conserve l'appel cookie-clear côté controller
    }
    return { success: true };
  }

  async listSessions(userId: number, refreshToken?: string) {
    const current = refreshToken
      ? await this.sessions.findActiveByToken(refreshToken)
      : null;
    return this.sessions.listForUser(userId, current?.id);
  }

  async revokeSession(userId: number, sessionId: number) {
    const ok = await this.sessions.revokeById(userId, sessionId);
    if (!ok) throw new UnauthorizedException("Session introuvable");
    return { success: true };
  }

  // ---------- Lecture / profil ----------

  async me(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { client: true },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException("Session invalide");
    return this.publicUser(user);
  }

  async updateProfile(
    userId: number,
    input: {
      name?: string;
      telephone?: string;
      adresse?: string;
      ville?: string;
    },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { client: true },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException("Session invalide");

    const name = input.name?.trim();
    await this.prisma.user.update({
      where: { id: user.id },
      data: name ? { name } : {},
    });

    await this.prisma.client.upsert({
      where: { userId: user.id },
      update: {
        telephone: input.telephone ?? user.client?.telephone ?? null,
        adresse: input.adresse ?? user.client?.adresse ?? null,
        ville: input.ville ?? user.client?.ville ?? null,
      },
      create: {
        userId: user.id,
        telephone: input.telephone ?? null,
        adresse: input.adresse ?? null,
        ville: input.ville ?? null,
      },
    });

    return this.me(userId);
  }

  // ---------- Transition legacy (tokens remember_token ≤ 30j) ----------

  /**
   * Authentifie un Bearer token : JWT EdDSA (3 segments) ou, pendant la
   * transition, ancien remember_token opaque.
   */
  async authenticate(token: string) {
    if (token.split(".").length === 3) {
      const claims = this.jwt.verifyAccessToken(token);
      const user = await this.prisma.user.findFirst({
        where: { id: Number(claims.sub), deletedAt: null },
        include: { client: true },
      });
      if (!user) throw new UnauthorizedException("Session invalide");
      return user;
    }
    return this.resolveUserByToken(token);
  }

  /**
   * @deprecated Accepté uniquement pour la transition : les anciens Bearer tokens
   * restent valides jusqu'à leur token_expires_at, puis meurent naturellement.
   */
  async resolveUserByToken(token: string) {
    const hash = createHash("sha256").update(token).digest("hex");
    return this.prisma.user.findFirst({
      where: {
        rememberToken: hash,
        deletedAt: null,
        OR: [
          { tokenExpiresAt: null },
          { tokenExpiresAt: { gt: new Date() } },
        ],
      },
      include: { client: true },
    });
  }

  private publicUser(user: {
    id: number;
    name: string;
    email: string;
    avatar?: string | null;
    role: string;
    client?: {
      telephone?: string | null;
      adresse?: string | null;
      ville?: string | null;
    } | null;
  }) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar ?? null,
      role: user.role,
      telephone: user.client?.telephone ?? null,
      adresse: user.client?.adresse ?? null,
      ville: user.client?.ville ?? null,
    };
  }
}
