import { Body, Controller, Delete, Get, Ip, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { CustomerService } from "./customer.service";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { CancelReceivablePaymentDto } from "./dto/cancel-receivable-payment.dto";
import { CreateReceivablePaymentDto } from "./dto/create-receivable-payment.dto";
import { UpdateLoyaltyProgramDto } from "./dto/update-loyalty-program.dto";
import { PRIVILEGED_ROLES } from "../../common/permissions/permissions";

@UseGuards(JwtAuthGuard)
@Controller("customers")
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Get("loyalty-program")
  getLoyaltyProgram(@CurrentUser() user: JwtPayload) {
    return this.customerService.getLoyaltyProgram(user.business_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch("loyalty-program")
  updateLoyaltyProgram(@CurrentUser() user: JwtPayload, @Body() dto: UpdateLoyaltyProgramDto, @Ip() ip: string) {
    return this.customerService.updateLoyaltyProgram(user.business_id, { userId: user.sub, ip }, dto);
  }

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.customerService.list(user.business_id);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.customerService.getOne(user.business_id, id);
  }

  // Semua role boleh menambah pelanggan (kasir mendaftarkan pelanggan di layar
  // kasir); ubah & hapus tetap khusus manajemen. Batas kredit diabaikan untuk non-manajemen.
  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateCustomerDto) {
    return this.customerService.create(user.business_id, dto, {
      allowCreditLimit: PRIVILEGED_ROLES.includes(user.role),
    });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateCustomerDto) {
    return this.customerService.update(user.business_id, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id")
  remove(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.customerService.softDelete(user.business_id, id);
  }

  // Riwayat lintas outlet — khusus manajemen, sama dengan halaman Pelanggan.
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Get(":id/transactions")
  purchaseHistory(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.customerService.purchaseHistory(user.business_id, id);
  }

  @Get(":id/loyalty")
  loyaltyHistory(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.customerService.loyaltyHistory(user.business_id, id);
  }

  @Get(":id/receivables")
  getReceivables(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.customerService.getReceivables(user.business_id, id);
  }

  @Post(":id/receivables/:receivableId/payments")
  addReceivablePayment(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("receivableId") receivableId: string,
    @Body() dto: CreateReceivablePaymentDto,
  ) {
    return this.customerService.addReceivablePayment(user.business_id, id, receivableId, user.sub, dto);
  }

  // Menghapus uang yang sudah tercatat diterima — khusus manajemen, tercatat di audit.
  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/receivables/:receivableId/payments/:paymentId/cancel")
  cancelReceivablePayment(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("receivableId") receivableId: string,
    @Param("paymentId") paymentId: string,
    @Body() dto: CancelReceivablePaymentDto,
    @Ip() ip: string,
  ) {
    return this.customerService.cancelReceivablePayment(user.business_id, id, receivableId, paymentId, { userId: user.sub, ip }, dto);
  }
}
