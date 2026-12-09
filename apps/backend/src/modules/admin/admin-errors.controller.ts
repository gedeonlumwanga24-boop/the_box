import { Controller, Delete, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminErrorsService } from "./admin-errors.service";

@Controller("admin/errors")
@UseGuards(AdminGuard)
export class AdminErrorsController {
  constructor(private readonly service: AdminErrorsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Delete()
  clear() {
    return this.service.clear();
  }
}
