import { NormalizeEmail } from "../../../common/utils/email";
import { IsEmail, IsString, MinLength } from "class-validator";

export class LoginDto {
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
