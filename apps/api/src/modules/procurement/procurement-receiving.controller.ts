import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsOptional, IsUUID } from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../common/guards/permissions.guard";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { PERMISSIONS, PRIVILEGED_ROLES } from "../../common/permissions/permissions";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import type { UploadedImage } from "../../common/utils/uploads";
import { ReceivePurchaseOrderDto } from "./dto/update-purchase-order.dto";
import { MAX_ATTACHMENT_BYTES, PurchaseAttachmentService } from "./purchase-attachment.service";
import { ProcurementService } from "./procurement.service";

class IncomingQueryDto {
  @IsOptional()
  @IsUUID()
  outlet_id?: string;
}

/**
 * Terima barang dari supplier. Manajemen otomatis punya izinnya; kasir/staf
 * butuh izin `receive_purchase` dan tidak pernah melihat atau mengubah harga beli.
 */
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission(PERMISSIONS.RECEIVE_PURCHASE)
@Controller("procurement")
export class ProcurementReceivingController {
  constructor(
    private readonly procurementService: ProcurementService,
    private readonly attachments: PurchaseAttachmentService,
  ) {}

  @Get("incoming")
  incoming(@CurrentUser() user: JwtPayload, @Query() query: IncomingQueryDto) {
    return this.procurementService.listIncoming(user.business_id, query.outlet_id);
  }

  @Post("purchase-orders/:id/receive")
  async receive(
    @CurrentUser() user: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @Ip() ip: string,
  ) {
    const privileged = PRIVILEGED_ROLES.includes(user.role);
    const order = await this.procurementService.receivePurchaseOrder(user.business_id, { userId: user.sub, ip }, id, dto, privileged);
    // Kasir hanya butuh statusnya — respons lengkap memuat harga beli & tagihan.
    return privileged ? order : { id: order.id, po_number: order.po_number, status: order.status };
  }

  // Multipart field "file"; batas ukuran juga dipasang di multer.
  @Post("purchase-orders/:id/attachments")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } }))
  uploadAttachment(
    @CurrentUser() user: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Ip() ip: string,
  ) {
    return this.attachments.attach(user.business_id, id, file, { userId: user.sub, ip }, !PRIVILEGED_ROLES.includes(user.role));
  }
}
