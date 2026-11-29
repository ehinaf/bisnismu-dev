/** Lama sejak `iso` dalam bentuk ringkas untuk kartu meja: "5 mnt", "1 j 20 mnt". */
export function elapsedLabel(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} mnt`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours >= 24) return `${Math.floor(hours / 24)} hari`;
  return rest === 0 ? `${hours} j` : `${hours} j ${rest} mnt`;
}
