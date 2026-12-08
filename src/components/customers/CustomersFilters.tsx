
import { Search, SlidersHorizontal } from "lucide-react";

interface CustomersFiltersProps {
  search: string;
  setSearch: (value: string) => void;
  city: string;
  setCity: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  segment: string;
  setSegment: (value: string) => void;
  cities: string[];
}

export default function CustomersFilters({
  search,
  setSearch,
  city,
  setCity,
  status,
  setStatus,
  segment,
  setSegment,
  cities,
}: CustomersFiltersProps) {
  return (
    <div className="grid grid-cols-1 gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="relative xl:col-span-1">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, phone..."
          className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-3 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      <div className="relative">
        <SlidersHorizontal
          size={17}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />

        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="w-full appearance-none rounded-xl border border-gray-200 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-indigo-500"
        >
          <option value="All">All Cities</option>
          {cities.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      <select
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
      >
        <option value="All">All Statuses</option>
        <option value="Active">Active</option>
        <option value="Inactive">Inactive</option>
      </select>

      <select
        value={segment}
        onChange={(e) => setSegment(e.target.value)}
        className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
      >
        <option value="All">All Segments</option>
        <option value="VIP">VIP</option>
        <option value="Regular">Regular</option>
        <option value="New">New</option>
        <option value="At Risk">At Risk</option>
      </select>
    </div>
  );
}
