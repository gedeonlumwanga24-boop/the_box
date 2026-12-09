import { Fragment, useCallback, useEffect, useState } from "react";
import { adminApi, type AdminErrorsData } from "../admin-api";

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export function AdminErrorsPage() {
  const [data, setData] = useState<AdminErrorsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await adminApi.errors.list());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDelete = async (id: number) => {
    try {
      await adminApi.errors.remove(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  const handleClear = async () => {
    if (
      !window.confirm(
        "Vider tout le journal d'erreurs ? Cette action est irréversible.",
      )
    )
      return;
    try {
      const res = await adminApi.errors.clear();
      setNotice(`${res.deleted} erreur(s) supprimée(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  if (error && !data) {
    return <div className="admin-alert admin-alert-error">{error}</div>;
  }
  if (!data) {
    return <p style={{ color: "#6b7280" }}>Chargement des erreurs...</p>;
  }

  const { stats } = data;

  return (
    <>
      {error && <div className="admin-alert admin-alert-error">{error}</div>}
      {notice && (
        <div className="admin-alert admin-alert-success">{notice}</div>
      )}

      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-blue">
            <i className="fa-solid fa-bug" />
          </div>
          <div className="admin-kpi-info">
            <h4>Total erreurs</h4>
            <p>{stats.total}</p>
          </div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-yellow">
            <i className="fa-solid fa-calendar-day" />
          </div>
          <div className="admin-kpi-info">
            <h4>Aujourd'hui</h4>
            <p>{stats.today}</p>
          </div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-green">
            <i className="fa-solid fa-calendar-week" />
          </div>
          <div className="admin-kpi-info">
            <h4>7 derniers jours</h4>
            <p>{stats.week}</p>
          </div>
        </div>
        <div className="admin-card" style={{ padding: "1.1rem 1.4rem" }}>
          <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.8rem", color: "#6b7280", textTransform: "uppercase" }}>
            Endpoints les plus en erreur
          </h4>
          {stats.topUrls.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#9ca3af" }}>Aucune erreur</p>
          ) : (
            stats.topUrls.map((u) => (
              <div key={u.url} style={{ fontSize: "0.78rem", color: "#374151", display: "flex", justifyContent: "space-between", padding: "0.15rem 0" }}>
                <code style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>
                  {u.url ?? "—"}
                </code>
                <strong>{u.count}×</strong>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="admin-card">
        <div className="admin-card-header">
          <h3 className="admin-card-title">
            <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 8, color: "#dc2626" }} />
            Journal des erreurs serveur ({data.errors.length})
          </h3>
          <button
            type="button"
            className="btn-primary-sm"
            style={{ background: "#dc2626" }}
            onClick={() => void handleClear()}
          >
            <i className="fa-solid fa-trash" style={{ marginRight: 6 }} />
            Vider le journal
          </button>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Erreur</th>
                <th>Endpoint</th>
                <th>IP</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.errors.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2.5rem", color: "#10b981", fontWeight: 600 }}>
                    <i className="fa-solid fa-circle-check" style={{ marginRight: 8 }} />
                    Aucune erreur enregistrée — tout fonctionne correctement.
                  </td>
                </tr>
              ) : (
                data.errors.map((err) => (
                  <Fragment key={err.id}>
                    <tr>
                      <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(err.createdAt)}</td>
                      <td style={{ maxWidth: 300 }}>
                        <span style={{ fontSize: "0.82rem", color: "#b91c1c" }}>
                          {err.message}
                        </span>
                        {err.stackTrace && (
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ width: "auto", padding: "0 6px", fontSize: "0.72rem", color: "#6b7280" }}
                            onClick={() => setExpanded(expanded === err.id ? null : err.id)}
                          >
                            {expanded === err.id ? "Masquer" : "Stack trace"}
                          </button>
                        )}
                      </td>
                      <td>
                        <code style={{ fontSize: "0.75rem", background: "#f3f4f6", padding: "2px 6px", borderRadius: 4 }}>
                          {err.method} {err.url}
                        </code>
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: "0.78rem" }}>{err.ipAddress ?? "—"}</td>
                      <td>
                        <span className="badge badge-error">{err.status}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-icon text-red"
                          title="Supprimer"
                          onClick={() => void handleDelete(err.id)}
                        >
                          <i className="fa-solid fa-trash" />
                        </button>
                      </td>
                    </tr>
                    {expanded === err.id && err.stackTrace && (
                      <tr>
                        <td colSpan={6} style={{ background: "#0f172a", padding: "1rem" }}>
                          <pre style={{ margin: 0, fontSize: "0.72rem", color: "#e2e8f0", overflowX: "auto", whiteSpace: "pre-wrap" }}>
                            {err.stackTrace}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
