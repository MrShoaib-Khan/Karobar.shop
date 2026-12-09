"use client";

import { AlertCircle, ChevronDown } from "lucide-react";
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import { cn } from "@/lib/cn";

const controlBase =
  "w-full rounded-xl border bg-white text-[15px] text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 " +
  "focus:ring-4 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm";

export function controlClasses(invalid?: boolean, extra?: string) {
  return cn(
    controlBase,
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/10"
      : "border-slate-200 hover:border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/10",
    extra
  );
}

interface FieldProps {
  label: ReactNode;
  /** Single error message (shown in red, linked via aria-describedby). */
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  /** The control. Its `id`, `aria-invalid` and `aria-describedby` are filled in. */
  children: ReactElement<{ id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>;
  className?: string;
  id?: string;
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({ label, error, hint, required, children, className, id }: FieldProps) {
  const generated = useId();
  const controlId = id ?? children.props.id ?? generated;
  const describedBy = error ? `${controlId}-error` : hint ? `${controlId}-hint` : undefined;

  return (
    <div className={cn("w-full space-y-1.5", className)}>
      <label htmlFor={controlId} className="block text-sm font-semibold text-slate-800">
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
      </label>
      {isValidElement(children)
        ? cloneElement(children, { id: controlId, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })
        : children}
      {error ? (
        <p id={`${controlId}-error`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p id={`${controlId}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> {
  invalid?: boolean;
  /** Text or icon inside the box on the left, e.g. "Rs." */
  prefix?: ReactNode;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput({ invalid, prefix, className, ...props }, ref) {
  const isInvalid = invalid || props["aria-invalid"] === true;
  if (!prefix) {
    return <input ref={ref} className={controlClasses(isInvalid, cn("h-11 px-3.5", className))} {...props} />;
  }
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-medium text-slate-500">{prefix}</span>
      <input ref={ref} className={controlClasses(isInvalid, cn("h-11 pl-11 pr-3.5", className))} {...props} />
    </div>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options?: { value: string; label: string; disabled?: boolean }[];
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ invalid, options, placeholder, className, children, ...props }, ref) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={controlClasses(invalid || props["aria-invalid"] === true, cn("h-11 appearance-none pl-3.5 pr-10", className))}
        {...props}
      >
        {placeholder !== undefined && (
          <option value="" disabled={props.required}>
            {placeholder}
          </option>
        )}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ invalid, className, rows = 4, ...props }, ref) {
  return <textarea ref={ref} rows={rows} className={controlClasses(invalid || props["aria-invalid"] === true, cn("px-3.5 py-2.5", className))} {...props} />;
});

/** Checkbox / switch-like toggle with a 44px touch target. */
export function Checkbox({ label, description, className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={props.id ?? id} className={cn("flex min-h-11 cursor-pointer items-start gap-3 py-2", className)}>
      <input id={props.id ?? id} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-emerald-600" {...props} />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  );
}
