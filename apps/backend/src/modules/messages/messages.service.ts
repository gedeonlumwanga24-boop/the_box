import { PrismaService } from "../../prisma/prisma.service";
import { Injectable, NotFoundException } from "@nestjs/common";

export type ChatBubble = {
  id: number;
  isAdmin: boolean;
  text: string;
  createdAt: Date;
  read: boolean;
};

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async send(user: {
    id: number;
    name: string;
    email: string;
  }, text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new NotFoundException("Message vide");
    }

    const message = await this.prisma.message.create({
      data: {
        userId: user.id,
        isAdmin: false,
        name: user.name,
        email: user.email,
        subject: "Messagerie client",
        message: trimmed,
        status: "pending",
      },
    });

    return this.toBubble(message);
  }

  async listForUser(userId: number): Promise<ChatBubble[]> {
    // Marquer les réponses admin comme lues par le client
    await this.prisma.message.updateMany({
      where: { userId, isAdmin: true, responseReadAt: null },
      data: { responseReadAt: new Date() },
    });

    const messages = await this.prisma.message.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        isAdmin: true,
        message: true,
        adminResponse: true,
        reply: true,
        createdAt: true,
        clientRead: true,
        responseReadAt: true,
      },
    });

    return messages.map((m) => ({
      id: m.id,
      isAdmin: Boolean(m.isAdmin),
      text: m.isAdmin ? (m.adminResponse ?? m.reply ?? m.message ?? "") : (m.message ?? ""),
      createdAt: m.createdAt,
      read: m.isAdmin
        ? Boolean(m.responseReadAt)
        : Boolean(m.clientRead),
    }));
  }

  async unreadCount(userId: number): Promise<number> {
    return this.prisma.message.count({
      where: { userId, isAdmin: true, responseReadAt: null },
    });
  }

  async markRead(userId: number, messageId: number) {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, userId },
    });
    if (!message) return { success: false };

    await this.prisma.message.update({
      where: { id: messageId },
      data: message.isAdmin
        ? { responseReadAt: new Date() }
        : { clientRead: new Date() },
    });
    return { success: true };
  }

  private toBubble(m: {
    id: number;
    isAdmin: boolean | null;
    message: string | null;
    createdAt: Date;
  }): ChatBubble {
    return {
      id: m.id,
      isAdmin: Boolean(m.isAdmin),
      text: m.message ?? "",
      createdAt: m.createdAt,
      read: false,
    };
  }
}
