/**
 * Scripted "demo brain" used when no AI key is configured. It speaks the same protocol as a real
 * model (tool calls → tool results → text), so the whole engine — tools, order service, price
 * guard — runs for demos without keys: product questions go through searchProducts, "order
 * kahan hai?" through getOrderStatus, and a "yes" to an order summary through createOrder.
 */
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4Content, LanguageModelV4Usage } from "@ai-sdk/provider";

import { formatRs } from "@/services/orders/format";

import { isSalutationOnly } from "./handoff";
import type { ConversationLanguage } from "./language";
import type { AgentProduct } from "./tools";

const usage: LanguageModelV4Usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

type Lang = ConversationLanguage;
type Prompt = LanguageModelV4CallOptions["prompt"];

export function promptText(prompt: Prompt, role: "system" | "user"): string {
  const parts: string[] = [];
  for (const m of prompt) {
    if (m.role !== role) continue;
    if (m.role === "system") parts.push(m.content);
    else if (m.role === "user") parts.push(m.content.map((c) => (c.type === "text" ? c.text : "")).join(" "));
  }
  return parts.join("\n");
}

export function lastUserText(prompt: Prompt): string {
  for (let i = prompt.length - 1; i >= 0; i--) {
    const m = prompt[i];
    if (m.role === "user") return m.content.map((c) => (c.type === "text" ? c.text : "")).join(" ").trim();
  }
  return "";
}

/** Tool results at the end of the prompt (the step that just ran), with their tool names. */
export function lastToolResults(prompt: Prompt): { toolName: string; value: unknown }[] {
  const last = prompt[prompt.length - 1];
  if (!last || last.role !== "tool") return [];
  return last.content.flatMap((part) => {
    if (part.type !== "tool-result") return [];
    const out = part.output;
    const value = out.type === "json" || out.type === "error-json" ? out.value : out.type === "text" || out.type === "error-text" ? out.value : null;
    return [{ toolName: part.toolName, value }];
  });
}

let seq = 0;
export const call = (toolName: string, input: unknown): LanguageModelV4Content => ({ type: "tool-call", toolCallId: `demo-${++seq}`, toolName, input: JSON.stringify(input) });
export const text = (value: string): LanguageModelV4Content => ({ type: "text", text: value });

const L = (lang: Lang, en: string, roman: string, ur: string) => (lang === "ur" ? ur : lang === "roman_ur" ? roman : en);

function productLine(p: AgentProduct, lang: Lang): string {
  const stock = !p.inStock ? L(lang, " — out of stock", " — stock khatam", " — اسٹاک ختم") : p.stock <= 3 ? L(lang, ` — only ${p.stock} left`, ` — sirf ${p.stock} baqi`, ` — صرف ${p.stock} باقی`) : "";
  const sale = p.onSale && p.regularPrice ? L(lang, ` (sale, was ${formatRs(p.regularPrice)})`, ` (sale, pehle ${formatRs(p.regularPrice)})`, ` (سیل، پہلے ${formatRs(p.regularPrice)})`) : "";
  const options = p.variants.length ? ` · ${p.variants.map((v) => `${v.name}: ${v.options.map((o) => o.option).join("/")}`).join(" · ")}` : "";
  return `• ${p.name} — ${formatRs(p.price)}${sale}${stock}${options}`;
}

interface OrderLite {
  orderNumber: string;
  statusText: string;
  items: string;
  total: number;
  trackingText: string | null;
}

interface Summary {
  items: { name: string; quantity: number; lineTotal: number }[];
  total: number;
  deliverTo: string;
  payment: string;
}

function summaryLines(s: Summary): string {
  return s.items.map((i) => `• ${i.quantity}× ${i.name} — ${formatRs(i.lineTotal)}`).join("\n");
}

/** Order details the demo asks for, one per line: "Product: …", "Naam: …", "Address: …", "City: …" (+ optional "Size: …"). */
export interface DemoOrderForm {
  product: string;
  quantity: number;
  variant: string | null;
  customerName: string;
  address: string;
  city: string;
}

