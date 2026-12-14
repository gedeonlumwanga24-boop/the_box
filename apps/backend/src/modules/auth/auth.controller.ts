import {
  Body,
  Controller,
  Get,
  Headers,
  Patch,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { AuthService } from "./auth.service";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get("google")
  google(@Res() res: Response) {
    res.redirect(this.authService.googleAuthUrl());
  }

  @Get("google/callback")
  async googleCallback(@Query("code") code: string, @Res() res: Response) {
    if (!code) {
      res.redirect("/#login?error=missing_code");
      return;
    }
    try {
      const redirect = await this.authService.googleCallback(code);
      res.redirect(redirect);
    } catch {
      res.redirect("/#login?error=google_failed");
    }
  }

  @Post("register")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(
    @Body() body: { name?: string; email?: string; password?: string },
  ) {
    return this.authService.register({
      name: body.name ?? "",
      email: body.email ?? "",
      password: body.password ?? "",
    });
  }

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() body: { email?: string; password?: string }) {
    return this.authService.login({
      email: body.email ?? "",
      password: body.password ?? "",
    });
  }

  @Get("me")
  me(@Headers("authorization") authorization?: string) {
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) throw new UnauthorizedException("Token manquant");
    return this.authService.me(token);
  }

  @Patch("profile")
  updateProfile(
    @Headers("authorization") authorization: string | undefined,
    @Body()
    body: {
      name?: string;
      telephone?: string;
      adresse?: string;
      ville?: string;
    },
  ) {
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) throw new UnauthorizedException("Token manquant");
    return this.authService.updateProfile(token, body);
  }

  @Post("logout")
  logout(@Headers("authorization") authorization?: string) {
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) throw new UnauthorizedException("Token manquant");
    return this.authService.logout(token);
  }
}
