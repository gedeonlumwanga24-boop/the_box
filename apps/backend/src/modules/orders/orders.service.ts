import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { PawaPayService } from "./pawapay.service";

const PROVIDER_METHODS: Record<string, string> = {
  VODACOM_MPESA_COD: "mpesa",
  AIRTEL_COD: "airtel_money",
  ORANGE_COD: "orange_money",
};

const PAID_STATUSES = new Set(["COMPLETED", "SUCCESS", "PAID", "ACCEPTED"]);
const FAILED_STATUSES = new Set(["FAILED", "REJECTED", "CANCELLED", "EXPIRED"]);

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pawapay: PawaPayService,
  ) {}

  /** Création de commande : totaux recalculés côté serveur, stock vérifié. */
  async create(
    user: { id: number; name: string; email: string },
    body: {
      items?: { productId?: number | string; quantity?: number }[];
      name?: string;
      telephone?: string;
      ville?: string;
      adresse?: string;
      paymentMethod?: string;
    },
  ) {
    const items = (body.items ?? []).filter(
      (i) => i.productId && (i.quantity ?? 0) > 0,
    );
    if (items.length === 0) {
      throw new BadRequestException("Le panier est vide");
    }

    const name = body.name?.trim() || user.name;
    const telephone = body.telephone?.trim() ?? "";
    const ville = body.ville?.trim() ?? "";
    const adresse = body.adresse?.trim() ?? "";
    if (!telephone || !ville || !adresse) {
      throw new BadRequestException(
        "Téléphone, ville et adresse de livraison sont requis",
      );
    }

    // Vérification produits + stock + calcul serveur
    let total = 0;
    const lines: {
      productId: number;
      quantity: number;
      unitPrice: number;
      name: string;
    }[] = [];

    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Math.floor(Number(item.quantity));
      const product = await this.prisma.product.findUnique({
        where: { id: productId },
      });
      if (!product) {
        throw new BadRequestException(`Produit #${productId} introuvable`);
      }
      if (product.stock < quantity) {
        throw new BadRequestException(
          `Stock insuffisant pour « ${product.name} » (reste ${product.stock})`,
        );
      }
      total += product.price * quantity;
      lines.push({
        productId,
        quantity,
        unitPrice: product.price,
        name: product.name,
      });
    }

    const paymentMethod =
      body.paymentMethod === "whatsapp" ? "whatsapp" : "site";

    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          userId: user.id,
          total,
          statut: "en_attente",
          adresse: `${adresse}, ${ville} - Tél: ${telephone}`,
          paymentMethod,
          paymentStatus: "non_paye",
          trackingToken: paymentMethod === "whatsapp" ? randomUUID() : null,
          items: {
            create: lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
            })),
          },
        },
        include: {
          items: {
            include: { product: { select: { name: true, image: true } } },
          },
        },
      });

      // Décrémenter le stock
      for (const l of lines) {
        await tx.product.update({
          where: { id: l.productId },
          data: { stock: { decrement: l.quantity } },
        });
      }

      // Mettre à jour le profil client
      await tx.client.upsert({
        where: { userId: user.id },
        update: {
          telephone: telephone || undefined,
          ville: ville || undefined,
          adresse: adresse || undefined,
        },
        create: {
          userId: user.id,
          telephone,
          ville,
          adresse,
        },
      });

      if (name && name !== user.name) {
        await tx.user.update({ where: { id: user.id }, data: { name } });
      }

      return created;
    });

    return this.serialize(order, paymentMethod === "whatsapp");
  }

  async findByTrackingToken(token: string) {
    const order = await this.prisma.order.findUnique({
      where: { trackingToken: token },
      include: {
        user: { select: { name: true } },
        items: { include: { product: { select: { name: true } } } },
      },
    });
    if (!order) throw new NotFoundException("Suivi de commande introuvable");

    return {
      reference: `TB-${String(order.id).padStart(5, "0")}`,
      total: order.total,
      statut: order.statut,
      createdAt: order.createdAt,
      customerName: order.user?.name ?? "",
      deliveryAddress: order.adresse?.split(" - Tél:")[0] ?? "",
      items: order.items.map((item) => ({
        productId: item.productId,
        name: item.product?.name ?? `Produit #${item.productId}`,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    };
  }

  async listForUser(userId: number) {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        items: { include: { product: { select: { name: true, image: true } } } },
      },
    });
    return orders.map((o) => this.serialize(o));
  }

  async findForUser(userId: number, id: number) {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      include: {
        items: { include: { product: { select: { name: true, image: true } } } },
      },
    });
    if (!order) throw new NotFoundException("Commande introuvable");
    return this.serialize(order);
  }

  /** Initie le paiement PawaPay (agrégateur Mobile Money). */
  async initiatePayment(
    userId: number,
    orderId: number,
    input: { provider?: string; phone?: string },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
    });
    if (!order) throw new NotFoundException("Commande introuvable");
    if (order.paymentStatus === "payee") {
      throw new BadRequestException("Cette commande est déjà payée");
    }
    if (order.pawapayDepositId && order.paymentStatus === "en_verification") {
      return {
        depositId: order.pawapayDepositId,
        message: "Un paiement est déjà en cours pour cette commande.",
      };
    }

    const provider = input.provider ?? "";
    if (!PROVIDER_METHODS[provider]) {
      throw new BadRequestException("Opérateur Mobile Money invalide");
    }

    // Normaliser le numéro : 243 + 9 chiffres (on retire le 0 initial)
    let phone = (input.phone ?? "").replace(/\D/g, "");
    if (phone.startsWith("0")) phone = phone.slice(1);
    if (phone.length === 9) phone = `243${phone}`;
    if (!phone.startsWith("243") || phone.length < 12) {
      throw new BadRequestException(
        "Numéro invalide — format attendu : 81 234 5678 (RDC)",
      );
    }

    const result = await this.pawapay.initiateDeposit({
      orderId: order.id,
      total: order.total,
      phone,
      provider,
    });

    if (!result.success || !result.depositId) {
      throw new BadRequestException(result.message);
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        pawapayDepositId: result.depositId,
        mobileMoneyProvider: provider,
        mobileMoneyNumber: phone,
        paymentMethod: PROVIDER_METHODS[provider],
        paymentStatus: "en_verification",
        paymentReference: result.depositId,
      },
    });

    return {
      depositId: result.depositId,
      orderId: order.id,
      message: result.message,
    };
  }

  /** Statut du paiement : interroge PawaPay puis met à jour la commande. */
  async paymentStatus(userId: number, orderId: number) {
    const raw = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
    });
    if (!raw) throw new NotFoundException("Commande introuvable");

    if (raw.paymentStatus === "payee") {
      return { status: "payee", paid: true };
    }
    if (raw.paymentStatus === "refusee") {
      return { status: "refusee", paid: false };
    }

    if (!raw.pawapayDepositId) {
      return { status: raw.paymentStatus, paid: false };
    }

    const remote = await this.pawapay.getDepositStatus(raw.pawapayDepositId);
    const status = remote.status.toUpperCase();

    if (PAID_STATUSES.has(status)) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { paymentStatus: "payee", statut: "payee", paymentReference: raw.pawapayDepositId },
      });
      return { status: "payee", paid: true };
    }
    if (FAILED_STATUSES.has(status)) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { paymentStatus: "refusee" },
      });
      return { status: "refusee", paid: false, message: remote.message };
    }

    return { status: "en_cours", paid: false };
  }

  /** Webhook PawaPay — callback serveur-à-serveur. */
  async handleWebhook(body: Record<string, unknown>) {
    const depositId = String(
      (body.depositId as string) ??
        ((body.data as Record<string, unknown>)?.depositId as string) ??
        "",
    );
    if (!depositId) return { received: true };

    const order = await this.prisma.order.findFirst({
      where: { pawapayDepositId: depositId },
    });
    if (!order) return { received: true }; // dépôt inconnu : 200 quand même

    const status = String(
      body.status ?? (body.data as Record<string, unknown>)?.status ?? "",
    ).toUpperCase();

    if (PAID_STATUSES.has(status) && order.paymentStatus !== "payee") {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: "payee", statut: "payee", paymentReference: depositId },
      });
    } else if (FAILED_STATUSES.has(status) && order.paymentStatus === "en_verification") {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: "refusee" },
      });
    }

    return { received: true };
  }

  private serialize(order: {
    id: number;
    total: number;
    statut: string;
    adresse: string | null;
    paymentMethod: string | null;
    paymentStatus: string;
    pawapayDepositId: string | null;
    trackingToken?: string | null;
    mobileMoneyProvider: string | null;
    mobileMoneyNumber: string | null;
    paymentReference: string | null;
    createdAt: Date;
    items?: {
      productId: number;
      quantity: number;
      unitPrice: number;
      product?: { name: string; image: string | null } | null;
    }[];
  }, includeTrackingToken = false) {
    return {
      id: order.id,
      reference: `TB-${String(order.id).padStart(5, "0")}`,
      total: order.total,
      statut: order.statut,
      adresse: order.adresse,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      depositId: order.pawapayDepositId,
      provider: order.mobileMoneyProvider,
      phone: order.mobileMoneyNumber,
      paymentReference: order.paymentReference,
      ...(includeTrackingToken ? { trackingToken: order.trackingToken } : {}),
      createdAt: order.createdAt,
      items: (order.items ?? []).map((i) => ({
        productId: i.productId,
        name: i.product?.name ?? `Produit #${i.productId}`,
        image: i.product?.image ?? null,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
    };
  }
}
