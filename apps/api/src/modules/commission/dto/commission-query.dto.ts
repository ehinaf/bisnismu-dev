import { IsDateString, IsIn, IsOptional, IsUUID } from "class-validator";

export const COMMISSION_STATUS_FILTERS = ["unpaid", "paid", "deduction"] as const;
export type CommissionStatusFilter = (typeof COMMISSION_STATUS_FILTERS)[number];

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

  /** deduction = potongan (entri negatif akibat refund/void). */
  @IsOptional()
  @IsIn(COMMISSION_STATUS_FILTERS)
  status?: CommissionStatusFilter;
}
