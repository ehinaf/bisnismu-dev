import { create } from "zustand";

/**
 * Printer thermal Bluetooth (BLE) lewat Web Bluetooth — Chrome/Edge di
 * Android, Windows, ChromeOS, macOS; butuh HTTPS. Tidak ada di Safari/iOS,
 * dan printer Bluetooth "klasik" (SPP) tanpa BLE tidak bisa dipakai.
 *
 * Koneksi disimpan di memori halaman: tetap ada selama pindah halaman di
 * aplikasi; setelah muat ulang, kasir menekan "Hubungkan" sekali lagi
 * (browser mewajibkan ketukan pengguna untuk memilih perangkat).
 */

// --- tipe minimal Web Bluetooth (tidak ada di lib.dom TypeScript) ---
interface BtCharacteristic {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValue(value: BufferSource): Promise<void>;
}
interface BtService {
  uuid: string;
  getCharacteristics(): Promise<BtCharacteristic[]>;
}
interface BtServer {
  connected: boolean;
  connect(): Promise<BtServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BtService[]>;
}
interface BtDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: BtServer;
}
interface BtNavigator {
  bluetooth?: {
    getAvailability?(): Promise<boolean>;
    requestDevice(options: { acceptAllDevices: boolean; optionalServices: string[] }): Promise<BtDevice>;
  };
}

/**
 * Layanan GATT yang umum dipakai printer thermal murah (58/80 mm). Web
 * Bluetooth hanya membuka layanan yang disebut di sini.
 */
const PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb", // banyak printer "POS-58"/"MTP-II"
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", // printer berbasis chip Jieli
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // ISSC/Microchip transparent UART
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb", // HM-10 / modul BLE serial
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000af30-0000-1000-8000-00805f9b34fb",
];

// BLE menerima paket kecil; kirim bertahap supaya buffer printer tidak meluap.
const CHUNK_BYTES = 128;
const CHUNK_DELAY_MS = 20;

export type PrinterStatus = "disconnected" | "connecting" | "connected" | "printing";

interface PrinterState {
  status: PrinterStatus;
  name: string | null;
}

export const usePrinterStore = create<PrinterState>(() => ({ status: "disconnected", name: null }));

let device: BtDevice | null = null;
let characteristic: BtCharacteristic | null = null;

export class PrinterError extends Error {}

export function isBluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && !!(navigator as unknown as BtNavigator).bluetooth;
}

function onDisconnected() {
  characteristic = null;
  usePrinterStore.setState({ status: "disconnected" });
}

async function findWritable(server: BtServer): Promise<BtCharacteristic> {
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const chars = await service.getCharacteristics().catch(() => [] as BtCharacteristic[]);
    const writable = chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
    if (writable) return writable;
  }
  throw new PrinterError("Perangkat ini tidak menerima data cetak. Pastikan yang dipilih adalah printer thermal.");
}

async function openConnection(target: BtDevice) {
  if (!target.gatt) throw new PrinterError("Perangkat tidak mendukung Bluetooth Low Energy.");
  const server = target.gatt.connected ? target.gatt : await target.gatt.connect();
  characteristic = await findWritable(server);
}

/** Pilih printer (wajib dipanggil dari ketukan/klik pengguna) lalu sambungkan. */
export async function connectPrinter(): Promise<string> {
  const bt = (navigator as unknown as BtNavigator).bluetooth;
  if (!bt) {
    throw new PrinterError("Browser ini belum mendukung printer Bluetooth. Pakai Chrome di Android atau Windows.");
  }
  usePrinterStore.setState({ status: "connecting" });
  try {
    const picked = await bt.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
    if (device && device !== picked) {
      device.removeEventListener("gattserverdisconnected", onDisconnected);
      device.gatt?.disconnect();
    }
    device = picked;
    device.addEventListener("gattserverdisconnected", onDisconnected);
    await openConnection(device);
    const name = device.name || "Printer Bluetooth";
    usePrinterStore.setState({ status: "connected", name });
    return name;
  } catch (err) {
    usePrinterStore.setState({ status: characteristic ? "connected" : "disconnected" });
    if (err instanceof PrinterError) throw err;
    // Pengguna menutup pemilih perangkat tanpa memilih.
    if (err instanceof DOMException && err.name === "NotFoundError") throw new PrinterError("Tidak ada printer dipilih.");
    if (err instanceof DOMException && err.name === "SecurityError") {
      throw new PrinterError("Printer Bluetooth hanya bisa dipakai lewat alamat https.");
    }
    throw new PrinterError("Gagal menyambung ke printer. Pastikan printer menyala dan dekat dengan perangkat.");
  }
}

export function disconnectPrinter() {
  if (device) {
    device.removeEventListener("gattserverdisconnected", onDisconnected);
    device.gatt?.disconnect();
  }
  device = null;
  characteristic = null;
  usePrinterStore.setState({ status: "disconnected", name: null });
}

/** Sudah pernah dipilih di halaman ini (boleh tersambung ulang tanpa ketukan). */
export const hasPrinter = () => device !== null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Kirim byte ESC/POS ke printer; menyambung ulang sekali bila koneksi terputus. */
export async function printBytes(bytes: Uint8Array): Promise<void> {
  if (!device) throw new PrinterError("Printer belum dihubungkan.");
  usePrinterStore.setState({ status: "printing" });
  try {
    if (!characteristic || !device.gatt?.connected) await openConnection(device);
    const target = characteristic!;
    for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
      const chunk = bytes.slice(offset, offset + CHUNK_BYTES);
      if (target.properties.writeWithoutResponse && target.writeValueWithoutResponse) {
        await target.writeValueWithoutResponse(chunk);
        await sleep(CHUNK_DELAY_MS);
      } else if (target.writeValueWithResponse) {
        await target.writeValueWithResponse(chunk);
      } else {
        await target.writeValue(chunk);
      }
    }
    usePrinterStore.setState({ status: "connected" });
  } catch (err) {
    usePrinterStore.setState({ status: device?.gatt?.connected ? "connected" : "disconnected" });
    if (err instanceof PrinterError) throw err;
    throw new PrinterError("Gagal mencetak. Periksa printer (menyala, kertas ada) lalu coba lagi.");
  }
}
