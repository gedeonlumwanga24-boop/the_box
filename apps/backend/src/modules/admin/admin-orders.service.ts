import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PawaPayService } from "../orders/pawapay.service";

const ALLOWED_STATUTS = new Set([
  "en_attente",
  "payee",
  "expediee",
  "terminee",
  "livree",
  "annulee",
]);

@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pawapay: PawaPayService,
  ) {}

  async findAll() {
    const orders = await this.prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: { include: { product: { select: { name: true, image: true } } } },
      },
    });

    return orders.map((o) => ({
      id: o.id,
      client: o.user?.name ?? "Utilisateur inconnu",
      clientEmail: o.user?.email ?? null,
      userId: o.userId,
      date: o.createdAt,
      statut: o.statut,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      mobileMoneyProvider: o.mobileMoneyProvider,
      mobileMoneyNumber: o.mobileMoneyNumber,
      pawapayDepositId: o.pawapayDepositId,
      trackingToken: o.trackingToken,
      adresse: o.adresse,
      total: o.total,
      items: o.items.map((item) => ({
        productId: item.productId,
        name: item.product?.name ?? "Produit",
        image: item.product?.image ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    }));
  }

  async findOne(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, image: true, price: true } },
          },
        },
      },
    });

    if (!order) throw new NotFoundException("Commande introuvable");

    return {
      id: order.id,
      client: order.user?.name ?? "Utilisateur inconnu",
      clientEmail: order.user?.email ?? null,
      userId: order.userId,
      date: order.createdAt,
      statut: order.statut,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      mobileMoneyProvider: order.mobileMoneyProvider,
      mobileMoneyNumber: order.mobileMoneyNumber,
      pawapayDepositId: order.pawapayDepositId,
      trackingToken: order.trackingToken,
      paymentPhone: order.paymentPhone,
      paymentReference: order.paymentReference,
      paymentProof: order.paymentProof,
      adresse: order.adresse,
      total: order.total,
      items: order.items.map((item) => ({
        productId: item.productId,
        name: item.product?.name ?? "Produit",
        image: item.product?.image ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    };
  }

  /** Validation manuelle du paiement (WhatsApp, espèces, etc.) */
  async validatePayment(id: number) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException("Commande introuvable");
    if (order.paymentStatus === "payee") {
      throw new BadRequestException("Cette commande est déjà payée");
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: { paymentStatus: "payee", statut: "payee" },
    });

    await this.notify(order.userId, "payment_validated", {
      title: "Paiement confirmé",
      message: `Votre paiement pour la commande #${this.ref(id)} a été confirmé. Notre équipe prépare votre commande.`,
    });

    return updated;
  }

  async refusePayment(id: number) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException("Commande introuvable");

    const updated = await this.prisma.order.update({
      where: { id },
      data: { paymentStatus: "refusee" },
    });

    await this.notify(order.userId, "payment_refused", {
      title: "Paiement refusé",
      message: `Le paiement de votre commande #${this.ref(id)} n'a pas été confirmé. Contactez-nous pour plus d'informations.`,
    });

    return updated;
  }

  async updateStatus(id: number, statut: string) {
    if (!ALLOWED_STATUTS.has(statut)) {
      throw new BadRequestException("Statut invalide");
    }
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException("Commande introuvable");
    if (order.statut === statut) return order;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Annulation → remise en stock des articles
      if (statut === "annulee" && order.statut !== "annulee") {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }
      return tx.order.update({ where: { id }, data: { statut } });
    });

    const notifMap: Record<string, { title: string; message: string }> = {
      expediee: {
        title: "Commande expédiée",
        message: `Votre commande #${this.ref(id)} a été expédiée. Bonne réception !`,
      },
      livree: {
        title: "Commande livrée",
        message: `Votre commande #${this.ref(id)} a été livrée. Merci pour votre confiance !`,
      },
      annulee: {
        title: "Commande annulée",
        message: `Votre commande #${this.ref(id)} a été annulée. Contactez-nous pour toute question.`,
      },
    };
    const notif = notifMap[statut];
    if (notif) await this.notify(order.userId, "order_status", notif);

    return updated;
  }

  private ref(id: number) {
    return `TB-${String(id).padStart(5, "0")}`;
  }

  private async notify(
    userId: number | null,
    type: string,
    data: { title: string; message: string },
  ) {
    if (!userId) return;
    try {
      await this.prisma.notification.create({
        data: {
          type,
          notifiableType: "user",
          notifiableId: userId,
          data,
        },
      });
    } catch {
      // notification non bloquante
    }
  }

  /** Resynchronise le statut PawaPay pour une commande en vérification. */
  async syncPawaPay(id: number) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException("Commande introuvable");
    if (!order.pawapayDepositId) {
      throw new BadRequestException("Aucun dépôt PawaPay associé");
    }

    const remote = await this.pawapay.getDepositStatus(order.pawapayDepositId);
    const status = remote.status.toUpperCase();

    if (["COMPLETED", "SUCCESS", "PAID", "ACCEPTED"].includes(status)) {
      await this.prisma.order.update({
        where: { id },
        data: { paymentStatus: "payee", statut: "payee" },
      });
      return { synced: true, remoteStatus: status, paymentStatus: "payee" };
    }
    if (["FAILED", "REJECTED", "CANCELLED", "EXPIRED"].includes(status)) {
      await this.prisma.order.update({
        where: { id },
        data: { paymentStatus: "refusee" },
      });
      return { synced: true, remoteStatus: status, paymentStatus: "refusee" };
    }
    return { synced: true, remoteStatus: status, paymentStatus: order.paymentStatus };
  }
}
