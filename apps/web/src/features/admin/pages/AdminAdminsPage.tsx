import { useCallback, useEffect, useState } from "react";
import { adminApi, type AdminUser } from "../admin-api";
import { useAuth } from "../../client/auth-store";

const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const formatDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("fr-FR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Jamais";

export function AdminAdminsPage() {
  const auth = useAuth();
  const currentId = auth?.user.id;
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setAdmins(await adminApi.admins.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await adminApi.admins.create(form);
      setForm({ name: "", email: "", password: "" });
      setShowForm(false);
      setNotice("Administrateur créé avec succès.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setSaving(false);
    }
  };

  const handleDemote = async (admin: AdminUser) => {
    if (
      !window.confirm(
        `Rétrograder ${admin.email} en client simple ? Il perdra l'accès admin.`,
      )
    )
      return;
    try {
      await adminApi.admins.update(admin.id, { role: "client" });
      setNotice(`${admin.email} n'est plus administrateur.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  const handleDelete = async (admin: AdminUser) => {
    if (
      !window.confirm(
        `Supprimer définitivement le compte ${admin.email} ? Ses sessions seront révoquées.`,
      )
    )
      return;
    try {
      await adminApi.admins.remove(admin.id);
      setNotice(`Compte ${admin.email} supprimé.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  };

  return (
    <>
      {error && <div className="admin-alert admin-alert-error">{error}</div>}
      {notice && (
        <div className="admin-alert admin-alert-success">{notice}</div>
      )}

      <div className="admin-card">
        <div className="admin-card-header">
          <h3 className="admin-card-title">
            <i
              className="fa-solid fa-user-shield"
              style={{ marginRight: 8, color: "#1e3a8a" }}
            />
            Comptes administrateurs
          </h3>
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => setShowForm((s) => !s)}
          >
            <i className="fa-solid fa-plus" style={{ marginRight: 6 }} />
            Nouvel administrateur
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={handleCreate}
            style={{
              padding: "1.25rem 1.5rem",
              borderBottom: "1px solid var(--admin-border)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1rem",
              alignItems: "end",
            }}
          >
            <div className="admin-form-group" style={{ marginBottom: 0 }}>
              <label className="admin-label">Nom complet</label>
              <input
                className="admin-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="Prénom Nom"
              />
            </div>
            <div className="admin-form-group" style={{ marginBottom: 0 }}>
              <label className="admin-label">Email</label>
              <input
                type="email"
                className="admin-input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
                placeholder="admin@thebox.cd"
              />
            </div>
            <div className="admin-form-group" style={{ marginBottom: 0 }}>
              <label className="admin-label">Mot de passe (8+ caractères)</label>
              <input
                type="password"
                className="admin-input"
                value={form.password}
                onChange={(e) =>
                  setForm({ ...form, password: e.target.value })
                }
                required
                minLength={8}
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              className="btn-primary-sm"
              disabled={saving}
              style={{ height: 40 }}
            >
              {saving ? "Création..." : "Créer le compte"}
            </button>
          </form>
        )}

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Administrateur</th>
                <th>Email</th>
                <th>Rôle</th>
                <th>Membre depuis</th>
                <th>Dernière activité</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {admins.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>
                    Aucun administrateur trouvé.
                  </td>
                </tr>
              ) : (
                admins.map((admin) => (
                  <tr key={admin.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: "50%",
                            background: "#dbeafe",
                            color: "#1e3a8a",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: "0.8rem",
                            flexShrink: 0,
                          }}
                        >
                          {admin.name
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {admin.name}
                            {admin.id === currentId && (
                              <span
                                className="badge badge-info"
                                style={{ marginLeft: 8 }}
                              >
                                Vous
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{admin.email}</td>
                    <td>
                      <span className="badge badge-info">Administrateur</span>
                    </td>
                    <td>{formatDate(admin.createdAt)}</td>
                    <td>{formatDateTime(admin.lastActivityAt)}</td>
                    <td>
                      <div className="admin-action-links">
                        {admin.id !== currentId && (
                          <>
                            <button
                              type="button"
                              className="btn-icon"
                              title="Rétrograder en client"
                              onClick={() => void handleDemote(admin)}
                            >
                              <i className="fa-solid fa-arrow-down" />
                            </button>
                            <button
                              type="button"
                              className="btn-icon text-red"
                              title="Supprimer le compte"
                              onClick={() => void handleDelete(admin)}
                            >
                              <i className="fa-solid fa-trash" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ fontSize: "0.8rem", color: "#6b7280", marginTop: "1rem" }}>
        <i className="fa-solid fa-circle-info" style={{ marginRight: 6 }} />
        Toute action réalisée par un administrateur est enregistrée dans le
        journal d'activité et visible par toute l'équipe admin.
      </p>
    </>
  );
}
