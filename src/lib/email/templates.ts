/** Plain, phone-friendly email bodies (inline styles only; every value HTML-escaped). */

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const BRAND = "#059669";

function layout(opts: { preheader: string; heading: string; body: string; footer: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#f1f5fc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0">
<tr><td style="padding:20px 24px 4px;font-size:13px;font-weight:700;color:${BRAND}">Karobar.shop</td></tr>
<tr><td style="padding:4px 24px 0;font-size:20px;font-weight:800;line-height:1.3">${escapeHtml(opts.heading)}</td></tr>
<tr><td style="padding:12px 24px 24px;font-size:15px;line-height:1.55;color:#334155">${opts.body}</td></tr>
</table>
<p style="max-width:520px;font-size:12px;color:#64748b;line-height:1.5;margin:14px auto 0">${opts.footer}</p>
</td></tr></table></body></html>`;
}

function button(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin-top:16px;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${escapeHtml(label)}</a>`;
}

const prefsFooter = (appUrl: string) =>
  `You get this because email alerts are on for your shop. <a href="${escapeHtml(`${appUrl}/dashboard/settings?tab=notifications`)}" style="color:#475569">Change email settings</a>.`;

export function notificationEmail(input: { appUrl: string; businessName: string; title: string; body: string | null; link: string; linkLabel: string }) {
  const url = `${input.appUrl}${input.link}`;
  const subject = input.businessName ? `${input.title} · ${input.businessName}` : input.title;
  const text = [input.title, input.body, `${input.linkLabel}: ${url}`, "", `Change email settings: ${input.appUrl}/dashboard/settings?tab=notifications`].filter((l) => l !== null).join("\n");
  const html = layout({
    preheader: input.body ?? input.title,
    heading: input.title,
    body: `${input.body ? `<p style="margin:0">${escapeHtml(input.body)}</p>` : ""}${button(url, input.linkLabel)}`,
    footer: prefsFooter(input.appUrl),
  });
  return { subject, text, html };
}

export interface DigestLine {
  title: string;
  detail?: string | null;
  link: string;
}

export function digestEmail(input: { appUrl: string; businessName: string; dayLabel: string; summary: string; attention: DigestLine[]; updates: DigestLine[] }) {
  const subject = `Your shop today${input.businessName ? ` · ${input.businessName}` : ""}`;
  const list = (items: DigestLine[]) =>
    `<ul style="margin:8px 0 0;padding-left:18px">${items
      .map((i) => `<li style="margin:6px 0"><a href="${escapeHtml(`${input.appUrl}${i.link}`)}" style="color:#0f172a;font-weight:600">${escapeHtml(i.title)}</a>${i.detail ? `<br><span style="color:#64748b;font-size:13px">${escapeHtml(i.detail)}</span>` : ""}</li>`)
      .join("")}</ul>`;
  const parts = [`<p style="margin:0">${escapeHtml(input.summary)}</p>`];
  if (input.attention.length) parts.push(`<p style="margin:18px 0 0;font-weight:800">Needs your attention</p>${list(input.attention)}`);
  if (input.updates.length) parts.push(`<p style="margin:18px 0 0;font-weight:800">Updates</p>${list(input.updates)}`);
  parts.push(button(`${input.appUrl}/dashboard`, "Open dashboard"));
  const textLines = [
    `${input.dayLabel} — ${input.summary}`,
    ...(input.attention.length ? ["", "Needs your attention:", ...input.attention.map((i) => `- ${i.title} (${input.appUrl}${i.link})`)] : []),
    ...(input.updates.length ? ["", "Updates:", ...input.updates.map((i) => `- ${i.title}`)] : []),
    "",
    `Open dashboard: ${input.appUrl}/dashboard`,
  ];
  return { subject, text: textLines.join("\n"), html: layout({ preheader: input.summary, heading: `Your shop summary — ${input.dayLabel}`, body: parts.join(""), footer: prefsFooter(input.appUrl) }) };
}
