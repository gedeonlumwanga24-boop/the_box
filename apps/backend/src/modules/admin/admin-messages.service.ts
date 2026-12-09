import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type ConversationSummary = {
  key: string;
  userId: number | null;
  name: string | null;
  email: string | null;
  subject: string | null;
  lastMessage: string | null;
  lastAt: string;
  status: string;
  unreadCount: number;
  messagesCount: number;
};

export type ThreadMessage = {
  id: number;
  isAdmin: boolean;
  text: string;
  createdAt: string;
};

const convKey = (m: { userId: number | null; email: string | null; id: number }) =>
  m.userId ? `u:${m.userId}` : `e:${(m.email ?? "").toLowerCase() || `id:${m.id}`}`;

const bubbleText = (m: {
  isAdmin: boolean | null;
  message: string | null;
  adminResponse: string | null;
  reply: string | null;
}) =>
  m.isAdmin
    ? (m.adminResponse ?? m.reply ?? m.message ?? "")
    : (m.message ?? "");

@Injectable()
export class AdminMessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<ConversationSummary[]> {
    const messages = await this.prisma.message.findMany({
      orderBy: { createdAt: "desc" },
    });

    const conversations = new Map<string, ConversationSummary & { lastIndex: number }>();

    messages.forEach((m, index) => {
      const key = convKey(m);
      const existing = conversations.get(key);
      const text = bubbleText(m);
      const isClientMsg = !m.isAdmin;

      if (!existing) {
        conversations.set(key, {
          key,
          userId: m.userId,
          name: m.name,
          email: m.email,
          subject: m.subject,
          lastMessage: text || null,
          lastAt: m.createdAt.toISOString(),
          status: m.status ?? "pending",
          unreadCount: isClientMsg && (m.status ?? "pending") === "pending" ? 1 : 0,
          messagesCount: 1,
          lastIndex: index,
        });
        return;
      }

      existing.messagesCount += 1;
      if (isClientMsg && (m.status ?? "pending") === "pending") {
        existing.unreadCount += 1;
      }
      // messages triés desc : on complète nom/email/subject si absents
      existing.name ??= m.name;
      existing.email ??= m.email;
      existing.subject ??= m.subject;
      // statut global : pending si au moins un message client non lu
      if (existing.status !== "pending" && isClientMsg && (m.status ?? "pending") === "pending") {
        existing.status = "pending";
      }
    });

    return [...conversations.values()]
      .sort((a, b) => b.lastIndex - a.lastIndex)
      .map(({ lastIndex: _li, ...conv }) => conv);
  }

  async findThread(key: string): Promise<{
    conversation: Omit<ConversationSummary, "messagesCount" | "unreadCount">;
    messages: ThreadMessage[];
  }> {
    const where = this.keyToWhere(key);
    const messages = await this.prisma.message.findMany({
      where,
      orderBy: { createdAt: "asc" },
    });

    if (messages.length === 0) {
      throw new NotFoundException("Conversation introuvable");
    }

    // Marquer les messages client comme lus
    await this.prisma.message.updateMany({
      where: { ...where, isAdmin: false, readAt: null },
      data: { readAt: new Date(), status: "lu" },
    });

    const first = messages[0];
    const last = messages[messages.length - 1];

    return {
      conversation: {
        key,
        userId: first.userId,
        name: first.name,
        email: first.email,
        subject: first.subject,
        lastMessage: bubbleText(last) || null,
        lastAt: last.createdAt.toISOString(),
        status: "lu",
      },
      messages: messages.map((m) => ({
        id: m.id,
        isAdmin: Boolean(m.isAdmin),
        text: bubbleText(m),
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  async reply(key: string, reply: string, adminName?: string) {
    const text = reply.trim();
    if (!text) throw new BadRequestException("La réponse est requise");

    const where = this.keyToWhere(key);
    const existing = await this.prisma.message.findFirst({ where });
    if (!existing) throw new NotFoundException("Conversation introuvable");

    const created = await this.prisma.message.create({
      data: {
        userId: existing.userId,
        isAdmin: true,
        name: adminName ?? "Support The Box",
        email: existing.email,
        subject: existing.subject ?? "Messagerie client",
        message: text,
        reply: text,
        adminResponse: text,
        respondedAt: new Date(),
        status: "répondu",
      },
    });

    // les messages client de la conversation passent à "répondu"
    await this.prisma.message.updateMany({
      where: { ...where, isAdmin: false },
      data: { status: "répondu" },
    });

    return {
      id: created.id,
      isAdmin: true,
      text,
      createdAt: created.createdAt.toISOString(),
    };
  }

  private keyToWhere(key: string) {
    if (key.startsWith("u:")) {
      const userId = Number(key.slice(2));
      if (!Number.isFinite(userId)) throw new BadRequestException("Clé invalide");
      return { userId };
    }
    if (key.startsWith("e:")) {
      return { userId: null, email: key.slice(2) };
    }
    throw new BadRequestException("Clé de conversation invalide");
  }
}
