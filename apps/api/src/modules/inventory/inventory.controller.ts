import { Body, Controller, Get, Ip, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";
import { InventoryService } from "./inventory.service";
import { StockTransferService } from "./stock-transfer.service";
import { CreateStockTransferDto } from "./dto/create-stock-transfer.dto";
import { SetOutletItemPriceDto } from "./dto/set-outlet-item-price.dto";
import { StockOpnameService } from "./stock-opname.service";
import { CreateStockOpnameDto } from "./dto/create-stock-opname.dto";
import { UpdateStockOpnameDto } from "./dto/update-stock-opname.dto";
import { AdjustInventoryDto } from "./dto/adjust-inventory.dto";
import { AdjustInventoryBatchDto } from "./dto/adjust-inventory-batch.dto";
import { MovementHistoryQueryDto } from "./dto/movement-history-query.dto";
import { OutletQueryDto } from "./dto/outlet-query.dto";
import { UpdateReorderLevelDto } from "./dto/update-reorder-level.dto";

@UseGuards(JwtAuthGuard)
@Controller("inventory")
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly stockTransferService: StockTransferService,
    private readonly stockOpnameService: StockOpnameService,
  ) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: OutletQueryDto) {
    return this.inventoryService.list(user.business_id, query.outlet_id);
  }

  @Get("low-stock")
  lowStock(@CurrentUser() user: JwtPayload, @Query() query: OutletQueryDto) {
    return this.inventoryService.lowStock(user.business_id, query.outlet_id);
  }

  @Get("movements")
  movements(@CurrentUser() user: JwtPayload, @Query() query: OutletQueryDto) {
    return this.inventoryService.movements(user.business_id, query.outlet_id, query.item_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Get("movements/history")
  movementHistory(@CurrentUser() user: JwtPayload, @Query() query: MovementHistoryQueryDto) {
    return this.inventoryService.movementHistory(user.business_id, query);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("adjust")
  adjust(@CurrentUser() user: JwtPayload, @Body() dto: AdjustInventoryDto, @Ip() ip: string) {
    return this.inventoryService.adjust(user.business_id, user.sub, dto, ip);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("adjust-batch")
  adjustBatch(@CurrentUser() user: JwtPayload, @Body() dto: AdjustInventoryBatchDto, @Ip() ip: string) {
    return this.inventoryService.adjustBatch(user.business_id, user.sub, dto, ip);
  }

  @Get("transfers")
  listTransfers(@CurrentUser() user: JwtPayload) {
    return this.stockTransferService.list(user.business_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("transfers")
  createTransfer(@CurrentUser() user: JwtPayload, @Body() dto: CreateStockTransferDto, @Ip() ip: string) {
    return this.stockTransferService.create(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("transfers/:id/send")
  sendTransfer(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.stockTransferService.send(user.business_id, id, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("transfers/:id/receive")
  receiveTransfer(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.stockTransferService.receive(user.business_id, id, { userId: user.sub, ip });
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("transfers/:id/cancel")
  cancelTransfer(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.stockTransferService.cancel(user.business_id, id, { userId: user.sub, ip });
  }

  @Get("outlet-prices")
  listOutletPrices(@CurrentUser() user: JwtPayload, @Query() query: OutletQueryDto) {
    return this.stockTransferService.listOutletPrices(user.business_id, query.outlet_id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Put("outlet-prices")
  setOutletPrice(@CurrentUser() user: JwtPayload, @Body() dto: SetOutletItemPriceDto, @Ip() ip: string) {
    return this.stockTransferService.setOutletPrice(user.business_id, { userId: user.sub, ip }, dto);
  }

  @Get("opnames")
  listOpnames(@CurrentUser() user: JwtPayload, @Query() query: OutletQueryDto) {
    return this.stockOpnameService.list(user.business_id, query.outlet_id);
  }

  @Get("opnames/:id")
  getOpname(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.stockOpnameService.getOne(user.business_id, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("opnames")
  createOpname(@CurrentUser() user: JwtPayload, @Body() dto: CreateStockOpnameDto, @Ip() ip: string) {
    return this.stockOpnameService.create(user.business_id, { userId: user.sub, ip }, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Put("opnames/:id/counts")
  updateOpnameCounts(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateStockOpnameDto, @Ip() ip: string) {
    return this.stockOpnameService.updateCounts(user.business_id, { userId: user.sub, ip }, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("opnames/:id/complete")
  completeOpname(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.stockOpnameService.complete(user.business_id, { userId: user.sub, ip }, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Post("opnames/:id/cancel")
  cancelOpname(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Ip() ip: string) {
    return this.stockOpnameService.cancel(user.business_id, { userId: user.sub, ip }, id);
  }

  @UseGuards(RolesGuard)
  @Roles("owner", "admin", "manager")
  @Patch("reorder-level")
  updateReorderLevel(@CurrentUser() user: JwtPayload, @Body() dto: UpdateReorderLevelDto) {
    return this.inventoryService.updateReorderLevel(user.business_id, dto);
  }
}
