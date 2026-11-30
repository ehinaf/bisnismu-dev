import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { CommissionQueryDto } from "./dto/commission-query.dto";
import { PayCommissionDto } from "./dto/pay-commission.dto";
import { CancelCommissionPaymentDto } from "./dto/cancel-commission-payment.dto";
import { CommissionService } from "./commission.service";

const MANAGEMENT_ROLES: JwtPayload["role"][] = ["owner", "admin", "manager"];

@UseGuards(JwtAuthGuard)
@Controller("commissions")
export class CommissionController {
  constructor(private readonly commissionService: CommissionService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: CommissionQueryDto) {
    return this.commissionService.list(user.business_id, { ...query, staff_id: this.visibleStaff(user, query.staff_id) });
  }

  @Get("summary")
  summary(@CurrentUser() user: JwtPayload, @Query() query: CommissionQueryDto) {
    return this.commissionService.summary(user.business_id, this.visibleStaff(user, query.staff_id), query.from, query.to);
  }

  @Get("payments")
  payments(@CurrentUser() user: JwtPayload, @Query() query: CommissionQueryDto) {
    return this.commissionService.payments(user.business_id, this.visibleStaff(user, query.staff_id), query.from, query.to);
  }

  /** Rincian yang akan dibayar, ditampilkan sebelum menekan "Bayar". */
  @UseGuards(RolesGuard)
  @Roles(...MANAGEMENT_ROLES)
  @Get("pay-preview/:userId")
  payPreview(@CurrentUser() user: JwtPayload, @Param("userId", ParseUUIDPipe) userId: string) {
    return this.commissionService.payPreview(user.business_id, userId);
  }

  /** Selain manajemen, tiap karyawan hanya boleh melihat komisinya sendiri. */
  private visibleStaff(user: JwtPayload, requested?: string) {
    return MANAGEMENT_ROLES.includes(user.role) ? requested : user.sub;
  }

  @UseGuards(RolesGuard)
  @Roles(...MANAGEMENT_ROLES)
  @Post("pay")
  markPaid(@CurrentUser() user: JwtPayload, @Body() dto: PayCommissionDto, @Ip() ip: string) {
    return this.commissionService.markPaid(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles(...MANAGEMENT_ROLES)
  @Post("payments/cancel")
  cancelPayment(@CurrentUser() user: JwtPayload, @Body() dto: CancelCommissionPaymentDto, @Ip() ip: string) {
    return this.commissionService.cancelPayment(user.business_id, { userId: user.sub, ip }, dto);
  }
}
