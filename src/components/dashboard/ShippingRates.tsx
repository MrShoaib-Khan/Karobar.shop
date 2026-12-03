
"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Clock3,
  MapPin,
  Package,
  Search,
  Settings2,
  Truck,
  XCircle,
} from "lucide-react";

const initialCouriers = [
  {
    id: 1,
    name: "TCS",
    service: "Overnight Express",
    logo: "TCS",
    color: "bg-blue-50 text-blue-700",
    local: 180,
    national: 250,
    perKg: 45,
    delivery: "1–2 Days",
    cod: "Available",
    active: true,
  },
  {
    id: 2,
    name: "Leopards Courier",
    service: "Express Delivery",
    logo: "LC",
    color: "bg-orange-50 text-orange-700",
    local: 160,
    national: 230,
    perKg: 40,
    delivery: "1–3 Days",
    cod: "Available",
    active: true,
  },
  {
    id: 3,
    name: "M&P Courier",
    service: "Overnight Service",
    logo: "M&P",
    color: "bg-purple-50 text-purple-700",
    local: 175,
    national: 240,
    perKg: 42,
    delivery: "1–2 Days",
    cod: "Available",
    active: true,
  },
  {
    id: 4,
    name: "PostEx",
    service: "E-commerce Delivery",
    logo: "PX",
    color: "bg-emerald-50 text-emerald-700",
    local: 150,
    national: 220,
    perKg: 35,
    delivery: "2–3 Days",
    cod: "Available",
    active: false,
  },
];

