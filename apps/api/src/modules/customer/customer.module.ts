import { Module } from "@nestjs/common";
import { CustomerController } from "./customer.controller";
import { CustomerService } from "./customer.service";
import { CashdrawerModule } from "../cashdrawer/cashdrawer.module";

@Module({
  imports: [CashdrawerModule],
  controllers: [CustomerController],
  providers: [CustomerService],
})
export class CustomerModule {}
