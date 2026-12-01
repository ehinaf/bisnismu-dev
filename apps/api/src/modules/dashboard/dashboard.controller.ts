import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Put, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { AttentionService } from "./attention.service";
import { DashboardService } from "./dashboard.service";
import { ActivityQueryDto, DashboardQueryDto, DashboardScopeDto, UpdateSalesTargetDto } from "./dto/dashboard.dto";

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner", "admin", "manager")
@Controller("dashboard")
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly attention: AttentionService,
  ) {}

  @Get()
  overview(@CurrentUser() user: JwtPayload, @Query() query: DashboardQueryDto) {
    return this.dashboard.overview(user.business_id, query);
  }

  @Get("attention")
  list(@CurrentUser() user: JwtPayload, @Query() query: DashboardScopeDto) {
    return this.attention.list(user.business_id, query.outlet_id);
  }

  // Jejak aksi sensitif (siapa membatalkan, mengubah harga, mengatur izin) hanya untuk pemilik & admin.
  @Roles("owner", "admin")
  @Get("activity")
  activity(@CurrentUser() user: JwtPayload, @Query() query: ActivityQueryDto) {
    return this.dashboard.activity(user.business_id, query.before);
  }

  @Get("targets")
  targets(@CurrentUser() user: JwtPayload) {
    return this.dashboard.listTargets(user.business_id);
  }

  @Roles("owner", "admin")
  @Put("targets/:outletId")
  updateTarget(
    @CurrentUser() user: JwtPayload,
    @Param("outletId", ParseUUIDPipe) outletId: string,
    @Body() dto: UpdateSalesTargetDto,
    @Ip() ip: string,
  ) {
    return this.dashboard.updateTarget(user.business_id, { userId: user.sub, ip }, outletId, dto);
  }
}
