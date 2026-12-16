import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuditModule } from "../audit/audit.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtService } from "./jwt.service";
import { SessionsService } from "./sessions.service";

@Module({
  imports: [PrismaModule, ConfigModule, AuditModule],
  controllers: [AuthController],
  providers: [AuthService, JwtService, SessionsService],
  exports: [AuthService, JwtService, SessionsService],
})
export class AuthModule {}
