import { useEffect, useState } from "react";
import { ordersApi, type TrackedOrder } from "../orders-api";

type Props = {
  token: string;
  onBackToCatalog: () => void;
};

const formatCDF = (value: number) =>
  `${Math.round(value).toLocaleString("fr-FR")} CDF`;

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

function progressFor(status: string) {
  if (["livree", "terminee"].includes(status)) return 3;
  if (status === "expediee") return 2;
  if (["payee", "confirmee", "en_preparation"].includes(status)) return 1;
  return 0;
}

export function OrderTrackingPage({ token, onBackToCatalog }: Props) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void ordersApi
      .track(token)
      .then((result) => {
        if (active) setOrder(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Impossible de charger le suivi de cette commande.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const sendWhatsApp = () => {
    if (!order) return;
    const trackingUrl = `${window.location.origin}/suivi/${encodeURIComponent(token)}`;
    const lines = order.items
      .map(
        (item) =>
          `· ${item.name} × ${item.quantity} : ${formatCDF(item.unitPrice * item.quantity)}`,
      )
      .join("\n");
    const message = [
      `Bonjour, je souhaite commander (n° ${order.reference}) :`,
      "",
      lines,
      "Livraison : Gratuite",
      `Total : ${formatCDF(order.total)}`,
      order.deliveryAddress
        ? `${order.customerName} - ${order.deliveryAddress}`
        : order.customerName,
      `Suivi : ${trackingUrl}`,
    ].join("\n");

    window.open(
      `https://wa.me/243970297987?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  if (error) {
    return (
      <main className="order-tracking-page">
        <section className="order-tracking-state" role="alert">
          <h1>Suivi indisponible</h1>
          <p>{error}</p>
          <button type="button" className="tracking-secondary" onClick={onBackToCatalog}>
            Retour au catalogue
          </button>
        </section>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="order-tracking-page">
        <section className="order-tracking-state" aria-live="polite">
          Chargement du suivi de commande…
        </section>
      </main>
    );
  }

  const currentStep = progressFor(order.statut);
  const steps = [
    { title: "Commande reçue", description: formatDate(order.createdAt) },
    {
      title: "Confirmée, en préparation",
      description: "The Box vous contacte pour confirmer",
    },
    { title: "En livraison", description: "" },
    { title: "Livrée", description: "" },
  ];

  return (
    <main className="order-tracking-page">
      <section className="order-tracking-content">
        <div className="tracking-success-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="m5 12 4.5 4.5L19 7"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h1>Merci{order.customerName ? `, ${order.customerName}` : ""}</h1>
        <p className="tracking-intro">
          Commande n° {order.reference} enregistrée. Envoyez le message WhatsApp
          à The Box pour la confirmer. Vous recevrez le suivi de votre commande
          par WhatsApp ou SMS.
        </p>

        <button
          type="button"
          className="tracking-whatsapp-button"
          onClick={sendWhatsApp}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2a9.9 9.9 0 0 0-8.48 15.01L2.5 22l5.12-1.34A9.93 9.93 0 1 0 12.04 2Zm0 18.06a8.1 8.1 0 0 1-4.13-1.13l-.3-.18-3.04.8.81-2.96-.2-.31a8.13 8.13 0 1 1 6.86 3.78Zm4.46-6.08c-.24-.12-1.43-.7-1.65-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1.02-.38-1.94-1.2-.72-.64-1.2-1.43-1.34-1.67-.14-.24-.02-.37.1-.49.1-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.2-.47-.4-.4-.54-.41h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.16 1.7 2.6 4.12 3.64.58.25 1.04.4 1.4.51.59.19 1.13.16 1.55.1.47-.07 1.43-.58 1.63-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28Z" />
          </svg>
          Envoyer la commande sur WhatsApp
        </button>

        <section className="tracking-card" aria-label="Suivi de commande">
          <h2>Suivi de commande</h2>
          <ol className="tracking-timeline">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className={[
                  "tracking-step",
                  index < currentStep ? "is-complete" : "",
                  index === currentStep ? "is-current" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className="tracking-step-marker" aria-hidden="true">
                  {index < currentStep ? "✓" : ""}
                </span>
                <div>
                  <p>{step.title}</p>
                  {step.description && <small>{step.description}</small>}
                </div>
              </li>
            ))}
          </ol>
          <div className="tracking-items">
            {order.items.map((item) => (
              <div className="tracking-item" key={item.productId}>
                <span>
                  {item.name} · {item.quantity}
                </span>
                <span>{formatCDF(item.unitPrice * item.quantity)}</span>
              </div>
            ))}
            <div className="tracking-item">
              <span>Livraison</span>
              <span>Gratuite</span>
            </div>
            <div className="tracking-item tracking-total">
              <span>Total</span>
              <span>{formatCDF(order.total)}</span>
            </div>
          </div>
          {order.deliveryAddress && (
            <p className="tracking-address">{order.deliveryAddress}</p>
          )}
        </section>

        <div className="tracking-actions">
          <button type="button" className="tracking-secondary" onClick={sendWhatsApp}>
            Écrire à The Box
          </button>
          <button type="button" className="tracking-secondary" onClick={onBackToCatalog}>
            Continuer mes achats
          </button>
        </div>
      </section>
    </main>
  );
}
