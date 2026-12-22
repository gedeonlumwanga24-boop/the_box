# Stockage médias — Cloudinary

The Box stocke les médias (images/vidéos) sur **Cloudinary** en production.
Le disque local (`/uploads`) reste le fallback **développement uniquement**.

## Variables d'environnement

```env
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

- Backend uniquement — le secret ne doit jamais arriver côté frontend.
- En production (`NODE_ENV=production`) sans ces variables → `POST /admin/upload` renvoie **503**.
- En dev sans ces variables → fallback disque local `apps/backend/uploads`.

## Routes

| Route | Guard | Description |
|---|---|---|
| `POST /api/v1/admin/upload?folder=<clé>` | AdminGuard | Upload multipart (champ `file`). Réponse : `{url, path, publicId, resourceType, format, width, height, bytes, storage}` |
| `DELETE /api/v1/admin/media` | AdminGuard | Body `{url}` — supprime une ressource Cloudinary si plus référencée (409 sinon) |

## Dossiers Cloudinary (whitelist serveur)

| Clé `folder` | Dossier réel |
|---|---|
| `product` | `the-box/products/images` |
| `product_video` | `the-box/products/videos` |
| `category` | `the-box/categories/images` |
| `hero` | `the-box/site/hero` |
| `trending` | `the-box/site/trending` |
| `about` | `the-box/site/about` |
| `general` (défaut) | `the-box/general` |

`resource_type` = `video` pour `.mp4`/`.webm`, sinon `image`.

## Validation (inchangée)

- Extensions : jpg/jpeg/png/webp/gif/mp4/webm — magic bytes vérifiés **avant** envoi Cloudinary (buffer en RAM, aucune écriture disque)
- Limite : 50 Mo/fichier
- Multer `memoryStorage` — pas de fichier temporaire sur le FS éphémère Render

## Suppression

Deux mécanismes :

1. **`DELETE /admin/media`** — bouton « Supprimer le média » dans Admin → Configuration. Refuse les URL non-Cloudinary et les médias encore référencés (scan `produits.image`, `categories.image`, `site_configs.value`, `galerie` JSON).
2. **Orphelin automatique** — remplacement/suppression d'image produit, catégorie ou config → `MediaService.deleteIfOrphaned()` supprime l'ancienne URL Cloudinary si plus utilisée nulle part (fire-and-forget, jamais bloquant).

## Optimisations frontend

`cloudinaryImageUrl(src, {width, crop})` (`catalog-shared.ts`) injecte `f_auto,q_auto` (+ dimensions) dans les URL Cloudinary — sans effet sur Unsplash ou `/uploads`. Appliqué : images produits (w_900), hero (w_1920 c_fill).

## Migration anciens médias

```bash
cd apps/backend
npx ts-node scripts/migrate-uploads-to-cloudinary.ts --dry-run   # rapport sans écrire
npx ts-node scripts/migrate-uploads-to-cloudinary.ts             # exécute
```

- Scanne `/uploads/*` dans produits/catégories/site_configs
- Idempotent, ne supprime rien, ignore fichiers absents
- Sur Render les anciens `/uploads` sont déjà perdus → re-upload via l'admin
