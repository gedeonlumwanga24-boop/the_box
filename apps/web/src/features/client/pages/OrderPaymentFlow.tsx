import { useEffect, useRef, useState } from "react";
import { ordersApi, type Order } from "../orders-api";
import { useAuth } from "../auth-store";

type Props = {
  order: Order;
  onDone: () => void;
  onBackToCatalog: () => void;
};

type Phase = "form" | "waiting" | "success" | "failed";

const PROVIDERS = [
  { code: "VODACOM_MPESA_COD", name: "M-Pesa", logo: "/pay/mpesa.png" },
  { code: "AIRTEL_COD", name: "Airtel Money", logo: "/pay/airtel_money.png" },
  { code: "ORANGE_COD", name: "Orange Money", logo: "/pay/orange_money.png" },
];

const formatCDF = (v: number) => `${Math.round(v).toLocaleString("fr-FR")} CDF`;

export function OrderPaymentFlow({ order, onDone, onBackToCatalog }: Props) {
  const auth = useAuth();
  const [phase, setPhase] = useState<Phase>(
    order.paymentStatus === "payee" ? "success" : "form",
  );
  const [provider, setProvider] = useState(PROVIDERS[0].code);
  const [phone, setPhone] = useState(auth?.user.telephone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ─── Phase attente : polling statut ───
  useEffect(() => {
    if (phase !== "waiting") return;

    const started = Date.now();
    setSeconds(0);
    const tick = setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
    }, 1000);

    pollRef.current = setInterval(async () => {
      try {
        const res = await ordersApi.paymentStatus(order.id);
        if (res.paid) {
          setPhase("success");
        } else if (res.status === "refusee") {
          setPhase("failed");
        }
      } catch {
        // on continue de poller
      }
    }, 5000);

    // Timeout de sécurité : 5 minutes
    const timeout = setTimeout(() => setPhase("failed"), 5 * 60 * 1000);

    return () => {
      clearInterval(tick);
      if (pollRef.current) clearInterval(pollRef.current);
      clearTimeout(timeout);
    };
  }, [phase, order.id]);

  const handlePay = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSending(true);
    try {
      await ordersApi.initiatePayment(order.id, provider, phone);
      setPhase("waiting");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'initiation");
    } finally {
      setSending(false);
    }
  };

  const providerInfo = PROVIDERS.find((p) => p.code === provider)!;

  // ─── PHASE: FORMULAIRE ───
  if (phase === "form") {
    return (
      <div className="pay-wrap">
        {error && (
          <div className="alert-error">
            <svg width="18" height="18" fill="currentColor" viewBox="0 0 20 20" style={{ flexShrink: 0, marginTop: ".1rem" }}>
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            {error}
          </div>
        )}

        <div className="pay-card">
          <div className="pay-amount-bar">
            <div>
              <div className="pay-amount-label">Montant à payer</div>
              <div className="pay-amount-value">{formatCDF(order.total)}</div>
              <div className="pay-amount-sub">
                Commande #{order.reference} · Frais inclus
              </div>
            </div>
            <div className="pay-secure-pill">
              <svg width="14" height="14" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              Paiement sécurisé
            </div>
          </div>

          <form className="pay-body" onSubmit={handlePay} noValidate>
            <div className="step-label">
              <span className="step-num">1</span>
              <span className="step-title">Sélectionnez votre réseau Mobile Money</span>
            </div>

            <div className="provider-grid">
              {PROVIDERS.map((p) => (
                <label key={p.code} className="provider-label" htmlFor={`p_${p.code}`}>
                  <input
                    type="radio"
                    id={`p_${p.code}`}
                    name="provider"
                    value={p.code}
                    checked={provider === p.code}
                    onChange={() => setProvider(p.code)}
                  />
                  <div className={"provider-box" + (provider === p.code ? " is-selected" : "")}>
                    <div className="check-dot">
                      <svg width="10" height="10" fill="none" stroke="#fff" strokeWidth="3" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <img src={p.logo} alt={p.name} className="provider-logo" />
                    <p className="provider-name">{p.name}</p>
                  </div>
                </label>
              ))}
            </div>

            <div className="step-label">
              <span className="step-num">2</span>
              <span className="step-title">Numéro Mobile Money à débiter</span>
            </div>

            <div className="phone-field">
              <div className="phone-prefix">
                <span>+243</span>
              </div>
              <input
                className="phone-input"
                type="tel"
                value={phone}
                onChange={(e) => {
                  let v = e.target.value.replace(/\D/g, "");
                  if (v.startsWith("0")) v = v.slice(1);
                  if (v.startsWith("243")) v = v.slice(3);
                  setPhone(v.slice(0, 9));
                }}
                placeholder="81 234 5678"
                inputMode="numeric"
                maxLength={9}
                required
              />
            </div>
            <p className="phone-hint">Entrez les chiffres sans le 0 initial (ex : 81 234 5678).</p>

            <button type="submit" className="btn-pay" disabled={sending || phone.length < 9}>
              {sending ? (
                <>
                  <svg className="spin" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Initialisation...
                </>
              ) : (
                <>
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                  Confirmer le paiement
                </>
              )}
            </button>
          </form>

          <div className="pay-footer">
            <svg width="14" height="14" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
            </svg>
            Transactions traitées de manière sécurisée par <strong style={{ color: "#475569", marginLeft: ".2rem" }}>PawaPay</strong>
          </div>
        </div>
      </div>
    );
  }

  // ─── PHASE: ATTENTE ───
  if (phase === "waiting") {
    return (
      <div className="wait-wrap">
        <div className="wait-card">
          <div className="wait-card-body">
            <div className="ring-wrap">
              <svg viewBox="0 0 88 88" width="88" height="88">
                <circle className="ring-track" cx="44" cy="44" r="35" />
                <circle className="ring-fill ring-anim" cx="44" cy="44" r="35" />
              </svg>
              <div className="ring-center">
                <div className="ring-timer">{seconds}s</div>
                <div className="ring-sub">attente</div>
              </div>
            </div>

            <h2 className="wait-title">Confirmez sur votre téléphone</h2>
            <p className="wait-desc">
              Une demande de paiement a été envoyée au <strong>{providerInfo.name}</strong>{" "}
              au <strong>+243 {phone}</strong>. Composez votre code secret Mobile Money
              pour valider le débit de <strong>{formatCDF(order.total)}</strong>.
            </p>

            <div className="status-pill">
              <span className="status-dot" />
              En attente de confirmation
            </div>

            <div className="recap-box">
              <div className="recap-row">
                <span className="recap-label">Commande</span>
                <span className="recap-value">#{order.reference}</span>
              </div>
              <div className="recap-row">
                <span className="recap-label">Opérateur</span>
                <span className="recap-value">
                  <img src={providerInfo.logo} alt="" className="recap-logo" />
                  {providerInfo.name}
                </span>
              </div>
              <div className="recap-row">
                <span className="recap-label">Numéro</span>
                <span className="recap-value">+243 {phone}</span>
              </div>
              <div className="recap-row">
                <span className="recap-label">Montant</span>
                <span className="recap-value">{formatCDF(order.total)}</span>
              </div>
            </div>

            <p style={{ fontSize: ".78rem", color: "#94a3b8" }}>
              Cette page se met à jour automatiquement. Ne fermez pas votre navigateur.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ─── PHASE: RÉSULTAT ───
  const success = phase === "success";
  return (
    <div className="result-wrap">
      <div className="result-card">
        <div className={"result-icon " + (success ? "ok" : "ko")}>
          {success ? (
            <svg width="36" height="36" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg width="36" height="36" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
        </div>
        <h2 className="result-title">
          {success ? "Paiement confirmé !" : "Paiement échoué"}
        </h2>
        <p className="result-desc">
          {success
            ? `Votre commande #${order.reference} a été payée avec succès. Vous recevrez une confirmation et notre équipe préparera votre commande.`
            : "Le paiement n'a pas abouti. Aucun montant n'a été débité. Vous pouvez réessayer ou nous contacter."}
        </p>
        <div style={{ display: "flex", gap: ".75rem", justifyContent: "center", flexWrap: "wrap" }}>
          {success ? (
            <>
              <button type="button" className="btn-pay" style={{ width: "auto", marginTop: 0, padding: ".8rem 1.75rem" }} onClick={onDone}>
                Voir mes commandes
              </button>
              <a href="#" className="btn-outline" onClick={(e) => { e.preventDefault(); onBackToCatalog(); }}>
                Continuer mes achats
              </a>
            </>
          ) : (
            <>
              <button type="button" className="btn-pay" style={{ width: "auto", marginTop: 0, padding: ".8rem 1.75rem" }} onClick={() => setPhase("form")}>
                Réessayer
              </button>
              <a href="#" className="btn-outline" onClick={(e) => { e.preventDefault(); onDone(); }}>
                Voir mes commandes
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
