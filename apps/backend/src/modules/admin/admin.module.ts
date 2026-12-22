import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { OrdersModule } from "../orders/orders.module";
import { AuditInterceptor } from "../audit/audit.interceptor";
import { AuditModule } from "../audit/audit.module";
import { AdminProductsController } from "./admin-products.controller";
import { AdminProductsService } from "./admin-products.service";
import { AdminDashboardController } from "./admin-dashboard.controller";
import { AdminDashboardService } from "./admin-dashboard.service";
import { AdminCategoriesController } from "./admin-categories.controller";
import { AdminCategoriesService } from "./admin-categories.service";
import { AdminOrdersController } from "./admin-orders.controller";
import { AdminOrdersService } from "./admin-orders.service";
import { AdminClientsController } from "./admin-clients.controller";
import { AdminClientsService } from "./admin-clients.service";
import { AdminMessagesController } from "./admin-messages.controller";
import { AdminMessagesService } from "./admin-messages.service";
import { AdminConfigController } from "./admin-config.controller";
import { AdminConfigService } from "./admin-config.service";
import { AdminUploadController } from "./admin-upload.controller";
import { AdminManageController } from "./admin-manage.controller";
import { AdminManageService } from "./admin-manage.service";
import { AdminErrorsController } from "./admin-errors.controller";
import { AdminErrorsService } from "./admin-errors.service";
import { MediaModule } from "../media/media.module";

@Module({
  imports: [PrismaModule, AuthModule, AuditModule, OrdersModule, MediaModule],
  controllers: [
    AdminProductsController,
    AdminDashboardController,
    AdminCategoriesController,
    AdminOrdersController,
    AdminClientsController,
    AdminMessagesController,
    AdminConfigController,
    AdminUploadController,
    AdminManageController,
    AdminErrorsController,
  ],
  providers: [
    AdminProductsService,
    AdminDashboardService,
    AdminCategoriesService,
    AdminOrdersService,
    AdminClientsService,
    AdminMessagesService,
    AdminConfigService,
    AdminManageService,
    AdminErrorsService,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AdminModule {}
