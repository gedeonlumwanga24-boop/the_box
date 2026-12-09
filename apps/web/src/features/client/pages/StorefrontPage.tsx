import { useEffect, useMemo, useState } from "react";
import { StorefrontNavbar } from "../components/StorefrontNavbar";
import { SiteFooter } from "../components/SiteFooter";
import { HomePage } from "./HomePage";
import { CatalogPage } from "./CatalogPage";
import { ProductPage } from "./ProductPage";
import { CartPage } from "./CartPage";
import { AboutPage } from "./AboutPage";
import { AccountPage } from "./AccountPage";
import { AccountEditPage } from "./AccountEditPage";
import { MessagesPage } from "./MessagesPage";
import { AuthPage } from "./AuthPage";
import { authStore, useAuth } from "../auth-store";
import { messagesApi } from "../messages-api";
import { ordersApi, type Order } from "../orders-api";
import type { DeliveryInfo } from "../orders-api";
import { cartStore } from "../cart-store";
import { OrderPaymentFlow } from "./OrderPaymentFlow";
import { apiRequest } from "../../shared/api";
import {
  buildCategoryParentNames,
  buildCategoryTree,
  fallbackCategories,
  fallbackProducts,
  type CategoryNode,
  type ProductItem,
} from "../catalog-shared";

type StorefrontView =
  | "home"
  | "catalog"
  | "product"
  | "cart"
  | "about"
  | "account"
  | "account-edit"
  | "messages"
  | "login"
  | "order-payment";

