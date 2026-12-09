import { Body, Controller, Get, Put, UseGuards } from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminConfigService } from "./admin-config.service";

@Controller("admin/config")
@UseGuards(AdminGuard)
export class AdminConfigController {
  constructor(private readonly service: AdminConfigService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Put()
  update(@Body() body: Record<string, string | null | undefined>) {
    return this.service.update(body);
  }
}
