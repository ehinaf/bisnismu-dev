import { Button } from "@/components/ui/button";

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="outline" className="shrink-0" onClick={onRetry}>
          Coba lagi
        </Button>
      )}
    </div>
  );
}
