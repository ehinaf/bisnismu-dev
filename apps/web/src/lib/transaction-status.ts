import type { BadgeProps } from "@/components/ui/badge";
import type { TransactionStatus } from "@/lib/types";

export const TRANSACTION_STATUS_LABEL: Partial<Record<TransactionStatus, string>> = {
  completed: "Selesai",
  void: "Dibatalkan",
  refunded: "Direfund",
  partially_refunded: "Refund sebagian",
};

export const TRANSACTION_STATUS_VARIANT: Partial<Record<TransactionStatus, BadgeProps["variant"]>> = {
  completed: "success",
  void: "danger",
  refunded: "warning",
  partially_refunded: "warning",
};
