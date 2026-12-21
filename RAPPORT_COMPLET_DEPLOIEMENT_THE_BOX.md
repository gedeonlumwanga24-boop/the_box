# RAPPORT COMPLET DE DÉPLOIEMENT — THE_BOX

**Date : 19 décembre 2026** — État du dépôt : `main` @ `7d2020a` (+ `docs/RAPPORT_DEPLOIEMENT_RENDER.md` non commité).
**Périmètre** : audit lecture seule du dépôt + consolidation de l'historique de déploiement. Aucune migration exécutée sur Render, aucun fichier de code modifié.

> **Légende** : ✅ CONFIRMÉ (vérifié dans le code/dépôt) · ⚠️ FOURNI PAR L'UTILISATEUR (non vérifiable ici — pas d'accès Render/GitHub) · ❓ INCONNU (à vérifier)

---

## 1. RÉSUMÉ EXÉCUTIF

The Box est un monorepo npm workspaces (NestJS 12 + Prisma/PostgreSQL backend, React 18 + Vite frontend) dockerisé et fonctionnel en local. La préparation Render a été engagée : base PostgreSQL créée, service backend Docker configuré, variables d'environnement injectées.

**Trois bloquants techniques identifiés dans le code, à corriger AVANT que le déploiement puisse aboutir :**

| # | Bloquant | Gravité | Preuve |
|---|---|---|---|
| 1 | **Health check Render `/healthz` → 404** : la route réelle est `GET /api/v1/health` (AppController), et `AppController` n'est **même pas enregistré** dans `AppModule` (aucun `controllers:`). La route n'existe donc pas du tout. | 🔴 Critique | `app.module.ts` sans `controllers`, `app.controller.ts` orphelin |
| 2 | **`migration_lock.toml` absent** du dossier migrations | 🟠 Élevé | `Test-Path` = False — `migrate deploy` peut refuser ou se comporter de façon imprévisible sur une base vierge |
| 3 | **Dockerfile backend : stage `dev` en dernier** — Render build la dernière stage par défaut → image de dev (nest watch) au lieu de `runner` (node dist) | 🔴 Critique | `apps/backend/Dockerfile` |

**Verdict actuel : NON PRÊT — mais à ~2 corrections près.** Le code métier est sain ; ce sont des problèmes de montage/déploiement, pas d'architecture.

---

## 2. ARCHITECTURE

```
GitHub main ──► Render
   ├── thebox_bd     PostgreSQL 18.7 Free · Virginia · expire 16/01/2027 ⚠️
   ├── backend svc   Web Service · Docker · context=. · Dockerfile apps/backend/Dockerfile ⚠️
   └── frontend      PAS ENCORE CRÉÉ (Static Site recommandé)

Stack : Node 24 local / node:22-slim image · NestJS 12 · Prisma 5.22 · React 18 · Vite 5 · PG via Docker local / Render managé
Auth : JWT Ed25519 (15 min, mémoire) + refresh opaque 30j (cookie HttpOnly SameSite=Lax Path=/api/v1/auth) + table user_sessions (rotation + famille)
```

---

## 3. ENVIRONNEMENT DE DÉVELOPPEMENT

| Outil | Version | Statut |
|---|---|---|
| Node.js | v24.14.1 | ✅ confirmé |
| npm | 11.11.0 | ✅ confirmé |
| Docker Engine | 29.9.2 | ✅ confirmé |
| Docker Compose | v5.6.1 | ✅ confirmé |
| Prisma / @prisma/client | 5.22.0 (dédoublonné) | ✅ confirmé (`npm ls`) |
| WSL 2 / Git | utilisés mais versions non re-vérifiées | ❓ |

---

## 4. HISTORIQUE CHRONOLOGIQUE DES OPÉRATIONS

