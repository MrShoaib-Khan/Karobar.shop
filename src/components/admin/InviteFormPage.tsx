"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Inbox, Mail, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { fieldErr, FormAlert } from "@/components/settings/formBits";
import { Button, ButtonLink, Card, CardBody, CardHeader, Checkbox, Field, PageHeader, TextInput, Textarea } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/fetcher";
import type { InviteResult } from "@/services/admin/invites";
import type { LeadDTO } from "@/services/admin/leads";

import { formatDate } from "./lib";
import { EMPTY_PLAN, PlanTermsFields, PricePreview, planPayload, type PlanForm } from "./PlanTerms";
import { CopyButton, WhatsAppButton } from "./share";

function Sent({ result, onAnother }: { result: InviteResult; onAnother: () => void }) {
  const { invite, link, delivery } = result;
  const status = (s: string) => (s === "sent" ? "Sent" : s === "failed" ? "Couldn't send" : "Not sent");
  return (
    <Card className="mx-auto max-w-xl">
      <CardBody className="space-y-5 py-6">
        <div className="text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={28} aria-hidden />
          </span>
          <h2 className="text-lg font-extrabold text-slate-900">Invite ready for {invite.businessName}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {invite.plan.planType === "free" ? "Free plan" : "Custom plan"} · link works until {formatDate(invite.expiresAt)}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 text-xs">
          {invite.phone && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${delivery.sms === "sent" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
              <MessageSquare size={13} aria-hidden /> SMS: {status(delivery.sms)}
            </span>
          )}
          {invite.email && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${delivery.email === "sent" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
              <Mail size={13} aria-hidden /> Email: {status(delivery.email)}
            </span>
          )}
        </div>
        {delivery.errors.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{delivery.errors.join(" ")}</p>}
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs break-all text-slate-700">{link}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <CopyButton text={link} />
          {invite.whatsappUrl && <WhatsAppButton href={invite.whatsappUrl} />}
        </div>
        <div className="grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <Button variant="ghost" onClick={onAnother}>
            Invite another
          </Button>
          <ButtonLink href="/admin/invites" variant="secondary">
            See all invites
          </ButtonLink>
        </div>
      </CardBody>
    </Card>
  );
}

export default function InviteFormPage() {
  const qc = useQueryClient();
  const leadId = useSearchParams().get("lead");
  const leadQ = useQuery({ queryKey: ["admin", "lead", leadId], queryFn: () => apiGet<LeadDTO>(`/api/admin/leads/${leadId}`), enabled: Boolean(leadId && /^[0-9a-f]{24}$/i.test(leadId)) });
  const lead = leadQ.data ?? null;
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [plan, setPlan] = useState<PlanForm>(EMPTY_PLAN);
  const [sms, setSms] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  // Coming from Admin → Leads: fill in what the lead told us (once).
  if (lead && prefilledFrom !== lead.id) {
    setPrefilledFrom(lead.id);
    setBusinessName((v) => v || lead.businessName || "");
    setFullName((v) => v || lead.name);
    setPhone((v) => v || lead.phone.replace(/^\+92/, "0"));
  }

  const m = useMutation({
    mutationFn: () =>
      apiPost<InviteResult>("/api/admin/invites", {
        businessName,
        fullName: fullName || null,
        phone: phone || null,
        email: email || null,
        message: message || null,
        plan: planPayload(plan),
        agreedAt: plan.planType === "custom" ? plan.agreedAt || null : null,
        validUntil: plan.planType === "custom" ? plan.validUntil || null : null,
        send: { sms, email: sendEmail },
        leadId: lead?.id ?? null,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
  });

  const back = (
    <Link href="/admin/invites" className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800">
      <ArrowLeft size={15} aria-hidden /> Invites
    </Link>
  );

  if (m.data) {
    return (
      <>
        <div className="mb-3 text-sm">{back}</div>
        <Sent
          result={m.data}
          onAnother={() => {
            m.reset();
            setBusinessName("");
            setFullName("");
            setPhone("");
            setEmail("");
            setMessage("");
            setPlan(EMPTY_PLAN);
          }}
        />
      </>
    );
  }

  const err = (f: string) => fieldErr(m.error, f);
  return (
    <>
      <PageHeader backLink={back} title="Invite a business" description="They get a sign-up link with their plan already set. You can copy it or share it on WhatsApp too." />
      {lead && (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-sky-50 px-3 py-2.5 text-sm text-sky-900">
          <Inbox size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            From the website enquiry by <b>{lead.name}</b>
            {lead.city ? ` in ${lead.city}` : ""}. The lead moves to &ldquo;Contacted&rdquo;, and to &ldquo;Signed up&rdquo; when they join.
          </span>
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate();
        }}
        className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-5"
      >
        <div className="min-w-0 space-y-4 lg:col-span-3">
          <Card>
            <CardHeader title="Who are you inviting?" />
            <CardBody className="space-y-4">
              <Field label="Business name" required error={err("businessName")}>
                <TextInput value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Noor Jewellers" maxLength={100} />
              </Field>
              <Field label="Contact name" error={err("fullName")}>
                <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Noor Fatima" maxLength={80} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone" hint="Phone or email is needed" error={err("phone")}>
                  <TextInput type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" />
                </Field>
                <Field label="Email" error={err("email")}>
                  <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                </Field>
              </div>
              <Field label="Personal message" hint="Added to the SMS / email (optional)." error={err("message")}>
                <Textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} placeholder="Great talking today! Here's your Karobar account." />
              </Field>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Their plan" description="Applied automatically when they sign up. You can change it later." />
            <CardBody>
              <PlanTermsFields value={plan} onChange={setPlan} errors={err} prefix="plan." />
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="space-y-4 lg:sticky lg:top-6">
            <PricePreview value={plan} />
            <Card>
              <CardBody className="space-y-2">
                <p className="text-sm font-bold text-slate-900">Send the link by</p>
                <Checkbox checked={sms} onChange={(e) => setSms(e.target.checked)} label="SMS" description={phone ? phone : "Add a phone number"} disabled={!phone} />
                <Checkbox checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} label="Email" description={email ? email : "Add an email"} disabled={!email} />
                <FormAlert error={m.error} fields={["businessName", "fullName", "phone", "email", "message", "agreedAt", "validUntil"]} />
                <Button type="submit" size="lg" fullWidth loading={m.isPending}>
                  Create invite
                </Button>
                <p className="text-center text-xs text-slate-500">Link works for 14 days. You can resend or revoke it anytime.</p>
              </CardBody>
            </Card>
          </div>
        </div>
      </form>
    </>
  );
}