const FORM_FIELDS: [keyof DemoOrderForm | "qty", RegExp][] = [
  ["product", /^(product|item|order|cheez|saman)$/],
  ["qty", /^(qty|quantity|tadaad|kitne|pieces?)$/],
  ["variant", /^(size|color|colour|rang|variant|option)$/],
  ["customerName", /^(name|naam|nam)$/],
  ["address", /^(address|pata|adress|ghar ka pata)$/],
  ["city", /^(city|sheher|shehar|shahar|shehr)$/],
];

/** Parses the demo order form; null unless product, name, address and city are all there. */
export function parseDemoOrderForm(message: string): DemoOrderForm | null {
  const found: Partial<Record<keyof DemoOrderForm | "qty", string>> = {};
  for (const line of message.split(/\n|;/)) {
    const m = /^\s*([\p{L} ]{2,20}?)\s*[:=\-]\s*(.+?)\s*$/u.exec(line);
    if (!m) continue;
    const key = FORM_FIELDS.find(([, re]) => re.test(m[1].trim().toLowerCase()))?.[0];
    if (key && !found[key]) found[key] = m[2];
  }
  if (!found.product || !found.customerName || !found.address || !found.city) return null;
  let product = found.product;
  let quantity = Number(found.qty?.match(/\d+/)?.[0] ?? 0);
  const inline = /^(\d{1,2})\s*[x×]\s*(.+)$/i.exec(product) ?? /^(.+?)\s*[x×]\s*(\d{1,2})$/i.exec(product);
  if (inline) {
    const [a, b] = [inline[1], inline[2]];
    quantity = quantity || Number(/^\d+$/.test(a) ? a : b);
    product = /^\d+$/.test(a) ? b : a;
  }
  return { product: product.trim(), quantity: Math.min(Math.max(quantity || 1, 1), 50), variant: found.variant ?? null, customerName: found.customerName, address: found.address, city: found.city };
}

/** What the demo tells the customer when createOrder didn't place the order (never the tool's own instructions). */
function orderProblem(v: Record<string, unknown>, lang: Lang): string {
  const message = typeof v.message === "string" ? v.message : "";
  switch (v.code) {
    case "CHOOSE_OPTION": {
      const m = /^Ask which (.+?) the customer wants for (.+?)\.$/i.exec(message);
      return m ? L(lang, `Which ${m[1]} would you like for ${m[2]}?`, `${m[2]} ke liye kaunsa ${m[1]} chahiye?`, `${m[2]} کے لیے کون سا ${m[1]} چاہیے؟`) : L(lang, "Which size or colour would you like?", "Kaunsa size ya rang chahiye?", "کون سا سائز یا رنگ چاہیے؟");
    }
    case "OUT_OF_STOCK":
      return message;
    case "SHOP_CLOSED":
      return L(lang, "We're closed right now. Your details are saved and the team will confirm your order when we open.", "Abhi shop band hai. Aap ki details save ho gayi hain, shop khulte hi team order confirm kar degi.", "ابھی دکان بند ہے۔ آپ کی تفصیل محفوظ ہے، دکان کھلتے ہی ٹیم آرڈر کنفرم کر دے گی۔");
    case "SELLER_WILL_BOOK":
      return L(lang, "Thank you! The team will confirm your order shortly.", "Shukriya! Team jald aap ka order confirm kar degi.", "شکریہ! ٹیم جلد آپ کا آرڈر کنفرم کر دے گی۔");
    case "COD_LIMIT":
      return L(
        lang,
        `Cash on delivery is only for orders up to ${formatRs(Number(v.codLimit))}. You can pay in advance by bank transfer, JazzCash or EasyPaisa, or order less.`,
        `Cash on delivery sirf ${formatRs(Number(v.codLimit))} tak ke orders par hai. Advance payment (bank transfer, JazzCash ya EasyPaisa) kar dein ya order kam kar dein.`,
        `کیش آن ڈیلیوری صرف ${formatRs(Number(v.codLimit))} تک کے آرڈرز پر ہے۔ ایڈوانس ادائیگی (بینک ٹرانسفر، جیز کیش یا ایزی پیسہ) کر دیں یا آرڈر کم کر دیں۔`
      );
    case "INVALID_PHONE":
      return L(lang, "Please send a valid mobile number, like 0300 1234567.", "Sahi mobile number bhej dein, jaise 0300 1234567.", "درست موبائل نمبر بھیج دیں، جیسے 0300 1234567۔");
    default:
      return L(lang, "Sorry, I couldn't place the order. Our team will help you shortly.", "Maazrat, order nahi lag saka. Team jald aap ki madad karegi.", "معذرت، آرڈر نہیں لگ سکا۔ ٹیم جلد آپ کی مدد کرے گی۔");
  }
}

