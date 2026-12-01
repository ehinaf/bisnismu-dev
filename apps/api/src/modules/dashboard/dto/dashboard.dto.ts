import { IsDateString, IsIn, IsNumber, IsOptional, IsPositive, IsUUID, Max, ValidateIf } from "class-validator";

export const DASHBOARD_PERIODS = ["today", "week", "month"] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

/** Tanpa outlet_id = semua outlet. */
export class DashboardScopeDto {
  @IsOptional()
  @IsUUID()
  outlet_id?: string;
}

export class DashboardQueryDto extends DashboardScopeDto {
  @IsOptional()
  @IsIn(DASHBOARD_PERIODS)
  period?: DashboardPeriod;
}

export class ActivityQueryDto {
  /** ISO waktu: aktivitas sebelum ini (halaman berikutnya). */
  @IsOptional()
  @IsDateString()
  before?: string;
}

export class UpdateSalesTargetDto {
  /** null = hapus target. */
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999_999_999_999)
  daily_amount!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999_999_999_999)
  monthly_amount!: number | null;
}
