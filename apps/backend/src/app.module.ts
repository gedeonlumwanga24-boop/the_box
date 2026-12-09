import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ErrorLogFilter } from "./common/error-log.filter";
import { AdminModule } from "./modules/admin/admin.module";
import { AuthModule } from "./modules/auth/auth.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { MessagesModule } from "./modules/messages/messages.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    CatalogModule,
    AdminModule,
    AuthModule,
    MessagesModule,
    OrdersModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: ErrorLogFilter }],
})
export class AppModule {}
