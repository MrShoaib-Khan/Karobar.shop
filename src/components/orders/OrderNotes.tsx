"use client";

import { StickyNote } from "lucide-react";
import { useState } from "react";

import { Button, Textarea, useToast } from "@/components/ui";
import { isApiError } from "@/lib/fetcher";
import { formatDateTime } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import { useAddNote } from "./hooks";
import { actorLabel } from "./labels";

/** Internal notes (only the seller sees them) + add form. */
export default function OrderNotes({ order }: { order: OrderDTO }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const add = useAddNote(order.id);
  const toast = useToast();

  const submit = () => {
    if (!text.trim()) return setError("Write a note first");
    setError(undefined);
    add.mutate(text.trim(), {
      onSuccess: () => {
        setText("");
        toast.success("Note added");
      },
      onError: (e) => setError(isApiError(e) ? (e.fieldError("text") ?? e.message) : "Couldn't save the note"),
    });
  };

  return (
    <div className="space-y-4">
      {order.notes.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <StickyNote size={16} aria-hidden /> No notes yet. Only you and your team see these.
        </p>
      ) : (
        <ul className="space-y-3">
          {order.notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-amber-50/70 px-3.5 py-2.5">
              <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{n.text}</p>
              <p className="mt-1 text-xs text-slate-500">
                {actorLabel(n.by)} · {formatDateTime(n.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <label htmlFor={`note-${order.id}`} className="sr-only">
          New note
        </label>
        <Textarea
          id={`note-${order.id}`}
          rows={2}
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Customer asked to deliver after 5 pm"
          invalid={Boolean(error)}
        />
        {error && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button variant="secondary" size="md" onClick={submit} loading={add.isPending}>
            Add note
          </Button>
        </div>
      </div>
    </div>
  );
}