/** Text for the result of the tool that just ran (or a follow-up tool call). */
function afterTool(toolName: string, value: unknown, lang: Lang, form: DemoOrderForm | null = null): LanguageModelV4Content {
  const v = (value ?? {}) as Record<string, unknown>;
  switch (toolName) {
    case "searchProducts": {
      const products = (v.products as AgentProduct[] | undefined) ?? [];
      const suggestions = (v.suggestions as AgentProduct[] | undefined) ?? [];
      if (form && v.matched && products.length && products[0].inStock) {
        // The customer filled in the order form: quote the best match (createOrder shows the summary first).
        return call("createOrder", {
          customerName: form.customerName,
          address: form.address,
          city: form.city,
          paymentMethod: "cod",
          items: [{ productId: products[0].id, quantity: form.quantity, ...(form.variant ? { variant: form.variant } : {}) }],
        });
      }
      if (products.length === 1 && !products[0].inStock) return call("suggestAlternatives", { productId: products[0].id });
      if (products.length) {
        const head = v.matched
          ? L(lang, "Here's what we have:", "Ye hamare paas available hai:", "یہ ہمارے پاس دستیاب ہے:")
          : L(lang, "Here are some of our products:", "Ye hamari kuch products hain:", "یہ ہماری کچھ پروڈکٹس ہیں:");
        const foot = L(lang, "Reply with a product name for details or to order.", "Detail ya order ke liye product ka naam likh dein.", "تفصیل یا آرڈر کے لیے پروڈکٹ کا نام لکھ دیں۔");
        return text(`${head}\n${products.map((p) => productLine(p, lang)).join("\n")}\n${foot}`);
      }
      if (suggestions.length) {
        return text(
          `${L(lang, "Sorry, I couldn't find that. Here are some of our products:", "Maazrat, ye nahi mila. Ye hamari kuch products hain:", "معذرت، یہ نہیں ملا۔ یہ ہماری کچھ پروڈکٹس ہیں:")}\n${suggestions.map((p) => productLine(p, lang)).join("\n")}`
        );
      }
      return text(L(lang, "Sorry, I couldn't find that. Our team will help you shortly.", "Maazrat, ye nahi mila. Hamari team jald aap ki madad karegi.", "معذرت، یہ نہیں ملا۔ ہماری ٹیم جلد آپ کی مدد کرے گی۔"));
    }
    case "getProduct": {
      const p = v.product as AgentProduct | undefined;
      if (!p) return text(L(lang, "Sorry, I couldn't find that product.", "Maazrat, ye product nahi mila.", "معذرت، یہ پروڈکٹ نہیں ملی۔"));
      return text(productLine(p, lang));
    }
    case "suggestAlternatives": {
      const alts = (v.alternatives as AgentProduct[] | undefined) ?? [];
      if (!alts.length) return text(L(lang, "Sorry, that's out of stock right now and I don't have a similar item. Our team will let you know when it's back.", "Maazrat, ye abhi stock mein nahi aur is jaisa koi aur item bhi nahi. Wapas aane par team bata degi.", "معذرت، یہ ابھی اسٹاک میں نہیں۔ واپس آنے پر ٹیم آپ کو بتا دے گی۔"));
      return text(`${L(lang, "Sorry, that's out of stock right now. You might like:", "Maazrat, ye abhi stock mein nahi. Ye bhi dekh lein:", "معذرت، یہ ابھی اسٹاک میں نہیں۔ یہ بھی دیکھ لیں:")}\n${alts.map((p) => productLine(p, lang)).join("\n")}`);
    }
    case "getOrderStatus": {
      const orders = (v.orders as OrderLite[] | undefined) ?? [];
      // Tool messages are instructions for a model ("Ask the customer…"); the demo writes its own words.
      const missing = v.code === "ORDER_NOT_FOUND" ? /No order (\S+) found/.exec(String(v.message ?? ""))?.[1] : null;
      if (missing) return text(L(lang, `No order ${missing} found. Please check the number (it looks like KRB-1001).`, `Order ${missing} nahi mila. Number check kar lein (jaise KRB-1001).`, `آرڈر ${missing} نہیں ملا۔ نمبر چیک کر لیں (جیسے KRB-1001)۔`));
      if (!orders.length) return text(L(lang, "I couldn't find your order. Please send the order number (like KRB-1001).", "Aap ka order nahi mila. Order number bhej dein (jaise KRB-1001).", "آپ کا آرڈر نہیں ملا۔ آرڈر نمبر بھیج دیں (جیسے KRB-1001)۔"));
      return text(orders.map((o) => `${o.orderNumber}: ${o.statusText}${o.trackingText ? ` (${o.trackingText})` : ""}${o.items ? ` — ${o.items}, ${formatRs(o.total)}` : ""}`).join("\n"));
    }
    case "createOrder": {
      if (v.ok) {
        const placed = L(lang, `Your order is placed! Order number ${v.orderNumber}, total ${formatRs(Number(v.total))}. The shop will confirm it soon.`, `Aap ka order lag gaya hai! Order number ${v.orderNumber}, total ${formatRs(Number(v.total))}. Shop jald confirm kar degi.`, `آپ کا آرڈر لگ گیا ہے! آرڈر نمبر ${v.orderNumber}، کل ${formatRs(Number(v.total))}۔ دکان جلد تصدیق کر دے گی۔`);
        return text(v.test ? `${placed}\n(Test chat — this order was not saved.)` : placed);
      }
      if (v.status === "needs_confirmation" && v.summary) {
        const s = v.summary as Summary;
        return text(
          `${L(lang, "Please confirm your order:", "Apna order confirm kar dein:", "اپنا آرڈر کنفرم کر دیں:")}\n${summaryLines(s)}\n${L(lang, "Total", "Total", "کل")}: ${formatRs(s.total)} · ${s.payment}\n${s.deliverTo}\n${L(lang, "Reply YES to place the order.", "Order lagane ke liye YES likh dein.", "آرڈر لگانے کے لیے YES لکھ دیں۔")}`
        );
      }
      if (Array.isArray(v.alternatives) && v.alternatives.length) {
        return text(`${String(v.message ?? "")}\n${L(lang, "You might like:", "Ye bhi dekh lein:", "یہ بھی دیکھ لیں:")}\n${(v.alternatives as AgentProduct[]).map((p) => productLine(p, lang)).join("\n")}`);
      }
      return text(orderProblem(v, lang));
    }
    case "handoffToHuman":
      return text(L(lang, "I'm connecting you with our team. They'll reply shortly.", "Main aap ko hamari team se mila raha hoon, woh jald jawab denge.", "میں آپ کو ہماری ٹیم سے ملا رہا ہوں، وہ جلد جواب دیں گے۔"));
    default:
      return text(L(lang, "Thanks! Our team will reply shortly.", "Shukriya! Team jald jawab degi.", "شکریہ! ٹیم جلد جواب دے گی۔"));
  }
}

