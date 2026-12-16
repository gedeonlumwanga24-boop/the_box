# Architecture — The Box

## Vue d'ensemble

Monorepo npm workspaces : une API NestJS + un frontend React/Vite, une base PostgreSQL.

```
Navigateur ──► Frontend (Vite dev :4173 / nginx :4173 prod)
                  │  /api/v1/* et /uploads/* (prod via proxy nginx)
                  ▼
              Backend NestJS (:3001)
                  │  Prisma
                  ▼
              PostgreSQL (:5433 → service postgres:5432)
```

## Backend — `apps/backend/src/modules/`

| Module | Rôle | Gardes |
|---|---|---|
| `auth` | Login email/mdp (scrypt), Google OAuth (state anti-CSRF), JWT Ed25519 15min + refresh opaque 30j (cookie HttpOnly, rotation + detection reutilisation), sessions multi-appareils, profil | Public (login/register/google/refresh) + `AuthGuard` (me/profile/sessions/logout-all) - voir docs/AUTH.md |
| `catalog` | Catégories (arbre parent/enfant), produits, config du site (hero, textes) | Public |
| `orders` | Création commande (prix serveur, stock transactionnel), historique client, paiement PawaPay, webhook, suivi par `trackingToken` | `AuthGuard` + route publique `/orders/tracking/:token` |
| `messages` | Messagerie client ↔ admin (bulles, non-lus, réponses admin) | `AuthGuard` |
| `admin` | Dashboard, produits, catégories, commandes, paiements, clients, messages, erreurs, config, uploads, administrateurs, audit | `AdminGuard` partout |
| `audit` | Interceptor : journalise chaque mutation admin (acteur, action, IP, statut) | Interne |

### Points transverses

- **`ErrorLogFilter`** (APP_FILTER) : toute exception ≥500 est enregistrée dans `error_logs` sans bloquer la réponse
- **`ThrottlerGuard`** (APP_GUARD) : 300 req/min global, 10/min sur `/auth/login` + `/auth/register`
- **`helmet`** : CSP, X-Frame-Options, CORP `cross-origin` (requis pour les médias cross-port)
- **CORS** : origines limitées à `FRONTEND_URL`

## Machine à états — commande

### `paymentStatus` (paiement)

```
non_paye ──► en_verification ──► payee        (site : PawaPay automatique)
    │              │
    │              └──► refusee              (échec PawaPay)
    │
    └──► payee / refusee                     (WhatsApp : validation manuelle admin)
```

### `statut` (livraison)

```
en_attente ──► payee (préparation) ──► expediee ──► terminee ──► livree
                    │
                    └──► annulee  (→ restock automatique des produits)
```

### Canaux

- **`site`** : paiement Mobile Money via PawaPay → automatique (webhook + polling + sync admin)
- **`whatsapp`** : commande enregistrée → client envoie le message WhatsApp (lien `/suivi/<token>`) → admin valide/refuse le paiement manuellement

## Frontend — `apps/web/src/features/`

| Dossier | Contenu |
|---|---|
| `client/` | Storefront : catalogue, produit, panier, checkout, paiement, suivi `/suivi/:token`, envoi WhatsApp, compte, messagerie, auth (email + Google) |
| `admin/` | Dashboard (KPIs + Chart.js), produits, catégories, commandes/paiements, clients, messages, erreurs, config, administrateurs, journal d'audit |
| `shared/` | `api.ts` (client HTTP, `apiBase`/`apiOrigin`) |

### État client (localStorage)

- `auth-store` : access token en memoire + refresh cookie HttpOnly, intercepteur 401 single-flight (voir docs/AUTH.md)
- `cart-store` : panier
- `profile-store` : profil de livraison

### Routes côté client (SPA, hash + pathname)

- `/` catalogue · `/suivi/:token` suivi commande public · `/#admin` espace admin · `/#auth-callback` retour OAuth

## Base de données — tables principales

`users` (+`token_expires_at` legacy), `user_sessions` (refresh tokens hashes, familles, revocation), `clients`, `categories`, `produits`, `paniers`/`panier_items`, `commandes`/`commande_produit`, `messages`, `notifications`, `error_logs`, `admin_audit_logs`, `cache` (+`cache_locks`, `jobs` — legacy)

## Sécurité (rappel)

- Mots de passe : scrypt + sel
- Tokens : opaques aléatoires 32o, stockés **hachés**, expiration 30j
- Admin : `AdminGuard` (role=admin) sur toutes les routes `/admin/*`
- Uploads : AdminGuard + whitelist extensions + magic bytes
- SQL : uniquement via Prisma/`Prisma.sql` paramétré
