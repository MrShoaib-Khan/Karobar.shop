
"use client";

import { useId, useState } from "react";
import { ChevronDown, Phone } from "lucide-react";

interface Country {
  name: string;
  code: string;
  dialCode: string;
  flag: string;
}

interface PhoneInputProps {
  label?: string;
  value?: string;
  defaultCountry?: string;
  placeholder?: string;
  required?: boolean;
  error?: string;
  onChange?: (value: string, country: Country) => void;
}

const countries: Country[] = [
  { name: "Pakistan", code: "PK", dialCode: "+92", flag: "🇵🇰" },
  { name: "United States", code: "US", dialCode: "+1", flag: "🇺🇸" },
  { name: "United Kingdom", code: "GB", dialCode: "+44", flag: "🇬🇧" },
  { name: "India", code: "IN", dialCode: "+91", flag: "🇮🇳" },
  { name: "United Arab Emirates", code: "AE", dialCode: "+971", flag: "🇦🇪" },
  { name: "Saudi Arabia", code: "SA", dialCode: "+966", flag: "🇸🇦" },
  { name: "Canada", code: "CA", dialCode: "+1", flag: "🇨🇦" },
  { name: "Australia", code: "AU", dialCode: "+61", flag: "🇦🇺" },
  { name: "Germany", code: "DE", dialCode: "+49", flag: "🇩🇪" },
  { name: "France", code: "FR", dialCode: "+33", flag: "🇫🇷" },
];

export default function PhoneInput({
  label = "Phone Number",
  value = "",
  defaultCountry = "PK",
  placeholder = "300 1234567",
  required = false,
  error,
  onChange,
}: PhoneInputProps) {
  const id = useId();

  const [selectedCountry, setSelectedCountry] = useState(
    countries.find((country) => country.code === defaultCountry) ??
    countries[0]
  );

  const [phone, setPhone] = useState(() =>
    value.startsWith(selectedCountry.dialCode)
      ? value.slice(selectedCountry.dialCode.length)
      : value
  );

  const handlePhoneChange = (newPhone: string) => {
    const cleaned = newPhone.replace(/[^\d]/g, "");

    setPhone(cleaned);
    onChange?.(
      cleaned ? `${selectedCountry.dialCode}${cleaned}` : "",
      selectedCountry
    );
  };

  const handleCountryChange = (code: string) => {
    const country = countries.find((item) => item.code === code);
    if (!country) return;

    setSelectedCountry(country);

    onChange?.(
      phone ? `${country.dialCode}${phone}` : "",
      country
    );
  };

  return (
    <div className="w-full space-y-2">
      <label
        htmlFor={id}
        className="block text-sm font-semibold tracking-tight text-slate-800"
      >
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <div
        className={`
          flex h-12 w-full items-center rounded-xl
          border bg-white transition-all duration-200
          ${error
            ? "border-red-400 focus-within:border-red-500 focus-within:ring-4 focus-within:ring-red-500/10"
            : "border-slate-200 hover:border-slate-300 focus-within:border-green-500 focus-within:ring-4 focus-within:ring-green-500/10"
          }
        `}
      >
        <Phone
          size={19}
          strokeWidth={1.8}
          className={`ml-4 shrink-0 ${error ? "text-red-400" : "text-slate-400"
            }`}
        />

        <div className="relative ml-3 flex h-full shrink-0 items-center">
          <select
            value={selectedCountry.code}
            onChange={(e) => handleCountryChange(e.target.value)}
            aria-label="Country code"
            className="h-full max-w-[105px] cursor-pointer appearance-none bg-transparent pr-6 text-sm font-medium text-slate-700 outline-none"
          >
            {countries.map((country) => (
              <option
                key={country.code}
                value={country.code}
                className="bg-white py-3 px-2 cursor-pointer font-medium text-slate-700"
              >
                {country.flag} ({country.dialCode})
              </option>
            ))}
          </select>

          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-1 text-slate-400"
          />
        </div>

        <span className="h-6 w-px shrink-0 bg-slate-200" />

        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={phone}
          onChange={(e) => handlePhoneChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          aria-invalid={!!error}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm font-medium text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
