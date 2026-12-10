"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { fieldErr, FormAlert } from "@/components/settings/formBits";
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, ErrorState, Field, PageHeader, SkeletonText, TextInput, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiDelete, apiGet, apiPut } from "@/lib/fetcher";
import type { PlanDTO, SellerDetailDTO } from "@/services/admin/sellers";
import { planSummary } from "@/services/billing/labels";
import { nextPeriodStart } from "@/services/billing/period";

import { formatDate } from "./lib";
import { PlanTermsFields, PricePreview, planFormFrom, planPayload, type PlanForm } from "./PlanTerms";

type Plans = SellerDetailDTO["plans"];

function History({ history }: { history: PlanDTO[] }) {
  return (
    <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5">
      {history.map((p) => (
        <li key={p.id} className="relative">
          <span className={cn("absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white", p.current ? "bg-emerald-500" : p.scheduled && !p.cancelledAt ? "bg-violet-500" : "bg-slate-300")} aria-hidden />
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-slate-900">Version {p.version}</span>
            {p.current && <Badge tone="green">Current</Badge>}
            {p.scheduled && !p.cancelledAt && <Badge tone="violet">Starts {formatDate(p.validFrom)}</Badge>}
            {p.cancelledAt && <Badge tone="gray">Withdrawn</Badge>}
          </p>
          <p className={cn("mt-0.5 text-sm text-slate-700", p.cancelledAt && "line-through decoration-slate-300")}>{planSummary(p, { showMarkup: true })}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatDate(p.validFrom)} → {p.validUntil ? formatDate(p.validUntil) : "ongoing"}
            {p.changeNote ? ` · ${p.changeNote}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Editor({ sellerId, name, plans }: { sellerId: string; name: string; plans: Plans }) {
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<PlanForm>(() => ({ ...planFormFrom(plans.upcoming ?? plans.current), agreedAt: "" }));
  const [applyNow, setApplyNow] = useState(false);
  const [note, setNote] = useState("");
  const [withdraw, setWithdraw] = useState(false);
  const nextStart = nextPeriodStart();

  const save = useMutation({
    mutationFn: () =>
      apiPut<Plans>(`/api/admin/sellers/${sellerId}/plan`, {
        ...planPayload(form),
        applyNow,
        agreedAt: form.planType === "custom" ? form.agreedAt || null : null,
        validUntil: form.planType === "custom" ? form.validUntil || null : null,
        changeNote: note || null,
      }),
    onSuccess: () => {
      toast.success(applyNow ? "Plan changed" : `New plan starts ${formatDate(nextStart)}`);
      void qc.invalidateQueries({ queryKey: ["admin"] });
      router.push(`/admin/sellers/${sellerId}`);
    },
  });
  const cancel = useMutation({
    mutationFn: () => apiDelete<Plans>(`/api/admin/sellers/${sellerId}/plan`),
    onSuccess: () => {
      toast.success("Upcoming change withdrawn");
      setWithdraw(false);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });

  const when = (now: boolean, title: string, text: string) => (
    <button
      type="button"
      key={String(now)}
      role="radio"
      aria-checked={applyNow === now}
      onClick={() => setApplyNow(now)}
      className={cn("flex min-h-16 w-full items-start gap-3 rounded-2xl border-2 p-3 text-left", applyNow === now ? "border-emerald-500 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300")}
    >
      <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", applyNow === now ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300")}>
        {applyNow === now && <Check size={12} strokeWidth={3} aria-hidden />}
      </span>
      <span>
        <span className="block text-sm font-bold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{text}</span>
      </span>
    </button>
  );

  return (
    <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-5">
      <div className="min-w-0 space-y-4 lg:col-span-3">
        <Card>
          <CardHeader title="Now" description={planSummary(plans.current, { showMarkup: true })} />
          {plans.upcoming && (
            <CardBody className="flex flex-wrap items-center justify-between gap-2 bg-violet-50/60 text-sm text-violet-900">
              <span>
                Already scheduled from <strong>{formatDate(plans.upcoming.validFrom)}</strong>: {planSummary(plans.upcoming, { showMarkup: true })}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setWithdraw(true)}>
                Withdraw
              </Button>
            </CardBody>
          )}
        </Card>
        <Card>
          <CardHeader title="New plan" />
          <CardBody className="space-y-5">
            <PlanTermsFields value={form} onChange={setForm} errors={(f) => fieldErr(save.error, f)} />
            <div role="radiogroup" aria-label="When should it start?" className="space-y-2">
              <p className="text-sm font-semibold text-slate-800">When should it start?</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {when(false, `From ${formatDate(nextStart)}`, "Next billing month (recommended)")}
                {when(true, "Right now", "This month's orders from today use the new terms")}
              </div>
            </div>
            <Field label="Reason for the change" hint="Shown in plan history and the activity log." error={fieldErr(save.error, "changeNote")}>
              <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Moved to paid after beta" maxLength={500} />
            </Field>
            <FormAlert error={save.error} fields={["commissionPercent", "monthlyFee", "aiFeePerOrder", "shippingMarkupPercent", "freeOrdersPerMonth", "notes", "agreedAt", "validUntil", "changeNote"]} />
          </CardBody>
        </Card>
      </div>
      <div className="min-w-0 space-y-4 lg:col-span-2">
        <div className="space-y-4 lg:sticky lg:top-6">
          <PricePreview value={form} />
          <Button size="lg" fullWidth loading={save.isPending} onClick={() => save.mutate()}>
            {applyNow ? "Change plan now" : `Save — starts ${formatDate(nextStart)}`}
          </Button>
          <Card>
            <CardHeader title="Plan history" description={`${plans.history.length} ${plans.history.length === 1 ? "version" : "versions"} for ${name}`} />
            <CardBody>{plans.history.length ? <History history={plans.history} /> : <p className="text-sm text-slate-500">No plan yet — they&apos;re on Free by default.</p>}</CardBody>
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={withdraw}
        title="Withdraw the upcoming change?"
        description="Their current plan simply carries on."
        confirmLabel="Withdraw change"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        onCancel={() => setWithdraw(false)}
      />
    </div>
  );
}

export default function PlanEditorPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["admin", "seller", id], queryFn: () => apiGet<SellerDetailDTO>(`/api/admin/sellers/${id}`) });
  const back = (
    <Link href={`/admin/sellers/${id}`} className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800">
      <ArrowLeft size={15} aria-hidden /> {q.data?.seller.businessName ?? "Seller"}
    </Link>
  );
  return (
    <>
      <PageHeader backLink={back} title="Edit plan" description={q.data ? `Pricing for ${q.data.seller.businessName}. Changes start next month unless you apply them now.` : undefined} />
      {q.isLoading ? (
        <Card className="p-5">
          <SkeletonText lines={8} />
        </Card>
      ) : q.error || !q.data ? (
        <Card>
          <ErrorState onRetry={() => void q.refetch()} />
        </Card>
      ) : (
        <Editor key={q.data.plans.history.length} sellerId={id} name={q.data.seller.businessName} plans={q.data.plans} />
      )}
    </>
  );
}
