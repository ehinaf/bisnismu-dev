import { ArrayUnique, IsArray, IsIn, ArrayMaxSize } from "class-validator";
import { ALL_PERMISSIONS, type PermissionKey } from "../../../common/permissions/permissions";

export class UpdateUserPermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(ALL_PERMISSIONS, { each: true })
  @ArrayMaxSize(20)
  permissions!: PermissionKey[];
}