| Phase | Opérations | État |
|---|---|---|
| A. Environnement | Node/npm/Docker installés, `hello-world` vérifié, stack locale fonctionnelle | ✅ |
| B. Dockerisation | `docker-compose.yml` (postgres+backend+frontend), `Dockerfile` backend multi-stage, `Dockerfile` web Vite→nginx, `.dockerignore`, healthchecks, bind mount uploads, `docker-compose.dev.yml` | ✅ fonctionnel en local |
| C. Durcissement sécu | helmet, CORS restreint, throttler, uploads magic-bytes, sessions JWT+refresh (commit `7d2020a`) | ✅ |
| D. Audit déploiement | `docs/RAPPORT_DEPLOIEMENT_RENDER.md` produit (non commité) | ✅ |
| E. Render | Base `thebox_bd` créée (PG 18.7 Free, Virginia, expire 16/01/2027) ; service backend créé (Docker, Free, auto-deploy) ; ~20 variables d'env injectées | ⚠️ partiel — health check `/healthz` incompatible (voir §1) |
| F. Frontend Render | **Non commencé** | ❌ |

---

## 5. CONFIGURATION DOCKER (état réel du dépôt)

| Fichier | Contenu vérifié | Problème |
|---|---|---|
| `apps/backend/Dockerfile` | deps → build (`prisma generate` + `nest build`) → prod-deps → **runner** (`node:22-slim` + openssl) → **dev** (dernier !) ; CMD `prisma generate && migrate deploy && node dist/main.js` | 🔴 `dev` en dernier = stage par défaut ; Render doit cibler `runner` ou réordonner |
| `apps/web/Dockerfile` | Vite build (ARG `VITE_API_URL`) → nginx, proxy `/api`+`/uploads`, SPA fallback | ✅ (inutile si Static Site choisi) |
| `docker-compose.yml` | 3 services, healthchecks, uploads bind mount `./apps/backend/uploads` | ✅ local |
| `.dockerignore` | exclut `**/.env`, `node_modules`, `dist`, `uploads` | ✅ |
| `main.ts` | helmet (CORP cross-origin), CORS `FRONTEND_URL`, static `/uploads`, préfixe `/api/v1`, `app.listen(PORT‖3001)` (toutes interfaces par défaut) | ✅ compatible Render |

---

## 6. CONFIGURATION RENDER (rapporté — non vérifiable ici)

### Base `thebox_bd` ⚠️
PostgreSQL **18.7**, région Virginia, plan **Free**, 1 GB, expire **16/01/2027**.
→ Conséquences free tier : **aucune sauvegarde**, **expiration à 30j+** (perte de données si oubli), connexions limitées. Acceptable pour tester, **pas pour la prod**.

### Service backend ⚠️
Repo `gedeonlumwanga24-boop/the_box`, branche `main`, Runtime **Docker**, Root Directory vide, Dockerfile `apps/backend/Dockerfile`, context `.`, command vide, pre-deploy vide, auto-deploy ON, compute **Free**, health check `/healthz`.

| Paramètre | Évaluation |
|---|---|
| Health check `/healthz` | 🔴 **404** — la route n'existe pas (cf. §1). Le deploy sera marqué failed ou le service redémarré en boucle |
| Free instance | ⚠️ spin-down 15 min + cold start ~1 min ; **filesystem éphémère → uploads perdus à chaque deploy/redémarrage** |
| Docker sans target | 🔴 si Render build le dernier stage → image `dev` (watch mode, pas de `dist` prêt) — à vérifier dans les logs de build Render |

---

## 7. VARIABLES D'ENVIRONNEMENT

### Injectées sur Render ⚠️ (configurée, non vérifiable)
`DATABASE_URL` (Internal), `NODE_ENV=production`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `JWT_ISSUER=thebox-api`, `JWT_AUDIENCE=thebox-client`, `JWT_ACCESS_TTL=15m`, `REFRESH_TOKEN_TTL_DAYS=30`, `REFRESH_TOKEN_PEPPER`, `AUTH_COOKIE_NAME=thebox_refresh`, `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAME_SITE=lax`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PAWAPAY_BASE_URL=https://api.sandbox.pawapay.io`, `PAWAPAY_API_TOKEN`, `PAWAPAY_CURRENCY=CDF`, `PAWAPAY_FEE_PERCENTAGE=2.0`.

