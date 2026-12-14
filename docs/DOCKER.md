# Docker — The Box

Stack complète conteneurisée : **PostgreSQL + API NestJS + Frontend (nginx)**.

## Fichiers

| Fichier | Rôle |
|---|---|
| `docker-compose.yml` | Stack production : 3 services, healthchecks, volumes |
| `docker-compose.dev.yml` | Override dev : hot-reload Vite + Nest watch dans les conteneurs |
| `apps/backend/Dockerfile` | Multi-stage : deps → build Nest → prod (cible `dev` pour watch) |
| `apps/web/Dockerfile` | Build Vite → nginx (avec proxy `/api` + `/uploads`) |
| `apps/web/Dockerfile.dev` | Vite dev server pour le hot-reload Docker |
| `apps/web/nginx.conf` | SPA fallback + proxy backend + cache assets |
| `.dockerignore` | Exclut node_modules, dist, .env, uploads du contexte |

## Démarrage

### Production / stack complète

```bash
docker compose up -d --build
```

- Site : http://localhost:4173
- API (accès direct) : http://localhost:3001/api/v1
- Admin : http://localhost:4173/#/admin

Le frontend est servi **en same-origin** : nginx proxifie `/api/*` et `/uploads/*` vers `backend:3001`. Plus de souci CORS pour les images.

### Développement avec hot-reload (conteneurs)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
# ou : npm run docker:dev
```

- Frontend Vite dev sur :4173 (modifs `src/` rechargées à chaud via volumes)
- Backend `nest start --watch` sur :3001 (modifs `src/` rechargées)
- `VITE_API_URL=http://localhost:3001/api/v1` → le navigateur appelle le backend directement

### Développement classique (hors Docker)

```bash
docker compose up -d postgres   # DB seule
npm run api:dev                 # terminal 2
npm run web:dev                 # terminal 3
```

## Variables d'environnement

### `.env` (racine) — lu par docker compose

```env
POSTGRES_DB=thebox
POSTGRES_USER=thebox
POSTGRES_PASSWORD=***           # ⚠️ changer en prod
POSTGRES_PORT=5433
FRONTEND_URL=http://localhost:4173
```

### `apps/backend/.env` — injecté via `env_file` dans le conteneur backend

```env
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3001/api/v1/auth/google/callback
PAWAPAY_API_TOKEN=...
PAWAPAY_CALLBACK_URL=...
# DATABASE_URL est SURCHARGÉ par compose → postgresql://...@postgres:5432/...
```

> `environment:` dans le compose **écrase** `env_file` — c'est voulu pour `DATABASE_URL` (le conteneur ne peut pas joindre `localhost:5433`, il passe par le réseau Docker `postgres:5432`).

## Build args

| Arg | Défaut | Effet |
|---|---|---|
| `VITE_API_URL` (web) | `/api/v1` | URL de l'API **au build**. `/api/v1` = same-origin via nginx. Mettre `http://localhost:3001/api/v1` pour du cross-origin direct. |

## Migrations & données

- **Migrations automatiques** : le conteneur backend exécute `npx prisma migrate deploy` au démarrage
- **Base** : volume `postgres_data` (persiste)
- **Uploads** : bind mount `./apps/backend/uploads` → `/app/apps/backend/uploads` (les fichiers existants sont conservés et visibles sur l'hôte)

## Commandes utiles

```bash
docker compose ps                    # état des services
docker compose logs -f backend       # logs API
docker compose logs -f frontend      # logs nginx
docker compose restart backend       # redémarrer un service
docker compose down                  # tout arrêter (données conservées)
docker compose down -v               # ⚠️ tout arrêter + EFFACER les volumes (perte données)
docker compose build backend         # rebuild une image
```

## Déploiement sur un serveur

1. Copier le repo + `.env` racine + `apps/backend/.env` (avec secrets de prod)
2. Adapter : `FRONTEND_URL=https://ton-domaine.cd`, `GOOGLE_REDIRECT_URI`, `PAWAPAY_CALLBACK_URL`, `POSTGRES_PASSWORD` fort
3. `docker compose up -d --build`
4. Le site est sur `http://<serveur>:4173` — mettre nginx/traefik devant pour le HTTPS

## Dépannage

| Problème | Solution |
|---|---|
| `port already allocated` | La stack Docker occupe 4173/3001 → `docker compose down` avant de lancer `npm run dev` en local, ou utiliser `npm run docker:dev` |
| Backend crash `Can't reach database` | `docker compose ps` → postgres healthy ? `docker compose logs postgres` |
| Images 404 dans le conteneur | Vérifier le volume `uploads_data` et `ls apps/backend/uploads` |
| Changement `.env` non pris en compte | `docker compose up -d` ne recharge pas l'env → `docker compose up -d --force-recreate backend` |
| Prisma `EPERM` en dev local | Arrêter le backend Nest avant `npx prisma generate` (DLL verrouillée sous Windows) |
| OAuth Google échoue en Docker | `GOOGLE_REDIRECT_URI` doit être l'URL **publique** du backend (localhost:3001 fonctionne seulement en local) |
