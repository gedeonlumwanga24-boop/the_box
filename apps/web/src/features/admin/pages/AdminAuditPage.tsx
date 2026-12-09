import { useEffect, useMemo, useState } from "react";
import { adminApi, type AuditData } from "../admin-api";

const formatDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("fr-FR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

export function AdminAuditPage() {
  const [data, setData] = useState<AuditData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterAdmin, setFilterAdmin] = useState("all");

  useEffect(() => {
    adminApi.audit
      .list()
      .then(setData)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Erreur de chargement"),
      );
  }, []);

  const logs = useMemo(() => {
    if (!data) return [];
    if (filterAdmin === "all") return data.logs;
    return data.logs.filter((l) => String(l.adminId) === filterAdmin);
  }, [data, filterAdmin]);

  if (error) {
    return <div className="admin-alert admin-alert-error">{error}</div>;
  }

  if (!data) {
    return <p style={{ color: "#6b7280" }}>Chargement du journal...</p>;
  }

  return (
    <>
      {/* Synthèse par administrateur */}
      <div className="admin-kpi-grid" style={{ marginBottom: "1.5rem" }}>
        {data.perAdmin.slice(0, 4).map((a) => (
          <div className="admin-kpi-card" key={a.adminEmail}>
            <div className="admin-kpi-icon bg-blue">
              <i className="fa-solid fa-user-gear" />
            </div>
            <div className="admin-kpi-info">
              <h4>{a.adminName}</h4>
              <p style={{ fontSize: "1rem" }}>
                {Number(a.actions)} action{Number(a.actions) > 1 ? "s" : ""}
              </p>
              <span style={{ fontSize: "0.72rem", color: "#9ca3af" }}>
                Dernière : {formatDateTime(a.lastAt)}
              </span>
            </div>
          </div>
        ))}
        {data.perAdmin.length === 0 && (
          <div className="admin-kpi-card">
            <div className="admin-kpi-info">
              <h4>Aucune activité enregistrée</h4>
            </div>
          </div>
        )}
      </div>

      <div className="admin-card">
        <div className="admin-card-header">
          <h3 className="admin-card-title">
            <i
              className="fa-solid fa-clock-rotate-left"
              style={{ marginRight: 8, color: "#1e3a8a" }}
            />
            Journal d'activité — {logs.length} entrée{logs.length > 1 ? "s" : ""}
          </h3>
          <select
            className="admin-select"
            style={{ width: "auto", padding: "0.4rem 0.8rem" }}
            value={filterAdmin}
            onChange={(e) => setFilterAdmin(e.target.value)}
          >
            <option value="all">Tous les administrateurs</option>
            {data.perAdmin.map((a) => (
              <option
                key={a.adminEmail}
                value={String(a.adminId ?? "anon")}
              >
                {a.adminName} ({a.adminEmail})
              </option>
            ))}
          </select>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Administrateur</th>
                <th>Action</th>
                <th>Détails</th>
                <th>IP</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>
                    Aucune action enregistrée pour le moment.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{log.adminName}</div>
                      <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                        {log.adminEmail}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-info">{log.action}</span>
                    </td>
                    <td style={{ maxWidth: 280, fontSize: "0.8rem", color: "#6b7280" }}>
                      {log.details ?? log.path ?? "—"}
                    </td>
                    <td style={{ fontFamily: "monospace", fontSize: "0.78rem" }}>
                      {log.ipAddress ?? "—"}
                    </td>
                    <td>
                      <span
                        className={
                          "badge " +
                          (log.statusCode && log.statusCode < 400
                            ? "badge-success"
                            : "badge-error")
                        }
                      >
                        {log.statusCode ?? "—"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
