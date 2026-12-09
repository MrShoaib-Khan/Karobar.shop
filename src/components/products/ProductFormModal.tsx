"use client";

import { ChevronDown, PackagePlus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, Checkbox, Field, Modal, Select, TextInput, Textarea, useToast } from "@/components/ui";
import { apiDelete, apiPatch, apiPost, apiUpload, isApiError } from "@/lib/fetcher";
import type { Category, Product } from "@/types/product";
import { PRODUCT_DEFAULT_LOW_STOCK, productCreateSchema, productUpdateSchema } from "@/validators/products";

import { errorMessage, useRefreshCatalog } from "./hooks";
import ImagesField, { newImageKey, type ImageItem } from "./ImagesField";
import VariantsEditor, { newVariantRow, splitOptions, type VariantRow } from "./VariantsEditor";

const NEW_CATEGORY = "__new";

interface FormState {
  name: string;
  description: string;
  price: string;
  salePrice: string;
  categoryId: string;
  newCategory: string;
  stockQuantity: string;
  lowStockThreshold: string;
  draft: boolean;
  sku: string;
  weightGrams: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  variants: VariantRow[];
}

function initialState(p: Product | null): FormState {
  const s = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    name: p?.name ?? "",
    description: p?.description ?? "",
    price: s(p?.price),
    salePrice: s(p?.salePrice),
    categoryId: p?.categoryId ?? "",
    newCategory: "",
    stockQuantity: p ? s(p.stockQuantity) : "",
    lowStockThreshold: s(p?.lowStockThreshold ?? PRODUCT_DEFAULT_LOW_STOCK),
    draft: p?.status === "draft",
    sku: p?.sku ?? "",
    weightGrams: s(p?.weightGrams ?? 500),
    lengthCm: p?.dimensions.lengthCm ? s(p.dimensions.lengthCm) : "",
    widthCm: p?.dimensions.widthCm ? s(p.dimensions.widthCm) : "",
    heightCm: p?.dimensions.heightCm ? s(p.dimensions.heightCm) : "",
    variants: (p?.variants ?? []).map((v) => newVariantRow({ name: v.name, options: v.options.join(", "), priceModifier: v.priceModifier ? String(v.priceModifier) : "" })),
  };
}

const num = (v: string): number | undefined => (v.trim() === "" ? undefined : Number(v.replace(/,/g, "")));
const digits = (v: string) => v.replace(/[^\d]/g, "");

