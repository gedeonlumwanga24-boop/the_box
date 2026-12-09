import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class AdminErrorsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [errors, total, todayCount, weekCount, topUrls] = await Promise.all([
      this.prisma.errorLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      this.prisma.errorLog.count(),
      this.prisma.errorLog.count({
        where: {
          createdAt: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
          },
        },
      }),
      this.prisma.errorLog.count({
        where: {
          createdAt: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.$queryRaw<{ url: string | null; count: bigint }[]>(
        Prisma.sql`
          SELECT url, COUNT(*) AS count
          FROM error_logs
          GROUP BY url
          ORDER BY count DESC
          LIMIT 5
        `,
      ),
    ]);

    return {
      stats: {
        total,
        today: todayCount,
        week: weekCount,
        topUrls: topUrls.map((r) => ({ url: r.url, count: Number(r.count) })),
      },
      errors,
    };
  }

  async remove(id: number) {
    const existing = await this.prisma.errorLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Entrée introuvable");
    await this.prisma.errorLog.delete({ where: { id } });
    return { success: true };
  }

  async clear() {
    const result = await this.prisma.errorLog.deleteMany({});
    return { deleted: result.count };
  }
}
