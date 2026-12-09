import { apiRequest } from "../shared/api";
import { authStore } from "./auth-store";

export type ChatMessage = {
  id: number;
  isAdmin: boolean;
  text: string;
  createdAt: string;
  read: boolean;
};

const headers = () => ({
  Authorization: `Bearer ${authStore.getToken() ?? ""}`,
});

export const messagesApi = {
  list: () =>
    apiRequest<ChatMessage[]>("/messages", { headers: headers() }),

  unreadCount: () =>
    apiRequest<{ count: number }>("/messages/unread-count", {
      headers: headers(),
    }),

  send: (text: string) =>
    apiRequest<ChatMessage>("/messages", {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),

  markRead: (id: number) =>
    apiRequest(`/messages/${id}/read`, {
      method: "POST",
      headers: headers(),
    }),
};
