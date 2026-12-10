import { describe, expect, it } from "vitest";

import { checkAmounts, extractRupeeAmounts, normalizeRupees } from "./guard";
import { detectHandoff, isConfused, isSalutationOnly } from "./handoff";
import { shopHoursStatus } from "./hours";
import { detectLanguage } from "./language";
import { resolveVariant, searchTerms } from "./tools";

describe("detectLanguage", () => {
  it.each([
    ["یہ کتنے کا ہے؟", "ur"],
    ["میرا آرڈر کہاں ہے", "ur"],
    ["ye kitne ka hai", "roman_ur"],
    ["mera order kahan hai?", "roman_ur"],
    ["bhai lawn suit chahiye", "roman_ur"],
    ["Assalam o alaikum, kya ye available hai?", "roman_ur"],
    ["How much is this?", "en"],
    ["Is the black one available in medium?", "en"],
    ["I want to order 2 suits please", "en"],
  ])("%s → %s", (text, lang) => {
    expect(detectLanguage(text)).toBe(lang);
  });

  it.each(["ok", "👍", "KRB-1001", "0300 1234567", ""])("is unsure about %j", (text) => {
    expect(detectLanguage(text)).toBeNull();
  });
});

describe("shopHoursStatus (Asia/Karachi)", () => {
  const week = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "09:00", close: "21:00", closed: d === "sun" }]));
  // 2026-12-07 is a Monday. Pakistan is UTC+5.
  it.each([
    ["2026-12-07T03:59:00Z", false], // 08:59 PKT
    ["2026-12-07T04:00:00Z", true], // 09:00 PKT
    ["2026-12-07T15:59:00Z", true], // 20:59 PKT
    ["2026-12-07T16:00:00Z", false], // 21:00 PKT
    ["2026-12-06T08:00:00Z", false], // Sunday 13:00 PKT (closed day)
  ])("%s open=%s", (iso, open) => {
    expect(shopHoursStatus(week, new Date(iso)).open).toBe(open);
  });

  it("gives one period key for a whole closed night and the next opening", () => {
    const late = shopHoursStatus(week, new Date("2026-12-07T17:00:00Z")); // Mon 22:00
    const early = shopHoursStatus(week, new Date("2026-12-07T23:30:00Z")); // Tue 04:30
    expect(late.closedPeriodKey).toBe("2026-12-08 09:00");
    expect(early.closedPeriodKey).toBe(late.closedPeriodKey);
    expect(early.nextOpenLabel).toBe("today at 9:00 am");
    expect(late.nextOpenLabel).toBe("tomorrow at 9:00 am");
    // Saturday night → Sunday closed → Monday.
    const sat = shopHoursStatus(week, new Date("2026-12-12T17:00:00Z"));
    expect(sat.nextOpenLabel).toBe("Monday at 9:00 am");
  });

  it("handles hours past midnight and all-day opening", () => {
    const night = { mon: { open: "18:00", close: "02:00", closed: false }, tue: { open: "18:00", close: "02:00", closed: false } };
    expect(shopHoursStatus(night, new Date("2026-12-07T20:00:00Z")).open).toBe(true); // Tue 01:00
    expect(shopHoursStatus(night, new Date("2026-12-07T22:00:00Z")).open).toBe(false); // Tue 03:00
    const allDay = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "00:00", close: "00:00", closed: false }]));
    expect(shopHoursStatus(allDay, new Date("2026-12-07T22:00:00Z")).open).toBe(true);
  });
});

