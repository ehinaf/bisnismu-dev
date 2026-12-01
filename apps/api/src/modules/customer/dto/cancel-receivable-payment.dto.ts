import { Transform } from "class-transformer";
import { IsString, Length } from "class-validator";

export class CancelReceivablePaymentDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(3, 255)
  reason!: string;
}
