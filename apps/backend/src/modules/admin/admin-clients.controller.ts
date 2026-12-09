import { Controller, Delete, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminClientsService } from "./admin-clients.service";

@Controller("admin/clients")
@UseGuards(AdminGuard)
export class AdminClientsController {
  constructor(private readonly service: AdminClientsService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
