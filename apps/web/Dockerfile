# syntax=docker/dockerfile:1
# Build context = racine du monorepo (workspaces npm)

# ─── Étape 1 : build Vite/React ───
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/web/package.json apps/web/package.json

# URL de l'API injectée au build. "/api/v1" = same-origin via le proxy nginx.
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL

RUN npm ci
COPY apps/web ./apps/web
WORKDIR /app/apps/web
RUN npm run build

# ─── Étape 2 : nginx ───
FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
