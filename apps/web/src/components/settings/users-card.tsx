"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, KeyRound, Plus, Users } from "lucide-react";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { SearchInput } from "@/components/ui/search-input";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { PERMISSIONS } from "@/lib/hooks/use-permissions";
import { PRIVILEGED_ROLES, ROLE_HINTS, ROLE_LABELS, ROLE_ORDER, manageableRoles } from "@/lib/settings";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { BusinessUser, UserRole } from "@/lib/types";

const PERMISSION_OPTIONS = [
  {
    key: PERMISSIONS.VOID_TRANSACTION,
    label: "Void transaksi",
    short: "Void",
    hint: "Membatalkan penjualan di shift yang masih buka",
  },
  {
    key: PERMISSIONS.REFUND_TRANSACTION,
    label: "Refund transaksi",
    short: "Refund",
    hint: "Retur barang & mengembalikan uang",
  },
  {
    key: PERMISSIONS.RECEIVE_PURCHASE,
    label: "Terima barang dari supplier",
    short: "Terima barang",
    hint: "Mencatat kiriman PO yang datang — tanpa melihat harga beli",
  },
];

type Filter = "all" | "management" | "cashier" | "staff" | "inactive";

const matches = (user: BusinessUser, filter: Filter) =>
  filter === "all"
    ? true
    : filter === "inactive"
      ? !user.is_active
      : !user.is_active
        ? false
        : filter === "management"
          ? PRIVILEGED_ROLES.includes(user.role)
          : user.role === filter;

/** Aktif dulu, lalu urutan peran, lalu nama. */
const byRoleThenName = (a: BusinessUser, b: BusinessUser) =>
  Number(b.is_active) - Number(a.is_active) ||
  ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
  a.name.localeCompare(b.name, "id");

function accessLabel(user: BusinessUser) {
  if (PRIVILEGED_ROLES.includes(user.role)) return "Semua izin";
  const granted = PERMISSION_OPTIONS.filter((p) => user.permissions.includes(p.key)).map((p) => p.short);
  return granted.length ? `Boleh ${granted.join(" & ").toLowerCase()}` : "Tanpa izin khusus";
}

interface FormState {
  id: string | null;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  permissions: string[];
  /** Hanya saat menambah — PIN pengguna lama diatur lewat menu baris. */
  pin: string;
}

const COLS = "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_2.5rem] md:items-center md:gap-4";

