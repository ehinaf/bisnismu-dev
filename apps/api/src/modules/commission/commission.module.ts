import { Module } from "@nestjs/common";
import { CommissionController } from "./commission.controller";
import { CommissionService } from "./commission.service";
import { ExpenseModule } from "../expense/expense.module";

@Module({
  imports: [ExpenseModule],
  controllers: [CommissionController],
  providers: [CommissionService],
})
export class CommissionModule {}
