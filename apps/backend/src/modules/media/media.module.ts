import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "../../prisma/prisma.module";
import { CloudinaryService } from "./cloudinary.service";
import { MediaService } from "./media.service";

@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [CloudinaryService, MediaService],
  exports: [CloudinaryService, MediaService],
})
export class MediaModule {}
