import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { map, type Observable } from "rxjs";
import { PRIVILEGED_ROLES } from "../permissions/permissions";
import type { JwtPayload } from "../interfaces/jwt-payload.interface";

// Semua kolom harga modal / HPP di skema.
const COST_KEYS = new Set(["cost_price", "cost_adjustment", "unit_cost", "unit_cost_snapshot", "total_cost", "avg_cost"]);

/** Salinan tanpa kolom HPP. Objek berkelas (Decimal, Date, Buffer, berkas) dibiarkan apa adanya. */
export function stripCostFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripCostFields);
  if (value === null || typeof value !== "object") return value;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !COST_KEYS.has(key))
      .map(([key, child]) => [key, stripCostFields(child)]),
  );
}

/**
 * Dipasang global: harga modal hanya untuk manajemen. Disaring di satu tempat
 * supaya endpoint baru yang mengembalikan baris item/transaksi/stok tidak
 * membocorkannya ke kasir. Tanpa user (rute publik) juga disaring.
 */
@Injectable()
export class HideCostInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user: JwtPayload | undefined = context.switchToHttp().getRequest().user;
    if (user && PRIVILEGED_ROLES.includes(user.role)) return next.handle();
    return next.handle().pipe(map(stripCostFields));
  }
}
