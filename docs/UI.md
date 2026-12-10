# Karobar.shop — UI rules

Every screen follows these rules. Sellers are busy shop owners on phones, not technical users.

## Principles
1. **Mobile-first.** Design for a 360–390px phone first, then widen. No horizontal page scroll at 360px (tables scroll inside their card or become cards via `ResponsiveTable`).
2. **One primary action per screen** (green `Button`/`ButtonLink` in the `PageHeader`). Everything else is `secondary` or `ghost`. Destructive actions use `danger` and always go through `ConfirmDialog`.
3. **Plain language.** Short labels ("Add product", "Mark as paid"), no jargon (say "Parcel returned", not "RTO"). Roman-Urdu hints are welcome where they help ("Order kahan hai?"). Money is `Rs 2,500` (integer rupees), phones are shown as `0300 1234567`.
4. **Every list has 3 states:** loading (`SkeletonList`, or `ResponsiveTable loading`), empty (`EmptyState` with one next step) and error (`ErrorState` with retry). Mutations show a `useToast()` success/error.
5. **Touch targets ≥ 44px** (`Button` md/lg/icon sizes, inputs are h-11). Visible focus rings, labels on every input, `aria-*` handled by the kit.

## The kit (`@/components/ui`)
| Need | Use |
|---|---|
| Page title + actions | `PageHeader` (actions wrap under the title on phones) |
| Buttons / links that look like buttons | `Button` (`variant`: primary · secondary · ghost · danger, `size`: sm · md · lg · icon, `loading`), `ButtonLink` |
| Containers | `Card`, `CardHeader`, `CardBody`, `CardFooter` |
| Lists of records | `ResponsiveTable` (table on md+, stacked cards on phones) + `Pagination` + `SearchInput` + `Tabs` for status filters |
| Status pills | `StatusBadge status="pending"` (all app statuses mapped in `STATUS_STYLES`), `Badge` for anything else |
| Forms | `Field` (label + hint + error) wrapping `TextInput` / `Select` / `Textarea` / `Checkbox`; `PhoneInput`, `PasswordInput`, `IconInput` for auth-style fields. Show server field errors from `ApiError.fieldError(name)` |
| On/off settings | `Switch` (48×28 track in a 44px target; `label` or `labelledBy`) |
| Dialogs | `Modal` (bottom sheet on phones, footer buttons stack full-width), `ConfirmDialog` for "Are you sure?" |
| Numbers on dashboards | `StatCard` |
| Nothing / failed | `EmptyState`, `ErrorState` |
| Loading | `Skeleton`, `SkeletonText`, `SkeletonList`, `Spinner` |
| Feedback after an action | `const toast = useToast(); toast.success("Saved")` |

Data fetching: TanStack Query (`useQuery`/`useMutation`) with `apiGet/apiPost/apiPatch/apiDelete/apiUpload` from `@/lib/fetcher` (they unwrap `{ success, data }` and throw `ApiError`). Current user: `useMe()`.

## Screen recipes
- **List page:** `PageHeader` (title, one-line description, primary action) → `Card` containing `Tabs` (status) + `SearchInput` + filters row (wraps on phones) → `ResponsiveTable` → `Pagination`. Keep URL query params (`?status=&page=&search=`) in sync so back/refresh work.
- **Detail page:** `PageHeader` with a back link (`← Orders`) and status badge; content in stacked `Card`s (1 column on phones, 2/3 + 1/3 grid on `lg`). Actions that change status live in the header or a sticky bottom bar on phones.
- **Form page / modal:** one column on phones, two on `md+` for short fields. Required fields marked by `Field required`. Primary button at the end ("Save product"), disabled + `loading` while saving. Validate with the same zod schema as the API (`src/validators`).
- **Confirmation:** `ConfirmDialog` with a question title ("Cancel this order?"), a sentence on the consequence, and a verb on the button ("Cancel order").

## Look & spacing
- Colors: brand emerald (`emerald-500/600`, tokens `brand-*`), sidebar deep green (`bg-sidebar`), page surface `bg-surface` (#f1f5fc), text `slate-900` / secondary `slate-500`. Status colors only via `StatusBadge`.
- Radius: cards `rounded-2xl`, controls/buttons `rounded-xl`, pills `rounded-full`. Shadows: `shadow-card` for cards, `shadow-pop` for menus/dialogs.
- Spacing scale (Tailwind): 2 · 3 · 4 · 5 · 6. Page padding `px-3 sm:px-5 lg:px-6`; gap between cards `gap-4`; card padding `px-4 py-4 sm:px-5`; form field spacing `space-y-4`.
- Type: page title `text-xl sm:text-2xl font-extrabold`, card title `text-base font-bold`, body `text-sm`, inputs 15px on phones (prevents iOS zoom).
- Icons: `lucide-react`, 16–20px, `aria-hidden` when next to text.

## Checking your screen
`npm run dev:memory` (in-memory DB with demo accounts: `demo@karobar.shop` / `admin@karobar.shop`, password `Demo1234`), then:
```
node scripts/screenshot.mjs http://localhost:3000/dashboard/orders /tmp/orders-phone.png 390 844 --as demo@karobar.shop
node scripts/screenshot.mjs http://localhost:3000/dashboard/orders /tmp/orders-desktop.png 1440 900 --as demo@karobar.shop
```
Look at both before calling a screen done.
