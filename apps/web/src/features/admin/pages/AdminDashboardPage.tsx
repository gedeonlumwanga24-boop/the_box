import { useEffect, useRef, useState } from "react";
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import { adminApi, type DashboardData } from "../admin-api";

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  Filler,
);

type AdminDashboardPageProps = {
  onNavigate: (view: "commandes") => void;
};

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

// Palette moderne type adminkit
const CHART_COLORS = {
  indigo: "rgba(30, 59, 138, 0.81)",
  indigoSoft: "rgba(117, 113, 56, 0.86)",
  blue: "rgb(59, 130, 246)",
  blueSoft: "rgba(36, 139, 235, 0.42)",
  sky: "rgb(99, 250, 149)",
  slate: "rgb(100, 116, 139)",
};

const baseScales = {
  x: {
    grid: { display: false },
    ticks: { color: "#9ca3af", font: { size: 11 } },
    border: { display: false },
  },
  y: {
    beginAtZero: true,
    grid: { color: "rgba(148, 163, 184, 0.15)" },
    ticks: { color: "#9ca3af", font: { size: 11 }, padding: 8 },
    border: { display: false },
  },
};

const basePlugins = {
  legend: {
    labels: {
      color: "#6b7280",
      font: { size: 11 },
      boxWidth: 10,
      boxHeight: 10,
      usePointStyle: true,
    },
  },
  tooltip: {
    backgroundColor: "#1f2937",
    titleColor: "#f9fafb",
    bodyColor: "#e5e7eb",
    padding: 10,
    cornerRadius: 10,
    displayColors: true,
    boxPadding: 4,
  },
};

