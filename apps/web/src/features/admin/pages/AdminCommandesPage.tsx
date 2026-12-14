import { useEffect, useState } from "react";
import { adminApi, resolveMedia, type AdminOrder } from "../admin-api";

const fallbackImage =
  "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=100&q=80";

type AdminCommandesPageProps = {
  pendingOnly?: boolean;
  onChanged: () => void;
};

type Filter = "all" | "whatsapp" | "mobile" | "unpaid";

const formatCDF = (value: number) =>
  `${Math.round(value).toLocaleString("fr-FR")} CDF`;

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const paymentBadge = (status: string) => {
  switch (status) {
    case "payee":
      return { cls: "badge-success", label: "Paiement: Payé" };
    case "en_verification":
      return { cls: "badge-pending", label: "Paiement: En vérif" };
    case "refusee":
      return { cls: "badge-error", label: "Paiement: Refusé" };
    default:
      return { cls: "", label: "Paiement: Non payé", style: { background: "#f3f4f6" } };
  }
};

const deliveryBadge = (statut: string) => {
  switch (statut) {
    case "payee":
      return { cls: "", label: "Livraison: Préparation", style: { background: "#e0e7ff", color: "#3730a3" } };
    case "expediee":
      return { cls: "", label: "Livraison: Expédiée", style: { background: "#cffafe", color: "#164e63" } };
    case "terminee":
    case "livree":
      return { cls: "badge-success", label: "Livraison: Livrée" };
    case "annulee":
      return { cls: "badge-error", label: "Livraison: Annulée" };
    default:
      return { cls: "badge-muted", label: "Livraison: En attente", style: { background: "#f3f4f6", color: "#6b7280" } };
  }
};

const methodBadge = (order: AdminOrder) => {
  if (order.paymentMethod === "whatsapp") {
    return { cls: "badge-success", label: "WhatsApp", icon: "fa-brands fa-whatsapp" };
  }
  if (order.pawapayDepositId || order.mobileMoneyProvider) {
    const name =
      order.mobileMoneyProvider === "VODACOM_MPESA_COD"
        ? "M-Pesa"
        : order.mobileMoneyProvider === "AIRTEL_COD"
          ? "Airtel"
          : order.mobileMoneyProvider === "ORANGE_COD"
            ? "Orange"
            : "Mobile Money";
    return { cls: "badge-info", label: name, icon: "fa-solid fa-mobile-screen" };
  }
  if (order.paymentMethod === "site") {
    return { cls: "badge-info", label: "Site", icon: "fa-solid fa-globe" };
  }
  return { cls: "badge-muted", label: "—", icon: "fa-solid fa-question" };
};

const STATUT_OPTIONS = [
  { value: "en_attente", label: "En attente" },
  { value: "payee", label: "Payée — Préparation" },
  { value: "expediee", label: "Expédiée" },
  { value: "terminee", label: "Terminée" },
  { value: "livree", label: "Livrée" },
  { value: "annulee", label: "Annulée" },
];

