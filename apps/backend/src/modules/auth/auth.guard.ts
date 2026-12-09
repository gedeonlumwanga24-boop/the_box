import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthService } from "./auth.service";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined> } & Record<string, unknown>>();

    const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    if (!token) {
      throw new UnauthorizedException("Authentification requise");
    }

    const user = await this.auth.resolveUserByToken(token);
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("Session invalide ou expirée");
    }

    req.user = user;
    return true;
  }
}
