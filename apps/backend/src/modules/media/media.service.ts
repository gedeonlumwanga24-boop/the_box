import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes } from "crypto";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { extname, join } from "path";
import { PrismaService } from "../../prisma/prisma.service";
import { CloudinaryService } from "./cloudinary.service";

export type UploadedFile = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
};

export type UploadFolderKey =
  | "product"
  | "product_video"
  | "category"
  | "hero"
  | "trending"
  | "about"
  | "general";

export type UploadResult = {
  url: string;
  path: string; // alias compat avec l'ancien contrat
  publicId: string | null;
  resourceType: "image" | "video" | null;
  format: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  storage: "cloudinary" | "local";
};

// Whitelist extensions -> signatures attendues (magic bytes)
const ALLOWED: Record<string, { signatures: number[][] }> = {
  ".jpg": { signatures: [[0xff, 0xd8, 0xff]] },
  ".jpeg": { signatures: [[0xff, 0xd8, 0xff]] },
  ".jfif": { signatures: [[0xff, 0xd8, 0xff]] },
  ".jpe": { signatures: [[0xff, 0xd8, 0xff]] },
  ".png": { signatures: [[0x89, 0x50, 0x4e, 0x47]] },
  ".webp": { signatures: [[0x52, 0x49, 0x46, 0x46]] }, // + "WEBP" à l'offset 8
  ".gif": { signatures: [[0x47, 0x49, 0x46, 0x38]] },
  ".mp4": { signatures: [] }, // MP4 validé uniquement par "ftyp" à l'offset 4 (la taille en tête varie)
  ".webm": { signatures: [[0x1a, 0x45, 0xdf, 0xa3]] },
};

const VIDEO_EXTS = new Set([".mp4", ".webm"]);

// Détecte le format réel pour un message d'erreur utile
const sniffFormat = (buf: Buffer): string => {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "JPEG";
  if (buf.readUInt32BE(0) === 0x89504e47) return "PNG";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "WebP";
  if (buf.subarray(8, 12).toString("ascii") === "WEBP") return "WebP";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") return "MP4/MOV";
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "WebM";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp" || buf.subarray(0, 4).toString("ascii") === "RIFF") return "autre média";
  const head = buf.subarray(0, 16).toString("latin1").replace(/[^\x20-\x7e]/g, ".");
  return `inconnu (${head})`;
};

const FOLDER_MAP: Record<UploadFolderKey, string> = {
  product: "the-box/products/images",
  product_video: "the-box/products/videos",
  category: "the-box/categories/images",
  hero: "the-box/site/hero",
  trending: "the-box/site/trending",
  about: "the-box/site/about",
  general: "the-box/general",
};

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export const uploadsDir = join(process.cwd(), "uploads");