const statutBadge = (statut: string) => {
  if (statut === "en_attente")
    return { cls: "badge-pending", label: "En attente" };
  if (statut === "terminee" || statut === "livree")
    return { cls: "badge-success", label: "Terminée" };
  if (statut === "annulee") return { cls: "badge-error", label: "Annulée" };
  return { cls: "", label: statut.charAt(0).toUpperCase() + statut.slice(1) };
};

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const salesRef = useRef<HTMLCanvasElement | null>(null);
  const trafficRef = useRef<HTMLCanvasElement | null>(null);
  const ordersRef = useRef<HTMLCanvasElement | null>(null);
  const chartsRef = useRef<{ destroy: () => void }[]>([]);

  useEffect(() => {
    adminApi
      .dashboard()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Erreur"));
  }, []);

  useEffect(() => {
    if (!data) return;
    chartsRef.current.forEach((chart) => chart.destroy());
    chartsRef.current = [];

    if (salesRef.current) {
      chartsRef.current.push(
        new Chart(salesRef.current, {
          type: "bar",
          data: {
            labels: data.charts.sales.labels,
            datasets: [
              {
                label: "Ventes (CDF)",
                data: data.charts.sales.data,
                backgroundColor: CHART_COLORS.indigo,
                hoverBackgroundColor: CHART_COLORS.blue,
                borderRadius: 6,
                borderSkipped: false,
                maxBarThickness: 36,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { ...basePlugins, legend: { display: false } },
            scales: baseScales,
          },
        }),
      );
    }

    if (trafficRef.current) {
      chartsRef.current.push(
        new Chart(trafficRef.current, {
          type: "line",
          data: {
            labels: data.charts.traffic.labels,
            datasets: [
              {
                label: "Visiteurs Uniques",
                data: data.charts.traffic.visitors,
                borderColor: CHART_COLORS.blue,
                backgroundColor: CHART_COLORS.blueSoft,
                fill: true,
                tension: 0.45,
                pointRadius: 0,
                pointHoverRadius: 5,
                borderWidth: 2.5,
              },
              {
                label: "Vues de pages",
                data: data.charts.traffic.pageViews,
                borderColor: CHART_COLORS.sky,
                backgroundColor: "rgba(125, 211, 252, 0.10)",
                fill: true,
                tension: 0.45,
                pointRadius: 0,
                pointHoverRadius: 5,
                borderWidth: 2.5,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              ...basePlugins,
              legend: {
                position: "top",
                align: "end",
                labels: {
                  ...basePlugins.legend.labels,
                  boxWidth: 8,
                  boxHeight: 8,
                },
              },
            },
            scales: baseScales,
          },
        }),
      );
    }

    if (ordersRef.current) {
      chartsRef.current.push(
        new Chart(ordersRef.current, {
          type: "doughnut",
          data: {
            labels: data.charts.orders.labels,
            datasets: [
              {
                data: data.charts.orders.data,
                backgroundColor: [
                  CHART_COLORS.blue,
                  CHART_COLORS.indigo,
                  CHART_COLORS.sky,
                  CHART_COLORS.slate,
                  "rgb(191, 219, 254)",
                ],
                borderWidth: 0,
                hoverOffset: 8,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              ...basePlugins,
              legend: {
                position: "bottom",
                labels: { ...basePlugins.legend.labels, padding: 20 },
              },
            },
            cutout: "68%",
          },
        }),
      );
    }

    return () => {
      chartsRef.current.forEach((chart) => chart.destroy());
      chartsRef.current = [];
    };
  }, [data]);

  if (error) {
    return <div className="admin-alert admin-alert-error">{error}</div>;
  }

  if (!data) {
    return <p style={{ color: "#6b7280" }}>Chargement du tableau de bord...</p>;
  }

  return (
    <>
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-blue">
            <i className="fa-solid fa-coins" />
          </div>
          <div className="admin-kpi-info">
            <h4>Chiffre d'Affaires</h4>
            <p>{formatCDF(data.kpis.chiffreAffaires)}</p>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-green">
            <i className="fa-solid fa-cart-shopping" />
          </div>
          <div className="admin-kpi-info">
            <h4>Commandes</h4>
            <p>{data.kpis.totalCommandes}</p>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-purple">
            <i className="fa-solid fa-box" />
          </div>
          <div className="admin-kpi-info">
            <h4>Produits</h4>
            <p>{data.kpis.totalProduits}</p>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon bg-yellow">
            <i className="fa-solid fa-users" />
          </div>
          <div className="admin-kpi-info">
            <h4>Clients</h4>
            <p>{data.kpis.totalClients}</p>
          </div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 2fr",
          gap: "1.5rem",
          marginBottom: "2rem",
        }}
      >
        <div className="admin-card">
          <div className="admin-card-header">
            <h3 className="admin-card-title">
              <i className="fa-solid fa-newspaper" style={{ marginRight: 8 }} />
              Bulletin du Marché
            </h3>
          </div>
          <div style={{ padding: "1.5rem" }}>
            <div style={{ marginBottom: "1.5rem" }}>
              <span
                style={{
                  fontSize: "0.8rem",
                  color: "#6b7280",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Panier Moyen
              </span>
              <h4 style={{ fontSize: "1.5rem", margin: "0.25rem 0" }}>
                {formatCDF(data.market.panierMoyen)}
              </h4>
            </div>
            <div style={{ marginBottom: "1.5rem" }}>
              <span
                style={{
                  fontSize: "0.8rem",
                  color: "#6b7280",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Top Collection
              </span>
              <h4 style={{ fontSize: "1.25rem", margin: "0.25rem 0" }}>
                {data.market.topCategorie ?? "N/A"}
              </h4>
            </div>
            <div>
              <span
                style={{
                  fontSize: "0.8rem",
                  color: "#6b7280",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Taux de Conversion
              </span>
              <h4
                style={{
                  fontSize: "1.5rem",
                  margin: "0.25rem 0",
                  color: "#10b981",
                }}
              >
                {data.market.tauxConversion.toFixed(1)}%
              </h4>
            </div>
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-card-header">
            <h3 className="admin-card-title">Analyse du Trafic</h3>
          </div>
          <div style={{ padding: "1rem", height: 300 }}>
            <canvas ref={trafficRef} />
          </div>
        </div>
      </div>

      <div
        className="admin-charts-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1.5rem",
          marginBottom: "2rem",
        }}
      >
        <div className="admin-card">
          <div className="admin-card-header">
            <h3 className="admin-card-title">Évolution des Ventes</h3>
          </div>
          <div style={{ padding: "1rem", height: 300 }}>
            <canvas ref={salesRef} />
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-card-header">
            <h3 className="admin-card-title">Répartition des Commandes</h3>
          </div>
          <div style={{ padding: "1rem", height: 300 }}>
            <canvas ref={ordersRef} />
          </div>
        </div>
      </div>

      <div className="admin-card">
        <div className="admin-card-header">
          <h3 className="admin-card-title">Dernières commandes</h3>
          <button
            type="button"
            className="btn-primary-sm"
            style={{ border: "none", cursor: "pointer", font: "inherit" }}
            onClick={() => onNavigate("commandes")}
          >
            Voir tout
          </button>
        </div>
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>N° Commande</th>
                <th>Client</th>
                <th>Date</th>
                <th>Statut</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.recentOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    style={{ textAlign: "center", padding: "2rem" }}
                  >
                    Aucune commande pour le moment.
                  </td>
                </tr>
              ) : (
                data.recentOrders.map((order) => {
                  const badge = statutBadge(order.statut);
                  return (
                    <tr key={order.id}>
                      <td>#{String(order.id).padStart(5, "0")}</td>
                      <td>{order.client}</td>
                      <td>{formatDateTime(order.date)}</td>
                      <td>
                        <span className={`badge ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td>
                        <strong>{formatCDF(order.total)}</strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-icon text-blue"
                          title="Voir les détails"
                          onClick={() => onNavigate("commandes")}
                        >
                          <i className="fa-solid fa-eye" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
