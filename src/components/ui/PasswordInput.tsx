"use client";

import { AlertCircle, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { InputHTMLAttributes, useState } from "react";

interface BaseFieldProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
}

interface PasswordFieldProps extends BaseFieldProps {
  placeholder?: string;
  name?: string;
  showStrength?: boolean;
  autoComplete?: string;
  value?: string;
  onChange?: InputHTMLAttributes<HTMLInputElement>["onChange"];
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

export default function PasswordField({
  label = "Password",
  placeholder = "Enter your password",
  name = "password",
  required = true,
  error,
  hint,
  showStrength = false,
  autoComplete,
  value,
  onChange,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [internalPassword, setInternalPassword] = useState("");

  const password = value ?? internalPassword;

  const handleChange: InputHTMLAttributes<HTMLInputElement>["onChange"] =
    (event) => {
      if (value === undefined) {
        setInternalPassword(event.target.value);
      }

      onChange?.(event);
    };

  // Password strength
  const hasLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  const score = [
    hasLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecial,
  ].filter(Boolean).length;

  const strength =
    password.length === 0
      ? 0
      : score <= 2
        ? 1
        : score <= 3
          ? 2
          : 3;

  const strengthLabels = ["", "Weak", "Good", "Strong"];

  const strengthColors = [
    "",
    "bg-red-500",
    "bg-yellow-500",
    "bg-green-500",
  ];

  return (
    <div className="w-full space-y-2">
      <FieldLabel
        htmlFor={name}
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
        <LockKeyhole
          size={19}
          className="ml-4 shrink-0 text-slate-400"
          strokeWidth={1.8}
        />

        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          value={password}
          onChange={handleChange}
          required={required}
          placeholder={placeholder}
          autoComplete={
            autoComplete ||
            (name === "new-password"
              ? "new-password"
              : "current-password")
          }
          aria-invalid={!!error}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm font-medium text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-green-50 hover:text-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
        >
          {visible ? (
            <EyeOff size={19} />
          ) : (
            <Eye size={19} />
          )}
        </button>
      </div>

      <FieldError error={error} />

      {!error && hint && (
        <p className="text-xs text-slate-500">{hint}</p>
      )}

      {showStrength && password.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex gap-1.5">
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={`
                  h-1.5 flex-1 rounded-full transition-colors
                  ${
                    strength >= level
                      ? strengthColors[strength]
                      : "bg-slate-200"
                  }
                `}
              />
            ))}
          </div>

          <p className="text-xs font-medium text-slate-500">
            Password strength:{" "}
            <span
              className={
                strength === 1
                  ? "text-red-500"
                  : strength === 2
                    ? "text-yellow-600"
                    : "text-green-600"
              }
            >
              {strengthLabels[strength]}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}