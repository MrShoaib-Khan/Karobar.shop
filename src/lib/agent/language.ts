/**
 * Lightweight language detection for customer messages: Urdu script, Roman Urdu or English.
 * The model gets the result as a hint ("reply in Roman Urdu"); it is not a full classifier.
 * Pure — safe to import anywhere.
 */
import type { ConversationLanguage } from "@/constants/channels";

export type { ConversationLanguage };

export const LANGUAGE_LABELS: Record<ConversationLanguage, string> = {
  en: "English",
  ur: "Urdu",
  roman_ur: "Roman Urdu",
};

/** Arabic-script block (Urdu letters, digits and punctuation). */
const URDU_CHAR = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;
const LATIN_CHAR = /[a-z]/gi;

/**
 * Common Roman Urdu words. Words that are also everyday English ("is", "to", "me", "do", "main",
 * "order", "size") are left out so English sentences don't tip over.
 */
const ROMAN_URDU_WORDS = new Set(
  `
  hai hain hy hay ho hoga hogi honge hua hui
  kya kia kiya kyun kyu kiun kab kahan kahaan kidhar kaise kese kaisa kaisi kaun kon konsa konsi kis kisi
  kitne kitna kitni kitnay kitnai
  ka ki ke ko se mein mai mujhe mujhy mujhay mera meri mere hamara hamari humein humain hum tum aap ap apka apki apke aapka aapki aapke
  ye yeh yah wo woh wahan yahan idhar udhar
  chahiye chahye chaiye chahiya chahie
  nahi nahin nai nhi na haan han ji jee g acha achha accha theek thik thek shukriya shukria meherbani
  salam assalam asalam aoa walaikum alaikum salaam
  karna karo karein karen kardo kar karke kariye kijiye dein dena dedo de diya dijiye lena lelo le lun loon
  batao bataen bataein bata bataye bataiye dikhao dikhayen
  wala wali wale walay
  aaj kal abhi jaldi phir dobara sirf lekin magar agar bhi sab kuch koi bohat bahut bht zyada ziada kam
  milega milegi milay mil jayega jayegi jaye raha rahi rahe gaya gayi gaye wapas pasand zaroor
  bhai behen baji yar yaar
  paise paisay rupay rupaye rupey qeemat keemat
  kapra kapray jora joda shalwar kameez dupatta rang
  bhej bhejo bhejein bhejdo bhijwa pohnch pohanch pahunch
  `
    .split(/\s+/)
    .filter(Boolean)
);

/** Words that only show up in English messages (tie-breakers for short mixed messages). */
const ENGLISH_HINTS = new Set(
  "the is are was what where when how much price available please thanks thank you want need have do does can could would my your this that these those for with order deliver delivery".split(" ")
);

/**
 * Detects the language of one message. Returns null when there's not enough to go on
 * ("ok", "👍", "KRB-1001", a phone number) so the caller can keep the conversation's language.
 */
export function detectLanguage(text: string | null | undefined): ConversationLanguage | null {
  if (!text) return null;
  const value = text.trim();
  if (!value) return null;

  const urdu = value.match(URDU_CHAR)?.length ?? 0;
  const latin = value.match(LATIN_CHAR)?.length ?? 0;
  if (urdu >= 2 && urdu >= latin * 0.5) return "ur";
  if (latin < 2) return null;

  const words = value
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (!words.length) return null;

  const roman = words.filter((w) => ROMAN_URDU_WORDS.has(w)).length;
  const english = words.filter((w) => ENGLISH_HINTS.has(w)).length;

  if (roman >= 2 || (roman === 1 && words.length <= 3 && english === 0) || (roman > 0 && roman / words.length >= 0.25 && roman >= english)) {
    return "roman_ur";
  }
  // One- or two-word messages like "ok" / "hello" don't say much.
  if (words.length === 1 && english === 0) return null;
  return "en";
}

/** Text in the customer's language; unknown language → English followed by Roman Urdu. */
export interface Localized {
  en: string;
  ur: string;
  roman_ur: string;
}

export function pick(text: Localized, language: ConversationLanguage | null | undefined): string {
  if (!language) return `${text.en}\n${text.roman_ur}`;
  return text[language];
}

/** Fixed replies the engine sends without the model. */
export const PHRASES = {
  voiceNote: {
    en: "Sorry, I can't listen to voice notes. Please type your message and I'll help right away.",
    roman_ur: "Maazrat, main voice note nahi sun sakta. Meherbani kar ke apna message type kar dein, main foran madad karunga.",
    ur: "معذرت، میں وائس نوٹ نہیں سن سکتا۔ براہ کرم اپنا پیغام لکھ کر بھیجیں، میں فوراً مدد کروں گا۔",
  },
  locationSaved: {
    en: "Thanks! I've saved your location pin for delivery. Please also type your full address (house, street, area, city).",
    roman_ur: "Shukriya! Aap ki location save kar li hai. Meherbani kar ke apna poora address bhi likh dein (ghar, gali, area, sheher).",
    ur: "شکریہ! آپ کی لوکیشن محفوظ کر لی ہے۔ براہ کرم اپنا پورا پتہ بھی لکھ دیں (گھر، گلی، علاقہ، شہر)۔",
  },
  mediaAsk: {
    en: "Thanks! I can't open pictures or files here. Please type what you're looking for (product name or question) and I'll help.",
    roman_ur: "Shukriya! Main yahan tasveer ya file nahi khol sakta. Meherbani kar ke likh dein aap ko kya chahiye (product ka naam ya sawal).",
    ur: "شکریہ! میں یہاں تصویر یا فائل نہیں کھول سکتا۔ براہ کرم لکھ دیں آپ کو کیا چاہیے (پروڈکٹ کا نام یا سوال)۔",
  },
  priceFallback: {
    en: "Let me double-check the exact price with our team — someone will reply to you shortly.",
    roman_ur: "Main exact price team se confirm kar leta hoon — thori der mein aap ko jawab mil jayega.",
    ur: "میں درست قیمت ٹیم سے تصدیق کر لیتا ہوں — تھوڑی دیر میں آپ کو جواب مل جائے گا۔",
  },
  errorFallback: {
    en: "Sorry, I'm having a little trouble right now. Our team will reply to you shortly.",
    roman_ur: "Maazrat, abhi thora masla aa raha hai. Hamari team thori der mein aap ko jawab de gi.",
    ur: "معذرت، ابھی تھوڑا مسئلہ آ رہا ہے۔ ہماری ٹیم تھوڑی دیر میں آپ کو جواب دے گی۔",
  },
} satisfies Record<string, Localized>;
