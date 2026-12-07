// Ukuran tampilan per perangkat. Aplikasi yang dipasang dari Chrome (PWA) tidak
// punya pengaturan zoom, padahal layar tablet kasir beragam — jadi ukuran diatur
// di sini: font-size akar dokumen diubah, dan karena ukuran Tailwind memakai rem
// (teks, jarak, tinggi tombol) seluruh tampilan ikut mengecil/membesar.
export const UI_SCALE_KEY = "bisnismu-ui-scale";

export const UI_SCALES = [
  { value: "small", label: "Kecil", fontSize: "87.5%" },
  { value: "normal", label: "Normal", fontSize: "" },
  { value: "large", label: "Besar", fontSize: "112.5%" },
] as const;

export type UiScale = (typeof UI_SCALES)[number]["value"];

export function getUiScale(): UiScale {
  if (typeof window === "undefined") return "normal";
  try {
    const stored = localStorage.getItem(UI_SCALE_KEY);
    return UI_SCALES.some((s) => s.value === stored) ? (stored as UiScale) : "normal";
  } catch {
    return "normal";
  }
}

export function setUiScale(scale: UiScale) {
  const option = UI_SCALES.find((s) => s.value === scale) ?? UI_SCALES[1];
  document.documentElement.style.fontSize = option.fontSize;
  try {
    if (scale === "normal") localStorage.removeItem(UI_SCALE_KEY);
    else localStorage.setItem(UI_SCALE_KEY, scale);
  } catch {
    // mode privat: tetap berlaku sampai halaman dimuat ulang
  }
}

/** Disisipkan di <head> (layout.tsx) supaya ukuran berlaku sebelum render pertama. */
export const uiScaleInitScript = `
(function () {
  try {
    var sizes = ${JSON.stringify(Object.fromEntries(UI_SCALES.filter((s) => s.fontSize).map((s) => [s.value, s.fontSize])))};
    var size = sizes[localStorage.getItem("${UI_SCALE_KEY}")];
    if (size) document.documentElement.style.fontSize = size;
  } catch (e) {}
})();
`;
