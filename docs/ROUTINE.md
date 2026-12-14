# Routine de travail — The Box

> **À lire et appliquer avant CHAQUE session de développement ou de test.**
> Cette routine évite les régressions (déjà rencontrées : boucles de remount, images cassées, secrets commités, ports incohérents).

---

## 1. Avant de commencer à coder

- [ ] **Lire `git status`** — ne jamais écraser du travail non commité (une réinitialisation a déjà effacé le module auth + commandes une fois)
- [ ] **Vérifier les serveurs** : backend `:3001` et frontend `:4173` doivent répondre
  ```bash
  curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/v1/catalog/categories
  curl -s -o /dev/null -w "%{http_code}" http://localhost:4173/
  ```
- [ ] **DB Docker up** : `docker compose ps` → `thebox-postgres` running
- [ ] ** variables d'env à jour** : `apps/backend/.env` (DATABASE_URL, FRONTEND_URL, GOOGLE_*, PAWAPAY_*) et `.env` racine (POSTGRES_*)

## 2. Pendant le développement

### Règles React (pièges déjà rencontrés)

- [ ] **Jamais `onChanged()` / callback parent dans un `useEffect` de chargement** — si le parent passe `key={refreshKey}`, chaque chargement remonte le composant → boucle infinie « Chargement... » (bug réel sur Commandes/Paiements admin)
- [ ] Les callbacks de refresh ne se déclenchent **qu'après une mutation** (création, update, delete)
- [ ] Toute nouvelle page admin qui appelle `onChanged` doit vérifier qu'elle n'est pas remontée par `key={refreshKey}` dans `AdminApp.tsx`

### Images & médias

- [ ] **Toujours `resolveMediaUrl()` / `resolveMedia()`** pour afficher une image venant de l'API — les URLs `/uploads/...` sont relatives au backend (`:3001`), pas au frontend
- [ ] Après un upload ou une image cassée : vérifier `curl -I http://localhost:3001/uploads/<fichier>` → 200 + bon `Content-Type`
- [ ] Ne pas ajouter d'`integrity` SRI sur des CDN sans vérifier le hash (Font Awesome l'a cassé une fois)

### Backend

- [ ] Routes admin → `@UseGuards(AdminGuard)` ; routes client → `AuthGuard` ; jamais de route sensible publique
- [ ] Prix et totaux **recalculés côté serveur** — ne jamais faire confiance au frontend
- [ ] Toute mutation admin doit passer par l'interceptor d'audit (automatique via `AdminGuard`)
- [ ] Schéma Prisma modifié → `npx prisma migrate dev` (ou SQL dans `prisma/migrations/`) **puis** `npx prisma generate`
- [ ] ⚠️ Sous Windows : si `prisma generate` échoue avec `EPERM` (DLL verrouillée), arrêter le backend Nest avant de régénérer

### Secrets

- [ ] **Jamais** de secret dans le code ni dans un commit — `.env` est gitignoré, vérifier `git status` avant commit
- [ ] `.env` racine = POSTGRES_* uniquement ; secrets app = `apps/backend/.env`

## 3. Avant de tester

- [ ] `npx tsc --noEmit` dans `apps/web` **et** `apps/backend` → 0 erreur
- [ ] Backend rechargé : le watch Nest (`start:dev`) recompile seul ; sinon redémarrer
- [ ] Tester le flux complet concerné (ex. commande → paiement → admin → suivi), pas juste la page isolée
- [ ] Pour l'admin : `/#admin` → login `admin@thebox.cd`
- [ ] Pour le suivi WhatsApp : vérifier que `/suivi/<token>` se charge en direct (URL publique, pas d'auth)

## 4. Avant de commit / push

- [ ] `git status` + `git diff` — pas de `.env`, `node_modules`, `uploads/`, `dist/`
- [ ] Message de commit clair axé « pourquoi »
- [ ] Si push rejeté (GH013 secret) → le secret a fuité dans l'historique, le retirer **avant** de réessayer

## 5. En cas de problème — diagnostic rapide

| Symptôme | Cause probable | Action |
|---|---|---|
| « Chargement... » infini admin | `onChanged()` dans `useEffect` → remount loop | Retirer le callback du load initial |
| Images cassées `/uploads` | URL non résolue ou backend down | `resolveMediaUrl` + vérifier :3001 |
| `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` | Helmet CORP trop restrictif | `crossOriginResourcePolicy: cross-origin` (déjà fait) |
| « Site inaccessible » après Google | Frontend ou backend arrêté | Relancer les 2 serveurs |
| Login admin 429 | Rate limiting (10/min) | Attendre 1 min |
| Session expirée après 30j | `token_expires_at` | Comportement normal, reconnecter |
