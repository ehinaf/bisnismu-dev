"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthNotice, AuthShell } from "@/components/auth/auth-shell";
import { FieldError } from "@/components/auth/field-error";
import { FormError } from "@/components/auth/form-error";
import { PasswordInput } from "@/components/auth/password-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { getToken, getUser, saveAuth, type AuthUser } from "@/lib/auth";
import { getLastEmail, homeFor, isValidEmail, safeNext, setLastEmail } from "@/lib/auth-redirect";
import { forgetDeviceBusiness, getDeviceBusiness, rememberDeviceBusiness, type DeviceBusiness } from "@/lib/device";
import { applyThemeColor } from "@/lib/theme-colors";
import { useRegistrationOpen } from "@/lib/hooks/use-registration-open";
import { cn } from "@/lib/utils";

interface LoginResponse {
  user: AuthUser;
  accessToken: string;
}

const PIN_MIN = 4;
const PIN_MAX = 6;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

// useSearchParams (?next=, ?alasan=, ?email=) butuh batas Suspense saat dirender statis.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <Login />
    </Suspense>
  );
}

function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const reason = params.get("alasan");
  const registrationOpen = useRegistrationOpen();
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<DeviceBusiness | null>(null);
  const [mode, setMode] = useState<"pin" | "email">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [capsLock, setCapsLock] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [pin, setPin] = useState("");
  /** Naik tiap PIN salah → titik-titik digetarkan ulang. */
  const [shake, setShake] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef("");

  // Sudah masuk → langsung ke aplikasi. Perangkat yang dikenal → tawarkan PIN.
  useEffect(() => {
    if (getToken()) {
      router.replace(next ?? homeFor(getUser()?.role));
      return;
    }
    const known = getDeviceBusiness();
    setDevice(known);
    if (known && !params.get("email")) setMode("pin");
    setEmail(params.get("email") ?? getLastEmail());
    setReady(true);
    // Hanya saat halaman dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Email sudah terisi → kursor langsung di password.
  useEffect(() => {
    if (!ready || mode !== "email") return;
    const frame = requestAnimationFrame(() => (email ? passwordRef.current : emailRef.current)?.focus());
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode]);

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errors: typeof fieldErrors = {};
    if (!email.trim()) errors.email = "Isi email Anda.";
    else if (!isValidEmail(email)) errors.email = "Format email belum benar, mis. nama@usaha.com.";
    if (!password) errors.password = "Isi password Anda.";
    setFieldErrors(errors);
    if (errors.email) return emailRef.current?.focus();
    if (errors.password) return passwordRef.current?.focus();

    setLoading(true);
    try {
      const result = await apiClient.post<LoginResponse>(
        "/auth/login",
        { email: email.trim(), password },
        { auth: false },
      );
      saveAuth(result.accessToken, result.user);
      setLastEmail(email);
      await rememberDeviceBusiness();
      router.replace(next ?? homeFor(result.user.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal masuk. Periksa koneksi, lalu coba lagi.");
      setPassword("");
      passwordRef.current?.focus();
      setLoading(false);
    }
  }

  const submitPin = useCallback(
    async (value: string) => {
      if (!device || value.length < PIN_MIN) return;
      setError(null);
      setLoading(true);
      try {
        const result = await apiClient.post<LoginResponse>(
          "/auth/login-pin",
          { business_id: device.id, pin_code: value },
          { auth: false },
        );
        saveAuth(result.accessToken, result.user);
        router.replace(next ?? homeFor(result.user.role));
      } catch (err) {
        pinRef.current = "";
        setPin("");
        setShake((n) => n + 1);
        setError(err instanceof ApiError ? err.message : "Gagal masuk. Periksa koneksi, lalu coba lagi.");
        setLoading(false);
      }
    },
    [device, router, next],
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (pinRef.current.length >= PIN_MAX) return;
      const value = pinRef.current + digit;
      pinRef.current = value;
      setError(null);
      setPin(value);
      // PIN paling panjang 6 digit — digit ke-6 langsung dicoba.
      if (value.length === PIN_MAX) void submitPin(value);
    },
    [submitPin],
  );

  const backspace = useCallback(() => {
    pinRef.current = pinRef.current.slice(0, -1);
    setPin(pinRef.current);
  }, []);

  // Keyboard fisik: angka, Backspace, Enter (kasir dengan keyboard/scanner).
  useEffect(() => {
    if (mode !== "pin" || !device) return;
    function onKey(e: KeyboardEvent) {
      if (loading) return;
      if (/^\d$/.test(e.key)) pressDigit(e.key);
      else if (e.key === "Backspace") backspace();
      else if (e.key === "Enter") void submitPin(pinRef.current);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, device, loading, pressDigit, backspace, submitPin]);

  function switchMode(value: "pin" | "email") {
    setMode(value);
    setError(null);
    setFieldErrors({});
    setShowForgot(false);
    pinRef.current = "";
    setPin("");
  }

  function handleForgetDevice() {
    forgetDeviceBusiness();
    // Perangkat dilepas dari usaha ini → warna temanya ikut dilupakan.
    applyThemeColor("blue");
    // Cabut juga izin login PIN perangkat ini di server (cookie httpOnly).
    void apiClient.post("/auth/forget-device", undefined, { auth: false }).catch(() => undefined);
    setDevice(null);
    switchMode("email");
  }

  function checkCaps(e: React.KeyboardEvent<HTMLInputElement>) {
    setCapsLock(e.getModifierState?.("CapsLock") ?? false);
  }

  if (!ready) return null;

  const pinMode = mode === "pin" && !!device;
  const notice =
    reason === "sesi" ? (
      <AuthNotice>Sesi Anda berakhir. Masuk lagi untuk melanjutkan pekerjaan.</AuthNotice>
    ) : reason === "keluar" ? (
      <AuthNotice tone="success">Anda sudah keluar. Sampai jumpa lagi.</AuthNotice>
    ) : null;

  if (showForgot) {
    return (
      <AuthShell
        notice={notice}
        title={pinMode ? "Lupa PIN?" : "Lupa password?"}
        description="Reset lewat email belum tersedia. Ikuti langkah sesuai peran Anda."
      >
        <ul className="flex flex-col gap-4 text-sm">
          {pinMode ? (
            <>
              <li>
                <p className="font-medium">Masuk dengan email</p>
                <p className="text-muted-foreground">
                  PIN hanya cara cepat. Pilih tab Email dan masuk dengan email & password akun Anda.
                </p>
              </li>
              <li>
                <p className="font-medium">Minta PIN baru</p>
                <p className="text-muted-foreground">
                  Pemilik atau admin bisa mengganti PIN Anda di Pengaturan → Pengguna & Izin → Ganti PIN.
                </p>
              </li>
            </>
          ) : (
            <>
              <li>
                <p className="font-medium">Karyawan (kasir, staf, manajer)</p>
                <p className="text-muted-foreground">
                  Minta pemilik atau admin mengganti password Anda di Pengaturan → Pengguna & Izin, lalu masuk dengan
                  password baru.
                </p>
              </li>
              <li>
                <p className="font-medium">Pemilik usaha</p>
                <p className="text-muted-foreground">
                  Hubungi pihak yang memasang BisnisMu untuk usaha Anda. Mereka bisa membuat password sementara dari
                  server; setelah masuk, ganti lewat menu akun → Ganti password.
                </p>
              </li>
            </>
          )}
        </ul>
        <Button
          variant="outline"
          className="h-11 w-full"
          onClick={() => {
            setShowForgot(false);
            if (pinMode) switchMode("email");
          }}
        >
          <ArrowLeft className="h-4 w-4" /> {pinMode ? "Masuk dengan email" : "Kembali ke halaman masuk"}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      notice={notice}
      title={device ? device.name : "Masuk ke BisnisMu"}
      description={pinMode ? "Masukkan PIN kasir Anda" : "Masuk dengan email dan password"}
      footer={
        device ? (
          <>
            Bukan {device.name}?{" "}
            <button type="button" onClick={handleForgetDevice} className="font-medium text-primary hover:underline">
              Ganti usaha
            </button>
          </>
        ) : registrationOpen ? (
          <>
            Belum punya akun usaha?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Daftarkan usaha
            </Link>
          </>
        ) : registrationOpen === false ? (
          "Belum punya akun? Minta kepada pemilik usaha."
        ) : undefined
      }
    >
      {device && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Cara masuk">
          {(
            [
              ["pin", "PIN kasir"],
              ["email", "Email"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => switchMode(value)}
              className={cn(
                "h-9 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                mode === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {pinMode ? (
        <div className="flex flex-col gap-5">
          <div
            key={shake}
            className={cn("flex justify-center gap-3", shake > 0 && "pin-shake")}
            aria-label={`${pin.length} dari ${PIN_MAX} digit PIN diisi`}
            role="status"
          >
            {Array.from({ length: PIN_MAX }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-3.5 w-3.5 rounded-full border-2 transition-colors",
                  i < pin.length
                    ? error
                      ? "border-destructive bg-destructive"
                      : "border-primary bg-primary"
                    : i < PIN_MIN
                      ? "border-primary/50"
                      : "border-border",
                )}
              />
            ))}
          </div>
          <FormError message={error} />
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map((k) => (
              <PinKey key={k} label={k} disabled={loading} onPress={() => pressDigit(k)} />
            ))}
            <PinKey label="Hapus satu digit" disabled={loading || pin.length === 0} onPress={backspace}>
              <Delete className="h-5 w-5" />
            </PinKey>
            <PinKey label="0" disabled={loading} onPress={() => pressDigit("0")} />
            <button
              type="button"
              disabled={loading || pin.length < PIN_MIN}
              onClick={() => void submitPin(pin)}
              className="h-14 rounded-xl bg-primary text-base font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {loading ? "Memeriksa…" : "Masuk"}
            </button>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            PIN 4–6 digit. Bisa juga diketik dengan keyboard.{" "}
            <button type="button" onClick={() => setShowForgot(true)} className="font-medium text-primary hover:underline">
              Lupa PIN?
            </button>
          </p>
        </div>
      ) : (
        <form noValidate onSubmit={handleEmailSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              ref={emailRef}
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="nama@usaha.com"
              value={email}
              aria-invalid={!!fieldErrors.email}
              aria-describedby={fieldErrors.email ? "email-error" : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                setFieldErrors((f) => ({ ...f, email: undefined }));
              }}
              className={cn("h-11", fieldErrors.email && "border-destructive")}
            />
            <FieldError id="email-error" message={fieldErrors.email} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="password">Password</Label>
              <button
                type="button"
                onClick={() => setShowForgot(true)}
                className="text-xs font-medium text-primary hover:underline"
              >
                Lupa password?
              </button>
            </div>
            <PasswordInput
              ref={passwordRef}
              id="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={!!fieldErrors.password}
              aria-describedby={
                [fieldErrors.password && "password-error", capsLock && "caps-lock"].filter(Boolean).join(" ") || undefined
              }
              onKeyDown={checkCaps}
              onKeyUp={checkCaps}
              onBlur={() => setCapsLock(false)}
              onChange={(e) => {
                setPassword(e.target.value);
                setFieldErrors((f) => ({ ...f, password: undefined }));
              }}
              className={cn("h-11", fieldErrors.password && "border-destructive")}
            />
            <FieldError id="password-error" message={fieldErrors.password} />
            {capsLock && (
              <p id="caps-lock" className="text-xs text-warning">
                Caps Lock menyala — password membedakan huruf besar dan kecil.
              </p>
            )}
          </div>
          <FormError message={error} />
          <Button type="submit" disabled={loading} className="mt-1 h-11 w-full">
            {loading ? "Memproses..." : "Masuk"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

function PinKey({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
      className="flex h-14 items-center justify-center rounded-xl border border-border bg-card text-xl font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted disabled:opacity-40"
    >
      {children ?? label}
    </button>
  );
}
