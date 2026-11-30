import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { SummaryService } from "./summary.service";

// Angka keuangan usaha — tidak untuk kasir.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner", "admin", "manager")
@Controller("promotion/summary")
export class SummaryController {
  constructor(private readonly summaryService: SummaryService) {}

  @Get()
  usage(@CurrentUser() user: JwtPayload) {
    return this.summaryService.usage(user.business_id);
  }
}
