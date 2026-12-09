import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminManageService } from "./admin-manage.service";

type AdminActor = { id: number; name: string; email: string; role: string };

@Controller("admin")
@UseGuards(AdminGuard)
export class AdminManageController {
  constructor(private readonly service: AdminManageService) {}

  @Get("admins")
  listAdmins() {
    return this.service.listAdmins();
  }

  @Post("admins")
  createAdmin(@Body() body: { name?: string; email?: string; password?: string }, @Req() req: { admin: AdminActor }) {
    return this.service.createAdmin(
      { name: body.name ?? "", email: body.email ?? "", password: body.password ?? "" },
      req.admin,
    );
  }

  @Patch("admins/:id")
  updateAdmin(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { name?: string; role?: string },
    @Req() req: { admin: AdminActor },
  ) {
    return this.service.updateAdmin(id, body, req.admin);
  }

  @Delete("admins/:id")
  deleteAdmin(
    @Param("id", ParseIntPipe) id: number,
    @Req() req: { admin: AdminActor },
  ) {
    return this.service.deleteAdmin(id, req.admin);
  }

  @Get("audit-logs")
  auditLogs() {
    return this.service.auditLogs();
  }
}