const matchesSignature = (buf: Buffer, signatures: number[][]) =>
  signatures.some((sig) => sig.every((b, i) => buf[i] === b));

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly nodeEnv: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly cloudinary: CloudinaryService,
  ) {
    this.nodeEnv = this.config.get<string>("NODE_ENV") ?? "development";
  }

  // ---------- Upload ----------

  private validate(file: UploadedFile) {
    const ext = extname(file.originalname).toLowerCase();
    const rule = ALLOWED[ext];
    if (!rule) {
      throw new BadRequestException(
        "Format non supporté. Formats acceptés : JPG, PNG, WEBP, GIF, MP4, WEBM",
      );
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException("Fichier trop volumineux (max 50 Mo)");
    }
    const header = file.buffer.subarray(0, 16);
    let ok: boolean;
    if (ext === ".mp4") {
      ok = header.subarray(4, 8).toString("ascii") === "ftyp";
    } else {
      ok =
        matchesSignature(header, rule.signatures) &&
        (ext !== ".webp" || header.subarray(8, 12).toString("ascii") === "WEBP");
    }
    if (!ok) {
      throw new BadRequestException(
        `Le contenu du fichier ne correspond pas à son extension .${ext.slice(1)} — format détecté : ${sniffFormat(header)}`,
      );
    }
    return ext;
  }

  async upload(
    file: UploadedFile | undefined,
    folderKey: UploadFolderKey = "general",
  ): Promise<UploadResult> {
    if (!file) throw new BadRequestException("Aucun fichier reçu");
    const ext = this.validate(file);
    const resourceType: "image" | "video" = VIDEO_EXTS.has(ext) ? "video" : "image";
    const folder = FOLDER_MAP[folderKey] ?? FOLDER_MAP.general;

    if (this.cloudinary.configured) {
      const result = await this.cloudinary.upload(file.buffer, {
        folder,
        resourceType,
      });
      const url = result.secure_url;
      return {
        url,
        path: url,
        publicId: result.public_id,
        resourceType,
        format: result.format ?? null,
        width: result.width ?? null,
        height: result.height ?? null,
        bytes: result.bytes ?? file.size,
        storage: "cloudinary",
      };
    }

    // Pas de Cloudinary : prod = échec propre, dev = disque local
    if (this.nodeEnv === "production") {
      throw new ServiceUnavailableException(
        "Stockage Cloudinary non configuré en production",
      );
    }
    return this.uploadLocal(file, ext);
  }

  private uploadLocal(file: UploadedFile, ext: string): UploadResult {
    if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });
    const filename = `${Date.now()}-${randomBytes(4).toString("hex")}${ext}`;
    writeFileSync(join(uploadsDir, filename), file.buffer);
    const url = `/uploads/${filename}`;
    return {
      url,
      path: url,
      publicId: null,
      resourceType: VIDEO_EXTS.has(ext) ? "video" : "image",
      format: ext.slice(1),
      width: null,
      height: null,
      bytes: file.size,
      storage: "local",
    };
  }

  // ---------- Suppression ----------

  isCloudinaryUrl(url: string) {
    return this.cloudinary.isCloudinaryUrl(url);
  }

  /** Vrai si l'URL est encore référencée dans produits, catégories ou site_configs. */
  async isReferenced(url: string): Promise<boolean> {
    const [product, category, config] = await Promise.all([
      this.prisma.product.count({ where: { image: url } }),
      this.prisma.category.count({ where: { image: url } }),
      this.prisma.siteConfig.count({ where: { value: url } }),
    ]);
    if (product + category + config > 0) return true;
    // galerie JSON : recherche texte dans la colonne sérialisée
    const rows = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM produits WHERE galerie::text LIKE ${"%" + url + "%"}
    `;
    return rows.some((r) => Number(r.count) > 0);
  }

  /** Supprime une ressource Cloudinary si l'URL est Cloudinary et plus référencée. */
  async deleteIfOrphaned(url: string | null | undefined): Promise<boolean> {
    if (!url || !this.cloudinary.isCloudinaryUrl(url)) return false;
    if (await this.isReferenced(url)) return false;
    const info = this.cloudinary.extractInfo(url);
    if (!info) return false;
    try {
      await this.cloudinary.destroy(info.publicId, info.resourceType);
      this.logger.log(`Cloudinary supprimé : ${info.publicId}`);
      return true;
    } catch (error) {
      this.logger.warn(`Suppression Cloudinary échouée (${url}) : ${(error as Error).message}`);
      return false;
    }
  }

  /** Suppression explicite (endpoint admin) — refuse si encore référencée. */
  async deleteByUrl(url: string): Promise<{ deleted: boolean }> {
    if (!this.cloudinary.isCloudinaryUrl(url)) {
      throw new BadRequestException("Seules les URLs Cloudinary peuvent être supprimées ici");
    }
    if (await this.isReferenced(url)) {
      throw new ConflictException("Ce média est encore utilisé ailleurs sur le site");
    }
    const info = this.cloudinary.extractInfo(url);
    if (!info) throw new BadRequestException("URL Cloudinary invalide");
    await this.cloudinary.destroy(info.publicId, info.resourceType);
    return { deleted: true };
  }
}
