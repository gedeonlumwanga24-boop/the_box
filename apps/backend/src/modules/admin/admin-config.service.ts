import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MediaService } from "../media/media.service";

@Injectable()
export class AdminConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  async findAll() {
    const rows = await this.prisma.siteConfig.findMany();
    const configs: Record<string, string> = {};
    for (const row of rows) {
      configs[row.key] = row.value ?? "";
    }
    return configs;
  }

  async update(values: Record<string, string | null | undefined>) {
    const keys = Object.keys(values).filter(
      (key) => typeof key === "string" && key.trim().length > 0,
    );

    // Mémoriser les anciennes valeurs pour détecter les médias orphelins
    const previous = await this.prisma.siteConfig.findMany({
      where: { key: { in: keys.map((k) => k.trim()) } },
      select: { key: true, value: true },
    });
    const previousMap = new Map(previous.map((r) => [r.key, r.value]));

    const operations = keys.map((key) => {
      const value = values[key];
      return this.prisma.siteConfig.upsert({
        where: { key: key.trim() },
        update: { value: value == null ? null : String(value) },
        create: { key: key.trim(), value: value == null ? null : String(value) },
      });
    });

    await this.prisma.$transaction(operations);

    // Anciennes valeurs Cloudinary devenues orphelines → suppression (fire-and-forget)
    for (const [key, oldValue] of previousMap) {
      const newValue = values[key];
      const next = newValue == null ? null : String(newValue);
      if (oldValue && oldValue !== next) {
        void this.media.deleteIfOrphaned(oldValue);
      }
    }

    return this.findAll();
  }
}
