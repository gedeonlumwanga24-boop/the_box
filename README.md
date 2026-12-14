# The Box

Boutique e-commerce premium (vitres, vêtements, accessoires) avec catalogue, panier, commandes, paiement Mobile Money (WhatsApp manuel + agrégateur), messagerie client et espace administrateur complet.

## Stack

| Couche | Technologie |
|---|---|
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS |
| Backend | NestJS 11 + Prisma 5 |
| Base de données | PostgreSQL 16 (Docker) |
| Paiement | PawaPay (agrégateur Mobile Money RDC) — scaffold prêt, config à finaliser |
| Auth | Sessions par token opaque (hash SHA-256 en base) + Google OAuth |
| Infra | Docker Compose (postgres + backend + frontend/nginx) |

## Structure

```
the_box/
├── apps/
│   ├── web/          # Frontend React (storefront + admin)
│   │   └── src/features/{client,admin,shared}/
│   └── backend/      # API NestJS
│       └── src/modules/{auth,catalog,orders,messages,admin,audit}
│       └── prisma/   # Schéma + migrations
├── docker-compose.yml       # Stack prod : postgres + backend + frontend
├── docker-compose.dev.yml   # Override dev : hot-reload
└── docs/             # Documentation détaillée
```

## Démarrage rapide

### Mode Docker (recommandé)

```bash
docker compose up -d --build
# → http://localhost:4173 (site + admin sur /#/admin)
```

### Mode dev local (hot-reload)

```bash
# Terminal 1 — base de données
docker compose up -d postgres

# Terminal 2 — API
npm run api:dev          # http://localhost:3001

# Terminal 3 — Frontend
npm run web:dev          # http://localhost:4173
```

### Mode dev 100 % Docker (hot-reload dans les conteneurs)

```bash
npm run docker:dev
```

## Documentation

- **[docs/ROUTINE.md](docs/ROUTINE.md)** — checklist obligatoire avant chaque session de dev/test
- **[docs/DOCKER.md](docs/DOCKER.md)** — Docker : images, variables, déploiement, dépannage
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — architecture, modules, machine à états commandes/paiement
- **[SETUP_GUIDE.md](SETUP_GUIDE.md)** — démarrage pas à pas pour nouveaux venus

## Comptes

- Admin : `admin@thebox.cd` (mot de passe à changer après première connexion)
- Site public : inscription libre

## Ports

| Service | Port | URL |
|---|---|---|
| Frontend (prod Docker) | 4173 | http://localhost:4173 |
| Frontend (dev Vite) | 4173 | http://localhost:4173 |
| API NestJS | 3001 | http://localhost:3001/api/v1 |
| PostgreSQL | 5433 | localhost:5433 |
| Admin | — | http://localhost:4173/#/admin |
