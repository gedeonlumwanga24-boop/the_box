# RAPPORT D'AUDIT TECHNIQUE ET PLAN DE DÉPLOIEMENT EN PRODUCTION — THE_BOX / STEPORA SUR RENDER

**Date d'audit : 16 décembre 2026** — audit réalisé sur le code réel du dépôt `the_box` (branche `main`, commit `7d2020a`).
Toutes les conclusions marquées **CONFIRMÉ** ont été vérifiées directement dans les fichiers.

---

## 1. RÉSUMÉ EXÉCUTIF

The Box est une application e-commerce full-stack mature : monorepo npm workspaces, backend NestJS 12 + Prisma/PostgreSQL, frontend React 18 + Vite, Docker Compose fonctionnel, authentification JWT Ed25519 + refresh tokens avec sessions, back-office admin complet, commandes/paiements (WhatsApp manuel + scaffolding PawaPay).

**Verdict : PRÊT SOUS CONDITIONS.**

L'architecture est saine et le code est globalement propre, mais **quatre bloqueurs** doivent être traités avant la mise en production :

1. 🔴 **Secrets exposés dans l'historique Git** — des fichiers `.env` ont été commités par le passé (secrets Google, base de données, et potentiellement les clés JWT actuelles si un commit les a capturés). → Rotation des secrets + nettoyage d'historique recommandés.
2. 🔴 **`apps/backend/prisma/dev.db` est versionné** — artefact SQLite legacy à retirer du suivi Git.
3. 🟠 **Uploads en filesystem local** — sur Render, sans disque persistant, toutes les images produits sont perdues à chaque déploiement.
4. 🟠 **Webhook PawaPay non authentifié** — le handler fait confiance au body de la requête (correctif connu, volontairement reporté).

---

## 2. PRÉSENTATION DE L'ARCHITECTURE

```
┌────────────────────────────────────────────────────────────┐
│  Monorepo npm workspaces (package.json racine)             │
│                                                            │
│  apps/web      React 18 + Vite 5 + Tailwind 4 + Chart.js   │
│    └─ 2 espaces : boutique (client) + /#admin (admin)      │
│                                                            │
│  apps/backend  NestJS 12 + Prisma 5.22 + PostgreSQL        │
│    └─ modules : auth, catalog, orders, messages, admin,    │
│       audit, webhooks                                      │
│                                                            │
│  Infra : docker-compose (postgres + backend + frontend     │
│          nginx), migrations Prisma automatiques au boot    │
└────────────────────────────────────────────────────────────┘
```

**Flux de données** : navigateur → nginx (prod Docker) ou Vite (dev) → `/api/v1/*` → NestJS → Prisma → PostgreSQL. Médias : `/uploads/*` servis statiquement par NestJS depuis `apps/backend/uploads/`.

---

## 3. AUDIT DU MONOREPO

| Élément | Constat | Statut |
|---|---|---|
| npm workspaces | `"workspaces": ["apps/*"]` racine, lockfile unique à la racine | CONFIRMÉ |
| Scripts racine | `web:dev`, `api:dev`, `docker:up`, etc. | CONFIRMÉ |
| Build indépendant | `npm run build --workspace @thebox/web` / `@thebox/backend` fonctionnent seuls | CONFIRMÉ |
| Dépendances partagées | Aucune dépendance partagée entre apps — les workspaces servent surtout au hoisting | CONFIRMÉ |
| Fichiers générés versionnés | `apps/backend/tsconfig.tsbuildinfo` est **tracké** (bruit dans Git) | À CORRIGER (mineur) |
| Chemins relatifs | `uploadsDir = join(process.cwd(), "uploads")` → dépend du WORKDIR ; cohérent en Docker (`/app/apps/backend/uploads`) et en dev (`apps/backend/uploads`) | CONFIRMÉ |

