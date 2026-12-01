"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/auth/auth-shell";
import { FieldError } from "@/components/auth/field-error";
import { FormError } from "@/components/auth/form-error";
import { PasswordInput } from "@/components/auth/password-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { getToken, getUser, saveAuth, type AuthUser } from "@/lib/auth";
import { homeFor, isValidEmail, loginHref, setLastEmail } from "@/lib/auth-redirect";
import { rememberDeviceBusiness } from "@/lib/device";
import { useRegistrationOpen } from "@/lib/hooks/use-registration-open";
import { BUSINESS_TYPES } from "@/lib/settings";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";

interface RegisterResponse {
  user: AuthUser;
  accessToken: string;
}

type Field = "business_name" | "owner_name" | "owner_email" | "owner_password";
const FIELD_ORDER: Field[] = ["business_name", "owner_name", "owner_email", "owner_password"];

/** 0 = terlalu pendek, 1 lemah, 2 cukup, 3 kuat — panduan, bukan aturan (server hanya minta 8 karakter). */
function passwordStrength(value: string): 0 | 1 | 2 | 3 {
  if (value.length < 8) return 0;
  let score = 1;
  if (/[a-zA-Z]/.test(value) && /\d/.test(value)) score++;
  if (value.length >= 12 || (/[^a-zA-Z0-9]/.test(value) && /[A-Z]/.test(value) && /[a-z]/.test(value))) score++;
  return Math.min(score, 3) as 1 | 2 | 3;
}