### En attente ⚠️ — justifiées
| Variable | Pourquoi en attente |
|---|---|
| `FRONTEND_URL` | Dépend de l'URL publique du frontend (pas encore déployé) — CORS + redirects OAuth en dépendent |
| `BACKEND_PUBLIC_URL` | Idem — utilisé pour callbacks publics |
| `GOOGLE_REDIRECT_URI` | Doit être `https://<backend>.onrender.com/api/v1/auth/google/callback` — dépend de l'URL backend **et** doit être ajoutée dans Google Cloud Console |
| `PAWAPAY_CALLBACK_URL` | Doit être `https://<backend>.onrender.com/api/v1/webhooks/pawapay` — dépend de l'URL publique backend |

### Sécurité des secrets
- `.env` jamais commité actuellement ; `.env.example` sans secrets ✅
- ⚠️ **Historiquement**, des `.env` ont été commités (visibles dans `git log`) → rotation recommandée : Google secret (exposition passée), `REFRESH_TOKEN_PEPPER`, clés JWT — **confirmer que les valeurs Render sont des clés NOUVELLES, pas celles du `.env` local**
- `AUTH_COOKIE_SECURE=true` correct pour HTTPS Render ✅

---

## 8. AUDIT DES MIGRATIONS PRISMA

### État du dossier `apps/backend/prisma/migrations/` ✅

| Migration | Contenu | Tables |
|---|---|---|
| `20261105000000_init_clean_postgres_schema` | Schéma initial | ~26 CREATE/ALTER (users, clients, categories, produits, paniers, commandes, messages, notifications, error_logs, admin_audit_logs, cache…) |
| `20261209000000_add_order_tracking_token` | Colonne tracking | commandes |
| `20261214000000_add_token_expiry` | `token_expires_at` | users |
| `20261216000000_add_user_sessions` | Table sessions | user_sessions (+4 index + FK cascade) |

### `migration_lock.toml` — ❌ ABSENT (confirmé)
Le fichier `# provider = "postgresql"` n'existe pas. `prisma migrate deploy` **fonctionne sans lui** en pratique (le lock sert surtout à `migrate dev` et à la détection de changement de provider), mais son absence peut produire un warning et, sur certaines versions, un refus si Prisma le juge requis. **Recommandation : le créer** (contenu standard, 3 lignes) et le committer — il fait partie du dossier de migrations versionné.

### Cohérence schéma ↔ migrations ✅
`schema.prisma` (provider postgresql, `binaryTargets` natif+debian+musl) et les 4 migrations sont alignés — `user_sessions` correspond exactement au modèle `UserSession`. Appliquées avec succès en local et dans Docker.

### Stratégie base Render vierge
`CMD` du Dockerfile exécute `npx prisma generate && npx prisma migrate deploy && node dist/main.js` → au premier boot, les 4 migrations s'appliquent dans l'ordre sur la base vide. **Pas de `migrate reset` nécessaire ni souhaitable.** La table `_prisma_migrations` sera créée automatiquement par `migrate deploy` — c'est elle qui trace l'état ; l'ancienne table `migrations` (legacy Prisma <4) n'existe pas ici et n'est pas concernée.

### Multi-instance ⚠️
Si Render passe à >1 instance, `migrate deploy` au boot peut courir en concurrence → garder **1 instance** ou déplacer les migrations en **Pre-Deploy Command**.

---

## 9. PROBLÈMES & RISQUES — TABLEAU COMPLET

