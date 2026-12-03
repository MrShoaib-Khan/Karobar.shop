
"use client";
import { FaApple as Apple } from "react-icons/fa6";
import {FaGoogle as Google} from "react-icons/fa";
import { FaFacebook as Facebook } from "react-icons/fa6";

interface SocialLoginProps {
  compact?: boolean;
  onGoogleClick?: () => void;
  onFacebookClick?: () => void;
  onAppleClick?: () => void;
}

export default function SocialLogin({
  compact = false,
  onGoogleClick,
  onFacebookClick,
  onAppleClick,
}: SocialLoginProps) {
  const socialProviders = [
    {
      name: "Google",
      icon: <Google size={20} strokeWidth={2} />,
      onClick: onGoogleClick,
      className: "text-google-300",
    },
    {
      name: "Facebook",
      icon: <Facebook size={20} fill="#1877F2" color="#1877F2" />,
      onClick: onFacebookClick,
      className: "text-[#1877F2]",
    },
    {
      name: "Apple",
      icon: <Apple size={21} fill="currentColor" />,
      onClick: onAppleClick,
      className: "text-black",
    },
  ];

  return (
    <div className="mt-6 w-full">
      {/* Divider */}
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-slate-200" />

        <span className="whitespace-nowrap text-xs font-medium text-slate-500">
          Or continue with
        </span>

        <span className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Social Buttons */}
      <div className="mt-5 grid grid-cols-3 gap-3">
        {socialProviders.map((provider) => (
          <button
            key={provider.name}
            type="button"
            onClick={provider.onClick}
            aria-label={`Continue with ${provider.name}`}
            title={provider.name}
            className={`
              flex h-12 items-center justify-center gap-2
              cursor-pointer
              rounded-xl border border-slate-200
              bg-white text-sm font-semibold text-slate-700
              transition-all duration-200
              hover:border-slate-300 hover:bg-slate-50
              hover:shadow-sm active:scale-[0.97]
              focus-visible:outline-none
              focus-visible:ring-2 focus-visible:ring-green-500
              focus-visible:ring-offset-2
              ${compact ? "px-2" : "px-3"}
            `}
          >
            <span className={provider.className}>
              {provider.icon}
            </span>

            {!compact && (
              <span className="whitespace-nowrap border-none text-green-400">{provider.name}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
