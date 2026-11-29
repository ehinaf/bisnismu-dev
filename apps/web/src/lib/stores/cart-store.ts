import { create } from "zustand";
import { lineSubtotal } from "@/lib/pos-pricing";
import { newClientRef } from "@/lib/utils";
import { addCartLine, setCartLineQuantity, setCartLineStaff, type CartItem, type NewCartLine } from "@/lib/cart-lines";
import { addMoney } from "@/lib/money";

export type { CartItem } from "@/lib/cart-lines";

export interface PosCustomer {
  id: string;
  name: string;
  loyalty_points: number;
  /** Untuk ditampilkan di kartu Pelanggan kasir. */
  phone?: string | null;
}

export interface PosTable {
  id: string;
  name: string;
}

/** Booking yang sedang dibayar di kasir. */
export interface PosBooking {
  id: string;
  number: string;
  outlet_id: string;
}

export interface PosPayment {
  key: string;
  payment_channel_id: string;
  name: string;
  channel_type: string;
  amount: number;
  is_receivable?: boolean;
}

interface CartState {
  items: CartItem[];
  customer: PosCustomer | null;
  table: PosTable | null;
  orderNotes: string;
  voucherCode: string | null;
  loyaltyPointsToRedeem: number;
  payments: PosPayment[];
  // Idempotency key (client_ref) percobaan simpan saat ini, per jenis aksi.
  clientRefs: Partial<Record<ClientRefKind, string>>;
  booking: PosBooking | null;

  /** Mulai keranjang baru berisi layanan satu booking. */
  startBooking: (booking: PosBooking, lines: NewCartLine[], customer: PosCustomer | null) => void;
  releaseBooking: () => void;
  setServedBy: (line_key: string, staffId: string | null) => void;
  addLine: (line: NewCartLine) => void;
  removeItem: (line_key: string) => void;
  updateQuantity: (line_key: string, quantity: number) => void;
  clear: () => void;

  setCustomer: (customer: PosCustomer | null) => void;
  setTable: (table: PosTable | null) => void;
  setOrderNotes: (notes: string) => void;
  setVoucherCode: (code: string | null) => void;
  setLoyaltyPointsToRedeem: (points: number) => void;

  addPayment: (channel: { id: string; name: string; channel_type: string }, amount?: number) => void;
  updatePaymentAmount: (key: string, amount: number) => void;
  removePayment: (key: string) => void;
  addKasbon: (channel: { id: string; name: string; channel_type: string }, amount: number) => void;

  // Dibuat sekali lalu dipakai ulang untuk setiap retry (koneksi putus, tombol
  // ditekan lagi) sampai keranjang dikosongkan setelah sukses — server
  // mengembalikan transaksi yang sama untuk client_ref yang sama, jadi retry
  // tidak pernah membuat transaksi ganda.
  ensureClientRef: (kind: ClientRefKind) => string;

  clearAll: () => void;
}

export type ClientRefKind = "sale" | "hold";

let paymentKeySeq = 0;
function nextPaymentKey(): string {
  paymentKeySeq += 1;
  return `pay-${paymentKeySeq}`;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  customer: null,
  table: null,
  orderNotes: "",
  voucherCode: null,
  loyaltyPointsToRedeem: 0,
  payments: [],
  clientRefs: {},
  booking: null,

  startBooking: (booking, lines, customer) => {
    get().clearAll();
    set({ booking, customer, items: lines.reduce<CartItem[]>((acc, line) => addCartLine(acc, line), []) });
  },
  releaseBooking: () => set({ booking: null }),
  setServedBy: (line_key, staffId) => set((state) => ({ items: setCartLineStaff(state.items, line_key, staffId) })),

  addLine: (line) => set((state) => ({ items: addCartLine(state.items, line) })),

  removeItem: (line_key) => set((state) => ({ items: setCartLineQuantity(state.items, line_key, 0) })),

  updateQuantity: (line_key, quantity) => set((state) => ({ items: setCartLineQuantity(state.items, line_key, quantity) })),

  clear: () => set({ items: [], booking: null }),

  // Poin milik pelanggan sebelumnya tidak boleh terbawa — tanpa ini quote gagal dan kolomnya tersembunyi.
  setCustomer: (customer) => set({ customer, loyaltyPointsToRedeem: 0 }),
  setTable: (table) => set({ table }),
  setOrderNotes: (orderNotes) => set({ orderNotes }),
  setVoucherCode: (voucherCode) => set({ voucherCode }),
  setLoyaltyPointsToRedeem: (loyaltyPointsToRedeem) => set({ loyaltyPointsToRedeem: Math.max(0, Math.floor(loyaltyPointsToRedeem)) }),

  addPayment: (channel, amount = 0) =>
    set((state) => ({
      payments: [
        ...state.payments,
        {
          key: nextPaymentKey(),
          payment_channel_id: channel.id,
          name: channel.name,
          channel_type: channel.channel_type,
          amount: Math.round(amount),
        },
      ],
    })),

  updatePaymentAmount: (key, amount) =>
    set((state) => ({
      payments: state.payments.map((p) => (p.key === key ? { ...p, amount: Math.max(0, Math.round(amount)) } : p)),
    })),

  removePayment: (key) => set((state) => ({ payments: state.payments.filter((p) => p.key !== key) })),

  // Kasbon bukan channel tersendiri di backend — ditandai lewat is_receivable
  // pada payment row yang memakai channel yang dipilih (biasanya Tunai).
  addKasbon: (channel, amount) =>
    set((state) => ({
      payments: [
        ...state.payments,
        {
          key: nextPaymentKey(),
          payment_channel_id: channel.id,
          name: "Kasbon / Piutang",
          channel_type: channel.channel_type,
          amount: Math.round(amount),
          is_receivable: true,
        },
      ],
    })),

  ensureClientRef: (kind) => {
    const existing = get().clientRefs[kind];
    if (existing) return existing;
    const ref = newClientRef();
    set((state) => ({ clientRefs: { ...state.clientRefs, [kind]: ref } }));
    return ref;
  },

  clearAll: () =>
    set({
      items: [],
      customer: null,
      table: null,
      orderNotes: "",
      voucherCode: null,
      loyaltyPointsToRedeem: 0,
      payments: [],
      clientRefs: {},
      booking: null,
    }),
}));

export function cartSubtotal(items: CartItem[]): number {
  return addMoney(...items.map((i) => lineSubtotal(i.unit_price, i.quantity)));
}