export function UsersCard({ currentUserId, currentRole }: { currentUserId: string; currentRole: UserRole }) {
  const [users, setUsers] = useState<BusinessUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingToggle, setPendingToggle] = useState<BusinessUser | null>(null);
  const [pinUser, setPinUser] = useState<BusinessUser | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const allowedRoles = manageableRoles(currentRole);

  useEffect(() => {
    apiClient
      .get<BusinessUser[]>("/tenant/users")
      .then(setUsers)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat pengguna."))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(
    () => ({
      all: users.length,
      management: users.filter((u) => matches(u, "management")).length,
      cashier: users.filter((u) => matches(u, "cashier")).length,
      staff: users.filter((u) => matches(u, "staff")).length,
      inactive: users.filter((u) => !u.is_active).length,
    }),
    [users],
  );
  const needle = query.trim().toLowerCase();
  const visible = users
    .filter((u) => matches(u, filter))
    .filter((u) => !needle || u.name.toLowerCase().includes(needle) || (u.email ?? "").toLowerCase().includes(needle))
    .sort(byRoleThenName);

  const replaceUser = (updated: BusinessUser) =>
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
  const canEdit = (user: BusinessUser) => user.id === currentUserId || allowedRoles.includes(user.role);

  function openCreate() {
    setFormError(null);
    setShowPassword(false);
    setForm({
      id: null,
      name: "",
      email: "",
      password: "",
      role: allowedRoles.includes("cashier") ? "cashier" : allowedRoles[0],
      permissions: [],
      pin: "",
    });
  }

  function openEdit(user: BusinessUser) {
    setFormError(null);
    setShowPassword(false);
    setForm({
      id: user.id,
      name: user.name,
      email: user.email ?? "",
      password: "",
      role: user.role,
      permissions: user.permissions,
      pin: "",
    });
  }

  function openPin(user: BusinessUser) {
    setPin("");
    setPinError(null);
    setPinUser(user);
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    const editing = form.id ? users.find((u) => u.id === form.id) : undefined;
    const self = form.id === currentUserId;
    if (form.name.trim().length < 2) return setFormError("Nama minimal 2 huruf.");
    if (!form.id && !/^\S+@\S+\.\S+$/.test(form.email.trim()))
      return setFormError("Isi email yang valid — dipakai untuk login.");
    if ((!form.id || form.password) && form.password.length < 8) return setFormError("Password minimal 8 karakter.");
    if (form.pin && !/^\d{4,6}$/.test(form.pin)) return setFormError("PIN harus 4–6 digit angka, atau kosongkan.");

    const privileged = PRIVILEGED_ROLES.includes(form.role);
    const permissionsChanged =
      !privileged &&
      JSON.stringify([...form.permissions].sort()) !== JSON.stringify([...(editing?.permissions ?? [])].sort());

    setSaving(true);
    try {
      let user: BusinessUser;
      if (editing) {
        const patch = {
          ...(form.name.trim() !== editing.name ? { name: form.name.trim() } : {}),
          ...(!self && form.role !== editing.role ? { role: form.role } : {}),
          ...(!self && form.password ? { password: form.password } : {}),
        };
        user = Object.keys(patch).length
          ? await apiClient.patch<BusinessUser>(`/tenant/users/${editing.id}`, patch)
          : editing;
      } else {
        user = await apiClient.post<BusinessUser>("/tenant/users", {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
        });
        setUsers((prev) => [...prev, user]);
      }

      // Izin & PIN memakai endpoint sendiri: kegagalannya tidak membatalkan akun yang sudah tersimpan.
      const problems: string[] = [];
      if (permissionsChanged) {
        try {
          const result = await apiClient.put<{ permissions: string[] }>(`/tenant/users/${user.id}/permissions`, {
            permissions: form.permissions,
          });
          user = { ...user, permissions: result.permissions };
        } catch (err) {
          problems.push(`izin gagal disimpan (${err instanceof ApiError ? err.message : "coba lagi"})`);
        }
      }
      if (!editing && form.pin) {
        try {
          user = await apiClient.put<BusinessUser>(`/tenant/users/${user.id}/pin`, { pin: form.pin });
        } catch (err) {
          problems.push(
            `PIN gagal disimpan (${err instanceof ApiError ? err.message : "coba lagi"}) — atur lewat menu ⋯`,
          );
        }
      }
      replaceUser(user);
      setForm(null);
      if (problems.length) toast.error(`${user.name} tersimpan, tetapi ${problems.join("; ")}.`);
      else if (!editing) toast.success(`${user.name} ditambahkan. Ia bisa login dengan email & password tadi.`);
      else
        toast.success(form.password ? `${user.name} diperbarui — password baru berlaku.` : `${user.name} diperbarui.`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan pengguna.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggleActive() {
    if (!pendingToggle) return;
    setSaving(true);
    try {
      const updated = await apiClient.patch<BusinessUser>(`/tenant/users/${pendingToggle.id}`, {
        is_active: !pendingToggle.is_active,
      });
      replaceUser(updated);
      toast.success(updated.is_active ? `${updated.name} diaktifkan lagi.` : `${updated.name} dinonaktifkan.`);
      setPendingToggle(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah status pengguna.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePin() {
    if (!pinUser) return;
    setPinError(null);
    if (!/^\d{4,6}$/.test(pin)) return setPinError("PIN harus 4–6 digit angka.");
    setSaving(true);
    try {
      replaceUser(await apiClient.put<BusinessUser>(`/tenant/users/${pinUser.id}/pin`, { pin }));
      toast.success(`PIN ${pinUser.name} disimpan. Ia bisa masuk dengan PIN di perangkat kasir.`);
      setPinUser(null);
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : "Gagal menyimpan PIN.");
    } finally {
      setSaving(false);
    }
  }

  function menuFor(user: BusinessUser): RowMenuItem[] {
    const self = user.id === currentUserId;
    return [
      { label: "Ubah", onSelect: () => openEdit(user) },
      ...(self ? [] : [{ label: user.has_pin ? "Ganti PIN" : "Atur PIN", onSelect: () => openPin(user) }]),
      ...(self
        ? []
        : [
            {
              label: user.is_active ? "Nonaktifkan" : "Aktifkan lagi",
              onSelect: () => setPendingToggle(user),
              destructive: user.is_active,
            },
          ]),
    ];
  }

  const editingSelf = form?.id === currentUserId;
  const formPrivileged = form ? PRIVILEGED_ROLES.includes(form.role) : false;
  const roleOptions = (form?.id && editingSelf ? [form.role] : allowedRoles).map((role) => ({
    value: role,
    label: ROLE_LABELS[role],
    hint: ROLE_HINTS[role],
  }));

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Pengguna & Izin</CardTitle>
          <CardDescription className="mt-1.5">
            Siapa saja yang bisa login. Pemilik, admin, dan manajer selalu boleh void & refund; kasir dan staf perlu
            izin khusus.
          </CardDescription>
        </div>
        {allowedRoles.length > 0 && (
          <Button size="sm" onClick={openCreate} className="shrink-0">
            <Plus className="h-4 w-4" /> Tambah
          </Button>
        )}
      </CardHeader>

      {loading ? (
        <SkeletonRegion label="Memuat pengguna">
          <SkeletonRows rows={4} leading className="border-t border-border" />
        </SkeletonRegion>
      ) : error ? (
        <p className="mx-4 mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      ) : (
        <>
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
            <SearchInput value={query} onChange={setQuery} label="Cari pengguna" placeholder="Cari nama atau email" />
            <FilterChips
              label="Saring pengguna"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Semua", count: counts.all },
                { value: "management", label: "Manajemen", count: counts.management },
                { value: "cashier", label: "Kasir", count: counts.cashier },
                { value: "staff", label: "Staf", count: counts.staff },
                ...(counts.inactive ? [{ value: "inactive" as const, label: "Nonaktif", count: counts.inactive }] : []),
              ]}
            />
          </div>

          <div
            aria-hidden
            className={cn(
              "hidden border-t border-border bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground md:grid",
              COLS,
            )}
          >
            <span>Nama</span>
            <span>Peran</span>
            <span>Akses</span>
            <span />
          </div>

          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2 border-t border-border px-4 py-10 text-center">
              <Users aria-hidden className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Tidak ada pengguna yang cocok.</p>
            </div>
          ) : (
            <ul aria-label="Daftar pengguna" className="divide-y divide-border border-t border-border">
              {visible.map((user) => {
                const self = user.id === currentUserId;
                const editable = canEdit(user);
                return (
                  <li
                    key={user.id}
                    className={cn("flex items-center gap-3 px-4 py-3", COLS, !user.is_active && "opacity-70")}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <AvatarBlock name={user.name} seed={user.is_active ? user.id : null} round />
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => openEdit(user)}
                        className="min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                      >
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                          <span className="truncate">{user.name}</span>
                          {self && <Badge variant="info">Anda</Badge>}
                          {!user.is_active && <Badge variant="muted">Nonaktif</Badge>}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                        {/* Ponsel: peran & akses dirangkum di bawah nama. */}
                        <span className="block truncate text-xs text-muted-foreground md:hidden">
                          {ROLE_LABELS[user.role]} · {accessLabel(user)}
                          {user.has_pin ? " · PIN" : ""}
                        </span>
                      </button>
                    </div>
                    <div className="hidden min-w-0 md:block">
                      <p className="text-sm">{ROLE_LABELS[user.role]}</p>
                      <p className="truncate text-xs text-muted-foreground">{ROLE_HINTS[user.role]}</p>
                    </div>
                    <div className="hidden min-w-0 text-sm md:block">
                      <p
                        className={
                          PRIVILEGED_ROLES.includes(user.role) || user.permissions.length ? "" : "text-muted-foreground"
                        }
                      >
                        {accessLabel(user)}
                      </p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <KeyRound aria-hidden className="h-3 w-3" />
                        {user.has_pin ? "PIN aktif" : "Belum ada PIN"}
                      </p>
                    </div>
                    <div className="flex shrink-0 justify-end">
                      {editable && <RowMenu label={`Aksi ${user.name}`} items={menuFor(user)} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Modal
        open={form !== null}
        onClose={() => !saving && setForm(null)}
        title={form?.id ? "Ubah pengguna" : "Tambah pengguna"}
        className="sm:max-w-xl"
      >
        {form && (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!saving) void handleSubmit();
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-name">Nama</Label>
                <Input
                  id="user-name"
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-email">Email untuk login</Label>
                <Input
                  id="user-email"
                  type="email"
                  autoComplete="off"
                  value={form.email}
                  disabled={!!form.id}
                  aria-describedby={form.id ? "user-email-hint" : undefined}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
                {form.id && (
                  <p id="user-email-hint" className="text-xs text-muted-foreground">
                    Email tidak bisa diganti.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium leading-none">Peran</span>
              {editingSelf ? (
                <p className="rounded-xl border border-border px-3 py-2.5 text-sm">
                  {ROLE_LABELS[form.role]}{" "}
                  <span className="text-muted-foreground">— peran sendiri tidak bisa diubah.</span>
                </p>
              ) : (
                <ChoiceCards
                  name="user-role"
                  label="Peran"
                  value={form.role}
                  onChange={(role) => setForm({ ...form, role })}
                  options={roleOptions}
                />
              )}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium leading-none">Izin khusus</legend>
              {formPrivileged ? (
                <p className="text-sm text-muted-foreground">
                  Peran {ROLE_LABELS[form.role].toLowerCase()} selalu boleh void & refund.
                </p>
              ) : (
                PERMISSION_OPTIONS.map((option) => {
                  const id = `user-perm-${option.key}`;
                  return (
                    <label key={option.key} htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-sm">
                      <input
                        id={id}
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                        checked={form.permissions.includes(option.key)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            permissions: e.target.checked
                              ? [...form.permissions, option.key]
                              : form.permissions.filter((p) => p !== option.key),
                          })
                        }
                      />
                      <span>
                        {option.label}
                        <span className="block text-xs text-muted-foreground">{option.hint}</span>
                      </span>
                    </label>
                  );
                })
              )}
            </fieldset>

            {!editingSelf && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="user-password">{form.id ? "Password baru" : "Password"}</Label>
                  <div className="relative">
                    <Input
                      id="user-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      placeholder={form.id ? "Kosongkan bila tidak diganti" : undefined}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      aria-describedby="user-password-hint"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p id="user-password-hint" className="text-xs text-muted-foreground">
                    Minimal 8 karakter.
                    {form.id ? " Mengganti password mengeluarkan pengguna dari semua perangkat." : ""}
                  </p>
                </div>
                {!form.id && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="user-new-pin">PIN kasir (opsional)</Label>
                    <Input
                      id="user-new-pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      value={form.pin}
                      onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "") })}
                      className="tracking-[0.4em]"
                      aria-describedby="user-new-pin-hint"
                    />
                    <p id="user-new-pin-hint" className="text-xs text-muted-foreground">
                      4–6 digit untuk masuk cepat di perangkat kasir.
                    </p>
                  </div>
                )}
              </div>
            )}

            {formError && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : form.id ? "Simpan perubahan" : "Tambah pengguna"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={pinUser !== null} onClose={() => setPinUser(null)} title={`PIN ${pinUser?.name ?? ""}`}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSavePin();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="user-pin">PIN baru (4–6 digit)</Label>
            <Input
              id="user-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              className="text-lg tracking-[0.5em]"
            />
            <p className="text-xs text-muted-foreground">
              Untuk masuk cepat di perangkat kasir. Tiap pengguna harus punya PIN berbeda; beri tahu PIN ini langsung ke
              orangnya.
            </p>
          </div>
          {pinError && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {pinError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPinUser(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan PIN"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingToggle !== null}
        title={
          pendingToggle?.is_active
            ? `Nonaktifkan ${pendingToggle.name}?`
            : `Aktifkan ${pendingToggle?.name ?? ""} lagi?`
        }
        description={
          pendingToggle?.is_active
            ? `${pendingToggle.name} langsung keluar dari semua perangkat dan tidak bisa login sampai diaktifkan lagi. Riwayat transaksinya tetap tersimpan.`
            : `${pendingToggle?.name ?? ""} bisa login lagi dengan password lamanya.`
        }
        confirmLabel={pendingToggle?.is_active ? "Nonaktifkan" : "Aktifkan"}
        destructive={pendingToggle?.is_active}
        busy={saving}
        onConfirm={() => void confirmToggleActive()}
        onClose={() => setPendingToggle(null)}
      />
    </Card>
  );
}
