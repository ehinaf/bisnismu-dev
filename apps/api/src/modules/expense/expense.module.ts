import { Module } from "@nestjs/common";
import { ExpenseController } from "./expense.controller";
import { ExpenseCategoryService } from "./expense-category.service";
import { ExpenseService } from "./expense.service";
import { ExpenseReceiptService } from "./expense-receipt.service";
import { CashdrawerModule } from "../cashdrawer/cashdrawer.module";

@Module({
  imports: [CashdrawerModule],
  controllers: [ExpenseController],
  providers: [ExpenseCategoryService, ExpenseService, ExpenseReceiptService],
  exports: [ExpenseService],
})
export class ExpenseModule {}
