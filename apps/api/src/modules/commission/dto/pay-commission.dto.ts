import { ArrayMinSize, IsArray, IsUUID } from "class-validator";

export class PayCommissionDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID("4", { each: true })
  entry_ids!: string[];
}
