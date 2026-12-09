import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AdminGuard } from "./admin.guard";
import { AdminMessagesService } from "./admin-messages.service";

type AdminActor = { id: number; name: string; email: string; role: string };

@Controller("admin/messages")
@UseGuards(AdminGuard)
export class AdminMessagesController {
  constructor(private readonly service: AdminMessagesService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(":key")
  findThread(@Param("key") key: string) {
    return this.service.findThread(decodeURIComponent(key));
  }

  @Post(":key/reply")
  reply(
    @Param("key") key: string,
    @Body() body: { reply?: string },
    @Req() req: { admin: AdminActor },
  ) {
    return this.service.reply(
      decodeURIComponent(key),
      body.reply ?? "",
      req.admin.name,
    );
  }
}
