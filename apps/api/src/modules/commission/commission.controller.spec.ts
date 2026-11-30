import { CommissionController } from "./commission.controller";
import type { CommissionService } from "./commission.service";
import type { JwtPayload } from "../../common/interfaces/jwt-payload.interface";

describe("CommissionController", () => {
  const service = { list: jest.fn(), summary: jest.fn(), payments: jest.fn() };
  const controller = new CommissionController(service as unknown as CommissionService);
  const user = (role: JwtPayload["role"]) => ({ sub: "me", business_id: "biz", role }) as JwtPayload;

  beforeEach(() => jest.clearAllMocks());

  it.each(["cashier", "staff"] as const)("%s hanya melihat komisinya sendiri, walau meminta milik orang lain", (role) => {
    controller.list(user(role), { staff_id: "orang-lain" });
    controller.summary(user(role), { staff_id: "orang-lain" });
    controller.payments(user(role), { staff_id: "orang-lain" });

    expect(service.list).toHaveBeenCalledWith("biz", { staff_id: "me" });
    expect(service.summary).toHaveBeenCalledWith("biz", "me", undefined, undefined);
    expect(service.payments).toHaveBeenCalledWith("biz", "me", undefined, undefined);
  });

  it.each(["owner", "admin", "manager"] as const)("%s melihat semua karyawan", (role) => {
    controller.list(user(role), {});
    controller.summary(user(role), { staff_id: "orang-lain" });

    expect(service.list).toHaveBeenCalledWith("biz", { staff_id: undefined });
    expect(service.summary).toHaveBeenCalledWith("biz", "orang-lain", undefined, undefined);
  });
});