const STRENGTH = [
  { label: "Minimal 8 karakter", tone: "text-muted-foreground", bar: "bg-muted" },
  { label: "Lemah — tambahkan angka atau perpanjang", tone: "text-destructive", bar: "bg-destructive" },
  { label: "Cukup", tone: "text-warning", bar: "bg-warning" },
  { label: "Kuat", tone: "text-success", bar: "bg-success" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const registrationOpen = useRegistrationOpen();
  const [form, setForm] = useState({
    business_name: "",
    business_type: "",
    owner_name: "",
    owner_email: "",
    owner_password: "",
  });
  const [errors, setErrors] = useState<Partial<Record<Field, React.ReactNode>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = {
    business_name: useRef<HTMLInputElement>(null),
    owner_name: useRef<HTMLInputElement>(null),
    owner_email: useRef<HTMLInputElement>(null),
    owner_password: useRef<HTMLInputElement>(null),
  };

  // Sudah masuk → tidak perlu mendaftar lagi.
  useEffect(() => {
    if (getToken()) router.replace(homeFor(getUser()?.role));
    else setReady(true);
  }, [router]);

  useEffect(() => {
    if (!ready || registrationOpen === undefined) return;
    const frame = requestAnimationFrame(() => refs.business_name.current?.focus());
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, registrationOpen]);

  function update(field: Field) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((f) => ({ ...f, [field]: e.target.value }));
      setErrors((all) => ({ ...all, [field]: undefined }));
    };
  }

  function validate() {
    const next: Partial<Record<Field, React.ReactNode>> = {};
    if (form.business_name.trim().length < 2) next.business_name = "Isi nama usaha (minimal 2 huruf).";
    if (form.owner_name.trim().length < 2) next.owner_name = "Isi nama Anda (minimal 2 huruf).";
    if (!form.owner_email.trim()) next.owner_email = "Isi email untuk masuk nanti.";
    else if (!isValidEmail(form.owner_email)) next.owner_email = "Format email belum benar, mis. nama@usaha.com.";
    if (form.owner_password.length < 8) next.owner_password = "Password minimal 8 karakter.";
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const found = validate();
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) return refs[first].current?.focus();

    setLoading(true);
    try {
      const result = await apiClient.post<RegisterResponse>(
        "/auth/register",
        {
          business_name: form.business_name.trim(),
          business_type: form.business_type || undefined,
          owner_name: form.owner_name.trim(),
          owner_email: form.owner_email.trim(),
          owner_password: form.owner_password,
        },
        { auth: false },
      );
      saveAuth(result.accessToken, result.user);
      setLastEmail(form.owner_email);
      await rememberDeviceBusiness();
      toast.success(`${form.business_name.trim()} siap dipakai. Mulai dari daftar persiapan ini.`);
      // Usaha baru masih kosong: daftar "Mulai dari sini" lebih berguna daripada layar kasir tanpa produk.
      router.replace("/help");
    } catch (err) {
      setLoading(false);
      if (err instanceof ApiError && err.status === 409) {
        setErrors({
          owner_email: (
            <>
              Email ini sudah terdaftar.{" "}
              <Link
                href={loginHref({ email: form.owner_email.trim().toLowerCase() })}
                className="font-medium underline"
              >
                Masuk dengan email ini
              </Link>
            </>
          ),
        });
        refs.owner_email.current?.focus();
        return;
      }
      setError(err instanceof ApiError ? err.message : "Gagal mendaftar. Periksa koneksi, lalu coba lagi.");
    }
  }

  if (!ready || registrationOpen === undefined) return null;

  if (registrationOpen === false) {
    return (
      <AuthShell
        title="Pendaftaran ditutup"
        description="Server BisnisMu ini tidak menerima pendaftaran usaha baru."
      >
        <p className="text-sm text-muted-foreground">
          Karyawan tidak perlu mendaftar: minta pemilik usaha membuatkan akun di Pengaturan → Pengguna &amp; Izin.
        </p>
        <Link href="/login" className={buttonVariants({ className: "h-11 w-full" })}>
          Masuk
        </Link>
      </AuthShell>
    );
  }

  const strength = passwordStrength(form.owner_password);

  const field = (
    id: Field,
    label: string,
    input: React.ReactNode,
    hint?: React.ReactNode,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {input}
      {errors[id] ? <FieldError id={`${id}-error`} message={errors[id]} /> : hint}
    </div>
  );
  const describedBy = (id: Field) => (errors[id] ? `${id}-error` : undefined);

  return (
    <AuthShell
      title="Daftarkan usaha"
      description="Outlet dan metode bayar disiapkan otomatis — siap jualan dalam beberapa menit."
      footer={
        <>
          Sudah punya akun?{" "}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Masuk
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        {field(
          "business_name",
          "Nama usaha",
          <Input
            ref={refs.business_name}
            id="business_name"
            maxLength={150}
            placeholder="mis. Warung Bu Ani"
            value={form.business_name}
            aria-invalid={!!errors.business_name}
            aria-describedby={describedBy("business_name")}
            onChange={update("business_name")}
            className={cn("h-11", errors.business_name && "border-destructive")}
          />,
          <p className="text-xs text-muted-foreground">Dipakai juga sebagai nama outlet pertama — bisa diganti nanti.</p>,
        )}

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">
            Jenis usaha <span className="font-normal text-muted-foreground">(opsional)</span>
          </legend>
          <div role="radiogroup" aria-label="Jenis usaha" className="flex flex-wrap gap-1.5">
            {BUSINESS_TYPES.map((type) => {
              const selected = form.business_type === type.value;
              return (
                <button
                  key={type.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setForm((f) => ({ ...f, business_type: selected ? "" : type.value }))}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {type.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {field(
          "owner_name",
          "Nama Anda",
          <Input
            ref={refs.owner_name}
            id="owner_name"
            autoComplete="name"
            maxLength={100}
            value={form.owner_name}
            aria-invalid={!!errors.owner_name}
            aria-describedby={describedBy("owner_name")}
            onChange={update("owner_name")}
            className={cn("h-11", errors.owner_name && "border-destructive")}
          />,
        )}

        {field(
          "owner_email",
          "Email",
          <Input
            ref={refs.owner_email}
            id="owner_email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={150}
            placeholder="nama@usaha.com"
            value={form.owner_email}
            aria-invalid={!!errors.owner_email}
            aria-describedby={describedBy("owner_email")}
            onChange={update("owner_email")}
            className={cn("h-11", errors.owner_email && "border-destructive")}
          />,
          <p className="text-xs text-muted-foreground">Untuk masuk. Simpan baik-baik — reset lewat email belum tersedia.</p>,
        )}

        {field(
          "owner_password",
          "Password",
          <PasswordInput
            ref={refs.owner_password}
            id="owner_password"
            autoComplete="new-password"
            value={form.owner_password}
            aria-invalid={!!errors.owner_password}
            aria-describedby={errors.owner_password ? "owner_password-error" : "owner_password-strength"}
            onChange={update("owner_password")}
            className={cn("h-11", errors.owner_password && "border-destructive")}
          />,
          <div id="owner_password-strength" className="flex flex-col gap-1.5">
            <span aria-hidden className="grid grid-cols-3 gap-1">
              {[1, 2, 3].map((level) => (
                <span
                  key={level}
                  className={cn("h-1 rounded-full", strength >= level ? STRENGTH[strength].bar : "bg-muted")}
                />
              ))}
            </span>
            <span className={cn("text-xs", STRENGTH[strength].tone)}>{STRENGTH[strength].label}</span>
          </div>,
        )}

        <FormError message={error} />
        <Button type="submit" disabled={loading} className="mt-1 h-11 w-full">
          {loading ? "Menyiapkan usaha..." : "Daftarkan usaha"}
        </Button>
      </form>
    </AuthShell>
  );
}
