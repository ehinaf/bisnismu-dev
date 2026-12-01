import { create } from "zustand";

/**
 * Apakah server BisnisMu terakhir kali bisa dihubungi. Diisi api-client dari
 * hasil setiap permintaan (gagal jaringan / 502–504 = tidak terjangkau) dan
 * dipakai banner koneksi. Status internet perangkat dibaca terpisah
 * (navigator.onLine) karena Wi-Fi bisa tersambung sementara server tidak.
 */
interface ConnectionState {
  serverReachable: boolean;
  setServerReachable: (reachable: boolean) => void;
}

export const useConnectionStore = create<ConnectionState>((set, get) => ({
  serverReachable: true,
  setServerReachable: (reachable) => {
    if (get().serverReachable !== reachable) set({ serverReachable: reachable });
  },
}));

export const markServerReachable = (reachable: boolean) =>
  useConnectionStore.getState().setServerReachable(reachable);
