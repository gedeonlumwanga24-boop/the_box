import { Body, Controller, Post } from "@nestjs/common";
import { OrdersService } from "./orders.service";

@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly orders: OrdersService) {}

  @Post("pawapay")
  pawapay(@Body() body: Record<string, unknown>) {
    return this.orders.handleWebhook(body);
  }
}
