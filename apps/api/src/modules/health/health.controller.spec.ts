import { ServiceUnavailableException } from "@nestjs/common";
import { HealthController } from "./health.controller";

describe("HealthController", () => {
  it("ok bila database menjawab", async () => {
    const controller = new HealthController({ $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]) } as never);
    await expect(controller.check()).resolves.toEqual({ status: "ok" });
  });

  it("503 bila database tidak bisa dihubungi", async () => {
    const controller = new HealthController({ $queryRaw: jest.fn().mockRejectedValue(new Error("ECONNREFUSED")) } as never);
    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
