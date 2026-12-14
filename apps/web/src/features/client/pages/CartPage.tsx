import { useState } from "react";
import { cartStore, useCartItems } from "../cart-store";
import { resolveMediaUrl } from "../catalog-shared";
import { useAuth } from "../auth-store";
import type { DeliveryInfo } from "../orders-api";

const fallbackImage =
  "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=400&q=80";

const formatPrice = (value: number) =>
  `${value.toLocaleString("fr-FR")} CDF`;

type CartPageProps = {
  onBackToCatalog: () => void;
  onGoToLogin?: () => void;
  onCheckout?: (method: "site" | "whatsapp", delivery: DeliveryInfo) => void;
  checkoutError?: string | null;
};

export function CartPage({ onBackToCatalog, onGoToLogin, onCheckout, checkoutError }: CartPageProps) {
  const items = useCartItems();
  const auth = useAuth();
  const [delivery, setDelivery] = useState<DeliveryInfo>({
    name: auth?.user.name ?? "",
    telephone: auth?.user.telephone ?? "",
    ville: auth?.user.ville ?? "",
    adresse: auth?.user.adresse ?? "",
  });
  const [ordering, setOrdering] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const total = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-5xl font-bold mb-1">MON PANIER</h1>
        <p className="text-gray-500">
          {items.length > 0
            ? `${items.length} ${items.length > 1 ? "produits" : "produit"}`
            : "0 produits"}
        </p>
      </div>

      {items.length === 0 ? (
        <div className="mt-12 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-16 text-center">
          <p className="text-lg text-gray-600 mb-6">Le panier est vide</p>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-block rounded-lg bg-black px-8 py-3 text-white font-semibold hover:bg-gray-900"
          >
            C'est parti
          </button>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_350px]">
          <div className="space-y-4">
            {items.map((item) => (
              <div
                key={item.key}
                className="flex gap-4 border-b border-gray-200 pb-6"
              >
                <img
                  src={resolveMediaUrl(item.image) || fallbackImage}
                  alt={item.name}
                  className="h-24 w-24 object-cover rounded"
                  onError={(event) => {
                    event.currentTarget.src = fallbackImage;
                  }}
                />

                <div className="flex-1">
                  <h3 className="font-semibold text-gray-900">{item.name}</h3>
                  {(item.size || item.color) && (
                    <p className="text-sm text-gray-500">
                      {[item.size, item.color].filter(Boolean).join(" • ")}
                    </p>
                  )}
                  <p className="text-sm text-gray-600">
                    {formatPrice(item.price)}
                  </p>

                  <div className="mt-3 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        cartStore.setQuantity(item.key, item.quantity - 1)
                      }
                      className="h-8 w-8 border flex items-center justify-center hover:bg-gray-100"
                      aria-label="Diminuer la quantité"
                    >
                      −
                    </button>

                    <span className="w-8 text-center font-medium">
                      {item.quantity}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        cartStore.setQuantity(item.key, item.quantity + 1)
                      }
                      className="h-8 w-8 border flex items-center justify-center hover:bg-gray-100"
                      aria-label="Augmenter la quantité"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="text-right">
                  <p className="font-semibold text-gray-900">
                    {formatPrice(item.price * item.quantity)}
                  </p>

                  <button
                    type="button"
                    onClick={() => cartStore.removeItem(item.key)}
                    className="text-sm text-gray-500 hover:text-red-600 mt-2 block"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div>
            <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
              <h2 className="text-lg font-semibold mb-4">Résumé</h2>

              <div className="space-y-2 text-sm mb-4">
                <div className="flex justify-between">
                  <span className="text-gray-600">Sous-total</span>
                  <span className="font-medium">{formatPrice(total)}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-gray-600">Livraison</span>
                  <span className="font-medium">Gratuite</span>
                </div>
              </div>

              <div className="border-t pt-4 text-lg font-bold flex justify-between">
                <span>Total</span>
                <span>{formatPrice(total)}</span>
              </div>
            </div>

            {auth ? (
              <form
                className="bg-white border border-gray-200 rounded-lg p-6"
                onSubmit={(event) => {
                  event.preventDefault();
                  setOrdering(true);
                  setOrderError(null);
                  try {
                    onCheckout?.("site", delivery);
                  } finally {
                    setOrdering(false);
                  }
                }}
              >
                <h2 className="text-lg font-semibold mb-4">
                  Informations de livraison
                </h2>

                {(orderError ?? checkoutError) && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    {orderError ?? checkoutError}
                  </div>
                )}

                <div className="space-y-3">
                  <input
                    type="text"
                    required
                    value={delivery.name ?? ""}
                    onChange={(e) => setDelivery({ ...delivery, name: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-black"
                    placeholder="Nom complet"
                  />
                  <input
                    type="tel"
                    required
                    value={delivery.telephone}
                    onChange={(e) => setDelivery({ ...delivery, telephone: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-black"
                    placeholder="Téléphone (+243...)"
                  />
                  <input
                    type="text"
                    required
                    value={delivery.ville}
                    onChange={(e) => setDelivery({ ...delivery, ville: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-black"
                    placeholder="Ville"
                  />
                  <textarea
                    required
                    rows={3}
                    value={delivery.adresse}
                    onChange={(e) => setDelivery({ ...delivery, adresse: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-black"
                    placeholder="Adresse complète (Avenue, Quartier, Commune)"
                  />
                </div>

                <button
                  type="submit"
                  disabled={ordering}
                  className="w-full bg-black text-white font-semibold py-3 rounded-lg mt-4 hover:bg-gray-900 disabled:opacity-60"
                >
                  {ordering ? "Création de la commande..." : "Payer par Mobile Money"}
                </button>

                <button
                  type="button"
                  disabled={ordering}
                  onClick={() => {
                    setOrdering(true);
                    setOrderError(null);
                    onCheckout?.("whatsapp", delivery);
                    setOrdering(false);
                  }}
                  className="w-full mt-3 inline-flex items-center justify-center gap-2 bg-[#25D366] text-white font-semibold py-3 rounded-lg hover:bg-[#1fb856] disabled:opacity-60"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                  </svg>
                  Commander via WhatsApp
                </button>

                <p className="text-xs text-gray-500 mt-3 text-center">
                  Mobile Money : paiement immédiat sur le site · WhatsApp : confirmation manuelle au 0970 297 987
                </p>
              </form>
            ) : (
              <div className="bg-white border border-gray-200 rounded-lg p-6 text-center">
                <h2 className="text-lg font-semibold mb-4">Livraison</h2>
                <p className="text-sm text-gray-600 mb-4">
                  Veuillez vous connecter pour renseigner vos informations de
                  livraison et passer commande.
                </p>
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="inline-block w-full bg-black text-white font-semibold py-3 rounded-lg hover:bg-gray-900"
                >
                  Se connecter
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => cartStore.clear()}
              className="block text-center text-sm text-gray-600 hover:text-gray-900 mt-4 underline w-full"
            >
              Vider le panier
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
