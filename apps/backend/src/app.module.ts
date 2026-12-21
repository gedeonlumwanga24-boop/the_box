import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ErrorLogFilter } from "./common/error-log.filter";
import { AdminModule } from "./modules/admin/admin.module";
import { AppController } from "./app.controller";
import { AuthModule } from "./modules/auth/auth.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { MessagesModule } from "./modules/messages/messages.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      {
        name: "default",
        ttl: 60_000,
        limit: 300,
      },
    ]),
    PrismaModule,
    CatalogModule,
    AdminModule,
    AuthModule,
    MessagesModule,
    OrdersModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: ErrorLogFilter },
  ],
})
export class AppModule {}