**Conséquence pour Render** : le contexte de build doit être la **racine du dépôt** (le lockfile et les workspaces l'exigent), pas `apps/backend` ou `apps/web` isolément.

---

## 4. AUDIT BACKEND NESTJS

| Élément | Valeur réelle | Statut |
|---|---|---|
| Version NestJS | `^12.0.0` | CONFIRMÉ |
| Version Node | `node:22-slim` (Docker) ; Node 24 en local | CONFIRMÉ |
| Build | `nest build` → `apps/backend/dist/` | CONFIRMÉ |
| Start prod | `node dist/main` (script `start:prod`) | CONFIRMÉ |
| Port | `process.env.PORT \|\| 3001` — **Render injecte `PORT` automatiquement → compatible sans changement** | CONFIRMÉ |
| Bind | `app.listen(port)` sans host → Node écoute sur toutes les interfaces (`::`/`0.0.0.0`) par défaut → **OK pour Render** | CONFIRMÉ |
| Préfixe API | `/api/v1` global | CONFIRMÉ |
| CORS | `FRONTEND_URL` (liste séparée par virgules) + `credentials: true` | CONFIRMÉ |
| Helmet | Global, `crossOriginResourcePolicy: cross-origin` (requis pour les images cross-origin) | CONFIRMÉ |
| Rate limiting | `ThrottlerGuard` global 300/min + 10/min sur login/register + 30/min refresh | CONFIRMÉ |
| Uploads | Multer diskStorage + whitelist extensions **+ magic bytes** | CONFIRMÉ |
| Migrations | `npx prisma migrate deploy` dans le CMD Docker au démarrage | CONFIRMÉ |
| Health check | Pas d'endpoint `/health` dédié — le healthcheck Docker utilise `GET /api/v1/catalog/config` (publique) | RECOMMANDATION : ajouter `/health` léger |
| Prisma client | `binaryTargets = ["native", "debian-openssl-3.0.x", "linux-musl-openssl-3.0.x"]` — couvre l'image `node:22-slim` (Debian) | CONFIRMÉ |
| OpenSSL | Installé dans le stage runner (requis par le moteur Prisma) | CONFIRMÉ |
| Logs | NestJS Logger + `ErrorLogFilter` global (erreurs 500 → table `error_logs`) | CONFIRMÉ |
| Secrets | Aucun secret en dur ; tout via `ConfigService`/`process.env` | CONFIRMÉ |

**Incompatibilités Render** : aucune bloquante identifiée. Points d'attention :
- Le CMD exécute `prisma generate && migrate deploy` à **chaque démarrage** — OK en mono-instance ; en multi-instance, deux boots simultanés peuvent entrer en concurrence sur les migrations (Prisma n'est pas lock-safe multi-process). → Prévoir une **Pre-Deploy Command** ou une seule instance.
- `migrate deploy` en CMD = les migrations tournent aussi au redémarrage — idempotent, sans danger.

---

## 5. AUDIT FRONTEND REACT + VITE

| Élément | Valeur réelle | Statut |
|---|---|---|
| Build | `tsc -b && vite build` → `apps/web/dist/` | CONFIRMÉ |
| URL API | `VITE_API_URL` — **seule variable `VITE_*` du projet**, injectée au build via ARG Docker | CONFIRMÉ |
| Secrets frontend | **Aucun secret** dans le bundle — vérifié : pas de clé API, token ou mot de passe côté client | CONFIRMÉ |
| Routage | Hash-based (`/#admin`, `/#auth-callback`, `/suivi/:token`) → **pas de React Router**, pas de rewrite nécessaire pour le SPA | CONFIRMÉ |
| Client HTTP | `fetch` maison (`api.ts`) : `credentials: "include"`, intercepteur 401 single-flight + rejeu | CONFIRMÉ |
| Auth storage | Access token **en mémoire uniquement** ; refresh en cookie HttpOnly | CONFIRMÉ |
| URLs en dur | `apiBase` défaut `http://localhost:3001/api/v1` (dev) ; prod = `/api/v1` same-origin ou URL absolue | CONFIRMÉ |
| Static Site Render | Compatible : `npm ci && npm run build --workspace @thebox/web`, publish `apps/web/dist` | CONFIRMÉ |

**⚠️ Point critique pour Render Static Site** : un Static Site **ne peut pas proxyfier** `/api` → il faut builder avec `VITE_API_URL=https://<api>.onrender.com/api/v1` (URL absolue). Le cookie refresh traversera alors les sous-domaines `*.onrender.com` — voir §12.

---

## 6. AUDIT BASE DE DONNÉES & PRISMA

| Élément | Constat | Statut |
|---|---|---|
| Provider | `postgresql`, `url = env("DATABASE_URL")` | CONFIRMÉ |
| Prisma | `^5.17.0` installé, client généré `5.22.0` | CONFIRMÉ |
| PostgreSQL requis | 16 en local (Docker `postgres:16-alpine`) ; Render propose PostgreSQL 16/17 managé | CONFIRMÉ |
| `dev.db` | **`apps/backend/prisma/dev.db` (SQLite) est TRACKÉ dans Git** — artefact legacy de l'ancien schéma Prisma, inutilisé (provider = postgresql) | 🔴 À CORRIGER : `git rm --cached` + suppression |
| DIRECT_URL | Non utilisé (pas de migrations shadow DB distinctes) | CONFIRMÉ |
| Pool de connexions | Prisma par défaut — OK pour Render Postgres managé | CONFIRMÉ |
| Migrations | 4 migrations : `init_clean_postgres_schema`, `add_order_tracking_token`, `add_token_expiry`, `add_user_sessions` | CONFIRMÉ |
| Cohérence schéma/migrations | Le schéma Prisma et les migrations sont alignés (vérifié lors de la migration `user_sessions` appliquée avec succès) | CONFIRMÉ |
| `migrate deploy` | **Correct pour la prod** — jamais `migrate reset`/`migrate dev` en production | CONFIRMÉ |
| Multi-instance migrations | `migrate deploy` au boot CMD : risque de concurrence si >1 instance démarre simultanément → **limiter à 1 instance ou Pre-Deploy Command** | À CORRIGER (config) |
| Sauvegarde | Render Postgres payant = backups automatiques + PITR ; **free tier = aucune backup, expire à 30j** | À VÉRIFIER (plan choisi) |
| Restauration | Export/import via `pg_dump`/`pg_restore` ou PITR Render | RECOMMANDATION : tester une restauration avant ouverture |
| Perte de données | Risque principal : uploads locaux (filesystem éphémère) + free Postgres expirant | 🔴 Voir §14 |

---

## 7. AUDIT GIT & GITHUB

| Élément | Constat | Statut |
|---|---|---|
| `.gitignore` | Correct : `node_modules/`, `dist/`, `.env`, `.env.*` (sauf `.env.example`), `uploads/`, `*.log` | CONFIRMÉ |
| `.dockerignore` | Correct : exclut `**/.env`, `**/node_modules`, `**/dist`, `apps/backend/uploads` | CONFIRMÉ |
| **Secrets dans l'historique** | 🔴 **Des fichiers `.env` ont été commités** (visibles dans l'historique : commits `0f843c1`, `3742298`, `1dd7e99`, `814b93f`, `135b0bd`). Même s'ils sont retirés aujourd'hui, **les secrets restent récupérables dans l'historique Git** (Google client secret, identifiants DB, et toute valeur JWT/pepper jamais commitée) | 🔴 CRITIQUE |
| `node_modules` dans l'historique | Le commit `0f843c1` montre `node_modules/` versionné autrefois — repo alourdi mais purgé depuis | À CORRIGER (hygiène) |
| `dev.db` tracké | Voir §6 | 🔴 À CORRIGER |
| `tsconfig.tsbuildinfo` | Tracké — devrait être ignoré | À CORRIGER (mineur) |
| Branche | `main` unique, commits français en majuscules, push direct | CONFIRMÉ |
| Un seul dépôt | **Oui, un seul repo GitHub gère les deux apps** — c'est le modèle standard monorepo ; Render déploie chaque service depuis le même repo avec des root directories différents | CONFIRMÉ |

**Recommandation Git professionnelle** :
- Stratégie : `main` protégée + branches `feature/*` + Pull Requests (idéal) ; en pratique actuelle, commits directs sur `main` — acceptable pour un projet solo, à durcir si l'équipe grandit.
- **Action urgente** : purger l'historique (`git filter-repo` ou BFG) OU au minimum **rotation de tous les secrets** ayant pu être exposés (Google OAuth secret, mots de passe DB, `REFRESH_TOKEN_PEPPER`, clés JWT si jamais commitées).
- Activer la **protection de branche** GitHub sur `main` (PR requise + status checks) avant le déploiement auto.

---

## 8. ARCHITECTURE RENDER RECOMMANDÉE

### Comparaison des options

| Option | Description | Avantages | Inconvénients |
|---|---|---|---|
| **A. Services séparés** (recommandée) | Backend = Web Service Docker ; Frontend = Static Site ; DB = Render Postgres | Simple, standard, frontend gratuit, scaling indépendant | CORS + cookies cross-sous-domaines à configurer |
| **B. Tout-en-un Docker** | Backend + frontend nginx dans un seul Web Service Docker (comme docker-compose) | Same-origin total, cookies triviaux, un seul déploiement | Image plus lourde, scaling couplé, rebuild complet à chaque modif front |
| **C. render.yaml (Blueprint)** | Fichier déclaratif à la racine définissant les 3 services | Infrastructure-as-code, un clic déploie tout | À maintenir en plus du code |

### ✅ Architecture recommandée : **Option A + render.yaml**

```
GitHub the_box (main)
   │
   ├──► thebox-api    Web Service · Runtime Docker · context=racine
   │                  Dockerfile apps/backend/Dockerfile (target runner)
   │                  + Render Disk 1GB → /app/apps/backend/uploads
   │
   ├──► thebox-web    Static Site · Root=racine · build workspace web
   │                  publish apps/web/dist · VITE_API_URL absolue
   │
   └──► thebox-db     PostgreSQL managé (Basic)
```

**Pourquoi pas l'option B** : le frontend est déjà un Static Site parfait pour Render (CDN, HTTPS, rewrite SPA natif) — le payer en Docker n'apporte rien. Les cookies cross-sous-domaines `*.onrender.com` fonctionnent (voir §12).

### Monorepo sur Render — Approche A vs B

| | Approche A (Root Directory) | Approche B (render.yaml) |
|---|---|---|
| Config | Manuelle dans le dashboard par service | `render.yaml` versionné dans Git |
| Build context | **Doit rester la racine** (workspaces !) — le "Root Directory" Render ne doit PAS être `apps/backend` sinon `npm ci` casse | Idem : `rootDir` par service, mais le contexte Docker = racine |
| Reproductibilité | Config dashboard non versionnée | ✅ Tout est dans Git |
| Recommandation | Pour démarrer vite | **Pour la prod** — versionne l'infra |

⚠️ **Piège monorepo** : sur Render, pour le backend Docker, le *Docker Context* doit être la **racine du repo** (le Dockerfile copie `package.json` racine + `apps/*/package.json`). Ne pas mettre `apps/backend` comme root directory pour le service Docker.

---

## 9. COMMANDES DE DÉPLOIEMENT EXACTES

### Backend — `thebox-api` (Web Service, Runtime: Docker)

| Paramètre | Valeur | Justification |
|---|---|---|
| Repository | `gedeonlumwanga24-boop/the_box` | — |
| Environment | **Docker** | Dockerfile multi-stage existe et fonctionne |
| Dockerfile Path | `apps/backend/Dockerfile` | — |
| Docker Context | `.` (racine) | workspaces npm l'exigent |
| Docker Target | `runner` | ⚠️ Le Dockerfile a `dev` en dernier stage — **spécifier target `runner`** ou Render build la dernière stage (`dev` = mauvais !). **À CORRIGER : inverser l'ordre des stages ou documenter** |
| Pre-Deploy Command | `npx prisma migrate deploy` (depuis `/app/apps/backend`) | Alternative au CMD — **recommandé** pour éviter la concurrence multi-instance ; nécessite que le CMD ne migrate plus (ou le laisser, idempotent) |
| Start Command | (CMD du Dockerfile : `prisma generate && migrate deploy && node dist/main.js`) | Fallback si pas de pre-deploy |
| Health Check Path | `/api/v1/catalog/config` | Endpoint public GET existant (200) |
| Instance | Starter $7 (0,5 CPU/512MB) min — **pas de free tier pour la persistance uploads** | Le free spin-down + FS éphémère ne conviennent pas à la prod e-commerce |
| Disk | 1 GB → mount `/app/apps/backend/uploads` | $0.25/GB/mois — **obligatoire** sinon images perdues |

### Frontend — `thebox-web` (Static Site)

| Paramètre | Valeur | Justification |
|---|---|---|
| Repository | même repo | — |
| Root Directory | `.` (racine) ou `apps/web` — **voir note** | Le build a besoin du lockfile racine → **root = racine**, build via workspace |
| Build Command | `npm ci && npm run build --workspace @thebox/web` | `build` = `tsc -b && vite build` (package.json web) |
| Publish Directory | `apps/web/dist` | sortie Vite |
| Env (build) | `VITE_API_URL=https://thebox-api.onrender.com/api/v1` | ⚠️ **URL absolue obligatoire** — pas de proxy sur Static Site |
| Rewrite Rules | `/* → /index.html` (SPA) | Le routing est par hash → strictement inutile mais inoffensif ; Render le fait automatiquement pour les SPA |

**Note Root Directory** : si Render impose `apps/web` comme root, le `npm ci` échouera (pas de lockfile local) → workaround : build command `cd ../.. && npm ci && npm run build --workspace @thebox/web` ou garder root=racine. **À TESTER** — c'est le point le plus fragile du montage monorepo.

### Base — `thebox-db` (PostgreSQL)

| Paramètre | Valeur |
|---|---|
| Plan | Basic-256mb ($6) minimum, Basic-1gb ($19) recommandé |
| Région | Frankfurt (proche RDC/Europe, latence correcte) |
| `DATABASE_URL` | fournie par Render → variable d'env backend |

---

## 10. INVENTAIRE DES VARIABLES D'ENVIRONNEMENT

Inventaire réel extrait du code (`ConfigService`/`process.env`/`import.meta.env`) — **aucune variable inventée**.

### Backend — à définir sur `thebox-api` (Render → Environment)

| Variable | Obligatoire | Sensible | Valeur Render | Usage |
|---|---|---|---|---|
| `DATABASE_URL` | ✅ | ✅ | `postgresql://...@dpg-...render.com/...` (fournie) | Prisma |
| `PORT` | — | non | **injectée par Render** (ne pas définir) | `app.listen` |
| `NODE_ENV` | ✅ | non | `production` | Logs/comportements |
| `FRONTEND_URL` | ✅ | non | `https://thebox-web.onrender.com` (ou domaine custom) | CORS + redirects OAuth |
| `JWT_PRIVATE_KEY` | ✅ | ✅ | PEM Ed25519 base64 (**nouvelle paire à générer pour la prod**) | Signature access tokens |
| `JWT_PUBLIC_KEY` | ✅ | non | idem | Vérification |
| `JWT_ISSUER` | ✅ | non | `thebox-api` | claim `iss` |
| `JWT_AUDIENCE` | ✅ | non | `thebox-client` | claim `aud` |
| `JWT_ACCESS_TTL` | — | non | `15m` | durée access token |
| `REFRESH_TOKEN_TTL_DAYS` | — | non | `30` | durée session |
| `REFRESH_TOKEN_PEPPER` | ✅ | ✅ | **nouvelle valeur aléatoire 32+ bytes** | hash refresh tokens |
| `AUTH_COOKIE_NAME` | — | non | `thebox_refresh` | nom cookie |
| `AUTH_COOKIE_SECURE` | ✅ | non | **`true`** (HTTPS Render) | cookie Secure |
| `AUTH_COOKIE_SAME_SITE` | ✅ | non | `lax` (voir §12) | cookie SameSite |
| `GOOGLE_CLIENT_ID` | ✅ | partiel | ID public OAuth | Google login |
| `GOOGLE_CLIENT_SECRET` | ✅ | ✅ | **rotation recommandée** (exposé dans l'historique) | Google login |
| `GOOGLE_REDIRECT_URI` | ✅ | non | `https://thebox-api.onrender.com/api/v1/auth/google/callback` | OAuth callback — **à ajouter dans Google Cloud Console** |
| `PAWAPAY_BASE_URL` | conditionnel | non | `https://api.pawapay.io` (prod) ou sandbox | paiements |
| `PAWAPAY_API_TOKEN` | conditionnel | ✅ | token PawaPay | paiements |
| `PAWAPAY_CALLBACK_URL` | conditionnel | non | `https://thebox-api.onrender.com/api/v1/webhooks/pawapay` | webhook |
| `PAWAPAY_CURRENCY` | — | non | `CDF` | paiements |
| `PAWAPAY_FEE_PERCENTAGE` | — | non | `2.0` | frais |

### Frontend — build `thebox-web`

| Variable | Valeur |
|---|---|
| `VITE_API_URL` | `https://thebox-api.onrender.com/api/v1` — **seule variable, publique par nature, aucun secret** |

### Docker/Compose (local uniquement — non utilisé sur Render)

`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, `FRONTEND_URL` (racine `.env`).

---

## 11. AUDIT AUTHENTIFICATION & COOKIES

| Aspect | État réel | Statut |
|---|---|---|
| Access token | JWT Ed25519 (EdDSA), 15 min, claims `sub/iss/aud/jti/iat/exp`, en mémoire JS | CONFIRMÉ |
| Refresh token | opaque 384 bits, cookie HttpOnly, hash SHA-256+pepper, 30j | CONFIRMÉ |
| Rotation | Atomique en transaction PostgreSQL | CONFIRMÉ |
| Révocation | Par session, par famille (reuse detection), globale (`logout-all`), suppression admin | CONFIRMÉ |
| Cookie `Secure` | Configurable via `AUTH_COOKIE_SECURE` — **mettre `true` en prod** | À CONFIGURER |
| Cookie `SameSite` | `lax` par défaut | ✅ correct pour ce cas (voir ci-dessous) |
| Cookie `Path` | `/api/v1/auth` — n'expose le refresh qu'aux routes auth | CONFIRMÉ |
| CORS | `FRONTEND_URL` + `credentials:true` — pas de `*` | CONFIRMÉ |
| CSRF | OAuth `state` ✅ ; cookie SameSite=Lax + endpoints JSON → risque CSRF faible (pas de cookie de session sur les routes métier — seul le refresh est en cookie, et `/auth/refresh` exige le cookie → une attaque CSRF sur refresh est possible mais sans impact : elle renverrait un token à l'attaquant ? Non — la réponse reste chez la victime, le cookie n'est pas lisible. Risque résiduel faible) | FAIBLE |
| HTTPS | Render fournit TLS automatique | CONFIRMÉ |

### Scénarios de domaines

| Architecture | Cookie SameSite | Fonctionne ? |
|---|---|---|
| `thebox-web.onrender.com` + `thebox-api.onrender.com` | **`lax`** | ✅ Oui — même site (`onrender.com` = même eTLD+1), HTTPS des deux côtés → "same-site" → cookie envoyé même en fetch cross-origin |
| `app.stepora.com` + `api.stepora.com` | **`lax`** | ✅ Oui — même site (`stepora.com`) |
| Domaines totalement différents (`a.com` + `b.com`) | `lax` | ❌ Cookie bloqué → il faudrait `SameSite=None; Secure` — **déconseillé**, préférer des sous-domaines d'un même domaine |
| Tout-en-un (nginx proxy same-origin) | `lax`/`strict` | ✅ Le plus simple mais option B non retenue |

**Recommandation** : domaines `*.onrender.com` ou `app./api.stepora.com` + `SameSite=Lax` + `Secure=true`. **Ne jamais mettre `SameSite=None`** sauf nécessité prouvée.

---

## 12. AUDIT SÉCURITÉ GÉNÉRAL

| Domaine | État | Risque | Correction |
|---|---|---|---|
| HTTPS | TLS auto Render | — | — |
| CORS | Restreint à `FRONTEND_URL`, credentials OK | FAIBLE | — |
| CSRF | OAuth state ✅, SameSite=Lax, pas de session cookie sur routes métier | FAIBLE | Optionnel : token CSRF sur `/auth/refresh` |
| XSS | Pas de `dangerouslySetInnerHTML`, token en mémoire | FAIBLE | — |
| Validation entrées | class-validator présent (bien que usage à vérifier par endpoint) | MOYEN | Auditer chaque DTO |
| Helmet | ✅ global | — | — |
| Rate limiting | ✅ auth strict | — | — |
| Erreurs | `ErrorLogFilter` → `error_logs` + admin errors page | — | — |
| Secrets | `.env` gitignoré MAIS **historiquement commités** | 🔴 CRITIQUE | Rotation + purge historique |
| PostgreSQL | Render managé, mot de passe fort à définir | FAIBLE | Ne jamais exposer le port DB publiquement (Render : connexion externe optionnelle — la désactiver) |
| Webhooks PawaPay | 🔴 `handleWebhook` fait confiance au `body.status` — **n'importe qui peut marquer une commande payée** en appelant l'endpoint avec un `depositId` connu | 🔴 ÉLEVÉ | Vérifier le statut via `pawapay.getDepositStatus(depositId)` dans le webhook au lieu du body (correctif connu, reporté) |
| Permissions admin | `AdminGuard` sur toutes les routes `/admin/*`, rôles vérifiés serveur | — | — |
| IDOR | Commandes/messages filtrés par `userId` | — | — |
| Uploads | Whitelist + magic bytes + AdminGuard | FAIBLE | Servis publiquement (normal pour images produits) ; ajouter `Content-Disposition` si fichiers sensibles un jour |

---

## 13. STOCKAGE DES FICHIERS (UPLOADS)

| Solution | Prix | Persistance | Simplicité | Verdict |
|---|---|---|---|---|
| **Render Persistent Disk** | $0.25/GB/mois (1GB ≈ $0.25) | ✅ | ⭐⭐⭐ Aucune modif code — bind mount sur `/app/apps/backend/uploads` | **Recommandé pour démarrer** |
| Cloudinary | Free tier 25GB | ✅ | ⭐⭐ Nécessite refonte upload (API Cloudinary) | Bien plus tard si CDN images souhaité |
| S3/R2 | ~$0.015/GB + requêtes | ✅ | ⭐⭐ Refonte upload + URLs signées | Pour la croissance |
| Filesystem seul | $0 | ❌ Éphémère sur Render | — | **Inutilisable en prod** |

**Recommandation** : Render Disk 1-5 GB maintenant (zéro refonte), migration S3/Cloudinary quand le catalogue grossit. Les 21 MB actuels / 35 fichiers tiennent dans 1 GB.

---

## 14. AUDIT DOCKER

| Élément | Constat | Statut |
|---|---|---|
| Backend Dockerfile | Multi-stage (deps→build→prod-deps→runner `node:22-slim`), Prisma generate + migrate deploy au CMD, OpenSSL installé | CONFIRMÉ |
| ⚠️ Stage order | `dev` est le **dernier stage** → un `docker build` sans `--target` produit l'image dev. Render doit spécifier target `runner` ou le Dockerfile doit être réordonné | 🔴 À CORRIGER |
| Web Dockerfile | Multi-stage Vite→nginx, ARG `VITE_API_URL`, nginx.conf proxy `/api`+`/uploads`+SPA | CONFIRMÉ (utile seulement si option B) |
| `.dockerignore` | Exclut `.env`, `node_modules`, `dist`, `uploads` | CONFIRMÉ |
| Secrets dans images | Aucun — env_file au runtime | CONFIRMÉ |
| Reproductibilité | `npm ci` + lockfile → builds reproductibles | CONFIRMÉ |
| Healthchecks | docker-compose en a ; Render utilise le Health Check Path | CONFIRMÉ |
| **Docker vs natif Render** | Backend : **Docker recommandé** (Dockerfile éprouvé, Prisma/OpenSSL déjà gérés). Frontend : **natif Static Site** (pas de conteneur nécessaire). Alternative full-natif : `npm ci && nest build && node dist/main` sans Docker — possible mais il faudrait reproduire l'install OpenSSL pour Prisma → Docker plus sûr | RECOMMANDATION |

---

## 15. AUDIT PAIEMENTS (PawaPay)

| Élément | État | Statut |
|---|---|---|
| Intégration | `PawaPayService` : `POST /v2/deposits`, MMO + phoneNumber + provider, montant + frais % | CONFIRMÉ |
| Sandbox/Prod | `PAWAPAY_BASE_URL` configurable ; token sandbox actuellement invalide (`AUTHENTICATION_ERROR` connu) | À VÉRIFIER |
| Webhook | `POST /webhooks/pawapay` — **accepte le body sans vérification de signature ni re-vérification API** | 🔴 ÉLEVÉ (voir §12) |
| Idempotence | `pawapayDepositId` unique par dépôt ; transitions `en_verification → payee/refusee` gardées | PARTIEL |
| Statut polling | `getDepositStatus` existe et est utilisé pour la vérification manuelle (`/orders/:id/pay/status`) — **le webhook devrait l'utiliser aussi** | RECOMMANDATION |
| Montants | Total recalculé serveur, frais ajoutés côté PawaPay | CONFIRMÉ |
| Sandbox→prod | Changer `PAWAPAY_BASE_URL` + `PAWAPAY_API_TOKEN` + `PAWAPAY_CALLBACK_URL` (URL publique HTTPS obligatoire — Render la fournit) | À CONFIGURER |
| WhatsApp | Flux manuel complet : commande → envoi WhatsApp → suivi → validation admin | CONFIRMÉ |

**⚠️ Avant ouverture au public** : corriger le webhook (re-vérifier via API PawaPay), tester un dépôt sandbox complet, et décider PawaPay vs SASPAY (mentionné comme alternative).

---

## 16. AUTRES FONCTIONNELS

| Besoin | État | Action Render |
|---|---|---|
| E-mails | **Aucun service d'envoi** (pas de SMTP/Resend) — notifications = table interne + page admin | Aucun requis ; optionnel : Resend/SendGrid si emails souhaités |
| Google OAuth | Fonctionnel ; callback doit être ajouté dans Google Cloud Console avec l'URL Render | Configurer `GOOGLE_REDIRECT_URI` + console Google |
| Notifications | Table `notifications` + endpoints — UI client à vérifier | Aucun |
| Tâches planifiées | **Aucune** (pas de cron — le polling statut PawaPay est manuel/bouton) | Render Cron Jobs **non requis** actuellement ; à prévoir si relances auto voulues |
| Uploads | Disque local → voir §13 | Render Disk |
| Async | `void this.audit.log(...)` fire-and-forget — pas de queue | OK à cette échelle |
| Admin | Complet : produits, catégories, commandes, clients, messages, erreurs, config, admins, audit | — |

---

## 17. ESTIMATION DES COÛTS RENDER

Tarifs vérifiés sur render.com/pricing le **16/12/2026** : Web service Starter $7/mois (0,5 CPU/512MB), Postgres Basic-256mb $6/mois, Basic-1gb $19/mois, Static Site gratuit, Disk $0,25/GB/mois, bandwidth/pipeline inclus dans le workspace.

### Scénario A — Lancement économique (~$13-14/mois)

| Composant | Plan | Coût | Limite |
|---|---|---|---|
| `thebox-api` | Web Service Starter | $7 | 512MB RAM — suffisant NestJS+Prisma léger |
| `thebox-web` | Static Site | $0 | Illimité statique |
| `thebox-db` | Postgres Basic-256mb | $6 + storage ~$1.5 (5GB×$0.30) | 256MB RAM DB — juste pour démarrer |
| Disk uploads | 1 GB | $0.25 | ~40 fichiers actuels |
| **Total Render** | | **≈ $14.75/mois** | + domaine ~$10/an |

### Scénario B — Lancement professionnel (~$32/mois)

| Composant | Plan | Coût |
|---|---|---|
| `thebox-api` | Starter (ou 1c-2g $25 si lenteur) | $7-25 |
| `thebox-web` | Static Site | $0 |
| `thebox-db` | Postgres Basic-1gb | $19 + storage |
| Disk uploads | 5 GB | $1.25 |
| **Total** | | **≈ $27-45/mois** |

### Scénario C — Croissance (~$60-100/mois)

| Composant | Plan | Coût |
|---|---|---|
| `thebox-api` | 1c-2g ou 2c-4g + scaling | $25-85 |
| `thebox-db` | Basic-4gb | $75 |
| Disk | 10-20 GB ou migration S3 | $2.5-5 |
| **Total** | | **≈ $100+/mois** |

**Coûts externes hors Render** : nom de domaine (~$10-15/an), PawaPay/SASPAY (commission par transaction, contrat séparé), éventuellement service email.

---

## 18. PLAN DE DÉPLOIEMENT ÉTAPE PAR ÉTAPE

| # | Étape | Actions | Validation |
|---|---|---|---|
| 1 | **GitHub** | Protéger `main`, purger `.env` de l'historique ou accepter rotation | `git log` propre |
| 2 | **Secrets** | Rotation : Google secret, `REFRESH_TOKEN_PEPPER`, nouvelles clés JWT prod, mot de passe DB | nouveaux secrets dans Render uniquement |
| 3 | **Nettoyage** | `git rm --cached apps/backend/prisma/dev.db`, ignorer `tsconfig.tsbuildinfo`, corriger ordre stages Dockerfile backend (`runner` en dernier ou target explicite) | build local OK |
| 4 | **Builds locaux** | `npm run web:build` + `npm run api:build` + `docker compose build` | 0 erreur |
| 5 | **PostgreSQL Render** | Créer `thebox-db` Basic, région Frankfurt, noter `DATABASE_URL` | connexion test |
| 6 | **Backend Render** | New Web Service → Docker → context racine → Dockerfile `apps/backend/Dockerfile` target `runner` → env vars complètes → Disk 1GB sur `/app/apps/backend/uploads` | health check 200 |
| 7 | **Migrations** | `prisma migrate deploy` (pre-deploy ou CMD) — idempotent | tables créées |
| 8 | **Frontend Render** | New Static Site → build `npm ci && npm run build --workspace @thebox/web` → publish `apps/web/dist` → `VITE_API_URL` absolue | site accessible |
| 9 | **CORS/cookies** | `FRONTEND_URL=https://thebox-web.onrender.com`, `AUTH_COOKIE_SECURE=true`, `SAME_SITE=lax` | login + refresh OK cross-sous-domaines |
| 10 | **OAuth** | Ajouter `https://thebox-api.onrender.com/api/v1/auth/google/callback` dans Google Cloud Console | Google login OK |
| 11 | **Uploads** | Uploader une image test via admin → vérifier persistance après redeploy | fichier conservé |
| 12 | **Paiements** | Configurer PawaPay prod ou rester WhatsApp-only au lancement | test sandbox |
| 13 | **Tests prod** | Checklist §19 | tout vert |
| 14 | **Domaine** (optionnel) | `app.stepora.com` / `api.stepora.com` → DNS + TLS auto Render | HTTPS vert |
| 15 | **Ouverture** | Annoncer | — |

---

## 19. PLAN DE RETOUR ARRIÈRE

| Incident | Réaction | Limite |
|---|---|---|
| Build échoué | Render garde le dernier deploy sain → corriger + push | Automatique |
| Backend down | Rollback Render (2 derniers deploys seulement, même en free) ; `restart` d'abord | ⚠️ **Rollback ne défait PAS les migrations DB** — une migration destructrice n'est pas annulée par un rollback applicatif |
| Migration problématique | Restaurer depuis backup PITR Render (payant) ; sinon `pg_dump` pré-migration | **Toujours dump avant migration majeure** |
| DB injoignable | Vérifier `DATABASE_URL`, plan DB endormi (free tier), credentials | — |
| Perte fichiers | Si Disk → fichiers persistants ; sinon restaurer depuis backup local `apps/backend/uploads` (21MB, 35 fichiers — **faire une copie de sauvegarde hors Git**) | — |
| Cookies KO | Vérifier `AUTH_COOKIE_SECURE=true` + HTTPS + SameSite | — |
| Paiement échoué | Commandes restent `en_verification` → admin peut synchroniser/statuer manuellement ; WhatsApp reste fallback | — |
| Rollback données | PITR Render (rétention selon plan) ou restauration `pg_dump` | — |

---

## 20. CHECKLIST DE MISE EN PRODUCTION

### Backend
- [ ] Démarrage `node dist/main.js` sans erreur
- [ ] `GET /api/v1/catalog/config` → 200 (health check)
- [ ] Connexion PostgreSQL OK (logs Prisma)
- [ ] `POST /auth/login` → accessToken + cookie `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`
- [ ] `POST /auth/refresh` → rotation + nouveau cookie
- [ ] Réutilisation ancien refresh → 401 + famille révoquée
- [ ] `/auth/me`, `/auth/profile`, `/auth/sessions`, `/auth/logout-all` avec JWT
- [ ] `/admin/*` → 401 sans token, 403 avec token client, 200 avec admin
- [ ] Upload image admin → magic bytes OK, fichier sur Disk
- [ ] Webhook PawaPay (sandbox)

### Frontend
- [ ] `npm run build` OK, `dist/` généré
- [ ] Page d'accueil + catalogue + produit + panier
- [ ] Login email + Google + register
- [ ] Session restaurée après F5 (cookie → refresh → JWT)
- [ ] Panier → commande WhatsApp → page envoi → suivi
- [ ] Admin : login → dashboard → commandes → validation paiement
- [ ] Responsive mobile

### Sécurité
- [ ] HTTPS partout (cadeat TLS Render)
- [ ] Cookie Secure + HttpOnly + SameSite=Lax + Path restreint
- [ ] CORS refuse origine étrangère
- [ ] Rate limiting login (429 après 10/min)
- [ ] Secrets uniquement dans env vars Render (jamais dans Git)
- [ ] `.env` absent de l'historique ou secrets renouvelés

### E-commerce
- [ ] Catalogue public, images `/uploads` via `resolveMediaUrl`
- [ ] Panier → commande → total serveur correct
- [ ] Paiement WhatsApp manuel : validation admin → notification client
- [ ] Suivi `/suivi/<token>` public
- [ ] Statuts livraison complets

---

## 21. PROBLÈMES À RÉSOUDRE AVANT PRODUCTION

| # | Problème | Sévérité | Action |
|---|---|---|---|
| 1 | Secrets dans l'historique Git (`.env` commités autrefois) | 🔴 CRITIQUE | Rotation de tous les secrets + purge historique (`git filter-repo`) ou réécriture |
| 2 | `apps/backend/prisma/dev.db` versionné | 🟠 | `git rm --cached` + commit |
| 3 | Uploads filesystem éphémère | 🔴 | Render Disk obligatoire |
| 4 | Webhook PawaPay non authentifié | 🟠 | Re-vérifier via API dans le handler |
| 5 | Dockerfile backend : stage `dev` en dernier | 🟠 | Spécifier target `runner` sur Render ou réordonner |
| 6 | `tsconfig.tsbuildinfo` tracké | 🟡 | `.gitignore` |
| 7 | Pas d'endpoint `/health` dédié | 🟡 | Ajouter route légère (optionnel) |
| 8 | Migrations au boot CMD — concurrence multi-instance | 🟡 | 1 instance ou Pre-Deploy Command |
| 9 | Pas de service email | 🟡 | Optionnel (Resend) si emails souhaités |
| 10 | Tests automatisés absents | 🟡 | Suite e2e Jest recommandée avant scaling |
| 11 | Page « Appareils connectés » (sessions) non exposée en UI | 🟡 | Endpoints prêts, UI à créer |
| 12 | Token sandbox PawaPay invalide | 🟡 | Régénérer ou basculer SASPAY |

---

## 22. DÉCISIONS TECHNIQUES À PRENDRE

| Décision | Options | Recommandation |
|---|---|---|
| Frontend : Static Site vs Docker nginx | Static = gratuit + CDN ; Docker = same-origin cookies triviaux | **Static Site** + `VITE_API_URL` absolue (cookies `*.onrender.com` OK en SameSite=Lax) |
| Backend : Docker vs natif | Docker = Prisma/OpenSSL gérés ; natif = plus simple à debugger | **Docker** (Dockerfile éprouvé) |
| DB : Render Postgres vs externe (Neon/Supabase) | Render = intégré + PITR ; externe = parfois moins cher | **Render Postgres** pour cohérence |
| Uploads : Disk vs S3/Cloudinary | Disk = zéro refonte ; S3 = scalable CDN | **Disk maintenant**, S3 plus tard |
| Domaine : `*.onrender.com` vs custom | Custom = image pro + SEO | **Custom domaine** dès le lancement (`app./api.stepora.com`) — cookies SameSite=Lax OK |
| render.yaml vs config dashboard | yaml = versionné | **render.yaml** pour la prod |
| Plan de départ | Free vs payant | **Payant dès le jour 1** — free Postgres expire à 30j + FS éphémère = perte de données |

---

## 23. SYNTHÈSE FINALE

### THE_BOX / STEPORA est-il techniquement prêt à être déployé sur Render ?

## **PRÊT SOUS CONDITIONS**

**Justification :**

L'architecture (monorepo workspaces, NestJS Docker, Vite Static Site, Prisma/PostgreSQL, auth JWT+sessions) est **saine, propre et vérifiée** — le code fonctionne en local et en Docker Compose. Le backend NestJS est directement compatible avec Render (PORT auto, écoute sur toutes interfaces, migrations automatiques, healthcheck existant).

Cependant, **quatre conditions doivent être remplies avant l'ouverture au public** :

1. **Sécurité Git** — les secrets ont été exposés dans l'historique → rotation obligatoire de Google secret, pepper, clés JWT et mot de passe DB.
2. **Persistance uploads** — Render Disk obligatoire (filesystem éphémère sinon).
3. **Configuration Render** — `VITE_API_URL` absolue au build frontend, target Docker `runner`, env vars complètes, `AUTH_COOKIE_SECURE=true`, callback Google ajouté.
4. **Paiement** — webhook PawaPay à sécuriser (ou rester en WhatsApp-only au lancement, ce qui est un choix commercial valide).

Une fois ces points traités (représentant ~1 jour de travail), le déploiement Render est **une configuration, pas un développement** — le code est prêt.

---

### Sources
- Render : render.com/pricing, render.com/docs (tarifs vérifiés 16/12/2026)
- NestJS : docs officielles (listen/PORT)
- Prisma : docs officielles (migrate deploy, binaryTargets)
- Vite : docs officielles (variables `VITE_*`)
- Projet : inspection directe des fichiers listés en §3-§16
