
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  LockKeyhole,
  ShieldCheck,
  Mail,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";

import BrandLogo from "./BrandLogo";
import CheckList from "./CheckList";
import SocialLogin from "./SocialLogin";
import GreenButton from "./GreenButton";
import LaptopIllustration from "./LaptopIllustration";
import InputField from "../ui/Input";
import PasswordInput from "../ui/PasswordInput";

export default function LoginPanel() {
  const router = useRouter();

  const [emailOrPhone, setEmailOrPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          emailOrPhone,
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.message || "Login failed. Please try again.");
        return;
      }

      setSuccess("Login successful! Redirecting...");

      // Redirect after successful login
      router.push("/dashboard");
      router.refresh();

    } catch (error) {
      console.error("Login error:", error);
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="login" className="auth-panel login-panel">
      <header>
        <BrandLogo />
      </header>

      <div className="mt-12 grid grid-cols-1 gap-7 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left content */}
        <div className="pt-2">
          <h1 className="text-[40px] font-extrabold leading-tight text-[#09252f]">
            Welcome Back!
          </h1>

          <p className="mt-4 max-w-[320px] text-lg font-medium leading-relaxed text-slate-900">
            Login to your Karobar.shop account and take your business to the next level.
          </p>

          <CheckList
            items={[
              "Manage Orders",
              "Track Shipments",
              "Grow Your Business",
            ]}
          />

          <LaptopIllustration />

          <div className="mt-5 text-center">
            <p className="text-[17px] font-semibold text-slate-900">
              New to Karobar.shop?
            </p>

            <a
              href="/auth/register"
              className="mt-2 inline-flex items-center gap-2 rounded-full border-2 border-green-600 px-6 py-3 text-sm font-bold text-green-800 hover:bg-green-50"
            >
              Create an Account →
            </a>
          </div>
        </div>

        {/* Login form card */}
        <div className="relative mt-2 rounded-[28px] bg-white/95 px-5 pb-7 pt-[80px] shadow-xl">
          <div className="absolute left-1/2 top-[-40px] flex h-[96px] w-[96px] -translate-x-1/2 items-center justify-center rounded-full border-[7px] border-green-300 bg-gradient-to-br from-green-400 to-green-700 text-white shadow-lg">
            <LockKeyhole size={47} />
          </div>

          <div className="mb-8 text-center">
            <h2 className="text-[25px] font-bold text-slate-900">
              Login to Karobar.shop
            </h2>

            <p className="mt-1 text-sm text-slate-800">
              Enter your details to continue
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-7">

            {/* Email or Phone */}
            <InputField
              label="Email or Phone Number"
              placeholder="Enter your email or phone"
              icon={Mail}
              value={emailOrPhone}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setEmailOrPhone(e.target.value)
              }
              required
            />

            {/* Password */}
            <PasswordInput
                          label="Password"
                          name="password"
                          value={password}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                            setPassword(e.target.value)
                          }
                          required
                          placeholder="Enter your password"
                        />

            {/* Error message */}
            {error && (
              <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
                {error}
              </div>
            )}

            {/* Success message */}
            {success && (
              <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
                {success}
              </div>
            )}

            {/* Remember me and forgot password */}
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-green-600"
                />
                Remember Me
              </label>

              <a
                href="#forgot-password"
                className="font-medium text-green-700 underline"
              >
                Forgot Password?
              </a>
            </div>

            {/* Login button */}
            <GreenButton>
              {loading ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  Logging in...
                </>
              ) : (
                <>
                  <LockKeyhole size={17} />
                  Login Now
                </>
              )}
            </GreenButton>

          </form>

          <SocialLogin compact />

          <div className="mt-9 flex items-center gap-3 rounded-[22px] bg-[#e0f8ef] p-4">
            <ShieldCheck className="shrink-0 text-green-600" size={43} />

            <div>
              <p className="text-sm font-bold text-slate-900">
                Secure & Trusted
              </p>

              <p className="text-[11px] text-slate-700">
                Your information is protected
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

