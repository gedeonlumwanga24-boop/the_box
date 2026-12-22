/**
 * Migration des anciens médias locaux (/uploads/*) vers Cloudinary.
 *
 * Usage :
 *   cd apps/backend
 *   DATABASE_URL=... CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=... \
 *     npx ts-node scripts/migrate-uploads-to-cloudinary.ts [--dry-run]
 *
 * Comportement :
 * - Scanne produits.image, categories.image, site_configs.value pour les refs /uploads/*
 * - Upload chaque fichier existant vers Cloudinary (bon dossier selon contexte)
 * - Met à jour la référence en base avec l'URL Cloudinary
 * - Idempotent : ignore les URLs Cloudinary / externes, skip les fichiers absents
 * - NE SUPPRIME RIEN (ni fichiers locaux, ni anciennes URLs)
 */
import { ConfigService } from "@nestjs/config";
import { existsSync, readFileSync } from "fs";
import { extname, join } from "path";
import { PrismaClient } from "@prisma/client";
import { v2 as cloudinary } from "cloudinary";

const ROOT = join(__dirname, "..");
const UPLOADS_DIR = join(ROOT, "uploads");
const DRY_RUN = process.argv.includes("--dry-run");

const prisma = new PrismaClient();

const config = new ConfigService();
const cloudName = config.get<string>("CLOUDINARY_CLOUD_NAME");
const apiKey = config.get<string>("CLOUDINARY_API_KEY");
const apiSecret = config.get<string>("CLOUDINARY_API_SECRET");

if (!cloudName || !apiKey || !apiSecret) {
  console.error("Variables CLOUDINARY_* manquantes (.env)");
  process.exit(1);
}
cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });

type Ref = { table: string; id: number | string; column: string; value: string };

const FOLDER_BY_TABLE: Record<string, string> = {
  produits: "the-box/products/images",
  categories: "the-box/categories/images",
};

const folderFor = (ref: Ref): string => {
  if (ref.table === "categories") return "the-box/categories/images";
  if (ref.table === "site_configs") {
    if (ref.column.startsWith("hero")) return "the-box/site/hero";
    if (ref.column.startsWith("trending")) return "the-box/site/trending";
    if (ref.column.startsWith("about")) return "the-box/site/about";
    return "the-box/general";
  }
  return "the-box/products/images";
};

const resourceTypeFor = (file: string) =>
  /\.(mp4|webm)$/i.test(file) ? ("video" as const) : ("image" as const);

async function collectRefs(): Promise<Ref[]> {
  const refs: Ref[] = [];
  const products = await prisma.product.findMany({ select: { id: true, image: true } });
  for (const p of products) {
    if (p.image?.startsWith("/uploads/")) {
      refs.push({ table: "produits", id: p.id, column: "image", value: p.image });
    }
  }
  const categories = await prisma.category.findMany({ select: { id: true, image: true } });
  for (const c of categories) {
    if (c.image?.startsWith("/uploads/")) {
      refs.push({ table: "categories", id: c.id, column: "image", value: c.image });
    }
  }
  const configs = await prisma.siteConfig.findMany({ select: { key: true, value: true } });
  for (const s of configs) {
    if (s.value?.startsWith("/uploads/")) {
      refs.push({ table: "site_configs", id: s.key, column: s.key, value: s.value });
    }
  }
  return refs;
}

async function updateRef(ref: Ref, newUrl: string) {
  if (ref.table === "produits") {
    await prisma.product.update({ where: { id: Number(ref.id) }, data: { image: newUrl } });
  } else if (ref.table === "categories") {
    await prisma.category.update({ where: { id: Number(ref.id) }, data: { image: newUrl } });
  } else {
    await prisma.siteConfig.update({ where: { key: String(ref.id) }, data: { value: newUrl } });
  }
}

async function main() {
  console.log(DRY_RUN ? "=== DRY RUN ===" : "=== MIGRATION ===");
  const refs = await collectRefs();
  console.log(`${refs.length} référence(s) /uploads/* trouvée(s)`);

  const report = { migrated: 0, skippedMissing: 0, skippedAlready: 0, errors: 0 };

  for (const ref of refs) {
    const fileName = ref.value.replace(/^\/uploads\//, "");
    const filePath = join(UPLOADS_DIR, fileName);
    if (!existsSync(filePath)) {
      console.log(`  ⚠ fichier absent : ${ref.value} (${ref.table}.${ref.column})`);
      report.skippedMissing++;
      continue;
    }
    if (DRY_RUN) {
      console.log(`  [dry] ${ref.value} → ${folderFor(ref)}`);
      report.migrated++;
      continue;
    }
    try {
      const buffer = readFileSync(filePath);
      const resourceType = resourceTypeFor(fileName);
      const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: folderFor(ref), resource_type: resourceType },
          (err, res) => (err ? reject(err) : resolve(res as { secure_url: string })),
        );
        stream.end(buffer);
      });
      await updateRef(ref, result.secure_url);
      console.log(`  ✓ ${ref.value} → ${result.secure_url}`);
      report.migrated++;
    } catch (error) {
      console.error(`  ✗ ${ref.value} : ${(error as Error).message}`);
      report.errors++;
    }
  }

  console.log("Rapport :", report);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
