import { BadRequestException, type ArgumentMetadata } from "@nestjs/common";
import { UuidParamPipe } from "./uuid-param.pipe";

describe("UuidParamPipe", () => {
  const pipe = new UuidParamPipe();
  const param = (data: string): ArgumentMetadata => ({ type: "param", data, metatype: String });
  const uuid = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";

  it.each(["id", "outletId", "userId", "attachmentId"])("menerima UUID pada :%s", (name) => {
    expect(pipe.transform(uuid, param(name))).toBe(uuid);
  });

  it("menerima huruf besar dan UUID tanpa nomor versi baku (data lama/seed)", () => {
    expect(pipe.transform(uuid.toUpperCase(), param("id"))).toBe(uuid.toUpperCase());
    expect(pipe.transform("00000000-0000-0000-0000-000000000001", param("id"))).toBeDefined();
  });

  it.each(["undefined", "null", "123", "", `${uuid}x`, uuid.replace(/-/g, ""), "' OR 1=1 --"])(
    "menolak %j dengan 400",
    (value) => {
      expect(() => pipe.transform(value, param("id"))).toThrow(BadRequestException);
      expect(() => pipe.transform(value, param("tierId"))).toThrow("ID tidak valid");
    },
  );

  it("tidak menyentuh parameter yang bukan ID", () => {
    expect(pipe.transform("abc123", param("token"))).toBe("abc123");
  });

  it("tidak menyentuh query dan body", () => {
    expect(pipe.transform("abc", { type: "query", data: "id" })).toBe("abc");
    expect(pipe.transform({ id: "abc" }, { type: "body" })).toEqual({ id: "abc" });
  });
});
