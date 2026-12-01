import { NormalizeEmail } from "../../../common/utils/email";
import { IsEmail, IsOptional, IsString, MinLength, MaxLength } from "class-validator";

export class RegisterBusinessDto {
  @IsString()
  @MinLength(2)
  business_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  business_type?: string;

  @IsString()
  @MinLength(2)
  owner_name!: string;

  @NormalizeEmail()
  @IsEmail()
  owner_email!: string;

  @IsString()
  @MinLength(8)
  owner_password!: string;
}