| # | Problème | Gravité | État | Solution |
|---|---|---|---|---|
| 1 | Health check `/healthz` → route inexistante | 🔴 Critique | Non commencé | Ajouter `AppController` dans `AppModule.controllers` (route = `/api/v1/health`) **et** changer le health check Render en `/api/v1/health` — ou ajouter une route `/healthz` hors préfixe |
| 2 | Stage `dev` dernier dans Dockerfile backend | 🔴 Critique | Non commencé | Spécifier target `runner` dans Render (Docker Target field) ou déplacer le stage `dev` avant `runner` |
| 3 | `migration_lock.toml` absent | 🟠 Élevé | Non commencé | Créer le fichier + commit |
| 4 | Free Postgres expire 16/01/2027, pas de backups | 🟠 Élevé | ⚠️ assumé | Dump régulier ou passer Basic-256mb ($6) avant expiration |
| 5 | Free web service : FS éphémère → uploads perdus | 🔴 Critique (prod) | Non commencé | Render Disk payant (requis avec instance payante) ou Cloudinary/S3 |
| 6 | `FRONTEND_URL`/`BACKEND_PUBLIC_URL`/`GOOGLE_REDIRECT_URI`/`PAWAPAY_CALLBACK_URL` non définies | 🟠 Élevé | En attente justifiée | Définir après URLs publiques connues |
| 7 | Google OAuth callback non enregistré côté Google | 🟠 Élevé | Non commencé | Ajouter URI dans Google Cloud Console + rotation secret |
| 8 | Webhook PawaPay non authentifié (confiance au body) | 🟠 Élevé | Connu/reporté | Re-vérifier via `getDepositStatus` dans `handleWebhook` |
| 9 | Secrets historiquement commités dans Git | 🟠 Élevé | Partiellement traité | Confirmer rotation de tous les secrets sur Render (nouvelles valeurs) + purge historique optionnelle |
| 10 | Frontend pas déployé | 🟠 Élevé | Non commencé | Static Site : build `npm ci && npm run build --workspace @thebox/web`, publish `apps/web/dist`, `VITE_API_URL` absolue |
| 11 | CORS : `FRONTEND_URL` absent → CORS tombera sur `http://localhost:4173` par défaut | 🟠 Élevé | En attente | Sans `FRONTEND_URL`, les requêtes du frontend Render seront **bloquées** — dépend de #6 |
| 12 | Cookie `Secure=true` + cross-sous-domaines `*.onrender.com` | 🟡 Moyen | Configuré | `SameSite=Lax` OK (même eTLD+1) — à tester réellement |
| 13 | Pas de service email | 🟡 Faible | Connu | Optionnel |
| 14 | `dev.db` SQLite tracké dans Git | 🟡 Faible | Connu | `git rm --cached` + commit |
| 15 | `tsconfig.tsbuildinfo` tracké | 🟡 Faible | Connu | `.gitignore` |
| 16 | Pas de tests automatisés e2e | 🟡 Faible | Connu | Checklist manuelle en attendant |

---

## 10. TABLEAU DE SUIVI DES TÂCHES

| # | Tâche | Responsable | État |
|---|---|---|---|
| 1 | Enregistrer `AppController` dans `AppModule` + aligner health check Render sur `/api/v1/health` | Dev | ⬜ |
| 2 | Fixer ordre stages Dockerfile (runner en dernier ou target explicite) | Dev | ⬜ |
| 3 | Créer `migration_lock.toml` + commit | Dev | ⬜ |
| 4 | Obtenir URL publique backend → définir `FRONTEND_URL`, `BACKEND_PUBLIC_URL`, `GOOGLE_REDIRECT_URI`, `PAWAPAY_CALLBACK_URL` | Dev/Render | ⬜ (attend deploy backend) |
| 5 | Ajouter callback Google dans Google Cloud Console | Dev | ⬜ |
| 6 | Déployer frontend Static Site + `VITE_API_URL` | Dev | ⬜ |
| 7 | Tester login/register/refresh/sessions cross-domaines | Dev | ⬜ |
| 8 | Upload test + persistance (disk ou migration S3) | Dev | ⬜ |
| 9 | Tests PawaPay sandbox | Dev | ⬜ |
| 10 | Durcir webhook PawaPay | Dev | ⬜ |
| 11 | Commit `docs/RAPPORT_DEPLOIEMENT_RENDER.md` + `RAPPORT_COMPLET_DEPLOIEMENT_THE_BOX.md` | Dev | ⬜ |
| 12 | Planifier upgrade Postgres avant expiration 16/01/2027 | Dev | ⬜ |

