import { IsEmail, IsIn, IsString, MaxLength, MinLength } from "class-validator";
import { NormalizeEmail } from "../../../common/utils/email";
import { STAFF_ROLES, type StaffRole } from "../staff-roles";

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @NormalizeEmail()
  @IsEmail()
  @MaxLength(150)
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsIn(STAFF_ROLES)
  role!: StaffRole;
}
