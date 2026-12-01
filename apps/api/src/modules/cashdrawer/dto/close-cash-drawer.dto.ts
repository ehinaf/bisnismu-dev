import { IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";

export class CloseCashDrawerDto {
  @IsNumber()
  @Min(0)
  closing_balance!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
