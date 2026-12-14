# Guide de démarrage — The Box

> Version courte. Pour le détail : [README.md](README.md) · [docs/DOCKER.md](docs/DOCKER.md) · [docs/ROUTINE.md](docs/ROUTINE.md)

## Prérequis

- Docker Desktop démarré
- Node.js 22+ et npm (pour le mode dev local)

## 1. Démarrer la stack

### Option A — Tout en Docker (recommandé)

```bash
cd "c:\Users\DELL 5450\Desktop\CILICONE-VALLEY\the_box"
docker compose up -d --build
```

Attendre ~1-2 min (build + migrations automatiques), puis :

- Site : http://localhost:4173
- Admin : http://localhost:4173/#/admin

### Option B — Dev local avec hot-reload

```bash
# Terminal 1
docker compose up -d postgres

# Terminal 2
npm run api:dev        # API sur :3001

# Terminal 3
npm run web:dev        # Frontend sur :4173
```

### Option C — Dev 100 % Docker (hot-reload dans les conteneurs)

```bash
npm run docker:dev
```

## 2. Vérifier

```bash
docker compose ps                          # 3 services "running/healthy"
curl http://localhost:3001/api/v1/catalog/categories   # → JSON catégories
```

## 3. Accès

| Quoi | URL |
|---|---|
| Boutique | http://localhost:4173 |
| Admin | http://localhost:4173/#/admin — `admin@thebox.cd` |
| API | http://localhost:3001/api/v1 |
| Prisma Studio | `cd apps/backend && npx prisma studio` → http://localhost:5555 |

## 4. Commandes utiles

```bash
docker compose logs -f backend     # logs API
docker compose restart backend     # redémarrer un service
docker compose down                # arrêter (données conservées)
```

## 5. Problèmes fréquents

- **Port occupé** : un `npm run dev` local tourne déjà → l'arrêter ou `docker compose down`
- **Backend injoignable** : `docker compose ps` + `docker compose logs backend` — la DB doit être `healthy` d'abord
- **Login Google échoue** : backend et frontend doivent tourner **en même temps** ; `FRONTEND_URL` doit correspondre au port utilisé
- **Images cassées** : voir [docs/ROUTINE.md](docs/ROUTINE.md) § diagnostic
