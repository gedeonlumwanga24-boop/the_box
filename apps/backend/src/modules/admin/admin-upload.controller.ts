import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { randomBytes } from "crypto";
import { closeSync, existsSync, mkdirSync, openSync, readSync } from "fs";
import { extname, join } from "path";
import { AdminGuard } from "./admin.guard";

export const uploadsDir = join(process.cwd(), "uploads");

const ensureUploadsDir = () => {
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }
};

// Extensions autorisées -> signatures attendues (magic bytes)
const ALLOWED: Record<string, { mime: string; signatures: number[][] }> = {
  ".jpg": { mime: "image/jpeg", signatures: [[0xff, 0xd8, 0xff]] },
  ".jpeg": { mime: "image/jpeg", signatures: [[0xff, 0xd8, 0xff]] },
  ".png": { mime: "image/png", signatures: [[0x89, 0x50, 0x4e, 0x47]] },
  ".webp": { mime: "image/webp", signatures: [[0x52, 0x49, 0x46, 0x46]] }, // RIFF....WEBP vérifié après
  ".gif": { mime: "image/gif", signatures: [[0x47, 0x49, 0x46, 0x38]] },
  ".mp4": { mime: "video/mp4", signatures: [[0x00, 0x00, 0x00]] }, // taille de box ftyp vérifiée après
  ".webm": { mime: "video/webm", signatures: [[0x1a, 0x45, 0xdf, 0xa3]] },
};

const matchesSignature = (header: Buffer, signatures: number[][]) =>
  signatures.some((sig) => sig.every((b, i) => header[i] === b));

const readHeader = (filePath: string, length = 16) => {
  const fd = openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(length);
    const read = readSync(fd, buf, 0, length, 0);
    return buf.subarray(0, read);
  } finally {
    closeSync(fd);
  }
};

@Controller("admin/upload")
@UseGuards(AdminGuard)
export class AdminUploadController {
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          ensureUploadsDir();
          cb(null, uploadsDir);
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname).toLowerCase() || ".bin";
          cb(
            null,
            `${Date.now()}-${randomBytes(4).toString("hex")}${ext}`,
          );
        },
      }),
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        if (!ALLOWED[ext]) {
          return cb(
            new BadRequestException(
              "Format non supporté. Formats acceptés : JPG, PNG, WEBP, GIF, MP4, WEBM",
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  uploadFile(
    @UploadedFile()
    file?: { filename: string; mimetype: string; size: number },
  ) {
    if (!file) {
      throw new BadRequestException("Aucun fichier reçu");
    }

    const ext = extname(file.filename).toLowerCase();
    const rule = ALLOWED[ext];
    if (!rule) {
      throw new BadRequestException("Format de fichier non autorisé");
    }

    // Vérification réelle du contenu (magic bytes) — le mimetype client est falsifiable
    const header = readHeader(join(uploadsDir, file.filename));
    const ok =
      matchesSignature(header, rule.signatures) &&
      (ext !== ".webp" || header.subarray(8, 12).toString("ascii") === "WEBP") &&
      (ext !== ".mp4" || header.subarray(4, 8).toString("ascii") === "ftyp");
    if (!ok) {
      throw new BadRequestException(
        "Le contenu du fichier ne correspond pas à son extension",
      );
    }

    return { path: `/uploads/${file.filename}` };
  }
}
