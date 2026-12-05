import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { PreorderService } from "./preorder.service";
import {
  CreatePreorderDto,
  PreorderDepositDto,
  PreorderNeedsQueryDto,
  PreorderQueryDto,
  UpdatePreorderDto,
  UpdatePreorderStageDto,
} from "./dto/preorder.dto";

// Pelunasan = POST /transactions/:id/close, batal = POST /transactions/:id/void.
@UseGuards(JwtAuthGuard)
@Controller("preorders")
export class PreorderController {
  constructor(private readonly preorderService: PreorderService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: PreorderQueryDto) {
    return this.preorderService.list(user.business_id, query);
  }

  // Rute statis harus dideklarasikan sebelum ":id".
  @Get("needs")
  needs(@CurrentUser() user: JwtPayload, @Query() query: PreorderNeedsQueryDto) {
    return this.preorderService.needs(user.business_id, query);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.preorderService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager", "cashier")
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePreorderDto) {
    return this.preorderService.create(user.business_id, user.sub, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager", "cashier")
  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdatePreorderDto) {
    return this.preorderService.update(user.business_id, id, dto);
  }

  // Tahap pengerjaan — staf dapur ikut menandai.
  @Patch(":id/stage")
  setStage(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdatePreorderStageDto) {
    return this.preorderService.setStage(user.business_id, id, dto.stage);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager", "cashier")
  @Post(":id/deposits")
  @HttpCode(HttpStatus.CREATED)
  receiveDeposit(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: PreorderDepositDto) {
    return this.preorderService.receiveDeposit(user.business_id, user.sub, id, dto);
  }
}
