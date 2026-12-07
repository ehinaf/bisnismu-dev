import { isIP } from "node:net";
import type { Prisma } from "@bisnismu/db";

export const AUDIT_ACTIONS = {
  VOID_TRANSACTION: "void_transaction",
  CANCEL_OPEN_BILL: "cancel_open_bill",
  REFUND_TRANSACTION: "refund_transaction",
  UPDATE_ITEM_PRICE: "update_item_price",
  IMPORT_ITEMS: "import_items",
  ADJUST_STOCK: "adjust_stock",
  UPDATE_USER_PERMISSIONS: "update_user_permissions",
  SET_PIN: "set_pin",
  CHANGE_PASSWORD: "change_password",
  CASH_MOVEMENT: "cash_movement",
  CANCEL_RECEIVABLE_PAYMENT: "cancel_receivable_payment",
  RESET_PASSWORD: "reset_password",
  CREATE_USER: "create_user",
  UPDATE_USER: "update_user",
  CREATE_PAYMENT_CHANNEL: "create_payment_channel",
  UPDATE_PAYMENT_CHANNEL: "update_payment_channel",
  CREATE_TAX: "create_tax",
  UPDATE_TAX: "update_tax",
  SET_ITEM_RECIPE: "set_item_recipe",
  SET_BUNDLE_COMPONENTS: "set_bundle_components",
  CREATE_STOCK_TRANSFER: "create_stock_transfer",
  SEND_STOCK_TRANSFER: "send_stock_transfer",
  RECEIVE_STOCK_TRANSFER: "receive_stock_transfer",
  CANCEL_STOCK_TRANSFER: "cancel_stock_transfer",
  UPDATE_OUTLET_ITEM_PRICE: "update_outlet_item_price",
  CREATE_PURCHASE_ORDER: "create_purchase_order",
  UPDATE_PURCHASE_ORDER: "update_purchase_order",
  ORDER_PURCHASE_ORDER: "order_purchase_order",
  RECEIVE_PURCHASE_ORDER: "receive_purchase_order",
  CANCEL_PURCHASE_ORDER: "cancel_purchase_order",
  CLOSE_PURCHASE_ORDER: "close_purchase_order",
  PAY_PURCHASE_ORDER: "pay_purchase_order",
  CANCEL_PURCHASE_PAYMENT: "cancel_purchase_payment",
  RETURN_PURCHASE_ORDER: "return_purchase_order",
  REFUND_PURCHASE_ORDER: "refund_purchase_order",
  CREATE_STOCK_OPNAME: "create_stock_opname",
  UPDATE_STOCK_OPNAME: "update_stock_opname",
  COMPLETE_STOCK_OPNAME: "complete_stock_opname",
  CANCEL_STOCK_OPNAME: "cancel_stock_opname",
  CREATE_BOOKING: "create_booking",
  UPDATE_BOOKING: "update_booking",
  PAY_COMMISSION: "pay_commission",
  ADJUST_COMMISSION: "adjust_commission",
  CANCEL_COMMISSION_PAYMENT: "cancel_commission_payment",
  UPDATE_LOYALTY_PROGRAM: "update_loyalty_program",
  UPDATE_ITEM_COMMISSION: "update_item_commission",
  CREATE_DISCOUNT: "create_discount",
  UPDATE_DISCOUNT: "update_discount",
  DELETE_DISCOUNT: "delete_discount",
  CREATE_VOUCHER: "create_voucher",
  UPDATE_VOUCHER: "update_voucher",
  CREATE_MODIFIER_GROUP: "create_modifier_group",
  UPDATE_MODIFIER_GROUP: "update_modifier_group",
  DELETE_MODIFIER_GROUP: "delete_modifier_group",
  CREATE_MODIFIER: "create_modifier",
  UPDATE_MODIFIER: "update_modifier",
  CREATE_PRICE_TIER: "create_price_tier",
  UPDATE_PRICE_TIER: "update_price_tier",
  DELETE_PRICE_TIER: "delete_price_tier",
  UPDATE_EXPENSE: "update_expense",
  DELETE_EXPENSE: "delete_expense",
  UPDATE_SALES_TARGET: "update_sales_target",
  CANCEL_INVOICE: "cancel_invoice",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

// Siapa yang melakukan aksi — diteruskan controller ke service (user dari JWT, IP request).
export interface AuditActor {
  userId: string;
  ip?: string | null;
}

export interface AuditEntry {
  businessId: string;
  userId: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  oldValue?: Prisma.InputJsonValue;
  newValue?: Prisma.InputJsonValue;
  ip?: string | null;
}

/**
 * Catat aksi sensitif ke audit_logs (CLAUDE.md aturan #7). Selalu dipanggil
 * dengan client transaksi yang SAMA dengan aksinya — log dan aksi commit atau
 * rollback bersama, tidak pernah ada aksi tanpa jejak atau jejak tanpa aksi.
 */
export function writeAuditLog(tx: Prisma.TransactionClient, entry: AuditEntry) {
  return tx.auditLog.create({
    data: {
      business_id: entry.businessId,
      user_id: entry.userId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      old_value: entry.oldValue,
      new_value: entry.newValue,
      // Kolom bertipe INET — nilai yang bukan alamat IP valid ditolak Postgres.
      ip_address: entry.ip && isIP(entry.ip) ? entry.ip : null,
    },
  });
}
