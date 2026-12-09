import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Observable, catchError, throwError } from "rxjs";
import { tap } from "rxjs/operators";
import { AuditService } from "./audit.service";

const RESOURCES: Record<string, string> = {
  products: "produit",
  categories: "catégorie",
  clients: "client",
  orders: "commande",
  messages: "message",
  config: "configuration",
  upload: "fichier",
  admins: "administrateur",
};

const describe = (method: string, path: string): string => {
  const segment = path.replace(/^\/api\/v1\//, "").split("?")[0];
  const parts = segment.split("/").filter(Boolean);
  const resource = RESOURCES[parts[1] ?? ""] ?? parts[1] ?? "ressource";
  const plural = resource.endsWith("s") ? resource : `${resource}s`;

  if (method === "POST") {
    if (parts[parts.length - 1] === "reply") return "Réponse à une conversation";
    return `Création d'un(e) ${resource}`;
  }
  if (method === "PATCH" || method === "PUT") return `Modification d'un(e) ${resource}`;
  if (method === "DELETE") return `Suppression d'un(e) ${resource}`;
  return `Action sur ${plural}`;
};

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{
      method: string;
      originalUrl?: string;
      path?: string;
      ip?: string;
      admin?: { id: number; name: string; email: string };
    }>();

    const url = req.originalUrl ?? req.path ?? "";
    const isAdminMutation =
      url.includes("/admin/") && req.method !== "GET" && req.method !== "HEAD";

    if (!isAdminMutation) return next.handle();

    const admin = req.admin;
    const base = {
      adminId: admin?.id ?? null,
      adminName: admin?.name ?? "Inconnu",
      adminEmail: admin?.email ?? "",
      action: describe(req.method, url),
      method: req.method,
      path: url.split("?")[0],
      ipAddress: req.ip,
    };

    const res = context.switchToHttp().getResponse<{ statusCode: number }>();

    return next.handle().pipe(
      tap(() => {
        void this.audit.log({ ...base, statusCode: res.statusCode });
      }),
      catchError((error) => {
        void this.audit.log({
          ...base,
          statusCode: error?.status ?? error?.statusCode ?? 500,
          details: error?.message,
        });
        return throwError(() => error);
      }),
    );
  }
}