describe("price guard", () => {
  it("finds rupee amounts in every common spelling", () => {
    expect(extractRupeeAmounts("Rs 2,500 or Rs.3000, PKR 1,200, 450/-, 999 rupees, ₨75, 1500 روپے, 2,50,000 rs")).toEqual([2500, 3000, 1200, 450, 999, 75, 1500, 250000]);
    expect(extractRupeeAmounts("Order KRB-1001, call 0300 1234567, size 42")).toEqual([]);
  });

  it("rewrites amounts as Rs 2,500", () => {
    expect(normalizeRupees("Price: PKR 2500 and 300/-")).toBe("Price: Rs 2,500 and Rs 300");
  });

  it("allows tool amounts and quantity multiples, flags the rest", () => {
    const allowed = new Set([3000, 200]);
    expect(checkAmounts("Rs 3,000 each, 2 for Rs 6,000 + delivery Rs 200", allowed).ok).toBe(true);
    expect(checkAmounts("2 suits Rs 6,000 + Rs 200 delivery = Rs 6,200", allowed).ok).toBe(true);
    expect(checkAmounts("It's Rs 2,999", allowed)).toMatchObject({ ok: false, unknown: [2999] });
    // Stock counts in tool output don't make near-miss prices pass.
    expect(checkAmounts("Rs 3,012", new Set([3000, 12])).ok).toBe(false);
  });
});

describe("handoff rules", () => {
  it("matches seller keywords, human requests, complaints and abuse", () => {
    expect(detectHandoff("I want to speak to the MANAGER", ["manager"])).toBe("keyword");
    expect(detectHandoff("kisi insaan se baat karwa dein")).toBe("human_request");
    expect(detectHandoff("talk to a human please")).toBe("human_request");
    expect(detectHandoff("ye to dhoka hai, paise wapas karo")).toBe("complaint");
    expect(detectHandoff("I want to file a complaint")).toBe("complaint");
    expect(detectHandoff("you idiot")).toBe("abuse");
    expect(detectHandoff("is this lawn suit available?", ["manager"])).toBeNull();
    // A default keyword ("insaan") doesn't hide the clearer reason.
    expect(detectHandoff("mujhe insaan se baat karni hai", ["human", "insaan", "complaint"])).toBe("human_request");
    expect(detectHandoff("mujhe complaint karni hai", ["complaint"])).toBe("complaint");
    expect(detectHandoff("what is your refund policy?")).toBeNull();
  });

  it("never matches the customer's own name, only whole words of the message", () => {
    const defaults = ["human", "agent", "complaint", "manager", "insaan"];
    // The order form's name line and the WhatsApp profile name are not requests.
    expect(detectHandoff("Product: Lawn 2pc\nNaam: Ali Agent\nAddress: House 1, Street 2\nCity: Lahore", defaults)).toBeNull();
    expect(detectHandoff("Name: Human Rights Store", defaults)).toBeNull();
    expect(detectHandoff("Hi, Ali Agent here. Lawn ka price?", defaults, "Ali Agent")).toBeNull();
    // Parts of words never match.
    expect(detectHandoff("I need the agentive form, managerial size", defaults)).toBeNull();
    // A real request still does, even from a customer named Agent.
    expect(detectHandoff("I want to talk to an agent", defaults, "Ali Agent")).toBe("keyword");
    expect(detectHandoff("Naam: Ali\nmanager se baat karao", defaults)).toBe("keyword");
  });

  it("spots confusion and bare greetings", () => {
    expect(isConfused("samajh nahi aya")).toBe(true);
    expect(isConfused("??")).toBe(true);
    expect(isConfused("ok thanks")).toBe(false);
    expect(isSalutationOnly("Assalam o Alaikum")).toBe(true);
    expect(isSalutationOnly("hi!")).toBe(true);
    expect(isSalutationOnly("hi, lawn suit price?")).toBe(false);
  });
});

describe("tool helpers", () => {
  it("strips filler words from searches", () => {
    expect(searchTerms("ye lawn suit kitne ka hai?")).toEqual(["lawn", "suit"]);
    expect(searchTerms("what products do you have")).toEqual([]);
    expect(searchTerms("black shoes")).toEqual(["black", "shoe"]);
  });

  it("resolves variant options from free text", () => {
    const product = { variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 0 }, { name: "Color", options: ["Red", "Black"], priceModifier: 0 }] };
    expect(resolveVariant(product, "M, red")).toEqual({ selection: [{ name: "Size", option: "M" }, { name: "Color", option: "Red" }], missing: [] });
    expect(resolveVariant(product, "size: L")).toEqual({ selection: [{ name: "Size", option: "L" }], missing: [{ name: "Color", options: ["Red", "Black"] }] });
  });
});