export function StorefrontPage() {
  const auth = useAuth();
  const [categories, setCategories] =
    useState<CategoryNode[]>(fallbackCategories);
  const [products, setProducts] = useState<ProductItem[]>(fallbackProducts);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<StorefrontView>("home");
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) {
      setUnreadMessages(0);
      return;
    }
    const loadUnread = async () => {
      try {
        const res = await messagesApi.unreadCount();
        setUnreadMessages(res.count);
      } catch {
        // non connecté ou backend indisponible
      }
    };
    void loadUnread();
    const interval = setInterval(() => void loadUnread(), 15000);
    return () => clearInterval(interval);
  }, [auth]);

  useEffect(() => {
    void authStore.consumeAuthCallback().then((ok) => {
      if (ok) setView("account");
    });
  }, []);

  useEffect(() => {
    if (
      !auth &&
      (view === "account" || view === "account-edit" || view === "messages")
    ) {
      setView("login");
    }
  }, [auth, view]);

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const response = await apiRequest<
          { data?: CategoryNode[] } | CategoryNode[]
        >("/catalog/categories");
        const nextCategories = Array.isArray(response)
          ? response
          : (response.data ?? []);
        setCategories(
          nextCategories.length > 0 ? nextCategories : fallbackCategories,
        );
      } catch (error) {
        console.error("Failed to load categories", error);
        setCategories(fallbackCategories);
      }
    };

    const loadProducts = async () => {
      try {
        const params = new URLSearchParams();
        if (selectedCategory) params.set("category", selectedCategory);
        if (query.trim()) params.set("q", query.trim());

        const response = await apiRequest<
          { data?: ProductItem[] } | ProductItem[]
        >(
          "/catalog/products" +
            (params.toString() ? `?${params.toString()}` : ""),
        );
        const nextProducts = Array.isArray(response)
          ? response
          : (response.data ?? []);
        setProducts(nextProducts.length > 0 ? nextProducts : fallbackProducts);
      } catch (error) {
        console.error("Failed to load products", error);
        setProducts(fallbackProducts);
      } finally {
        setLoading(false);
      }
    };

    void loadCategories();
    void loadProducts();
  }, [query, selectedCategory]);

  const categoryTree = useMemo(
    () => buildCategoryTree(categories),
    [categories],
  );

  const categoryParentNames = useMemo(
    () => buildCategoryParentNames(categoryTree),
    [categoryTree],
  );

  const handleSelectCategory = (slug?: string) => {
    setSelectedCategory(slug || undefined);
    setSelectedProduct(null);
    setView("catalog");
    window.scrollTo({ top: 0 });
  };

  const handleSearch = (value: string) => {
    setQuery(value);
    setSelectedProduct(null);
    setView("catalog");
    window.scrollTo({ top: 0 });
  };

  const handleGoHome = () => {
    setSelectedProduct(null);
    setView("home");
    window.scrollTo({ top: 0 });
  };

  const handleGoToCatalog = () => {
    setSelectedProduct(null);
    setView("catalog");
    window.scrollTo({ top: 0 });
  };

  const handleGoToCart = () => {
    setSelectedProduct(null);
    setView("cart");
    window.scrollTo({ top: 0 });
  };

  const handleGoToAbout = () => {
    setSelectedProduct(null);
    setView("about");
    window.scrollTo({ top: 0 });
  };

  const handleGoToAccount = () => {
    setSelectedProduct(null);
    setView(auth ? "account" : "login");
    window.scrollTo({ top: 0 });
  };

  const handleGoToLogin = () => {
    setSelectedProduct(null);
    setView("login");
    window.scrollTo({ top: 0 });
  };

  const handleCheckout = async (
    method: "site" | "whatsapp",
    delivery: DeliveryInfo,
  ) => {
    if (!auth) {
      handleGoToLogin();
      return;
    }
    const cartItems = cartStore.getItems();
    if (cartItems.length === 0) {
      return;
    }

    try {
      const order = await ordersApi.create({
        items: cartItems.map((i) => ({
          productId: Number(i.productId),
          quantity: i.quantity,
        })),
        delivery,
        paymentMethod: method,
      });
      cartStore.clear();
      if (method === "whatsapp") {
        const lines = order.items
          .map((i) => `• ${i.quantity}× ${i.name} — ${i.unitPrice * i.quantity} CDF`)
          .join("\n");
        const siteUrl = window.location.origin;
        const text = encodeURIComponent(
          `Bonjour The Box,\n\nJe souhaite confirmer ma commande #${order.reference} passée sur ${siteUrl} :\n\n${lines}\n\nTotal : ${order.total.toLocaleString("fr-FR")} CDF\nLivraison : ${order.adresse}\n\nMerci de me confirmer la disponibilité et les modalités de paiement.\n\n— ${delivery.name ?? ""} (${delivery.telephone})`,
        );
        window.open(`https://wa.me/243970297987?text=${text}`, "_blank");
        setView("account");
        window.scrollTo({ top: 0 });
        return;
      }

      setPendingOrder(order);
      setView("order-payment");
      window.scrollTo({ top: 0 });
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : "Erreur lors de la commande",
      );
    }
  };

  const handleGoToAccountEdit = () => {
    setSelectedProduct(null);
    setView("account-edit");
    window.scrollTo({ top: 0 });
  };

  const handleGoToMessages = () => {
    setSelectedProduct(null);
    setView(auth ? "messages" : "login");
    window.scrollTo({ top: 0 });
  };

  const handleOpenProduct = (product: ProductItem) => {
    setSelectedProduct(product);
    setView("product");
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="storefront-shell">
      <StorefrontNavbar
        categories={categoryTree}
        selectedCategory={selectedCategory}
        query={query}
        onSelectCategory={handleSelectCategory}
        onSearch={handleSearch}
        onNavigateHome={handleGoHome}
        onNavigateAbout={handleGoToAbout}
        onNavigateAccount={handleGoToAccount}
        onNavigateMessages={handleGoToMessages}
        unreadMessages={unreadMessages}
        onGoToCart={handleGoToCart}
      />

      {view === "product" && selectedProduct ? (
        <>
          <ProductPage
            product={selectedProduct}
            parentCategoryName={
              selectedProduct.category &&
              typeof selectedProduct.category === "object"
                ? (categoryParentNames.get(
                    selectedProduct.category.slug ?? "",
                  ) ?? "")
                : ""
            }
            onGoToCart={handleGoToCart}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "cart" ? (
        <>
          <CartPage
            onBackToCatalog={handleGoToCatalog}
            onGoToLogin={handleGoToLogin}
            onCheckout={handleCheckout}
            checkoutError={checkoutError}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "account-edit" ? (
        <>
          <AccountEditPage onBackToAccount={handleGoToAccount} />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "account" ? (
        <>
          <AccountPage
            onGoToCatalog={handleGoToCatalog}
            onGoToMessages={handleGoToMessages}
            onEditProfile={handleGoToAccountEdit}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "order-payment" && pendingOrder ? (
        <>
          <OrderPaymentFlow
            order={pendingOrder}
            onDone={() => {
              setPendingOrder(null);
              setView("account");
              window.scrollTo({ top: 0 });
            }}
            onBackToCatalog={handleGoToCatalog}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "login" ? (
        <>
          <AuthPage
            onSuccess={handleGoToAccount}
            onGoToCatalog={handleGoHome}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "messages" ? (
        <>
          <MessagesPage onBackToAccount={handleGoToAccount} />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "about" ? (
        <>
          <AboutPage onGoToCatalog={handleGoToCatalog} />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : view === "home" ? (
        <>
          <HomePage
            categories={categoryTree}
            onSelectCategory={handleSelectCategory}
            onGoToCatalog={handleGoToCatalog}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      ) : (
        <>
          <CatalogPage
            categoryTree={categoryTree}
            products={products}
            selectedCategory={selectedCategory}
            query={query}
            loading={loading}
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
            onOpenProduct={handleOpenProduct}
          />
          <SiteFooter
            onSelectCategory={handleSelectCategory}
            onSearch={handleSearch}
          />
        </>
      )}
    </div>
  );
}
