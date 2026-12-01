/** Pesan salah di bawah satu kolom; `id` dipakai aria-describedby kolomnya. */
export function FieldError({ id, message }: { id: string; message?: React.ReactNode }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}
