"use client";

import { SkeletonFields, SkeletonRegion } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, ApiError } from "@/lib/api-client";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { LoyaltyProgram } from "@/lib/types";

export function LoyaltyProgramCard() {
  const settings = useBusinessSettings();
  const [pointsPerAmount, setPointsPerAmount] = useState("10000");
  const [pointValue, setPointValue] = useState("100");
  const [minimum, setMinimum] = useState("10");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.get<LoyaltyProgram | null>("/customers/loyalty-program").then((result) => {
      if (!result) return;
      setPointsPerAmount(result.points_per_amount);
      setPointValue(result.point_value);
      setMinimum(String(result.min_redeem_points));
    }).catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat program loyalti.")).finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true); setError(null);
    try {
      await apiClient.patch<LoyaltyProgram>("/customers/loyalty-program", {
        points_per_amount: Number(pointsPerAmount),
        point_value: Number(pointValue),
        min_redeem_points: Number(minimum),
      });
      toast.success("Program loyalti disimpan.");
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal menyimpan program loyalti."); }
    finally { setSaving(false); }
  }

  return (
    <Card id="loyalti" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Program Loyalti</CardTitle>
        <CardDescription>Atur perolehan poin dan nilai rupiah saat poin ditukar sebagai diskon.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!settings?.enable_loyalty && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Aktifkan “Loyalti poin” pada kartu Fitur agar poin diberikan dan dapat ditukar di kasir.</p>}
        {loading ? <SkeletonRegion label="Memuat program loyalti"><SkeletonFields count={3} columns={3} /></SkeletonRegion> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5"><Label htmlFor="loyalty-earn">Poin per belanja (Rp)</Label><Input id="loyalty-earn" inputMode="decimal" value={pointsPerAmount} onChange={(event) => setPointsPerAmount(event.target.value)} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="loyalty-value">Nilai 1 poin (Rp)</Label><Input id="loyalty-value" inputMode="decimal" value={pointValue} onChange={(event) => setPointValue(event.target.value)} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="loyalty-min">Minimum tukar poin</Label><Input id="loyalty-min" type="number" min={1} step={1} value={minimum} onChange={(event) => setMinimum(event.target.value)} /></div>
          </div>
          <p className="text-xs text-muted-foreground">Contoh: Rp{Number(pointsPerAmount || 0).toLocaleString("id-ID")} menghasilkan 1 poin; 1 poin bernilai Rp{Number(pointValue || 0).toLocaleString("id-ID")} sebagai diskon.</p>
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        </>}
      </CardContent>
      {!loading && (
        <CardFooter>
          <Button disabled={saving || !pointsPerAmount || !pointValue || !minimum} onClick={() => void save()}>{saving ? "Menyimpan..." : "Simpan program"}</Button>
        </CardFooter>
      )}
    </Card>
  );
}
