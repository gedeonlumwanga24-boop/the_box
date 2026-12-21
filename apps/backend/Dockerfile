# syntax=docker/dockerfile:1
# Build context = racine du monorepo (workspaces npm)

# ─── Étape 1 : dépendances complètes (build) ───
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci

# ─── Étape 2 : build NestJS ───
FROM deps AS build
COPY apps/backend ./apps/backend
WORKDIR /app/apps/backend
RUN npx prisma generate && npm run build

# ─── Étape 3 : dépendances de production ───
FROM node:22-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/backend/prisma ./apps/backend/prisma
RUN npm ci --omit=dev \
 && cd apps/backend && npx prisma generate

# ─── Cible dev (hot-reload) — AVANT runner pour que runner reste le stage par défaut ───
FROM deps AS dev
COPY apps/backend ./apps/backend
WORKDIR /app/apps/backend
EXPOSE 3001
CMD ["sh", "-c", "npx prisma generate && npm run start:dev"]

# ─── Étape 4 : image finale (runner = stage par défaut) ───
FROM node:22-slim AS runner
ENV NODE_ENV=production
# OpenSSL 3 requis par le moteur Prisma (détection auto impossible dans slim)
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=build /app/apps/backend/dist ./apps/backend/dist
COPY --from=build /app/apps/backend/prisma ./apps/backend/prisma
COPY apps/backend/package.json ./apps/backend/package.json

RUN mkdir -p /app/apps/backend/uploads

EXPOSE 3001
WORKDIR /app/apps/backend

# Génère le client Prisma (sécurité), applique les migrations, démarre l'API
CMD ["sh", "-c", "npx prisma generate && npx prisma migrate deploy && node dist/main.js"]
