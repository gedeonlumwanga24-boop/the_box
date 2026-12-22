import { apiRequest, apiOrigin } from "../shared/api";
import { authStore } from "../client/auth-store";

const adminRequest = <T>(path: string, init: RequestInit = {}) =>
  apiRequest<T>(path, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${authStore.getToken() ?? ""}`,
    },
  });

export const resolveMedia = (src?: string | null): string => {
  if (!src) return "";
  if (src.startsWith("http://") || src.startsWith("https://")) return src;
  if (src.startsWith("/")) return `${apiOrigin}${src}`;
  if (src.startsWith("uploads/")) return `${apiOrigin}/${src}`;
  return src;
};

export type AdminProduct = {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  stock: number;
  image?: string | null;
  categoryId: number;
  category?: { id: number; name: string; slug: string } | null;
  createdAt?: string;
};

export type AdminCategory = {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  parentName: string | null;
  displayOrder: number;
  image: string | null;
  productsCount: number;
};

export type AdminOrder = {
  id: number;
  client: string;
  clientEmail: string | null;
  userId: number | null;
  date: string;
  statut: string;
  paymentStatus: string;
  paymentMethod?: string | null;
  paymentPhone?: string | null;
  paymentReference?: string | null;
  paymentProof?: string | null;
  mobileMoneyProvider?: string | null;
  mobileMoneyNumber?: string | null;
  pawapayDepositId?: string | null;
  trackingToken?: string | null;
  adresse?: string | null;
  total: number;
  items: {
    productId: number;
    name: string;
    image: string | null;
    quantity: number;
    unitPrice: number;
  }[];
};

export type AdminClient = {
  id: number;
  name: string;
  email: string;
  telephone: string | null;
  ville: string | null;
  deletedAt: string | null;
  createdAt: string;
};

export type AdminConversation = {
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

export type AdminThreadMessage = {
  id: number;
  isAdmin: boolean;
  text: string;
  createdAt: string;
};

export type AdminThread = {
  conversation: Omit<AdminConversation, "messagesCount" | "unreadCount">;
  messages: AdminThreadMessage[];
};

export type AdminErrorEntry = {
  id: number;
  message: string;
  stackTrace: string | null;
  url: string | null;
  method: string | null;
  ipAddress: string | null;
  status: string | null;
  createdAt: string;
};

export type AdminErrorsData = {
  stats: {
    total: number;
    today: number;
    week: number;
    topUrls: { url: string | null; count: number }[];
  };
  errors: AdminErrorEntry[];
};

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  avatar: string | null;
  createdAt: string;
  lastActivityAt: string | null;
};

export type AuditLogEntry = {
  id: number;
  adminId: number | null;
  adminName: string;
  adminEmail: string;
  action: string;
  method: string | null;
  path: string | null;
  details: string | null;
  ipAddress: string | null;
  statusCode: number | null;
  createdAt: string;
};

export type AuditData = {
  logs: AuditLogEntry[];
  perAdmin: {
    adminId: number | null;
    adminName: string;
    adminEmail: string;
    actions: number;
    lastAt: string;
  }[];
};

export type DashboardData = {
  kpis: {
    chiffreAffaires: number;
    totalCommandes: number;
    totalProduits: number;
    totalClients: number;
  };
  market: {
    panierMoyen: number;
    topCategorie: string | null;
    tauxConversion: number;
  };
  charts: {
    sales: { labels: string[]; data: number[] };
    traffic: { labels: string[]; visitors: number[]; pageViews: number[] };
    orders: { labels: string[]; data: number[] };
  };
  recentOrders: {
    id: number;
    client: string;
    date: string;
    statut: string;
    total: number;
    itemsCount: number;
  }[];
};

export const adminApi = {
  upload: async (file: File, folder?: string): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const res = await adminRequest<{
      url: string;
      path: string;
      publicId: string | null;
      resourceType: string | null;
    }>(`/admin/upload${folder ? `?folder=${folder}` : ""}`, {
      method: "POST",
      body: form,
    });
    return res.url || res.path;
  },

  deleteMedia: async (url: string): Promise<{ deleted: boolean }> => {
    return adminRequest<{ deleted: boolean }>("/admin/media", {
      method: "DELETE",
      body: JSON.stringify({ url }),
    });
  },

  dashboard: () => adminRequest<DashboardData>("/admin/dashboard"),

  products: {
    list: () => adminRequest<AdminProduct[]>("/admin/products"),
    create: (body: Record<string, unknown>) =>
      adminRequest<AdminProduct>("/admin/products", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    update: (id: number, body: Record<string, unknown>) =>
      adminRequest<AdminProduct>(`/admin/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      adminRequest(`/admin/products/${id}`, { method: "DELETE" }),
  },

  categories: {
    list: () => adminRequest<AdminCategory[]>("/admin/categories"),
    create: (body: Record<string, unknown>) =>
      adminRequest<AdminCategory>("/admin/categories", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    update: (id: number, body: Record<string, unknown>) =>
      adminRequest<AdminCategory>(`/admin/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      adminRequest(`/admin/categories/${id}`, { method: "DELETE" }),
  },

  orders: {
    list: () => adminRequest<AdminOrder[]>("/admin/orders"),
    get: (id: number) => adminRequest<AdminOrder>(`/admin/orders/${id}`),
    validatePayment: (id: number) =>
      adminRequest(`/admin/orders/${id}/validate-payment`, { method: "POST" }),
    refusePayment: (id: number) =>
      adminRequest(`/admin/orders/${id}/refuse-payment`, { method: "POST" }),
    syncPawaPay: (id: number) =>
      adminRequest<{ synced: boolean; remoteStatus: string; paymentStatus: string }>(
        `/admin/orders/${id}/sync-pawapay`,
        { method: "POST" },
      ),
    updateStatus: (id: number, statut: string) =>
      adminRequest(`/admin/orders/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ statut }),
      }),
  },

  clients: {
    list: () => adminRequest<AdminClient[]>("/admin/clients"),
    remove: (id: number) =>
      adminRequest(`/admin/clients/${id}`, { method: "DELETE" }),
  },

  config: {
    get: () => adminRequest<Record<string, string>>("/admin/config"),
    update: (values: Record<string, string | null>) =>
      adminRequest<Record<string, string>>("/admin/config", {
        method: "PUT",
        body: JSON.stringify(values),
      }),
  },

  messages: {
    list: () => adminRequest<AdminConversation[]>("/admin/messages"),
    get: (key: string) =>
      adminRequest<AdminThread>(`/admin/messages/${encodeURIComponent(key)}`),
    reply: (key: string, reply: string) =>
      adminRequest<AdminThreadMessage>(
        `/admin/messages/${encodeURIComponent(key)}/reply`,
        {
          method: "POST",
          body: JSON.stringify({ reply }),
        },
      ),
  },

  errors: {
    list: () => adminRequest<AdminErrorsData>("/admin/errors"),
    remove: (id: number) =>
      adminRequest(`/admin/errors/${id}`, { method: "DELETE" }),
    clear: () => adminRequest<{ deleted: number }>("/admin/errors", { method: "DELETE" }),
  },

  admins: {
    list: () => adminRequest<AdminUser[]>("/admin/admins"),
    create: (body: { name: string; email: string; password: string }) =>
      adminRequest<AdminUser>("/admin/admins", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    update: (id: number, body: { name?: string; role?: string }) =>
      adminRequest<AdminUser>(`/admin/admins/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      adminRequest(`/admin/admins/${id}`, { method: "DELETE" }),
  },

  audit: {
    list: () => adminRequest<AuditData>("/admin/audit-logs"),
  },
};
