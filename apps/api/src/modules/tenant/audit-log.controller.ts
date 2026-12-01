import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { AuditLogService } from "./audit-log.service";
import { AuditLogQueryDto } from "./dto/audit-log-query.dto";

// Hanya pemilik & admin: log ini juga mengawasi manajer.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner", "admin")
@Controller("tenant/audit-logs")
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: AuditLogQueryDto) {
    return this.auditLogService.list(user.business_id, query);
  }
}
