import { Module } from "@nestjs/common";
import { InventoryController } from "./inventory.controller";
import { InventoryService } from "./inventory.service";
import { StockTransferService } from "./stock-transfer.service";
import { StockOpnameService } from "./stock-opname.service";

@Module({
  controllers: [InventoryController],
  providers: [InventoryService, StockTransferService, StockOpnameService],
  exports: [InventoryService],
})
export class InventoryModule {}
