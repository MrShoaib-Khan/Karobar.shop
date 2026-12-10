/**
 * Rules that hand a conversation to the seller before the model is called: the seller's handoff
 * keywords, an explicit request for a person, complaints, abuse, and repeated confusion.
 * Pure — no database access.
 */

export type HandoffReason = "keyword" | "human_request" | "complaint" | "abuse" | "repeated_confusion";

export const HANDOFF_REASON_LABELS: Record<string, string> = {
  agent_disabled: "AI agent is off",
  spam_limit: "Too many messages",
  keyword: "Customer used a handoff word",
  human_request: "Customer asked for a person",
  complaint: "Complaint",
  abuse: "Abusive message",
  repeated_confusion: "Customer was confused",
  price_check_failed: "Price needs checking",
  ai_error: "AI could not reply",
  order_while_closed: "Order request while closed",
  order_ready_for_seller: "Order details ready to book",
  customer_blocked: "Blocked customer wants to order",
  order_failed: "Order could not be placed",
  agent_requested: "AI asked for help",
};

const norm = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()} `;

function containsPhrase(haystack: string, phrase: string): boolean {
  const p = norm(phrase).trim();
  if (!p) return false;
  return haystack.includes(` ${p} `);
}

const HUMAN_REQUEST = [
  "talk to a human", "talk to human", "speak to a human", "real person", "a real human", "talk to someone", "speak to someone",
  "talk to a person", "speak to a person", "customer care", "customer service", "call me", "representative",
  "insaan se baat", "insan se baat", "kisi insaan", "kisi banday", "kisi bande", "banda bhejo", "owner se baat", "malik se baat",
  "aap bot ho", "ap bot ho", "are you a bot", "not a bot",
  "انسان سے بات", "کسی انسان", "مالک سے بات",
];

const COMPLAINT = [
  "complaint", "complain", "fraud", "scam", "cheated", "money back", "wrong item", "wrong product", "received damaged", "arrived damaged",
  "not received", "never received", "worst", "terrible service",
  "shikayat", "shikait", "dhoka", "dhokay", "dhokha", "paise wapas", "paisay wapas", "ghalat item", "galat item",
  "order nahi mila", "parcel nahi mila", "order nai mila", "parcel nai mila",
  "شکایت", "دھوکہ", "دھوکا", "پیسے واپس",
];

/** A short list of clearly abusive words (English / Roman Urdu / Urdu). */
const ABUSE = [
  "fuck", "fucking", "bitch", "bastard", "asshole", "idiot", "stupid", "shit",
  "chutiya", "chutiye", "harami", "haramzada", "kutta", "kutte", "kamina", "kameena", "gandu", "bakwas", "ullu ka pattha",
  "حرامی", "کتا", "کمینہ", "بکواس",
];

const CONFUSION = [
  "i don't understand", "i dont understand", "don't understand", "dont understand", "not clear", "what do you mean", "makes no sense", "confusing",
  "samajh nahi", "samaj nahi", "samjh nahi", "samajh nai", "samaj nai", "kya matlab", "matlab kya", "kia matlab", "kuch samajh",
  "سمجھ نہیں", "کیا مطلب",
];

/** "Naam: …" / "Name: …" lines of an order form: the value is the customer's name, not a request. */
const NAME_FIELD_RE = /^\s*(name|naam|nam|customer name|نام)\s*[:=\-]\s*.*$/gimu;

/**
 * The words the rules look at: the message text without the customer's own name — neither the
 * name lines of an order form nor their chat profile name ("Ali Agent" isn't asking for an agent).
 */
export function handoffText(text: string, customerName?: string | null): string {
  let t = norm(text.replace(NAME_FIELD_RE, " "));
  const name = customerName ? norm(customerName).trim() : "";
  if (name) t = t.split(` ${name} `).join("  ");
  return t;
}

/**
 * Which rule (if any) hands this message to the seller. The built-in rules are checked first so the
 * inbox can say why ("Customer asked for a person") even when a default keyword like "insaan" matches too.
 * Everything matches whole words of the message text only (never the customer's name).
 */
export function detectHandoff(text: string, keywords: string[] = [], customerName?: string | null): HandoffReason | null {
  const t = handoffText(text, customerName);
  if (ABUSE.some((k) => containsPhrase(t, k))) return "abuse";
  if (COMPLAINT.some((k) => containsPhrase(t, k))) return "complaint";
  if (HUMAN_REQUEST.some((k) => containsPhrase(t, k))) return "human_request";
  if (keywords.some((k) => containsPhrase(t, k))) return "keyword";
  return null;
}

/** "I don't understand", "samajh nahi aya", or a bare "??". */
export function isConfused(text: string): boolean {
  if (/^\s*\?{2,}\s*$/.test(text)) return true;
  const t = norm(text);
  return CONFUSION.some((k) => t.includes(norm(k).trim()));
}

/** After this many confused messages in a row, the seller takes over. */
export const CONFUSION_LIMIT = 2;

/** "hi", "salam", "assalam o alaikum", "hello" … with nothing else — the greeting alone answers it. */
export function isSalutationOnly(text: string): boolean {
  const t = norm(text).trim();
  if (!t) return false;
  return /^(hi+|hey+|hello+|helo|hola|salam|salaam|slam|aoa|assalam|asalam|assalamualaikum|assalamu alaikum|assalam o alaikum|asalam o alaikum|assalam u alaikum|assalam alaikum|asslam o alaikum|السلام علیکم|سلام|ہیلو|good morning|good evening|good afternoon)( (o|u|ji|jee|g|sir|bhai|there|team))*$/.test(t);
}
