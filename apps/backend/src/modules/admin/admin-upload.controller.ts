import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { AdminGuard } from "./admin.guard";
import { MediaService, type UploadFolderKey } from "../media/media.service";

const FOLDER_KEYS = new Set<UploadFolderKey>([
  "product",
  "product_video",
  "category",
  "hero",
  "trending",
  "about",
  "general",
]);

@Controller("admin")
@UseGuards(AdminGuard)
export class AdminUploadController {
  constructor(private readonly media: MediaService) {}

  private folderOf(value: unknown): UploadFolderKey {
    return typeof value === "string" && FOLDER_KEYS.has(value as UploadFolderKey)
      ? (value as UploadFolderKey)
      : "general";
  }

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = file.originalname.toLowerCase();
        if (!/\.(jpe?g|jfif|jpe|png|webp|gif|mp4|webm)$/.test(ext)) {
          return cb(
            new BadRequestException(
              "Format non supporté. Formats acceptés : JPG, JPEG, JFIF, PNG, WEBP, GIF, MP4, WEBM",
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(
    @UploadedFile()
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number } | undefined,
    @Query("folder") folderQuery?: string,
    @Body("folder") folderBody?: string,
  ) {
    const result = await this.media.upload(file, this.folderOf(folderQuery ?? folderBody));
    return result;
  }

  @Delete("media")
  async deleteMedia(@Body() body: { url?: string }) {
    if (!body?.url) throw new BadRequestException("url requise");
    return this.media.deleteByUrl(body.url);
  }
}
