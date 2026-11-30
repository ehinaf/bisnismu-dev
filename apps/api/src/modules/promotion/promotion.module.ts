import { Module } from "@nestjs/common";
import { DiscountController } from "./discount.controller";
import { DiscountService } from "./discount.service";
import { VoucherController } from "./voucher.controller";
import { VoucherService } from "./voucher.service";
import { SummaryController } from "./summary.controller";
import { SummaryService } from "./summary.service";

@Module({
  controllers: [DiscountController, VoucherController, SummaryController],
  providers: [DiscountService, VoucherService, SummaryService],
})
export class PromotionModule {}
