import { Module } from "@nestjs/common";
import { ProcurementController } from "./procurement.controller";
import { ProcurementService } from "./procurement.service";
import { CashdrawerModule } from "../cashdrawer/cashdrawer.module";

@Module({
  imports: [CashdrawerModule],
  controllers: [ProcurementController],
  providers: [ProcurementService],
})
export class ProcurementModule {}
