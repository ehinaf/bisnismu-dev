import { Module } from "@nestjs/common";
import { SalesController } from "./sales.controller";
import { SalesService } from "./sales.service";
import { PreorderController } from "./preorder.controller";
import { PreorderService } from "./preorder.service";
import { PublicModule } from "../public/public.module";

@Module({
  imports: [PublicModule],
  controllers: [SalesController, PreorderController],
  providers: [SalesService, PreorderService],
})
export class SalesModule {}
