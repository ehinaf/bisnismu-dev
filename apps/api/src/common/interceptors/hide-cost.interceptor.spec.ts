import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { firstValueFrom, of } from "rxjs";
import { HideCostInterceptor, stripCostFields } from "./hide-cost.interceptor";

const price = new Prisma.Decimal("15000");
const date = new Date("2026-12-01T00:00:00Z");
const transaction = {
  total: price,
  total_cost: price,
  created_at: date,
  voided_by: null,
  items: [{ unit_price: price, unit_cost_snapshot: price, item: { cost_price: price, name: "Kopi" } }],
};

function intercept(user: unknown) {
  const context = { switchToHttp: () => ({ getRequest: () => ({ user }) }) } as unknown as ExecutionContext;
  const next: CallHandler = { handle: () => of(transaction) };
  return firstValueFrom(new HideCostInterceptor().intercept(context, next));
}

describe("HideCostInterceptor", () => {
  it.each(["owner", "admin", "manager"])("%s tetap melihat HPP", async (role) => {
    await expect(intercept({ role })).resolves.toBe(transaction);
  });

  it.each([{ role: "cashier" }, { role: "staff" }, undefined])("%j tidak menerima kolom HPP di kedalaman mana pun", async (user) => {
    await expect(intercept(user)).resolves.toEqual({
      total: price,
      created_at: date,
      voided_by: null,
      items: [{ unit_price: price, item: { name: "Kopi" } }],
    });
  });

  it("Decimal & Date tidak diubah, data asli tidak dimutasi", () => {
    const result = stripCostFields(transaction) as typeof transaction;
    expect(result.total).toBe(price);
    expect(result.created_at).toBe(date);
    expect(transaction.total_cost).toBe(price);
  });
});