const ORDER_STATUS_RE = /(KRB-?\s?\d{3,})|\b(track|tracking|where.{0,20}(order|parcel)|order.{0,20}(status|kahan|kidhar|kab|pohnch|pahunch|aye?ga|ayega|mila)|(mera|my) (order|parcel)|parcel.{0,20}(kahan|kidhar|kab))\b|آرڈر/i;
const YES_RE = /^\s*(yes|yess|yep|yeah|ok|okay|confirm|confirmed|done|sure|haan|han|haa|ji|jee|g|ji haan|theek hai|thik hai|ok kar do|kar do|kardo|lagado|laga do|bilkul|ہاں|جی|ٹھیک ہے)\b/i;
const ORDER_INTENT_RE = /\b(order|buy|purchase|book|lena|lene|leni|lun|loon|mangwa|mangwana|chahiye|chahye)\b/i;

function replyLanguage(system: string, user: string): Lang {
  const code = /Reply language code: (\w+)/.exec(system)?.[1];
  if (code === "en" || code === "ur" || code === "roman_ur") return code;
  if (/[؀-ۿ]/.test(user)) return "ur";
  return "en";
}

/** Decides what the demo agent does for one model step. */
export function demoAgentStep(options: LanguageModelV4CallOptions): LanguageModelV4Content[] {
  const system = promptText(options.prompt, "system");
  const user = lastUserText(options.prompt);
  const lang = replyLanguage(system, user);

  const form = parseDemoOrderForm(user);
  const results = lastToolResults(options.prompt);
  if (results.length) return [afterTool(results[0].toolName, results[0].value, lang, form)];

  if (user.startsWith("[System check]")) {
    return [text(L(lang, "Let me check the exact price with our team — someone will reply shortly.", "Main exact price team se confirm kar leta hoon.", "میں درست قیمت ٹیم سے تصدیق کر لیتا ہوں۔"))];
  }

  if (isSalutationOnly(user)) {
    return [text(L(lang, "Hello! Ask me about any product, prices or your order.", "Ji, farmaiye! Kisi bhi product, price ya apne order ke baare mein poochein.", "جی، فرمائیے! کسی بھی پروڈکٹ، قیمت یا اپنے آرڈر کے بارے میں پوچھیں۔"))];
  }

  const pending = /PENDING_ORDER_JSON: (\{.*\})/.exec(system)?.[1];
  if (pending && YES_RE.test(user)) {
    try {
      const q = JSON.parse(pending) as { customerName: string; phone: string; address: string; city: string; paymentMethod: string; notes?: string; items: { productId: string; quantity: number; options: { option: string }[] }[] };
      return [
        call("createOrder", {
          customerName: q.customerName,
          phone: q.phone,
          address: q.address,
          city: q.city,
          paymentMethod: q.paymentMethod,
          ...(q.notes ? { notes: q.notes } : {}),
          items: q.items.map((i) => ({ productId: i.productId, quantity: i.quantity, ...(i.options.length ? { variant: i.options.map((o) => o.option).join(", ") } : {}) })),
          confirmed: true,
        }),
      ];
    } catch {
      // fall through
    }
  }

  if (form) return [call("searchProducts", { query: form.product.slice(0, 200) })];

  if (ORDER_STATUS_RE.test(user)) {
    const number = /KRB-?\s?(\d{3,})/i.exec(user)?.[1];
    return [call("getOrderStatus", number ? { orderNumber: `KRB-${number}` } : {})];
  }

  if (ORDER_INTENT_RE.test(user) && !/\b(price|kitne|kitna|kitni|rate|qeemat)\b/i.test(user)) {
    return [
      text(
        L(
          lang,
          "Sure! To order, send these lines in one message:\nProduct: (name, and size if any)\nName: your name\nAddress: house, street, area\nCity: your city",
          "Zaroor! Order ke liye ye lines ek message mein bhej dein:\nProduct: (naam, aur size agar ho)\nNaam: aap ka naam\nAddress: ghar, gali, area\nCity: aap ka sheher",
          "ضرور! آرڈر کے لیے یہ لائنیں ایک میسج میں بھیج دیں:\nProduct: (نام، اور سائز اگر ہو)\nNaam: آپ کا نام\nAddress: گھر، گلی، علاقہ\nCity: آپ کا شہر"
        )
      ),
    ];
  }

  return [call("searchProducts", { query: user.slice(0, 200) })];
}

/** LanguageModelV4 wrapper around `demoAgentStep`. */
export function createDemoAgentModel(step: (options: LanguageModelV4CallOptions) => LanguageModelV4Content[] = demoAgentStep, modelId = "karobar-demo-agent"): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId,
    supportedUrls: {},
    async doGenerate(options) {
      const content = step(options);
      const toolCall = content.some((c) => c.type === "tool-call");
      return {
        content,
        finishReason: toolCall ? { unified: "tool-calls", raw: "tool_calls" } : { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      };
    },
    async doStream() {
      throw new Error("The demo model only supports generateText");
    },
  };
}
