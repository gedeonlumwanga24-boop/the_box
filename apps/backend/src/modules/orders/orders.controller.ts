import {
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
import { OrdersService } from "./orders.service";

type AuthUser = { id: number; name: string; email: string };

@Controller("orders")
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  @UseGuards(AuthGuard)
  create(
    @Req() req: { user: AuthUser },
    @Body()
    body: {
      items?: { productId?: number | string; quantity?: number }[];
      name?: string;
      telephone?: string;
      ville?: string;
      adresse?: string;
      paymentMethod?: string;
    },
  ) {
    return this.service.create(req.user, body);
  }

  @Get()
  @UseGuards(AuthGuard)
  list(@Req() req: { user: AuthUser }) {
    return this.service.listForUser(req.user.id);
  }

  @Get("tracking/:token")
  track(@Param("token") token: string) {
    return this.service.findByTrackingToken(token);
  }

  @Get(":id")
  @UseGuards(AuthGuard)
  get(@Req() req: { user: AuthUser }, @Param("id", ParseIntPipe) id: number) {
    return this.service.findForUser(req.user.id, id);
  }

  @Post(":id/pay")
  @UseGuards(AuthGuard)
  pay(
    @Req() req: { user: AuthUser },
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { provider?: string; phone?: string },
  ) {
    return this.service.initiatePayment(req.user.id, id, body);
  }

  @Get(":id/pay/status")
  @UseGuards(AuthGuard)
  payStatus(@Req() req: { user: AuthUser }, @Param("id", ParseIntPipe) id: number) {
    return this.service.paymentStatus(req.user.id, id);
  }
}
