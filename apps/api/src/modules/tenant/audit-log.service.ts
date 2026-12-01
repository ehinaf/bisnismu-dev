import { Injectable } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { nextDate, resolveTimeZone, zonedDayStart } from "../../common/utils/business-time";
import { auditSubjectKey, resolveAuditSubjects } from "../../common/audit/audit-subjects";
import { AuditLogQueryDto } from "./dto/audit-log-query.dto";

/**
 * Log Aktivitas untuk pemilik/admin: membaca audit_logs (aturan #7) dan
 * melengkapi tiap baris dengan nama pelaku + data yang disentuh (nomor
 * struk, nama produk, … dan tautannya) supaya bisa dibaca tanpa membuka UUID.
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(business_id: string, query: AuditLogQueryDto) {
    const business = await this.prisma.business.findUnique({
      where: { id: business_id },
      select: { timezone: true },
    });
    const timeZone = resolveTimeZone(business?.timezone);
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 50;

    const base: Prisma.AuditLogWhereInput = {
      business_id,
      ...(query.from || query.to
        ? {
            created_at: {
              ...(query.from ? { gte: zonedDayStart(query.from, timeZone) } : {}),
              ...(query.to ? { lt: zonedDayStart(nextDate(query.to), timeZone) } : {}),
            },
          }
        : {}),
      ...(query.actions?.length ? { action: { in: query.actions } } : {}),
    };
    const where: Prisma.AuditLogWhereInput = { ...base, ...(query.user_id ? { user_id: query.user_id } : {}) };

    const [rows, total, actorGroups] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        select: {
          id: true,
          action: true,
          entity_type: true,
          entity_id: true,
          old_value: true,
          new_value: true,
          ip_address: true,
          created_at: true,
          user: { select: { id: true, name: true, role: true } },
        },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
      // Pelaku yang punya aktivitas di rentang & jenis ini (untuk pilihan filter).
      this.prisma.auditLog.groupBy({ by: ["user_id"], where: base }),
    ]);

    const actorIds = actorGroups.map((g) => g.user_id).filter((id): id is string => id !== null);
    const [actors, subjects] = await Promise.all([
      actorIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: actorIds }, business_id },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          })
        : [],
      resolveAuditSubjects(this.prisma, business_id, rows),
    ]);

    return {
      rows: rows.map((row) => ({
        ...row,
        subject: (row.entity_id && subjects.get(auditSubjectKey(row.entity_type, row.entity_id))) || null,
      })),
      total,
      page,
      page_size: pageSize,
      actors,
    };
  }
}
