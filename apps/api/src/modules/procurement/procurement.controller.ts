import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { CreatePurchaseOrderDto } from "./dto/create-purchase-order.dto";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import {
  CancelPurchasePaymentDto,
  ClosePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  PayPurchaseOrderDto,
  RefundPurchaseOrderDto,
  ReturnPurchaseOrderDto,
  UpdatePurchaseOrderDto,
} from "./dto/update-purchase-order.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";
import { DateRangeQueryDto } from "../report/dto/date-range-query.dto";
import { PurchaseAttachmentService } from "./purchase-attachment.service";
import { ProcurementService } from "./procurement.service";

// Harga beli, utang supplier, dan nota adalah data keuangan: seluruh modul
// pembelian hanya untuk manajemen (termasuk endpoint baca). Terima barang &
// unggah nota ada di ProcurementReceivingController (izin receive_purchase).
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner", "admin", "manager")
@Controller("procurement")
export class ProcurementController {
  constructor(
    private readonly procurementService: ProcurementService,
    private readonly attachments: PurchaseAttachmentService,
  ) {}

  @Get("suppliers")
  listSuppliers(@CurrentUser() user: JwtPayload) {
    return this.procurementService.listSuppliers(user.business_id);
  }

  @Post("suppliers")
  createSupplier(@CurrentUser() user: JwtPayload, @Body() dto: CreateSupplierDto) {
    return this.procurementService.createSupplier(user.business_id, dto);
  }

  @Patch("suppliers/:id")
  updateSupplier(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateSupplierDto) {
    return this.procurementService.updateSupplier(user.business_id, id, dto);
  }

  @Delete("suppliers/:id")
  deleteSupplier(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.procurementService.softDeleteSupplier(user.business_id, id);
  }

  @Get("summary")
  summary(@CurrentUser() user: JwtPayload) {
    return this.procurementService.summary(user.business_id);
  }

  @Get("last-costs")
  lastCosts(@CurrentUser() user: JwtPayload) {
    return this.procurementService.lastCosts(user.business_id);
  }

  @Get("purchase-orders")
  listPurchaseOrders(@CurrentUser() user: JwtPayload, @Query() query: ListPurchaseOrdersQueryDto) {
    return this.procurementService.listPurchaseOrders(user.business_id, query);
  }

  @Get("payables")
  payables(@CurrentUser() user: JwtPayload, @Query() query: DateRangeQueryDto) {
    return this.procurementService.payables(user.business_id, query);
  }

  @Get("payables/export")
  async exportPayables(@CurrentUser() user: JwtPayload, @Query() query: DateRangeQueryDto, @Res() res: Response) {
    const csv = await this.procurementService.payablesCsv(user.business_id, query);
    res.header("Content-Type", "text/csv").attachment("utang-supplier.csv").send(csv);
  }

  @Get("purchase-orders/:id")
  getPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string) {
    return this.procurementService.getPurchaseOrder(user.business_id, id);
  }

  @Post("purchase-orders")
  createPurchaseOrder(@CurrentUser() user: JwtPayload, @Body() dto: CreatePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.createPurchaseOrder(user.business_id, { userId: user.sub, ip }, dto);
  }

  @Patch("purchase-orders/:id")
  updatePurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdatePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.updatePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @Post("purchase-orders/:id/order")
  orderPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.procurementService.orderPurchaseOrder(user.business_id, { userId: user.sub, ip }, id);
  }

  @Post("purchase-orders/:id/cancel")
  cancelPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.procurementService.cancelPurchaseOrder(user.business_id, { userId: user.sub, ip }, id);
  }

  @Post("purchase-orders/:id/close")
  closePurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: ClosePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.closePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @Post("purchase-orders/:id/payments")
  payPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: PayPurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.payPurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @Post("purchase-orders/:id/returns")
  returnPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ReturnPurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.returnPurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @Post("purchase-orders/:id/refunds")
  refundPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string, @Body() dto: RefundPurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.refundPurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @Post("purchase-orders/:id/payments/:paymentId/cancel")
  cancelPurchasePayment(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("paymentId", ParseUUIDPipe) paymentId: string,
    @Body() dto: CancelPurchasePaymentDto,
    @Ip() ip: string,
  ) {
    return this.procurementService.cancelPurchasePayment(user.business_id, { userId: user.sub, ip }, id, paymentId, dto);
  }

  @Get("purchase-orders/:id/attachments/:attachmentId")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async getAttachment(
    @CurrentUser() user: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("attachmentId", ParseUUIDPipe) attachmentId: string,
  ) {
    const { buffer, contentType } = await this.attachments.read(user.business_id, id, attachmentId);
    return new StreamableFile(buffer, { type: contentType });
  }

  @Delete("purchase-orders/:id/attachments/:attachmentId")
  removeAttachment(
    @CurrentUser() user: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("attachmentId", ParseUUIDPipe) attachmentId: string,
    @Ip() ip: string,
  ) {
    return this.attachments.remove(user.business_id, id, attachmentId, { userId: user.sub, ip });
  }
}
