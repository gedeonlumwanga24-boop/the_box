import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";

export type PawaPayResult = {
  success: boolean;
  depositId?: string;
  status?: string;
  message: string;
};

@Injectable()
export class PawaPayService {
  private readonly logger = new Logger(PawaPayService.name);

  constructor(private readonly config: ConfigService) {}

  private get baseUrl() {
    return (this.config.get<string>("PAWAPAY_BASE_URL") ?? "https://api.sandbox.pawapay.io").replace(/\/$/, "");
  }

  private get token() {
    return this.config.get<string>("PAWAPAY_API_TOKEN") ?? "";
  }

  private get currency() {
    return this.config.get<string>("PAWAPAY_CURRENCY") ?? "CDF";
  }

  private get feePercentage() {
    return Number(this.config.get<string>("PAWAPAY_FEE_PERCENTAGE") ?? "2");
  }

  private get callbackUrl() {
    return this.config.get<string>("PAWAPAY_CALLBACK_URL") ?? "";
  }

  get configured() {
    return Boolean(this.token);
  }

  private headers() {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }

  /** Montant envoyé à PawaPay : total commande + frais (CDF entier). */
  amountWithFees(total: number): string {
    return String(Math.round(total * (1 + this.feePercentage / 100)));
  }

  /**
   * POST /v2/deposits — payload PawaPay v2
   * payer.type = MMO, accountDetails.phoneNumber + provider
   */
  async initiateDeposit(input: {
    orderId: number;
    total: number;
    phone: string; // format international sans +, ex 243812345678
    provider: string; // ex VODACOM_MPESA_COD
  }): Promise<PawaPayResult> {
    if (!this.configured) {
      return { success: false, message: "PawaPay n'est pas configuré (token manquant)." };
    }

    const depositId = randomUUID();
    const payload: Record<string, unknown> = {
      depositId,
      payer: {
        type: "MMO",
        accountDetails: {
          phoneNumber: input.phone,
          provider: input.provider,
        },
      },
      amount: {
        currency: this.currency,
        value: this.amountWithFees(input.total),
      },
      customerTimestamp: new Date().toISOString(),
      statementDescription: `The Box #${String(input.orderId).padStart(5, "0")}`,
    };

    if (this.callbackUrl && !this.callbackUrl.includes("VOTRE_URL")) {
      payload.callbackUrl = this.callbackUrl;
    }

    try {
      const res = await fetch(`${this.baseUrl}/v2/deposits`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

      this.logger.log(`PawaPay deposit → HTTP ${res.status}`, {
        orderId: input.orderId,
        depositId,
      });

      if (!res.ok) {
        const reason = (data.failureReason ?? data.rejectionReason) as
          | { failureMessage?: string; rejectionMessage?: string }
          | undefined;
        return {
          success: false,
          message:
            reason?.failureMessage ??
            reason?.rejectionMessage ??
            `Erreur PawaPay (HTTP ${res.status})`,
        };
      }

      // v2 : ACCEPTED / REJECTED / FAILED dans la réponse directe
      const status = String(data.status ?? "").toUpperCase();
      if (status === "REJECTED" || status === "FAILED") {
        const reason = (data.failureReason ?? data.rejectionReason) as
          | { failureMessage?: string; rejectionMessage?: string }
          | undefined;
        return {
          success: false,
          message:
            reason?.failureMessage ??
            reason?.rejectionMessage ??
            "Le dépôt a été refusé par l'opérateur.",
        };
      }

      return {
        success: true,
        depositId,
        status: status || "ACCEPTED",
        message: "Paiement initié. Confirmez sur votre téléphone.",
      };
    } catch (err) {
      this.logger.error("PawaPay deposit failed", err);
      return { success: false, message: "Erreur de communication avec PawaPay." };
    }
  }

  /** GET /v2/deposits/{depositId} — statut temps réel */
  async getDepositStatus(depositId: string): Promise<{
    status: string;
    message?: string;
  }> {
    if (!this.configured) return { status: "UNKNOWN" };

    try {
      const res = await fetch(`${this.baseUrl}/v2/deposits/${depositId}`, {
        headers: this.headers(),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) return { status: "UNKNOWN" };
      return {
        status: String(data.status ?? "UNKNOWN").toUpperCase(),
        message: data.failureReason
          ? String((data.failureReason as { failureMessage?: string }).failureMessage ?? "")
          : undefined,
      };
    } catch {
      return { status: "UNKNOWN" };
    }
  }
}