type Errors = Record<string, string>;

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Add / edit a product in one sheet: photos, price, stock, category, variants, shipping details. */
export default function ProductFormModal({
  open,
  product,
  categories,
  onClose,
  onAdjustStock,
  onDelete,
  covered = false,
}: {
  open: boolean;
  /** Another dialog is open on top (keeps Escape from closing this one too). */
  covered?: boolean;
  /** null = new product */
  product: Product | null;
  categories: Category[];
  onClose: () => void;
  onAdjustStock: (p: Product) => void;
  onDelete: (p: Product) => void;
}) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const [form, setForm] = useState<FormState>(() => initialState(product));
  const [images, setImages] = useState<ImageItem[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [imageError, setImageError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // Reset whenever the sheet opens for a (different) product — adjusted during render.
  const [syncedWith, setSyncedWith] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const productId = product?.id ?? null;
  if (syncedWith.open !== open || syncedWith.id !== productId) {
    setSyncedWith({ open, id: productId });
    if (open) {
      setForm(initialState(product));
      setImages((product?.images ?? []).map((img) => ({ key: newImageKey(), kind: "existing", id: img.id, url: img.url })));
      setErrors({});
      setImageError(undefined);
      setMoreOpen(false);
    }
  }

  const isEdit = Boolean(product);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key as string]) setErrors(({ [key as string]: _drop, ...rest }) => rest); // eslint-disable-line @typescript-eslint/no-unused-vars
  };
  const err = (path: string) => errors[path];

  const buildPayload = () => {
    const variants = form.variants
      .filter((v) => v.name.trim() || v.options.trim())
      .map((v) => ({ name: v.name.trim(), options: splitOptions(v.options), priceModifier: num(v.priceModifier) ?? 0 }));
    const dimensions = { lengthCm: num(form.lengthCm) ?? 0, widthCm: num(form.widthCm) ?? 0, heightCm: num(form.heightCm) ?? 0 };
    const base = {
      name: form.name.trim(),
      price: num(form.price) as number,
      salePrice: num(form.salePrice) ?? null,
      categoryId: form.categoryId && form.categoryId !== NEW_CATEGORY ? form.categoryId : null,
      variants,
      lowStockThreshold: num(form.lowStockThreshold) ?? PRODUCT_DEFAULT_LOW_STOCK,
      weightGrams: num(form.weightGrams) ?? 0,
      dimensions,
      status: form.draft ? ("draft" as const) : ("active" as const),
    };
    if (isEdit) return { ...base, description: form.description.trim() || null, sku: form.sku.trim() };
    return {
      ...base,
      description: form.description.trim() || undefined,
      sku: form.sku.trim() || undefined,
      stockQuantity: num(form.stockQuantity) ?? 0,
    };
  };

  const validate = (payload: ReturnType<typeof buildPayload>): Errors => {
    const result = isEdit ? productUpdateSchema.safeParse(payload) : productCreateSchema.safeParse(payload);
    const out: Errors = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path.map(String).join(".") || "_root";
        out[key] ??= issue.code === "invalid_type" && key === "price" ? "Enter the price" : issue.message;
      }
    }
    if (form.categoryId === NEW_CATEGORY && !form.newCategory.trim()) out.newCategory = "Type a name for the new category";
    if (out["dimensions.lengthCm"] || out["dimensions.widthCm"] || out["dimensions.heightCm"] || out.sku || out.weightGrams) setMoreOpen(true);
    return out;
  };

  const syncImages = async (saved: Product): Promise<void> => {
    const keepIds = new Set(images.filter((i) => i.kind === "existing").map((i) => (i.kind === "existing" ? i.id : "")));
    const removed = saved.images.filter((img) => !keepIds.has(img.id));
    for (const img of removed) await apiDelete(`/api/products/${saved.id}/images/${img.id}`);

    const newItems = images.filter((i): i is Extract<ImageItem, { kind: "new" }> => i.kind === "new");
    let current = saved.images.filter((img) => keepIds.has(img.id)).map((img) => img.id);
    if (newItems.length) {
      const fd = new FormData();
      for (const item of newItems) fd.append("files", item.file, item.file.name);
      const res = await apiUpload<{ product: Product }>(`/api/products/${saved.id}/images`, fd);
      current = res.product.images.map((i) => i.id);
    }
    // Desired order: existing ids as listed, new photos mapped to their uploaded ids in order.
    const uploaded = current.slice(current.length - newItems.length);
    let n = 0;
    const desired = images.map((i) => (i.kind === "existing" ? i.id : uploaded[n++]));
    if (desired.join() !== current.join()) await apiPatch(`/api/products/${saved.id}/images`, { imageIds: desired });
  };

  const save = async () => {
    const payload = buildPayload();
    const found = validate(payload);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    let saved: Product | null = null;
    try {
      if (form.categoryId === NEW_CATEGORY) {
        const { category } = await apiPost<{ category: Category }>("/api/categories", { name: form.newCategory.trim() });
        payload.categoryId = category.id;
        setForm((f) => ({ ...f, categoryId: category.id, newCategory: "" }));
      }
      saved = isEdit
        ? (await apiPatch<{ product: Product }>(`/api/products/${product!.id}`, payload)).product
        : (await apiPost<{ product: Product }>("/api/products", payload)).product;
      await syncImages(saved);
      toast.success(isEdit ? "Product saved" : "Product added", saved.name);
      for (const img of images) if (img.kind === "new") URL.revokeObjectURL(img.url);
      refresh();
      onClose();
    } catch (error) {
      if (saved) {
        // The product itself is saved; only the photos failed.
        refresh();
        toast.error("Saved, but some photos failed", errorMessage(error));
        onClose();
      } else if (isApiError(error) && error.errors) {
        const fieldErrors: Errors = {};
        for (const [k, v] of Object.entries(error.errors)) if (v?.[0]) fieldErrors[k === "name" && form.categoryId === NEW_CATEGORY ? "newCategory" : k] = v[0];
        setErrors(fieldErrors);
        toast.error(error.message);
      } else {
        toast.error("Couldn't save the product", errorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = [
    { value: "", label: "No category" },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
    { value: NEW_CATEGORY, label: "+ New category…" },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving && !covered}
      size="lg"
      title={isEdit ? "Edit product" : "Add a product"}
      description={isEdit ? product?.name : "Only the name and price are needed — you can add the rest later."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {isEdit ? "Save changes" : "Save product"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-5 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Section title="Basics">
          <Field label="Product name" required error={err("name")}>
            <TextInput data-autofocus value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Lawn suit 3-piece" maxLength={200} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price" required error={err("price")}>
              <TextInput prefix="Rs" inputMode="numeric" value={form.price} onChange={(e) => set("price", digits(e.target.value))} placeholder="2500" />
            </Field>
            <Field label="Sale price" hint="Optional" error={err("salePrice")}>
              <TextInput prefix="Rs" inputMode="numeric" value={form.salePrice} onChange={(e) => set("salePrice", digits(e.target.value))} placeholder="—" />
            </Field>
          </div>
          <Field label="Category" error={err("categoryId")}>
            <Select value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)} options={categoryOptions} />
          </Field>
          {form.categoryId === NEW_CATEGORY && (
            <Field label="New category name" required error={err("newCategory")}>
              <TextInput value={form.newCategory} onChange={(e) => set("newCategory", e.target.value)} placeholder="e.g. Lawn suits" maxLength={80} />
            </Field>
          )}
          <Field label="Description" error={err("description")}>
            <Textarea rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Fabric, size, what's in the box…" maxLength={5000} />
          </Field>
        </Section>

        <Section title="Photos">
          <ImagesField items={images} onChange={setImages} error={imageError} onError={setImageError} />
        </Section>

        <Section title="Stock">
          <div className="grid grid-cols-2 gap-3">
            {isEdit && product ? (
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-slate-800">In stock</p>
                <div className="flex h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-1">
                  <span className="text-[15px] font-bold text-slate-900">{product.stockQuantity.toLocaleString("en-US")}</span>
                  <Button variant="secondary" size="sm" icon={<PackagePlus size={14} aria-hidden />} onClick={() => onAdjustStock(product)} disabled={saving}>
                    Update
                  </Button>
                </div>
              </div>
            ) : (
              <Field label="In stock" error={err("stockQuantity")}>
                <TextInput inputMode="numeric" value={form.stockQuantity} onChange={(e) => set("stockQuantity", digits(e.target.value))} placeholder="0" />
              </Field>
            )}
            <Field label="Alert me at" hint="Low stock warning" error={err("lowStockThreshold")}>
              <TextInput inputMode="numeric" value={form.lowStockThreshold} onChange={(e) => set("lowStockThreshold", digits(e.target.value))} placeholder="5" />
            </Field>
          </div>
          <Checkbox
            checked={form.draft}
            onChange={(e) => set("draft", e.target.checked)}
            label="Save as draft"
            description="Hidden from customers and the AI agent until you turn this off."
          />
        </Section>

        <Section title="Variants">
          <VariantsEditor rows={form.variants} onChange={(rows) => set("variants", rows)} errors={err} />
        </Section>

        <section className="border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="flex h-11 w-full items-center justify-between rounded-xl text-left text-sm font-bold uppercase tracking-wide text-slate-500 hover:text-slate-800"
          >
            SKU & shipping details
            <ChevronDown size={18} className={moreOpen ? "rotate-180 transition" : "transition"} aria-hidden />
          </button>
          {moreOpen && (
            <div className="mt-2 space-y-3">
              <Field label="SKU (product code)" hint={isEdit ? "Clear it to get a new code" : "Leave empty and we'll make one"} error={err("sku")}>
                <TextInput value={form.sku} onChange={(e) => set("sku", e.target.value.toUpperCase())} placeholder="Auto" maxLength={64} />
              </Field>
              <Field label="Weight (grams)" hint="Used to work out courier charges" error={err("weightGrams")}>
                <TextInput inputMode="numeric" value={form.weightGrams} onChange={(e) => set("weightGrams", digits(e.target.value))} placeholder="500" />
              </Field>
              <div>
                <p className="mb-1.5 text-sm font-semibold text-slate-800">Parcel size (cm)</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["lengthCm", "widthCm", "heightCm"] as const).map((k) => (
                    <Field key={k} label={<span className="text-xs font-medium text-slate-500">{k === "lengthCm" ? "Length" : k === "widthCm" ? "Width" : "Height"}</span>} error={err(`dimensions.${k}`)}>
                      <TextInput inputMode="decimal" value={form[k]} onChange={(e) => set(k, e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" />
                    </Field>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
        {isEdit && product && (
          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => onDelete(product)}
              disabled={saving}
              className="inline-flex h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 size={16} aria-hidden />
              Delete this product
            </button>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
