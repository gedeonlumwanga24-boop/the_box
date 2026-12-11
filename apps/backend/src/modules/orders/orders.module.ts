import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";
import { PawaPayService } from "./pawapay.service";
import { WebhooksController } from "./webhooks.controller";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [OrdersController, WebhooksController],
  providers: [OrdersService, PawaPayService],
  exports: [PawaPayService],
})
export class OrdersModule {}
