"use client";

import { Check, FolderOpen, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { Button, EmptyState, ErrorState, Field, Modal, Select, SkeletonList, TextInput, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiDelete, apiPatch, apiPost, isApiError } from "@/lib/fetcher";
import type { Category } from "@/types/product";

import { errorMessage, useCategories, useRefreshCatalog } from "./hooks";
import { plural } from "./format";

/** Delete a category; when it has products, choose to move them or leave them uncategorised. */
function DeleteCategoryDialog({ category, categories, onClose }: { category: Category | null; categories: Category[]; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const [choice, setChoice] = useState<"move" | "none">("none");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if ((category?.id ?? null) !== forId) {
    setForId(category?.id ?? null);
    setChoice("none");
    setTarget("");
  }
  const others = categories.filter((c) => c.id !== category?.id);
  const hasProducts = (category?.productCount ?? 0) > 0;

  const confirm = async () => {
    if (!category) return;
    setBusy(true);
    try {
      const moveTo = hasProducts ? (choice === "move" ? target : "none") : undefined;
      await apiDelete(`/api/categories/${category.id}${moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : ""}`);
      toast.success("Category deleted", category.name);
      refresh();
      onClose();
    } catch (e) {
      toast.error("Couldn't delete the category", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(category)}
      onClose={onClose}
      dismissible={!busy}
      size="sm"
      title={`Delete "${category?.name ?? ""}"?`}
      description={hasProducts ? `It has ${plural(category!.productCount, "product")}. What should happen to them?` : "No products use this category."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} loading={busy} disabled={hasProducts && choice === "move" && !target}>
            Delete category
          </Button>
        </>
      }
    >
      {hasProducts && (
        <div className="space-y-2" role="radiogroup" aria-label="Products in this category">
          {(
            [
              { value: "none", label: "Leave them without a category", hint: "Products stay in your list, just uncategorised." },
              { value: "move", label: "Move them to another category", hint: others.length ? undefined : "Create another category first." },
            ] as const
          ).map((o) => (
            <label
              key={o.value}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-3",
                choice === o.value ? "border-emerald-500 bg-emerald-50/50" : "border-slate-200",
                o.value === "move" && !others.length && "pointer-events-none opacity-50"
              )}
            >
              <input type="radio" name="category-delete" className="mt-0.5 h-5 w-5 accent-emerald-600" checked={choice === o.value} onChange={() => setChoice(o.value)} disabled={o.value === "move" && !others.length} />
              <span>
                <span className="block text-sm font-semibold text-slate-800">{o.label}</span>
                {o.hint && <span className="block text-xs text-slate-500">{o.hint}</span>}
              </span>
            </label>
          ))}
          {choice === "move" && (
            <Field label="Move to">
              <Select value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Choose a category" options={others.map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
          )}
        </div>
      )}
    </Modal>
  );
}

function CategoryRow({ category, onDelete }: { category: Category; onDelete: (c: Category) => void }) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError("Name is required");
    if (trimmed === category.name) return setEditing(false);
    setBusy(true);
    try {
      await apiPatch(`/api/categories/${category.id}`, { name: trimmed });
      toast.success("Category renamed");
      refresh();
      setEditing(false);
    } catch (e) {
      setError(isApiError(e) ? (e.fieldError("name") ?? e.message) : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <li className="py-2">
        <form
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextInput autoFocus aria-label="Category name" value={name} onChange={(e) => (setName(e.target.value), setError(undefined))} invalid={Boolean(error)} maxLength={80} />
            {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
          </div>
          <Button type="submit" size="icon" loading={busy} aria-label="Save name">
            {!busy && <Check size={18} aria-hidden />}
          </Button>
          <Button variant="ghost" size="icon" aria-label="Cancel" onClick={() => (setEditing(false), setName(category.name), setError(undefined))}>
            <X size={18} aria-hidden />
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{category.name}</p>
        <p className="text-xs text-slate-500">{plural(category.productCount, "product")}</p>
      </div>
      <Button variant="ghost" size="icon" aria-label={`Rename ${category.name}`} onClick={() => setEditing(true)}>
        <Pencil size={16} aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Delete ${category.name}`} className="hover:bg-red-50 hover:text-red-600" onClick={() => onDelete(category)}>
        <Trash2 size={16} aria-hidden />
      </Button>
    </li>
  );
}

/** Manage the seller's categories: add, rename, delete (with move/uncategorise). */
export default function CategoriesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const categories = useCategories();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const items = categories.data?.items ?? [];

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError("Type a category name");
    setAdding(true);
    try {
      await apiPost("/api/categories", { name: trimmed });
      toast.success("Category added", trimmed);
      setName("");
      setError(undefined);
      refresh();
    } catch (e) {
      setError(isApiError(e) ? (e.fieldError("name") ?? e.message) : errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        dismissible={!deleting}
        size="sm"
        title="Categories"
        description="Group your products, e.g. Lawn, Kurtas, Shoes."
        footer={
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        }
      >
        <form
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextInput data-autofocus aria-label="New category name" value={name} onChange={(e) => (setName(e.target.value), setError(undefined))} placeholder="New category name" invalid={Boolean(error)} maxLength={80} />
            {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
          </div>
          <Button type="submit" loading={adding} icon={<Plus size={16} aria-hidden />}>
            Add
          </Button>
        </form>

        <div className="mt-3">
          {categories.isLoading ? (
            <SkeletonList rows={3} />
          ) : categories.isError ? (
            <ErrorState onRetry={() => categories.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState icon={FolderOpen} title="No categories yet" description="Add your first one above." className="py-8" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((c) => (
                <CategoryRow key={`${c.id}-${c.name}`} category={c} onDelete={setDeleting} />
              ))}
            </ul>
          )}
        </div>
      </Modal>
      <DeleteCategoryDialog category={deleting} categories={items} onClose={() => setDeleting(null)} />
    </>
  );
}
