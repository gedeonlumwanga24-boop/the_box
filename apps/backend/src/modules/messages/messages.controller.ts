import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard";
import { MessagesService } from "./messages.service";

type AuthUser = {
  id: number;
  name: string;
  email: string;
  deletedAt?: Date | null;
};

@Controller("messages")
@UseGuards(AuthGuard)
export class MessagesController {
  constructor(private readonly service: MessagesService) {}

  @Get()
  list(@Req() req: { user: AuthUser }) {
    return this.service.listForUser(req.user.id);
  }

  @Get("unread-count")
  unreadCount(@Req() req: { user: AuthUser }) {
    return this.service.unreadCount(req.user.id).then((count) => ({ count }));
  }

  @Post()
  send(@Req() req: { user: AuthUser }, @Body() body: { text?: string }) {
    const text = body.text?.trim() ?? "";
    if (!text) throw new BadRequestException("Le message est requis");
    return this.service.send(req.user, text);
  }

  @Post(":id/read")
  markRead(
    @Req() req: { user: AuthUser },
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.markRead(req.user.id, id);
  }
}
