import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateStockOpnameDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
