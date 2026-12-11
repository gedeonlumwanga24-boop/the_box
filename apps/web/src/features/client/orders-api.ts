import { apiRequest } from "../shared/api";
import { authStore } from "./auth-store";

export type OrderItem = {
  productId: number;
  name: string;
  image: string | null;
  quantity: number;
  unitPrice: number;
};

export type Order = {
  id: number;
  reference: string;
  total: number;
  statut: string;
  adresse: string | null;
  paymentMethod: string | null;
  paymentStatus: string;
  depositId: string | null;
  provider: string | null;
  phone: string | null;
  paymentReference: string | null;
  createdAt: string;
  items: OrderItem[];
  trackingToken?: string | null;
};

export type TrackedOrder = {
  reference: string;
  total: number;
  statut: string;
  createdAt: string;
  customerName: string;
  deliveryAddress: string;
  items: Pick<OrderItem, "productId" | "name" | "quantity" | "unitPrice">[];
};

export type DeliveryInfo = {
  name?: string;
  telephone: string;
  ville: string;
  adresse: string;
};

const headers = () => ({
  Authorization: `Bearer ${authStore.getToken() ?? ""}`,
  "Content-Type": "application/json",
});

export const ordersApi = {
  create: (body: {
    items: { productId: number | string; quantity: number }[];
    delivery: DeliveryInfo;
    paymentMethod: "site" | "whatsapp";
  }) =>
    apiRequest<Order>("/orders", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        items: body.items,
        ...body.delivery,
        paymentMethod: body.paymentMethod,
      }),
    }),

  list: () =>
    apiRequest<Order[]>("/orders", { headers: headers() }),

  get: (id: number) =>
    apiRequest<Order>(`/orders/${id}`, { headers: headers() }),

  track: (token: string) =>
    apiRequest<TrackedOrder>(`/orders/tracking/${encodeURIComponent(token)}`),

  initiatePayment: (orderId: number, provider: string, phone: string) =>
    apiRequest<{ depositId: string; orderId: number; message: string }>(
      `/orders/${orderId}/pay`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ provider, phone }),
      },
    ),

  paymentStatus: (orderId: number) =>
    apiRequest<{ status: string; paid: boolean; message?: string }>(
      `/orders/${orderId}/pay/status`,
      { headers: headers() },
    ),
};
