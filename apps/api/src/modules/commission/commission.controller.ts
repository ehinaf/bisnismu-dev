import { Body, Controller, Get, Ip, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { CommissionQueryDto } from "./dto/commission-query.dto";
import { PayCommissionDto } from "./dto/pay-commission.dto";
import { CommissionService } from "./commission.service";

@UseGuards(JwtAuthGuard)
@Controller("commissions")
export class CommissionController {
  constructor(private readonly commissionService: CommissionService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: CommissionQueryDto) {
    return this.commissionService.list(user.business_id, query.from, query.to, query.staff_id, query.status === "unpaid");
  }

  @Get("summary")
  summary(@CurrentUser() user: JwtPayload, @Query("staff_id") staffId?: string) {
    return this.commissionService.summary(user.business_id, staffId);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("pay")
  markPaid(@CurrentUser() user: JwtPayload, @Body() dto: PayCommissionDto, @Ip() ip: string) {
    return this.commissionService.markPaid(user.business_id, { userId: user.sub, ip }, dto.user_id, dto.amount);
  }
}
