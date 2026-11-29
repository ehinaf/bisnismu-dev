import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID } from "class-validator";

/** Daftar lengkap produk yang memakai satu grup modifier (menggantikan daftar lama). */
export class SetGroupItemsDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(2000)
  @IsUUID("all", { each: true })
  item_ids!: string[];
}
