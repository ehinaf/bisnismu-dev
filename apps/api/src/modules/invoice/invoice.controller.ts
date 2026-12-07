import { Body, Controller, Get, HttpCode, HttpStatus, Ip, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { InvoiceService } from "./invoice.service";
import {
  CancelInvoiceDto,
  CreateInvoiceDto,
  EligibleTransactionsQueryDto,
  InvoicePaymentDto,
  InvoiceQueryDto,
  UpdateInvoiceDto,
} from "./dto/invoice.dto";

// Faktur/invoice A4 atas satu atau beberapa transaksi penjualan yang sudah selesai.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner", "admin", "manager", "cashier")
@Controller("invoices")
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: InvoiceQueryDto) {
    return this.invoiceService.list(user.business_id, query);
  }

  // Rute statis harus dideklarasikan sebelum ":id".
  @Get("eligible-transactions")
  eligibleTransactions(@CurrentUser() user: JwtPayload, @Query() query: EligibleTransactionsQueryDto) {
    return this.invoiceService.eligibleTransactions(user.business_id, query);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.invoiceService.getOne(user.business_id, id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateInvoiceDto) {
    return this.invoiceService.create(user.business_id, user.sub, dto);
  }

  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateInvoiceDto) {
    return this.invoiceService.update(user.business_id, id, dto);
  }

  @Post(":id/payments")
  @HttpCode(HttpStatus.CREATED)
  receivePayment(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: InvoicePaymentDto) {
    return this.invoiceService.receivePayment(user.business_id, id, user.sub, dto);
  }

  // Membatalkan dokumen tagihan — khusus manajemen, tercatat di audit.
  @Roles("owner", "admin", "manager")
  @Post(":id/cancel")
  cancel(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: CancelInvoiceDto, @Ip() ip: string) {
    return this.invoiceService.cancel(user.business_id, id, { userId: user.sub, ip }, dto);
  }
}
