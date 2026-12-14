import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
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
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:4177";
  }

  // ---------- Google OAuth ----------

  googleAuthUrl() {
    const params = new URLSearchParams({
      client_id: this.googleClientId,
      redirect_uri: this.googleRedirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async googleCallback(code: string) {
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
    const token = await this.issueToken(user.id);
    return `${this.frontendUrl}/#auth-callback?token=${encodeURIComponent(token)}`;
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

  async register(input: { name: string; email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    if (!input.name?.trim() || !email || !input.password) {
      throw new BadRequestException("Nom, email et mot de passe requis");
    }
    if (input.password.length < 6) {
      throw new BadRequestException("Le mot de passe doit faire 6 caractères minimum");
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

    const token = await this.issueToken(user.id);
    return { token, user: this.publicUser(user) };
  }

  async login(input: { email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user?.password || !this.verifyPassword(input.password, user.password)) {
      throw new UnauthorizedException("Email ou mot de passe incorrect");
    }

    const token = await this.issueToken(user.id);

    if (user.role === "admin") {
      void this.audit.log({
        adminId: user.id,
        adminName: user.name,
        adminEmail: user.email,
        action: "Connexion à l'espace administrateur",
        method: "POST",
        path: "/api/v1/auth/login",
      });
    }

    return { token, user: this.publicUser(user) };
  }

  // ---------- Sessions ----------

  private static readonly SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

  private tokenWhere(hash: string) {
    return {
      rememberToken: hash,
      deletedAt: null,
      OR: [
        { tokenExpiresAt: null },
        { tokenExpiresAt: { gt: new Date() } },
      ],
    };
  }

  private async issueToken(userId: number) {
    const token = randomBytes(32).toString("hex");
    const hash = createHash("sha256").update(token).digest("hex");
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        rememberToken: hash,
        tokenExpiresAt: new Date(Date.now() + AuthService.SESSION_TTL_MS),
      },
    });
    return token;
  }

  async resolveUserByToken(token: string) {
    const hash = createHash("sha256").update(token).digest("hex");
    return this.prisma.user.findFirst({
      where: this.tokenWhere(hash),
      include: { client: true },
    });
  }

  async me(token: string) {
    const hash = createHash("sha256").update(token).digest("hex");
    const user = await this.prisma.user.findFirst({
      where: this.tokenWhere(hash),
      include: { client: true },
    });
    if (!user) throw new UnauthorizedException("Session invalide");
    return this.publicUser(user);
  }

  async updateProfile(
    token: string,
    input: {
      name?: string;
      telephone?: string;
      adresse?: string;
      ville?: string;
    },
  ) {
    const hash = createHash("sha256").update(token).digest("hex");
    const user = await this.prisma.user.findFirst({
      where: this.tokenWhere(hash),
      include: { client: true },
    });
    if (!user) throw new UnauthorizedException("Session invalide");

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

    return this.me(token);
  }

  async logout(token: string) {
    const hash = createHash("sha256").update(token).digest("hex");
    await this.prisma.user.updateMany({
      where: { rememberToken: hash },
      data: { rememberToken: null, tokenExpiresAt: null },
    });
    return { success: true };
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
