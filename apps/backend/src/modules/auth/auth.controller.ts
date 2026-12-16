import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";
import { randomBytes } from "crypto";
import type { Request, Response } from "express";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import type { SessionMeta } from "./sessions.service";

type AuthedRequest = Request & { user: { id: number } };

const parseCookies = (req: Request): Record<string, string> => {
  const out: Record<string, string> = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
};

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private get cookieName() {
    return this.config.get<string>("AUTH_COOKIE_NAME") ?? "thebox_refresh";
  }

  private get refreshTtlDays() {
    return Number(this.config.get<string>("REFRESH_TOKEN_TTL_DAYS") ?? 30);
  }

  private sessionMeta(req: Request): SessionMeta {
    const fwd = req.headers["x-forwarded-for"];
    return {
      userAgent: req.headers["user-agent"],
      ipAddress: Array.isArray(fwd) ? fwd[0] : fwd?.split(",")[0]?.trim() ?? req.ip,
    };
  }

  private setRefreshCookie(res: Response, token: string) {
    res.cookie(this.cookieName, token, {
      httpOnly: true,
      secure: this.config.get<string>("AUTH_COOKIE_SECURE") === "true",
      sameSite: (this.config.get<string>("AUTH_COOKIE_SAME_SITE") ?? "lax") as "lax" | "strict" | "none",
      path: "/api/v1/auth",
      maxAge: this.refreshTtlDays * 86_400_000,
    });
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie(this.cookieName, { path: "/api/v1/auth" });
  }

  private refreshTokenFrom(req: Request) {
    return parseCookies(req)[this.cookieName];
  }

  // ---------- Google OAuth (state anti-CSRF) ----------

  @Get("google")
  google(@Req() req: Request, @Res() res: Response) {
    const state = randomBytes(16).toString("hex");
    res.cookie("thebox_oauth_state", state, {
      httpOnly: true,
      secure: this.config.get<string>("AUTH_COOKIE_SECURE") === "true",
      sameSite: "lax",
      path: "/api/v1/auth",
      maxAge: 10 * 60_000,
    });
    res.redirect(this.authService.googleAuthUrl(state));
  }

  @Get("google/callback")
  async googleCallback(
    @Query("code") code: string,
    @Query("state") state: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const expected = parseCookies(req)["thebox_oauth_state"];
    res.clearCookie("thebox_oauth_state", { path: "/api/v1/auth" });

    if (!code || !state || !expected || state !== expected) {
      res.redirect(`${this.frontendUrl}/#login?error=oauth_state`);
      return;
    }
    try {
      const issued = await this.authService.googleCallback(code, this.sessionMeta(req));
      this.setRefreshCookie(res, issued.refreshToken);
      // Pas de token dans l'URL : le frontend appelle /auth/refresh au retour
      res.redirect(`${this.frontendUrl}/#auth-callback`);
    } catch {
      res.redirect(`${this.frontendUrl}/#login?error=google_failed`);
    }
  }

  private get frontendUrl() {
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:4173";
  }

  // ---------- Email / mot de passe ----------

  @Post("register")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async register(
    @Body() body: { name?: string; email?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issued = await this.authService.register(
      { name: body.name ?? "", email: body.email ?? "", password: body.password ?? "" },
      this.sessionMeta(req),
    );
    this.setRefreshCookie(res, issued.refreshToken);
    return { accessToken: issued.accessToken, user: issued.user };
  }

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(
    @Body() body: { email?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issued = await this.authService.login(
      { email: body.email ?? "", password: body.password ?? "" },
      this.sessionMeta(req),
    );
    this.setRefreshCookie(res, issued.refreshToken);
    return { accessToken: issued.accessToken, user: issued.user };
  }

  // ---------- Refresh / logout / sessions ----------

  @Post("refresh")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = this.refreshTokenFrom(req);
    if (!token) throw new UnauthorizedException("Session absente");
    try {
      const issued = await this.authService.refresh(token, this.sessionMeta(req));
      this.setRefreshCookie(res, issued.refreshToken);
      return { accessToken: issued.accessToken, user: issued.user };
    } catch (e) {
      this.clearRefreshCookie(res);
      throw e;
    }
  }

  @Post("logout")
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers("authorization") authorization?: string,
  ) {
    const legacyToken = authorization?.replace(/^Bearer\s+/i, "");
    await this.authService.logout(
      this.refreshTokenFrom(req),
      legacyToken && legacyToken.split(".").length !== 3 ? legacyToken : undefined,
    );
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @Post("logout-all")
  @UseGuards(AuthGuard)
  async logoutAll(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logoutAll(req.user.id, this.refreshTokenFrom(req));
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @Get("sessions")
  @UseGuards(AuthGuard)
  listSessions(@Req() req: AuthedRequest) {
    return this.authService.listSessions(req.user.id, this.refreshTokenFrom(req));
  }

  @Delete("sessions/:id")
  @UseGuards(AuthGuard)
  revokeSession(
    @Req() req: AuthedRequest,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.authService.revokeSession(req.user.id, id);
  }

  // ---------- Profil (guard JWT) ----------

  @Get("me")
  @UseGuards(AuthGuard)
  me(@Req() req: AuthedRequest) {
    return this.authService.me(req.user.id);
  }

  @Patch("profile")
  @UseGuards(AuthGuard)
  updateProfile(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      name?: string;
      telephone?: string;
      adresse?: string;
      ville?: string;
    },
  ) {
    return this.authService.updateProfile(req.user.id, body);
  }
}
