"use client";

import { useState, type FormEvent } from "react";

import { Button, Field, Modal, Select, TextInput, Textarea, useToast } from "@/components/ui";
import type { ChannelType } from "@/constants/channels";
import type { ChannelDTO } from "@/lib/channels/dto";
import { isApiError } from "@/lib/fetcher";

import { useSimulate, type SimulateBody } from "../channels/hooks";

/** Dev only: pretend to be a customer on a demo channel (the real inbound pipeline + AI agent run). */
export default function SimulatorModal({
  open,
  onClose,
  channels,
  defaultType,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  channels: ChannelDTO[];
  defaultType?: ChannelType;
  onSent?: (conversationId: string) => void;
}) {
  const toast = useToast();
  const simulate = useSimulate();
  const demo = channels.filter((c) => c.isDemo && c.status !== "disconnected");
  const [type, setType] = useState<ChannelType>(defaultType && demo.some((c) => c.type === defaultType) ? defaultType : (demo[0]?.type ?? "whatsapp"));
  const [form, setForm] = useState<Omit<SimulateBody, "kind"> & { kind: SimulateBody["kind"] }>({ from: type === "whatsapp" ? "0300 1234567" : "sana.styles", name: "Ayesha", kind: "text", text: "" });
  const err = (f: string) => (isApiError(simulate.error) ? simulate.error.fieldError(f) : undefined);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    simulate.mutate(
      { type, ...form, text: form.text || undefined },
      {
        onSuccess: (r) => {
          toast.success("Customer message received", r.agentCalled ? (r.replies ? `The AI agent sent ${r.replies} ${r.replies === 1 ? "reply" : "replies"}.` : "The AI agent passed it to you.") : "Waiting for your reply in the Inbox.");
          setForm((f) => ({ ...f, text: "" }));
          if (r.conversationId) onSent?.(r.conversationId);
          onClose();
        },
        onError: (e) => toast.error(e.message),
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Play the customer"
      description="Demo mode only: send a message as if a customer wrote to your shop."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="simulate-form" loading={simulate.isPending} disabled={!demo.length}>
            Send as customer
          </Button>
        </>
      }
    >
      {!demo.length ? (
        <p className="text-sm text-slate-600">Turn on demo mode for WhatsApp or Instagram in Social channels first.</p>
      ) : (
        <form id="simulate-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Channel">
              <Select
                value={type}
                onChange={(e) => {
                  const t = e.target.value as ChannelType;
                  setType(t);
                  setForm((f) => ({ ...f, from: t === "whatsapp" ? "0300 1234567" : "sana.styles" }));
                }}
                options={demo.map((c) => ({ value: c.type, label: c.type === "whatsapp" ? "WhatsApp" : "Instagram" }))}
              />
            </Field>
            <Field label="Message type">
              <Select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as SimulateBody["kind"] })}
                options={[
                  { value: "text", label: "Text" },
                  { value: "voice", label: "Voice note" },
                  { value: "location", label: "Location pin" },
                  { value: "image", label: "Photo" },
                ]}
              />
            </Field>
            <Field label={type === "whatsapp" ? "Customer's number" : "Customer's Instagram ID"} error={err("from")} required>
              <TextInput value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} inputMode={type === "whatsapp" ? "tel" : "text"} />
            </Field>
            <Field label="Customer's name" error={err("name")}>
              <TextInput value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
          </div>
          {(form.kind === "text" || form.kind === "image") && (
            <Field label={form.kind === "text" ? "Message" : "Caption"} error={err("text")} required={form.kind === "text"} hint="Try: “Lawn suit kitne ka hai?” — add #fail to a reply to see a failed send.">
              <Textarea rows={3} value={form.text ?? ""} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Salam, ye suit available hai?" />
            </Field>
          )}
        </form>
      )}
    </Modal>
  );
}
