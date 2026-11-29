"use client";

import { useEffect } from "react";
import { Select } from "@/components/ui/select";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { useStaffStore } from "@/lib/stores/staff-store";

/** Pemilih karyawan pengerja pada baris berkomisi; tersembunyi bila fitur komisi mati. */
export function ServedBySelect({
  itemName,
  value,
  onChange,
}: {
  itemName: string;
  value: string | null;
  onChange: (staffId: string | null) => void;
}) {
  const enabled = !!useBusinessSettings()?.enable_commission;
  const staff = useStaffStore((s) => s.staff);
  const load = useStaffStore((s) => s.load);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  if (!enabled) return null;

  return (
    <Select
      aria-label={`Karyawan yang mengerjakan ${itemName}`}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className="mt-2 h-8 py-1 text-xs"
    >
      <option value="">Dikerjakan oleh…</option>
      {staff.map((person) => (
        <option key={person.id} value={person.id}>
          {person.name}
        </option>
      ))}
    </Select>
  );
}
