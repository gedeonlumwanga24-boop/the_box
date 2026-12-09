import { useCallback, useEffect, useRef, useState } from "react";
import {
  adminApi,
  type AdminConversation,
  type AdminThread,
} from "../admin-api";

type AdminMessagesPageProps = {
  onChanged: () => void;
};

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const formatTime = (value: string) =>
  new Date(value).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });

const statusBadge = (status: string, unread: number) => {
  if (unread > 0 || status === "pending") {
    return <span className="badge badge-error">{unread > 0 ? `${unread} nouveau(x)` : "Nouveau"}</span>;
  }
  if (status === "lu") return <span className="badge badge-pending">Lu</span>;
  if (status === "répondu") return <span className="badge badge-success">Répondu</span>;
  return <span className="badge badge-muted">{status}</span>;
};

export function AdminMessagesPage({ onChanged }: AdminMessagesPageProps) {
  const [conversations, setConversations] = useState<AdminConversation[]>([]);
  const [thread, setThread] = useState<AdminThread | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await adminApi.messages.list());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
    const interval = setInterval(() => void loadConversations(), 15000);
    return () => clearInterval(interval);
  }, [loadConversations]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread?.messages.length]);

  const openThread = async (key: string) => {
    try {
      const data = await adminApi.messages.get(key);
      setThread(data);
      setReply("");
      await loadConversations();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  const handleReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!thread || !reply.trim()) return;
    setSending(true);
    try {
      const sent = await adminApi.messages.reply(thread.conversation.key, reply.trim());
      setThread((t) =>
        t
          ? {
              ...t,
              messages: [
                ...t.messages,
                {
                  id: sent.id,
                  isAdmin: true,
                  text: sent.text,
                  createdAt: sent.createdAt,
                },
              ],
            }
          : t,
      );
      setReply("");
      await loadConversations();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'envoi");
    } finally {
      setSending(false);
    }
  };

  // ─── Vue conversation ouverte ───
  if (thread) {
    const conv = thread.conversation;
    return (
      <div className="admin-card" style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 220px)", minHeight: 480 }}>
        <div className="admin-card-header">
          <div>
            <h3 className="admin-card-title">
              {conv.name ?? conv.email ?? "Conversation client"}
            </h3>
            <span style={{ fontSize: "0.78rem", color: "#6b7280" }}>
              {conv.email ?? ""}
              {conv.subject ? ` — ${conv.subject}` : ""}
            </span>
          </div>
          <button
            type="button"
            className="btn-primary-sm"
            style={{ background: "#6b7280", border: "none", cursor: "pointer" }}
            onClick={() => setThread(null)}
          >
            <i className="fa-solid fa-arrow-left" style={{ marginRight: 6 }} />
            Retour
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "1.25rem", background: "#f8fafc" }}>
          {error && <div className="admin-alert admin-alert-error">{error}</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {thread.messages.map((m) => (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  justifyContent: m.isAdmin ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    maxWidth: "70%",
                    padding: "0.7rem 1rem",
                    borderRadius: 14,
                    borderBottomRightRadius: m.isAdmin ? 4 : 14,
                    borderBottomLeftRadius: m.isAdmin ? 14 : 4,
                    background: m.isAdmin ? "#1e3a8a" : "#ffffff",
                    color: m.isAdmin ? "#fff" : "#1f2937",
                    border: m.isAdmin ? "none" : "1px solid #e5e7eb",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  }}
                >
                  <p style={{ margin: 0, fontSize: "0.9rem", whiteSpace: "pre-wrap" }}>
                    {m.text}
                  </p>
                  <span
                    style={{
                      display: "block",
                      fontSize: "0.68rem",
                      marginTop: 4,
                      opacity: 0.65,
                      textAlign: "right",
                    }}
                  >
                    {formatTime(m.createdAt)}
                  </span>
                </div>
              </div>
            ))}
            <div ref={threadEndRef} />
          </div>
        </div>

        <form
          onSubmit={handleReply}
          style={{
            display: "flex",
            gap: "0.75rem",
            padding: "1rem 1.25rem",
            borderTop: "1px solid var(--admin-border)",
            background: "#fff",
          }}
        >
          <input
            className="admin-input"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Écrire une réponse..."
            required
          />
          <button
            type="submit"
            className="btn-primary-sm"
            disabled={sending || !reply.trim()}
            style={{ padding: "0.6rem 1.4rem", whiteSpace: "nowrap" }}
          >
            <i className="fa-solid fa-paper-plane" style={{ marginRight: 6 }} />
            {sending ? "Envoi..." : "Envoyer"}
          </button>
        </form>
      </div>
    );
  }

  // ─── Vue liste des conversations ───
  return (
    <div className="admin-card">
      <div className="admin-card-header">
        <h3 className="admin-card-title">
          <i className="fa-solid fa-comments" style={{ marginRight: 8, color: "#1e3a8a" }} />
          Conversations clients
        </h3>
        <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>
          Actualisation automatique toutes les 15s
        </span>
      </div>

      {loading ? (
        <p style={{ padding: "2rem", color: "#6b7280" }}>Chargement...</p>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Dernier message</th>
                <th>Messages</th>
                <th>Statut</th>
                <th>Dernière activité</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {conversations.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>
                    Aucune conversation pour le moment.
                  </td>
                </tr>
              ) : (
                conversations.map((conv) => (
                  <tr key={conv.key} style={{ cursor: "pointer" }} onClick={() => void openThread(conv.key)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{conv.name ?? "Client"}</div>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>{conv.email ?? "—"}</div>
                    </td>
                    <td style={{ maxWidth: 320 }}>
                      <span style={{ fontSize: "0.85rem", color: "#374151" }}>
                        {conv.lastMessage ?? "—"}
                      </span>
                    </td>
                    <td>{conv.messagesCount}</td>
                    <td>{statusBadge(conv.status, conv.unreadCount)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(conv.lastAt)}</td>
                    <td>
                      <button type="button" className="btn-icon text-blue" title="Ouvrir">
                        <i className="fa-solid fa-comment-dots" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
