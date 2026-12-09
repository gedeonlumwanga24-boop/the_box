import { Controller, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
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
}
