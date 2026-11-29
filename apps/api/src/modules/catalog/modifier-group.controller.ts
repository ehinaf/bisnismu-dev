import { Body, Controller, Delete, Get, Ip, Param, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { ModifierGroupService } from "./modifier-group.service";
import { ModifierService } from "./modifier.service";
import { ItemModifierGroupService } from "./item-modifier-group.service";
import { SetGroupItemsDto } from "./dto/set-group-items.dto";
import { CreateModifierGroupDto } from "./dto/create-modifier-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-modifier-group.dto";
import { CreateModifierDto } from "./dto/create-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";

@UseGuards(JwtAuthGuard)
@Controller("catalog/modifier-groups")
export class ModifierGroupController {
  constructor(
    private readonly modifierGroupService: ModifierGroupService,
    private readonly modifierService: ModifierService,
    private readonly itemModifierGroupService: ItemModifierGroupService,
  ) {}

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Put(":id/items")
  setItems(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: SetGroupItemsDto) {
    return this.itemModifierGroupService.setItemsForGroup(user.business_id, id, dto.item_ids);
  }

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.modifierGroupService.list(user.business_id);
  }

  @Get(":id")
  getOne(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.modifierGroupService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateModifierGroupDto, @Ip() ip: string) {
    return this.modifierGroupService.create(user.business_id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id")
  update(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: UpdateModifierGroupDto,
    @Ip() ip: string,
  ) {
    return this.modifierGroupService.update(user.business_id, id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Delete(":id")
  remove(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.modifierGroupService.softDelete(user.business_id, id, { userId: user.sub, ip });
  }

  @Get(":id/modifiers")
  listModifiers(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.modifierService.list(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post(":id/modifiers")
  createModifier(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: CreateModifierDto,
    @Ip() ip: string,
  ) {
    return this.modifierService.create(user.business_id, id, dto, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch(":id/modifiers/:modifierId")
  updateModifier(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Param("modifierId") modifierId: string,
    @Body() dto: UpdateModifierDto,
    @Ip() ip: string,
  ) {
    return this.modifierService.update(user.business_id, id, modifierId, dto, { userId: user.sub, ip });
  }
}
