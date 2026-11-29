"use client";

import { create } from "zustand";
import { apiClient } from "@/lib/api-client";
import type { StaffOption } from "@/lib/types";

interface StaffState {
  staff: StaffOption[];
  load: () => Promise<void>;
}

// Dimuat ulang tiap pemilih pertama muncul, supaya karyawan baru/nonaktif ikut.
export const useStaffStore = create<StaffState>((set) => ({
  staff: [],
  load: async () => {
    try {
      set({ staff: await apiClient.get<StaffOption[]>("/tenant/staff") });
    } catch {
      // Tanpa daftar karyawan penjualan tetap jalan, hanya tanpa komisi.
    }
  },
}));
