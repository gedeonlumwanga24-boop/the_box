import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminMessagesService } from "./admin-messages.service";

@Controller("admin/messages")
@UseGuards(AdminGuard)
export class AdminMessagesController {
  constructor(private readonly service: AdminMessagesService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post(":id/reply")
  reply(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { reply?: string },
  ) {
    return this.service.reply(id, body.reply ?? "");
  }
}
