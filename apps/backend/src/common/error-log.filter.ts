import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { PrismaService } from "../prisma/prisma.service";

@Catch()
export class ErrorLogFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorLogFilter.name);

  constructor(private readonly prisma: PrismaService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      const message =
        exception instanceof Error ? exception.message : String(exception);
      const stack = exception instanceof Error ? exception.stack : undefined;

      this.logger.error(`${request.method} ${request.url} → ${status}: ${message}`);

      try {
        await this.prisma.errorLog.create({
          data: {
            message: message.slice(0, 2000),
            stackTrace: stack?.slice(0, 8000) ?? null,
            url: request.originalUrl ?? request.url,
            method: request.method,
            ipAddress: request.ip ?? null,
            status: String(status),
          },
        });
      } catch {
        // ne jamais bloquer la réponse à cause du logging
      }
    }

    if (exception instanceof HttpException) {
      const res = exception.getResponse();
      response.status(status).json(
        typeof res === "object" && res !== null
          ? res
          : { statusCode: status, message: res },
      );
      return;
    }

    response.status(status).json({
      statusCode: status,
      message: "Erreur interne du serveur",
    });
  }
}
