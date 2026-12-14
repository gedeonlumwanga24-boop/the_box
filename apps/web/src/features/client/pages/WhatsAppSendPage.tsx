import type { Order } from "../orders-api";

type Props = {
  order: Order;
  customerName: string;
  onSent: () => void;
  onBackToCatalog: () => void;
};

const formatCDF = (value: number) =>
  `${Math.round(value).toLocaleString("fr-FR")} CDF`;

export function WhatsAppSendPage({
  order,
  customerName,
  onSent,
  onBackToCatalog,
}: Props) {
  const trackingUrl = order.trackingToken
    ? `${window.location.origin}/suivi/${encodeURIComponent(order.trackingToken)}`
    : null;

  const lines = order.items
    .map(
      (item) =>
        `· ${item.name} × ${item.quantity} : ${formatCDF(item.unitPrice * item.quantity)}`,
    )
    .join("\n");

  const message = [
    `Bonjour The Box,`,
    ``,
    `Je confirme ma commande n° ${order.reference} passée sur ${window.location.origin} :`,
    ``,
    lines,
    `Livraison : Gratuite`,
    `Total : ${formatCDF(order.total)}`,
    order.adresse ? order.adresse : "",
    customerName ? `— ${customerName}` : "",
    trackingUrl ? `Suivi de ma commande : ${trackingUrl}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");

  const sendWhatsApp = () => {
    window.open(
      `https://wa.me/243970297987?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
    // La commande est considerée envoyee : on affiche le remerciement + suivi.
    onSent();
  };

  return (
    <main className="order-tracking-page">
      <section className="order-tracking-content">
        <div className="tracking-success-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M20 6 9 17l-5-5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h1>Dernière étape : envoyez votre commande</h1>
        <p className="tracking-intro">
          Votre commande n° {order.reference} est enregistrée. Il ne reste plus
          qu'à l'envoyer à The Box sur WhatsApp — le message est déjà préparé
          avec le récapitulatif et votre lien de suivi.
        </p>

        <div className="tracking-card" aria-label="Récapitulatif de commande">
          <h2>Récapitulatif</h2>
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
          {order.adresse && (
            <p className="tracking-address">{order.adresse}</p>
          )}
        </div>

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

        <div className="tracking-actions">
          <button
            type="button"
            className="tracking-secondary"
            onClick={onSent}
          >
            J'ai déjà envoyé — voir le suivi
          </button>
          <button
            type="button"
            className="tracking-secondary"
            onClick={onBackToCatalog}
          >
            Retour au catalogue
          </button>
        </div>
      </section>
    </main>
  );
}
