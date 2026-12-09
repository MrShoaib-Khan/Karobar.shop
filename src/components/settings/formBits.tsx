import { isApiError } from "@/lib/fetcher";

/** First server error for a field (`errors[field]`). */
export function fieldErr(error: unknown, field: string): string | undefined {
  return isApiError(error) ? error.fieldError(field) : undefined;
}

/** Form-level error box, shown when the error isn't already attached to one of `fields`. */
export function FormAlert({ error, fields = [] }: { error: unknown; fields?: string[] }) {
  if (!error) return null;
  if (isApiError(error) && fields.some((f) => error.fieldError(f))) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
      {error instanceof Error ? error.message : "Something went wrong. Please try again."}
    </p>
  );
}
