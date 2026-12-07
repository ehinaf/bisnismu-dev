import { Body, Controller, Delete, Get, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { BusinessService } from "./business.service";
import { BusinessLogoService, MAX_LOGO_BYTES } from "./business-logo.service";
import type { UploadedImage } from "../../common/utils/uploads";
import { UpdateBusinessDto } from "./dto/update-business.dto";
import { UpdateBusinessSettingsDto } from "./dto/update-business-settings.dto";

@UseGuards(JwtAuthGuard)
@Controller("tenant")
export class BusinessController {
  constructor(
    private readonly businessService: BusinessService,
    private readonly logoService: BusinessLogoService,
  ) {}

  @Get("business")
  getBusiness(@CurrentUser() user: JwtPayload) {
    return this.businessService.getBusiness(user.business_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin")
  @Patch("business")
  updateBusiness(@CurrentUser() user: JwtPayload, @Body() dto: UpdateBusinessDto) {
    return this.businessService.updateBusiness(user.business_id, dto);
  }

  @Get("settings")
  getSettings(@CurrentUser() user: JwtPayload) {
    return this.businessService.getSettings(user.business_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin")
  @Patch("settings")
  updateSettings(@CurrentUser() user: JwtPayload, @Body() dto: UpdateBusinessSettingsDto) {
    return this.businessService.updateSettings(user.business_id, dto, user.role);
  }

  // Logo usaha (faktur & dokumen cetak): multipart field "file".
  @UseGuards(RolesGuard)
  @Roles("owner", "admin")
  @Post("business/logo")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_LOGO_BYTES, files: 1 } }))
  uploadLogo(@CurrentUser() user: JwtPayload, @UploadedFile() file: UploadedImage | undefined) {
    return this.logoService.upload(user.business_id, file);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin")
  @Delete("business/logo")
  removeLogo(@CurrentUser() user: JwtPayload) {
    return this.logoService.remove(user.business_id);
  }
}