export function AdminCommandesPage({ pendingOnly, onChanged }: AdminCommandesPageProps) {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminApi.orders.list();
      setOrders(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const refreshDetail = async (id: number) => {
    try {
      setSelected(await adminApi.orders.get(id));
    } catch {
      // silencieux
    }
  };

  const openDetail = async (id: number) => {
    try {
      setSelected(await adminApi.orders.get(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    if (!selected) return;
    setActionLoading(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMsg);
      onChanged();
      await refreshDetail(selected.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'action");
    } finally {
      setActionLoading(false);
    }
  };

  const copyTrackingLink = async () => {
    if (!selected?.trackingToken) return;
    const url = `${window.location.origin}/suivi/${selected.trackingToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Lien de suivi copié dans le presse-papiers.");
    } catch {
      window.prompt("Lien de suivi :", url);
    }
  };

  const awaitingPayment = (o: AdminOrder) =>
    o.paymentStatus === "en_verification" ||
    (o.paymentMethod === "whatsapp" && o.paymentStatus === "non_paye");

  const stats = {
    total: orders.length,
    pendingPayments: orders.filter(awaitingPayment).length,
    paid: orders.filter((o) => o.paymentStatus === "payee").length,
    paidAmount: orders
      .filter((o) => o.paymentStatus === "payee")
      .reduce((sum, o) => sum + o.total, 0),
    inPrep: orders.filter((o) => o.statut === "payee").length,
    shipped: orders.filter((o) => o.statut === "expediee" || o.statut === "terminee").length,
    delivered: orders.filter((o) => o.statut === "livree").length,
  };

  const q = search.trim().toLowerCase();
  const visible = orders.filter((o) => {
    if (pendingOnly) {
      if (!awaitingPayment(o)) return false;
    } else {
      switch (filter) {
        case "whatsapp":
          if (o.paymentMethod !== "whatsapp") return false;
          break;
        case "mobile":
          if (!o.pawapayDepositId && !o.mobileMoneyProvider) return false;
          break;
        case "unpaid":
          if (o.paymentStatus === "payee") return false;
          break;
      }
    }
    if (!q) return true;
    return (
      String(o.id).includes(q) ||
      o.client.toLowerCase().includes(q) ||
      (o.clientEmail ?? "").toLowerCase().includes(q) ||
      (o.adresse ?? "").toLowerCase().includes(q)
    );
  });

  if (selected) {
    const pay = paymentBadge(selected.paymentStatus);
    const del = deliveryBadge(selected.statut);
    const meth = methodBadge(selected);
    const canValidate = selected.paymentStatus !== "payee" && selected.paymentStatus !== "refusee";

    return (
      <div className="admin-card">
        <div className="admin-card-header">
          <h3 className="admin-card-title">
            Commande #{String(selected.id).padStart(5, "0")}
          </h3>
          <button
            type="button"
            className="btn-primary-sm"
            style={{ border: "none", cursor: "pointer", font: "inherit", background: "#6b7280" }}
            onClick={() => setSelected(null)}
          >
            Retour
          </button>
        </div>
        <div style={{ padding: "1.5rem" }}>
          {error && <div className="admin-alert admin-alert-error">{error}</div>}
          {notice && <div className="admin-alert admin-alert-success">{notice}</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
            <div>
              <span style={{ fontSize: "0.75rem", color: "#6b7280", textTransform: "uppercase" }}>Client</span>
              <p style={{ margin: "0.25rem 0", fontWeight: 700 }}>{selected.client}</p>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "#6b7280" }}>{selected.clientEmail}</p>
            </div>
            <div>
              <span style={{ fontSize: "0.75rem", color: "#6b7280", textTransform: "uppercase" }}>Date</span>
              <p style={{ margin: "0.25rem 0", fontWeight: 700 }}>{formatDateTime(selected.date)}</p>
            </div>
            <div>
              <span style={{ fontSize: "0.75rem", color: "#6b7280", textTransform: "uppercase" }}>Total</span>
              <p style={{ margin: "0.25rem 0", fontWeight: 800, fontSize: "1.1rem" }}>{formatCDF(selected.total)}</p>
            </div>
            <div>
              <span style={{ fontSize: "0.75rem", color: "#6b7280", textTransform: "uppercase" }}>Adresse</span>
              <p style={{ margin: "0.25rem 0" }}>{selected.adresse ?? "—"}</p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
            <span className={`badge ${pay.cls}`} style={pay.style}>{pay.label}</span>
            <span className={`badge ${del.cls}`} style={del.style}>{del.label}</span>
            <span className={`badge ${meth.cls}`}>
              <i className={meth.icon} style={{ marginRight: 5 }} />
              {meth.label}
            </span>
            {selected.mobileMoneyNumber && (
              <span className="badge" style={{ background: "#f3f4f6" }}>
                {selected.mobileMoneyNumber}
              </span>
            )}
            {selected.pawapayDepositId && (
              <span className="badge" style={{ background: "#f3f4f6", fontFamily: "monospace", fontSize: "0.7rem" }}>
                {selected.pawapayDepositId.slice(0, 8)}…
              </span>
            )}
          </div>

          {/* Lien de suivi WhatsApp */}
          {selected.trackingToken && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: 10,
                padding: "0.75rem 1rem",
                marginBottom: "1.25rem",
                flexWrap: "wrap",
              }}
            >
              <i className="fa-solid fa-link" style={{ color: "#16a34a" }} />
              <div style={{ flex: 1, minWidth: 200 }}>
                <strong style={{ fontSize: "0.85rem" }}>Lien de suivi client</strong>
                <p style={{ margin: "0.15rem 0 0", fontSize: "0.75rem", color: "#166534", wordBreak: "break-all" }}>
                  {window.location.origin}/suivi/{selected.trackingToken}
                </p>
              </div>
              <button
                type="button"
                className="btn-primary-sm"
                style={{ background: "#16a34a" }}
                onClick={() => void copyTrackingLink()}
              >
                <i className="fa-solid fa-copy" style={{ marginRight: 6 }} />
                Copier
              </button>
            </div>
          )}

          {/* Actions */}
          <div
            style={{
              display: "flex",
              gap: "0.6rem",
              flexWrap: "wrap",
              alignItems: "center",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              padding: "1rem",
              marginBottom: "1.5rem",
            }}
          >
            <strong style={{ fontSize: "0.85rem", marginRight: "0.5rem" }}>
              Actions :
            </strong>

            {canValidate && (
              <>
                <button
                  type="button"
                  className="btn-primary-sm"
                  style={{ background: "#16a34a" }}
                  disabled={actionLoading}
                  onClick={() =>
                    void runAction(
                      () => adminApi.orders.validatePayment(selected.id),
                      "Paiement validé — commande passée en préparation.",
                    )
                  }
                >
                  <i className="fa-solid fa-check" style={{ marginRight: 6 }} />
                  Valider le paiement
                </button>
                <button
                  type="button"
                  className="btn-primary-sm"
                  style={{ background: "#dc2626" }}
                  disabled={actionLoading}
                  onClick={() =>
                    void runAction(
                      () => adminApi.orders.refusePayment(selected.id),
                      "Paiement refusé.",
                    )
                  }
                >
                  <i className="fa-solid fa-xmark" style={{ marginRight: 6 }} />
                  Refuser
                </button>
              </>
            )}

            {selected.paymentStatus === "en_verification" && selected.pawapayDepositId && (
              <button
                type="button"
                className="btn-primary-sm"
                style={{ background: "#1e3a8a" }}
                disabled={actionLoading}
                onClick={() =>
                  void runAction(
                    () => adminApi.orders.syncPawaPay(selected.id),
                    "Statut PawaPay synchronisé.",
                  )
                }
              >
                <i className="fa-solid fa-rotate" style={{ marginRight: 6 }} />
                Sync PawaPay
              </button>
            )}

            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.85rem" }}>
              Statut livraison :
              <select
                className="admin-input"
                style={{ width: "auto", padding: "0.4rem 0.6rem", fontSize: "0.85rem" }}
                value={selected.statut}
                disabled={actionLoading}
                onChange={(e) =>
                  void runAction(
                    () => adminApi.orders.updateStatus(selected.id, e.target.value),
                    "Statut de livraison mis à jour.",
                  )
                }
              >
                {STATUT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h4 style={{ margin: "0 0 0.75rem" }}>Articles</h4>
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Image</th>
                  <th>Produit</th>
                  <th>Quantité</th>
                  <th>Prix unit.</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {selected.items.map((item) => (
                  <tr key={item.productId}>
                    <td>
                      <img
                        src={resolveMedia(item.image) || fallbackImage}
                        alt={item.name}
                        style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6 }}
                        onError={(e) => {
                          e.currentTarget.src = fallbackImage;
                        }}
                      />
                    </td>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.quantity}</td>
                    <td>{formatCDF(item.unitPrice)}</td>
                    <td>{formatCDF(item.unitPrice * item.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-card">
      <div className="admin-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <h3 className="admin-card-title">
          {pendingOnly ? "Paiements en attente" : "Toutes les commandes"}
        </h3>
        {!pendingOnly && (
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            {(
              [
                ["all", "Toutes"],
                ["whatsapp", "WhatsApp"],
                ["mobile", "Mobile Money"],
                ["unpaid", "Non payées"],
              ] as [Filter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                style={{
                  padding: "0.35rem 0.8rem",
                  borderRadius: 999,
                  border: "1px solid",
                  borderColor: filter === key ? "#1e3a8a" : "#e5e7eb",
                  background: filter === key ? "#1e3a8a" : "#fff",
                  color: filter === key ? "#fff" : "#374151",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {pendingOnly && (
          <span style={{ fontSize: "0.85rem", color: "#92400e", fontWeight: 700 }}>
            {visible.length} en vérification
          </span>
        )}
      </div>

      {error && <div className="admin-alert admin-alert-error" style={{ margin: "1rem 1.5rem 0" }}>{error}</div>}

      {pendingOnly && (
        <div style={{ padding: "0 1.5rem 1rem" }}>
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Vue d'ensemble — Boutique
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.75rem" }}>
            {[
              { icon: "fa-solid fa-bag-shopping", bg: "#eff6ff", color: "#1e3a8a", label: "Commandes", value: stats.total },
              { icon: "fa-solid fa-hourglass-half", bg: "#fef3c7", color: "#92400e", label: "Paiements en attente", value: stats.pendingPayments },
              { icon: "fa-solid fa-circle-check", bg: "#dcfce7", color: "#166534", label: "Paiements validés", value: stats.paid },
              { icon: "fa-solid fa-money-bill-wave", bg: "#e0f2fe", color: "#075985", label: "Encaissé", value: formatCDF(stats.paidAmount) },
              { icon: "fa-solid fa-box-open", bg: "#f3e8ff", color: "#6b21a8", label: "En préparation", value: stats.inPrep },
              { icon: "fa-solid fa-truck-fast", bg: "#cffafe", color: "#164e63", label: "Expédiées / en route", value: stats.shipped },
              { icon: "fa-solid fa-house-circle-check", bg: "#dcfce7", color: "#15803d", label: "Livrées", value: stats.delivered },
            ].map((k) => (
              <div
                key={k.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  background: "#fff",
                  border: "1px solid #e5e7eb",
                  borderRadius: 12,
                  padding: "0.85rem 1rem",
                }}
              >
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: k.bg,
                    color: k.color,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.95rem",
                    flexShrink: 0,
                  }}
                >
                  <i className={k.icon} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.68rem", color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 600 }}>
                    {k.label}
                  </div>
                  <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "#111827", whiteSpace: "nowrap" }}>
                    {k.value}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ padding: "0 1.5rem 1rem" }}>
        <input
          className="admin-input"
          placeholder="Rechercher par n°, client, email ou adresse..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: 420 }}
        />
      </div>

      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th>N°</th>
              <th>Client</th>
              <th>Date</th>
              <th>Canal</th>
              <th>Statuts</th>
              <th>Total</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "2rem" }}>
                  Chargement...
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "2rem" }}>
                  {pendingOnly ? "Aucun paiement en attente." : "Aucune commande trouvée."}
                </td>
              </tr>
            ) : (
              visible.map((order) => {
                const pay = paymentBadge(order.paymentStatus);
                const del = deliveryBadge(order.statut);
                const meth = methodBadge(order);
                return (
                  <tr key={order.id}>
                    <td>
                      <strong>#{String(order.id).padStart(5, "0")}</strong>
                    </td>
                    <td>
                      {order.client}
                      <br />
                      <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                        {order.clientEmail}
                      </span>
                    </td>
                    <td>{formatDateTime(order.date)}</td>
                    <td>
                      <span className={`badge ${meth.cls}`} style={{ fontSize: "0.72rem" }}>
                        <i className={meth.icon} style={{ marginRight: 4 }} />
                        {meth.label}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                        <div>
                          <span className={`badge ${pay.cls}`} style={{ fontSize: "0.7rem", ...pay.style }}>
                            {pay.label}
                          </span>
                        </div>
                        <div>
                          <span className={`badge ${del.cls}`} style={{ fontSize: "0.7rem", ...del.style }}>
                            {del.label}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong>{formatCDF(order.total)}</strong>
                    </td>
                    <td>
                      <div className="admin-action-links">
                        <button
                          type="button"
                          className="btn-icon text-blue"
                          title="Gérer"
                          onClick={() => void openDetail(order.id)}
                        >
                          <i className="fa-solid fa-eye" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
