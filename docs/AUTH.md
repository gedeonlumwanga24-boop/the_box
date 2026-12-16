# Authentification & Sessions — The Box

Architecture : **JWT Access Token (Ed25519/EdDSA, 15 min)** + **Refresh Token opaque (384 bits, 30 jours)** en cookie HttpOnly, avec **rotation** et **détection de réutilisation**.

## Flux

```
register/login ──► accessToken (JWT, mémoire JS) + cookie refresh HttpOnly
                        │
        toutes les 15 min │ POST /auth/refresh (cookie)
                        ▼
              rotation : ancien refresh révoqué ("rotated")
              nouveau refresh + nouveau access token
                        │
        réutilisation d'un ancien refresh ──► famille entière révoquée
                                             ("reuse_detected")
```

- **Access token** : JWT signé Ed25519, claims `sub/iss/aud/jti/iat/exp`, vérifié à chaque requête par `AuthGuard`/`AdminGuard`. Vit **en mémoire** côté frontend (jamais localStorage).
- **Refresh token** : aléatoire 48 octets, stocké en base **uniquement sous forme d'empreinte** `SHA-256(pepper + token)`. Transporté par cookie `HttpOnly; SameSite=Lax; Path=/api/v1/auth; Secure` (prod).
- **Sessions** : table `user_sessions` — multi-appareils, `family_id` relie les tokens rotés d'une même session, `revoked_at`/`revoke_reason` pour la révocation.

## Endpoints

| Méthode | Route | Auth | Rôle |
|---|---|---|---|
| POST | `/auth/register` | public | Crée compte + session |
| POST | `/auth/login` | public | Connecte + session (throttle 10/min) |
| GET | `/auth/google` | public | Démarre OAuth (pose cookie `state`) |
| GET | `/auth/google/callback` | public | Échange code → session + cookie → redirect `/#auth-callback` |
| POST | `/auth/refresh` | cookie | Rotation → `{accessToken, user}` (throttle 30/min) |
| POST | `/auth/logout` | cookie ± Bearer | Révoque la session courante |
| POST | `/auth/logout-all` | Bearer | Révoque **toutes** les sessions du user |
| GET | `/auth/sessions` | Bearer | Liste les appareils connectés |
| DELETE | `/auth/sessions/:id` | Bearer | Révoque une session précise |
| GET | `/auth/me` | Bearer JWT | Profil courant |
| PATCH | `/auth/profile` | Bearer JWT | Mise à jour profil |

## Règles de sécurité implémentées

- Rotation **atomique** en transaction PostgreSQL (`updateMany` conditionnel sur `revoked_at IS NULL`) — pas de double rotation concurrente.
- Réutilisation d'un refresh déjà rotourvé/révoqué → **toute la famille est révoquée** + 401.
- Cookie `Path=/api/v1/auth` → le refresh token n'est jamais envoyé aux autres routes.
- OAuth : paramètre `state` anti-CSRF vérifié, **plus de token dans l'URL** de retour.
- JWT : signature Ed25519 vérifiée, `iss`/`aud`/`exp` contrôlés, algorithme `EdDSA` imposé (pas d'`alg:none` ni HS256).
- Mots de passe : scrypt + sel, minimum 8 caractères, email validé.
- Suppression d'un compte admin → toutes ses sessions révoquées (`admin_deleted`).
- Rate limiting : login/register 10/min, refresh 30/min.

## Transition depuis l'ancien système

Les anciens Bearer tokens opaques (`remember_token`, ≤ 30 jours) restent acceptés par les guards jusqu'à expiration naturelle. Au premier `/auth/refresh` réussi, l'utilisateur obtient une vraie session. **Les utilisateurs existants devront se reconnecter une fois** (le token n'est plus dans localStorage).

## Variables d'environnement (backend)

Voir `apps/backend/.env.example`. Essentielles :

```
JWT_PRIVATE_KEY / JWT_PUBLIC_KEY   # PEM Ed25519 base64 — OBLIGATOIRES en prod
JWT_ISSUER / JWT_AUDIENCE          # validation stricte des claims
JWT_ACCESS_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
REFRESH_TOKEN_PEPPER=...           # poivre du hash refresh — secret
AUTH_COOKIE_SECURE=true            # true en prod (HTTPS)
AUTH_COOKIE_SAME_SITE=lax
AUTH_COOKIE_NAME=thebox_refresh
```

⚠️ En l'absence de clés JWT, le backend génère des clés **éphémères** (warning au démarrage) — les sessions sont invalidées à chaque redémarrage. Acceptable en dev, **jamais en prod**.

## Révocation d'urgence

```sql
-- Révoquer toutes les sessions d'un utilisateur
UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'manual'
WHERE user_id = <id> AND revoked_at IS NULL;

-- Révoquer une famille (session compromise)
UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'manual'
WHERE family_id = '<uuid>' AND revoked_at IS NULL;
```

L'access token reste techniquement valide jusqu'à 15 min après révocation (TTL court = fenêtre d'exposition minimale, standard JWT).
