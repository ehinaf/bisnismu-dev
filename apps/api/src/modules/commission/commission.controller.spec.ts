import { CommissionController } from "./commission.controller";
import type { CommissionService } from "./commission.service";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";

describe("CommissionController", () => {
  const service = { list: jest.fn(), summary: jest.fn() };
  const controller = new CommissionController(service as unknown as CommissionService);
  const user = (role: JwtPayload["role"]) => ({ sub: "me", business_id: "biz", role }) as JwtPayload;

  beforeEach(() => jest.clearAllMocks());

  it.each(["cashier", "staff"] as const)("%s hanya melihat komisinya sendiri, walau meminta milik orang lain", (role) => {
    controller.list(user(role), { staff_id: "orang-lain" });
    controller.summary(user(role), "orang-lain");

    expect(service.list).toHaveBeenCalledWith("biz", undefined, undefined, "me", false);
    expect(service.summary).toHaveBeenCalledWith("biz", "me");
  });

  it.each(["owner", "admin", "manager"] as const)("%s melihat semua karyawan", (role) => {
    controller.list(user(role), {});
    controller.summary(user(role), "orang-lain");

    expect(service.list).toHaveBeenCalledWith("biz", undefined, undefined, undefined, false);
    expect(service.summary).toHaveBeenCalledWith("biz", "orang-lain");
  });
});
