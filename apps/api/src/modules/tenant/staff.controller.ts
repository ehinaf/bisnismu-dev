import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { UserService } from "./user.service";

// Terpisah dari tenant/users (owner/admin): kasir dan manajer perlu memilih
// karyawan yang mengerjakan layanan, tanpa melihat email atau izin.
@UseGuards(JwtAuthGuard)
@Controller("tenant/staff")
export class StaffController {
  constructor(private readonly userService: UserService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.userService.listStaff(user.business_id);
  }
}
