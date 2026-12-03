
import { Star, Quote } from "lucide-react";

const testimonials = [
  {
    name: "Ayesha Khan",
    role: "Fashion Store Owner",
    initials: "AK",
    color: "bg-pink-100 text-pink-700",
    review:
      "Karobar.shop made managing my online store so easy. I can manage products, orders, and customers from one simple dashboard.",
  },
  {
    name: "Ahmed Raza",
    role: "Electronics Business Owner",
    initials: "AR",
    color: "bg-blue-100 text-blue-700",
    review:
      "The order management and WhatsApp integration save me so much time. It's exactly what my business needed.",
  },
  {
    name: "Fatima Noor",
    role: "Beauty Brand Founder",
    initials: "FN",
    color: "bg-purple-100 text-purple-700",
    review:
      "I love how simple everything is. I can track my sales and manage my business without needing technical knowledge.",
  },
];

export default function Testimonials() {
  return (
    <section className="bg-[#f8fffc] px-5 py-20 sm:px-8 lg:px-16">
      <div className="mx-auto max-w-7xl">
        {/* Section Heading */}
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <span className="mb-4 inline-flex rounded-full bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-700">
            Customer Stories
          </span>

          <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
            Loved by businesses
            <span className="text-emerald-600"> like yours</span>
          </h2>

          <p className="mt-5 text-base leading-7 text-slate-600 sm:text-lg">
            See how business owners use Karobar.shop to simplify their daily
            operations and grow with confidence.
          </p>
        </div>

        {/* Testimonial Cards */}
        <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3">
          {testimonials.map((item) => (
            <article
              key={item.name}
              className="group relative rounded-3xl border border-slate-100 bg-white p-7 shadow-sm transition duration-300 hover:-translate-y-2 hover:shadow-xl hover:shadow-emerald-900/5"
            >
              <div className="mb-6 flex items-center justify-between">
                <div className="flex gap-1 text-amber-400">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Star
                      key={index}
                      size={17}
                      fill="currentColor"
                      strokeWidth={1.5}
                    />
                  ))}
                </div>

                <Quote
                  size={34}
                  className="text-emerald-100 transition group-hover:text-emerald-300"
                  fill="currentColor"
                />
              </div>

              <p className="min-h-32 text-base leading-7 text-slate-600">
                “{item.review}”
              </p>

              <div className="mt-8 flex items-center gap-4 border-t border-slate-100 pt-6">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold ${item.color}`}
                >
                  {item.initials}
                </div>

                <div>
                  <h3 className="font-bold text-slate-900">{item.name}</h3>
                  <p className="mt-1 text-sm text-slate-500">{item.role}</p>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Bottom Note */}
        <div className="mt-12 text-center">
          <p className="text-sm text-slate-500">
            Your business deserves simpler tools and smarter growth.
          </p>
        </div>
      </div>
    </section>
  );
}
