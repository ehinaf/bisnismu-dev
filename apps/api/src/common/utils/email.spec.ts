import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { LoginDto } from "../../modules/auth/dto/login.dto";
import { RegisterBusinessDto } from "../../modules/auth/dto/register-business.dto";

describe("NormalizeEmail", () => {
  it("merapikan email login & daftar sebelum divalidasi", () => {
    const login = plainToInstance(LoginDto, { email: "  Pemilik@Usaha.COM ", password: "x" });
    expect(login.email).toBe("pemilik@usaha.com");
    expect(validateSync(login)).toEqual([]);

    const register = plainToInstance(RegisterBusinessDto, {
      business_name: "Warung",
      owner_name: "Ani",
      owner_email: "Ani@Warung.ID",
      owner_password: "rahasia123",
    });
    expect(register.owner_email).toBe("ani@warung.id");
  });
});
