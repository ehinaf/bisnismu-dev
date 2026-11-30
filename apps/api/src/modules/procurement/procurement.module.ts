import { Module } from "@nestjs/common";
import { ProcurementController } from "./procurement.controller";
import { ProcurementReceivingController } from "./procurement-receiving.controller";
import { ProcurementService } from "./procurement.service";
import { PurchaseAttachmentService } from "./purchase-attachment.service";
import { CashdrawerModule } from "../cashdrawer/cashdrawer.module";

@Module({
  imports: [CashdrawerModule],
  controllers: [ProcurementController, ProcurementReceivingController],
  providers: [ProcurementService, PurchaseAttachmentService],
})
export class ProcurementModule {}
