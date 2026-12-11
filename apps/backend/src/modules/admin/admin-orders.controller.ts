import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminOrdersService } from "./admin-orders.service";

@Controller("admin/orders")
@UseGuards(AdminGuard)
export class AdminOrdersController {
  constructor(private readonly service: AdminOrdersService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post(":id/validate-payment")
  validatePayment(@Param("id", ParseIntPipe) id: number) {
    return this.service.validatePayment(id);
  }

  @Post(":id/refuse-payment")
  refusePayment(@Param("id", ParseIntPipe) id: number) {
    return this.service.refusePayment(id);
  }

  @Post(":id/sync-pawapay")
  syncPawaPay(@Param("id", ParseIntPipe) id: number) {
    return this.service.syncPawaPay(id);
  }

  @Post(":id/status")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { statut?: string },
  ) {
    return this.service.updateStatus(id, body.statut ?? "");
  }
}
