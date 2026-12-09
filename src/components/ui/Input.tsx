"use client";

import { AlertCircle } from "lucide-react";
import { ElementType, InputHTMLAttributes, useId } from "react";

interface BaseFieldProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
}

interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size">,
    BaseFieldProps {
  icon: ElementType;
}

function FieldError({ error }: { error?: string }) {
  if (!error) return null;

  return (
    <p
      role="alert"
      className="flex items-center gap-1.5 text-xs font-medium text-red-500"
    >
      <AlertCircle size={14} />
      {error}
    </p>
  );
}

function FieldLabel({
  htmlFor,
  label,
  required,
}: {
  htmlFor: string;
  label: string;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-sm font-semibold tracking-tight text-slate-800"
    >
      {label}
      {required && (
        <span className="ml-1 text-red-500">*</span>
      )}
    </label>
  );
}
export default function InputField({
  label,
  placeholder,
  icon: Icon,
  error,
  hint,
  required = false,
  id,
  type = "text",
  className = "",
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  return (
    <div className="w-full space-y-2">
      <FieldLabel
        htmlFor={inputId}
        label={label}
        required={required}
      />

      <div
        className={`
          flex h-12 w-full items-center rounded-xl
          border bg-white transition-all duration-200
          ${
            error
              ? "border-red-400 focus-within:border-red-500 focus-within:ring-4 focus-within:ring-red-500/10"
              : "border-slate-200 hover:border-slate-300 focus-within:border-green-500 focus-within:ring-4 focus-within:ring-green-500/10"
          }
        `}
      >
        <Icon
          size={19}
          strokeWidth={1.8}
          className={`ml-4 shrink-0 transition-colors ${
            error
              ? "text-red-400"
              : "text-slate-400 group-focus-within:text-green-600"
          }`}
        />

        <input
          {...props}
          id={inputId}
          name={props.name || inputId}
          type={type}
          placeholder={placeholder}
          required={required}
          aria-invalid={!!error}
          aria-describedby={
            error ? errorId : hint ? hintId : undefined
          }
          className={`
            h-full min-w-0 flex-1 bg-transparent px-3
            text-sm font-medium text-slate-800 outline-none
            placeholder:font-normal placeholder:text-slate-400
            ${className}
          `}
        />

        {error && (
          <AlertCircle
            size={18}
            className="mr-3 shrink-0 text-red-500"
          />
        )}
      </div>

      <FieldError error={error} />

      {!error && hint && (
        <p
          id={hintId}
          className="text-xs text-slate-500"
        >
          {hint}
        </p>
      )}
    </div>
  );
}