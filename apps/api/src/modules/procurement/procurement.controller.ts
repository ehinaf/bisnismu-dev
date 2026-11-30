import { Body, Controller, Delete, Get, Ip, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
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
  PayPurchaseOrderDto,
  ReceivePurchaseOrderDto,
  UpdatePurchaseOrderDto,
} from "./dto/update-purchase-order.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";
import { ProcurementService } from "./procurement.service";

@UseGuards(JwtAuthGuard)
@Controller("procurement")
export class ProcurementController {
  constructor(private readonly procurementService: ProcurementService) {}

  @Get("suppliers")
  listSuppliers(@CurrentUser() user: JwtPayload) {
    return this.procurementService.listSuppliers(user.business_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("suppliers")
  createSupplier(@CurrentUser() user: JwtPayload, @Body() dto: CreateSupplierDto) {
    return this.procurementService.createSupplier(user.business_id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch("suppliers/:id")
  updateSupplier(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateSupplierDto) {
    return this.procurementService.updateSupplier(user.business_id, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete("suppliers/:id")
  deleteSupplier(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.procurementService.softDeleteSupplier(user.business_id, id);
  }

  @Get("purchase-orders")
  listPurchaseOrders(@CurrentUser() user: JwtPayload) {
    return this.procurementService.listPurchaseOrders(user.business_id);
  }

  @Get("purchase-orders/:id")
  getPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string) {
    return this.procurementService.getPurchaseOrder(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders")
  createPurchaseOrder(@CurrentUser() user: JwtPayload, @Body() dto: CreatePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.createPurchaseOrder(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch("purchase-orders/:id")
  updatePurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdatePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.updatePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders/:id/order")
  orderPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.procurementService.orderPurchaseOrder(user.business_id, { userId: user.sub, ip }, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders/:id/receive")
  receivePurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: ReceivePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.receivePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders/:id/cancel")
  cancelPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.procurementService.cancelPurchaseOrder(user.business_id, { userId: user.sub, ip }, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders/:id/close")
  closePurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: ClosePurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.closePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("purchase-orders/:id/payments")
  payPurchaseOrder(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: PayPurchaseOrderDto, @Ip() ip: string) {
    return this.procurementService.payPurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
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
}
