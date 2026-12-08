
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  UserRoundPlus,
  ShieldCheck,
  Store,
} from "lucide-react";

import BrandLogo from "./BrandLogo";
import CheckList from "./CheckList";
import SocialLogin from "./SocialLogin";
import GreenButton from "./GreenButton";
import StoreIllustration from "./StoreIllustration";

import Input from "../ui/Input";
import PasswordInput from "../ui/PasswordInput";
import PhoneInput from "../ui/PhoneInput";

export default function SignupPanel() {
  const router = useRouter();

  const [formData, setFormData] = React.useState({
    fullName: "",
    email: "",
    phoneNumber: "",
    businessName: "",
    password: "",
  });

  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [success, setSuccess] = React.useState("");

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handlePhoneChange = (value: string) => {
    setFormData((prev) => ({
      ...prev,
      phoneNumber: value,
    }));
  };

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    try {
      setLoading(true);

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify(formData),
      });

      const result = await response.json();

      if (!response.ok) {
        const validationErrors = result.errors
          ? Object.values(result.errors).flat().join(", ")
          : "";

        throw new Error(
          validationErrors ||
          result.message ||
          "Registration failed"
        );
      }

      setSuccess("Your account has been created successfully!");

      setFormData({
        fullName: "",
        email: "",
        phoneNumber: "",
        businessName: "",
        password: "",
      });

      router.push("/auth/connect-social");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="signup" className="auth-panel signup-panel">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <BrandLogo />

        <p className="text-[13px] text-slate-900">
          Already have an account?
          <a
            href="/auth/login"
            className="ml-3 inline-flex items-center gap-2 rounded-full border border-green-400 px-4 py-2 font-semibold text-green-800"
          >
            Login →
          </a>
        </p>
      </header>

      <div className="mt-12 grid grid-cols-1 gap-7 lg:grid-cols-[1.05fr_0.95fr]">

        {/* Left content */}
        <div className="pt-2">
          <h1 className="text-[39px] font-extrabold leading-[1.16] tracking-tight text-[#09252f]">
            Start Your Business Journey with{" "}
            <span className="text-green-600">
              Karobar.shop
            </span>
          </h1>

          <p className="mt-8 text-lg font-medium leading-relaxed text-slate-900">
            Manage your online store, orders, and customers — all in one place.
          </p>

          <CheckList
            items={[
              "List Your Products Easily",
              "Connect WhatsApp & Instagram",
              "Get AI-Powered Support",
              "Track Orders & Shipments",
              "Compare Shipping Rates",
            ]}
          />

          <StoreIllustration />
        </div>

        {/* Signup form card */}
        <div className="relative mt-2 rounded-[28px] bg-white/95 px-5 pb-7 pt-[58px] shadow-xl">

          <div className="absolute left-1/2 top-[-27px] flex h-[78px] w-[78px] -translate-x-1/2 items-center justify-center rounded-full border-[6px] border-green-300 bg-gradient-to-br from-green-400 to-green-700 text-white shadow-lg">
            <UserRoundPlus size={43} />
          </div>

          <div className="mb-5 text-center">
            <h2 className="text-[22px] font-bold text-slate-900">
              Create Your Account
            </h2>

            <p className="mt-1 text-sm text-slate-800">
              Join Karobar.shop and grow your business
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-4"
          >

            {/* Full Name */}
            <Input
              label="Full Name"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              required
              placeholder="Enter your full name"
              icon={UserRoundPlus}
            />

            {/* Email */}
            <Input
              label="Email Address"
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
              type="email"
              placeholder="Enter your email address"
              icon={ShieldCheck}
            />

            {/* Phone Number */}
            <div className="max-w-full">
              <PhoneInput
                label="Phone Number"
                defaultCountry="PK"
                value={formData.phoneNumber}
                required
                onChange={(value, country) => {
                  setFormData((prev) => ({
                    ...prev,
                    phoneNumber: value,
                  }));
                }}
              />
            </div>

            {/* Business Name */}
            <Input
              label="Business Name"
              name="businessName"
              value={formData.businessName}
              onChange={handleChange}
              required
              placeholder="Enter your business name"
              icon={Store}
            />

            {/* Password */}
            <PasswordInput
              label="Password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              showStrength
              placeholder="Create a strong password"
              hint="Use uppercase, numbers and special characters."
            />

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            {/* Success Message */}
            {success && (
              <div
                role="status"
                className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
              >
                {success}
              </div>
            )}

            {/* Submit Button */}
            <GreenButton>
              <span className="flex items-center justify-center gap-2">
                <UserRoundPlus size={17} />
                {loading ? "Creating Account..." : "Register Now"}
              </span>
            </GreenButton>

          </form>

          <SocialLogin compact />

          <p className="mt-6 text-center text-xs font-medium text-slate-700">
            <ShieldCheck
              className="mr-1 inline text-green-600"
              size={18}
            />
            Your data is safe with us 💚
          </p>

        </div>
      </div>
    </section>
  );
}
