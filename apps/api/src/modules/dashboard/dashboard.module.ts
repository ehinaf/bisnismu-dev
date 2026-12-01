import { Module } from "@nestjs/common";
import { CashdrawerModule } from "../cashdrawer/cashdrawer.module";
import { InventoryModule } from "../inventory/inventory.module";
import { ReportModule } from "../report/report.module";
import { AttentionService } from "./attention.service";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";

@Module({
  imports: [ReportModule, CashdrawerModule, InventoryModule],
  controllers: [DashboardController],
  providers: [DashboardService, AttentionService],
})
export class DashboardModule {}
