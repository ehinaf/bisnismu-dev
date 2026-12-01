import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsIn, IsInt, IsOptional, IsUUID, Matches, Max, Min } from "class-validator";
import { AUDIT_ACTIONS } from "../../../common/audit/audit-log";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Filter & paginasi Log Aktivitas. Tanggal = kalender zona waktu usaha. */
export class AuditLogQueryDto {
  @IsOptional()
  @Matches(DATE, { message: "from harus berformat YYYY-MM-DD" })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: "to harus berformat YYYY-MM-DD" })
  to?: string;

  /** Daftar aksi dipisah koma, mis. `void_transaction,refund_transaction`. */
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string"
      ? value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
      : value,
  )
  @ArrayMaxSize(80)
  @IsIn(Object.values(AUDIT_ACTIONS), { each: true, message: "Jenis aktivitas tidak dikenal" })
  actions?: string[];

  @IsOptional()
  @IsUUID()
  user_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size?: number;
}
