import { IsDateString, IsIn, IsOptional, IsUUID } from "class-validator";

export class CommissionQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  staff_id?: string;

  @IsOptional()
  @IsIn(["unpaid"])
  status?: "unpaid";
}