export default function ShippingRates() {
  const [couriers, setCouriers] = useState(initialCouriers);
  const [search, setSearch] = useState("");
  const [zone, setZone] = useState("national");
  const [weight, setWeight] = useState("1");
  const [selectedCourier, setSelectedCourier] = useState("all");

  const activeCouriers = couriers.filter((c) => c.active).length;

  const filteredCouriers = useMemo(
    () =>
      couriers.filter((courier) =>
        courier.name.toLowerCase().includes(search.toLowerCase())
      ),
    [couriers, search]
  );

  const calculateRate = (courier: (typeof couriers)[number]) => {
    const base = zone === "local" ? courier.local : courier.national;
    const extraWeight = Math.max(0, Number(weight) - 1);
    return base + extraWeight * courier.perKg;
  };

  const cheapestCourier = [...couriers]
    .filter((c) => c.active)
    .sort((a, b) => calculateRate(a) - calculateRate(b))[0];

  const selectedRate = couriers.find(
    (c) => c.id.toString() === selectedCourier
  );

  const formatPrice = (amount: number) =>
    `Rs. ${amount.toLocaleString("en-PK")}`;

  const toggleCourier = (id: number) => {
    setCouriers((current) =>
      current.map((courier) =>
        courier.id === id
          ? { ...courier, active: !courier.active }
          : courier
      )
    );
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Truck size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Shipping Rates
            </h2>
            <p className="text-xs text-slate-500">
              Manage couriers and compare delivery charges
            </p>
          </div>
        </div>

        <button className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
          <Settings2 size={15} />
          Shipping Settings
        </button>
      </div>

      {/* Overview */}
      <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 sm:grid-cols-3">
        <div className="p-4">
          <p className="text-xs text-slate-500">Connected Couriers</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {activeCouriers}
          </p>
          <p className="mt-1 text-[11px] text-emerald-600">
            Active services
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-slate-500">Lowest Starting Rate</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {cheapestCourier ? formatPrice(zone === "local" ? cheapestCourier.local : cheapestCourier.national) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            1 kg · Selected zone
          </p>
        </div>

        <div className="col-span-2 border-t border-slate-100 p-4 sm:col-span-1 sm:border-l sm:border-t-0">
          <p className="text-xs text-slate-500">Delivery Coverage</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">Nationwide</p>
          <p className="mt-1 text-[11px] text-slate-400">
            Subject to courier availability
          </p>
        </div>
      </div>

      {/* Rate calculator */}
      <div className="border-b border-slate-100 p-5">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Calculator size={17} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Shipping Rate Calculator
            </h3>
            <p className="text-xs text-slate-400">
              Estimate delivery charges for your parcel
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Delivery Zone
            </label>
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-emerald-500"
            >
              <option value="national">Intercity / Nationwide</option>
              <option value="local">Same City / Local</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Parcel Weight (KG)
            </label>
            <input
              type="number"
              min="0.1"
              max="50"
              step="0.5"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Compare Courier
            </label>
            <select
              value={selectedCourier}
              onChange={(e) => setSelectedCourier(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-emerald-500"
            >
              <option value="all">All Active Couriers</option>
              {couriers.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {Number(weight) > 0 && Number(weight) <= 50 && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {couriers
              .filter((c) => c.active)
              .filter((c) =>
                selectedCourier === "all"
                  ? true
                  : c.id.toString() === selectedCourier
              )
              .sort((a, b) => calculateRate(a) - calculateRate(b))
              .map((courier, index) => (
                <div
                  key={courier.id}
                  className={`rounded-xl border p-3 ${
                    index === 0 && selectedCourier === "all"
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-slate-100 bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      {courier.name}
                    </span>
                    {index === 0 && selectedCourier === "all" && (
                      <span className="rounded-full bg-emerald-100 px-2 py-1 text-[9px] font-bold text-emerald-700">
                        LOWEST
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xl font-bold text-slate-900">
                    {formatPrice(calculateRate(courier))}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock3 size={12} />
                    {courier.delivery} estimated
                  </p>
                </div>
              ))}
          </div>
        )}

        {(Number(weight) <= 0 || Number(weight) > 50) && (
          <p className="mt-3 text-xs text-red-600">
            Enter a parcel weight between 0.1 and 50 kg.
          </p>
        )}
      </div>

      {/* Courier list */}
      <div className="p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Courier Rate Cards
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Manage your courier pricing and availability
            </p>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courier..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="pb-3 font-semibold">Courier</th>
                <th className="pb-3 font-semibold">Local Rate</th>
                <th className="pb-3 font-semibold">National Rate</th>
                <th className="pb-3 font-semibold">Extra / KG</th>
                <th className="pb-3 font-semibold">Delivery Time</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 text-right font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredCouriers.map((courier) => (
                <tr key={courier.id} className="hover:bg-emerald-50/30">
                  <td className="py-4 pr-3">
                    <div className="flex items-center gap-2.5">
                      <div className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold ${courier.color}`}>
                        {courier.logo}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-800">
                          {courier.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {courier.service}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="py-4 text-xs font-semibold text-slate-700">
                    {formatPrice(courier.local)}
                  </td>
                  <td className="py-4 text-xs font-semibold text-slate-700">
                    {formatPrice(courier.national)}
                  </td>
                  <td className="py-4 text-xs text-slate-600">
                    {formatPrice(courier.perKg)}
                  </td>
                  <td className="py-4 text-xs text-slate-500">
                    {courier.delivery}
                  </td>
                  <td className="py-4">
                    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${courier.active ? "text-emerald-600" : "text-slate-400"}`}>
                      {courier.active ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <XCircle size={13} />
                      )}
                      {courier.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    <button
                      onClick={() => toggleCourier(courier.id)}
                      className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                        courier.active
                          ? "bg-red-50 text-red-600 hover:bg-red-100"
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      {courier.active ? "Disable" : "Enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredCouriers.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              No courier services found.
            </div>
          )}
        </div>
      </div>

      {/* Footer note */}
      <div className="flex items-start gap-2 border-t border-amber-100 bg-amber-50/70 px-5 py-4">
        <Package size={16} className="mt-0.5 shrink-0 text-amber-600" />
        <p className="text-[11px] leading-5 text-amber-800">
          <strong>Demo rates:</strong> These are illustrative values, not
          verified courier quotations. Actual charges may vary by destination,
          weight, COD, fuel surcharge, taxes, and your business contract.
        </p>
      </div>
    </section>
  );
}
