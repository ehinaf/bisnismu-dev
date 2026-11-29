/**
 * Nomor HP Indonesia → format wa.me (tanpa "+", awalan 62).
 * "0812-3456-7890" / "+62 812…" / "812…" → "6281234567890"; null bila tidak valid.
 */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return /^62\d{8,13}$/.test(digits) ? digits : null;
}

/** Tautan wa.me — ke nomor tertentu bila ada, selain itu pilih kontak di WhatsApp. */
export function whatsAppLink(text: string, phone?: string | null): string {
  const number = toWhatsAppNumber(phone);
  return `https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`;
}