---

## 11. PLAN DE DÉPLOIEMENT RESTANT (chronologique)

```
1. CORRECTIONS CODE (local)
   ├─ app.module.ts : controllers: [AppController]
   ├─ Dockerfile backend : runner en dernier stage (ou target=runner côté Render)
   ├─ migration_lock.toml + commit
   └─ git rm --cached dev.db, gitignore tsbuildinfo
        │
2. PUSH main → Render rebuild auto
        │
3. VÉRIFIER BUILD LOGS Render : stage utilisé = runner ? prisma generate OK ?
        │
4. RÉCUPÉRER URL backend (https://xxx.onrender.com)
        │
5. COMPLÉTER ENV : FRONTEND_URL, BACKEND_PUBLIC_URL, GOOGLE_REDIRECT_URI,
   PAWAPAY_CALLBACK_URL → redeploy
        │
6. HEALTH CHECK : corriger le champ Render → /api/v1/health (ou créer /healthz)
        │
7. TEST API : /api/v1/catalog/config 200, /auth/login → JWT+cookie, /auth/refresh
        │
8. GOOGLE CLOUD CONSOLE : ajouter redirect URI → test login Google
        │
9. DÉPLOYER FRONTEND Static Site → VITE_API_URL=https://<api>/api/v1
        │
10. TEST E2E : catalogue, login, panier, commande WhatsApp, admin, uploads
        │
11. PAIEMENT : PawaPay sandbox + sécuriser webhook
        │
12. DURCISSEMENT : rotation secrets confirmée, backups DB, monitoring logs
        │
13. OUVERTURE : domaine custom optionnel (app./api.stepora.com)
```

---

## 12. RECOMMANDATIONS TECHNIQUES

1. **Health check** : la solution la plus propre est d'enregistrer `AppController` (route `/api/v1/health` avec préfixe) **et** de mettre `/api/v1/health` dans Render — ou ajouter une route `/healthz` via `app.use()` hors préfixe Nest.
2. **Dockerfile** : déplacer le stage `dev` avant `runner` (ou supprimer la cible dev du Dockerfile de prod) — le `docker-compose.dev.yml` utilise `Dockerfile.dev` séparé de toute façon.
3. **`migration_lock.toml`** : contenu standard `provider = "postgresql"`.
4. **Uploads** : Disk Render dès le passage en instance payante ; sinon Cloudinary dès maintenant pour ne pas dépendre du plan.
5. **Base de données** : exporter un `pg_dump` de la base locale avant toute donnée réelle ; la Free Postgres Render expire — budgéter $6/mois Basic-256mb.
6. **PawaPay** : sandbox d'abord ; le webhook doit re-vérifier le statut auprès de l'API PawaPay (correction déjà identifiée).
7. **Committer les deux rapports** dans `docs/` pour la traçabilité.

---

## 13. CONCLUSION

**État : PRÉPARATION AVANCÉE, DÉPLOIEMENT NON ABOUTI.**

La base Render est créée, les variables sont injectées, le code est propre et la sécurité auth est solide. **Trois corrections de code/config** (health check, stage Docker, migration_lock) séparent le projet d'un premier déploiement fonctionnel. La suite est de la **configuration**, pas du développement : URLs publiques → variables restantes → frontend → tests.

**Inconnues qui ne peuvent être tranchées que côté Render** : résultat réel du build Docker (stage utilisé), logs de démarrage, comportement exact du health check, URL publique finale, et état de `_prisma_migrations` après premier boot.

---

### Commandes de vérification utiles

```powershell
# Versions
node --version; npm --version; docker --version; docker compose version
npm ls prisma @prisma/client --workspace=apps/backend

# Migrations
Test-Path .\apps\backend\prisma\migrations\migration_lock.toml
Get-ChildItem .\apps\backend\prisma\migrations\

# Health check réel (local)
curl http://localhost:3001/api/v1/health

# Git
 git status --short; git log --oneline -5
```
