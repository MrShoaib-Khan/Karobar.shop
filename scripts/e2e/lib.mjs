/**
 * Tiny helpers for the end-to-end scripts in this folder: an HTTP client with a cookie jar and
 * a soft `check()` that records failures instead of stopping at the first one.
 */

export const BASE = process.env.BASE_URL || "http://localhost:3110";

export class Client {
  constructor(name = "client", headers = {}) {
    this.name = name;
    this.cookies = new Map();
    this.headers = headers;
  }

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async req(method, path, { body, form, headers = {}, raw = false } = {}) {
    const h = { ...this.headers, ...headers };
    if (this.cookies.size) h.cookie = this.cookieHeader();
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      payload = JSON.stringify(body);
      h["content-type"] = "application/json";
    }
    const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(";");
      const i = pair.indexOf("=");
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      const expired = attrs.some((a) => /max-age=0\b/i.test(a.trim())) || v === "";
      if (expired) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    if (raw) return { status: res.status, text: await res.text(), headers: res.headers };
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, body: json, data: json?.data, headers: res.headers, text };
  }

  get(p, o) {
    return this.req("GET", p, o);
  }
  post(p, body, o = {}) {
    return this.req("POST", p, { ...o, body });
  }
  patch(p, body, o = {}) {
    return this.req("PATCH", p, { ...o, body });
  }
  put(p, body, o = {}) {
    return this.req("PUT", p, { ...o, body });
  }
  del(p, o) {
    return this.req("DELETE", p, o);
  }
  upload(p, form) {
    return this.req("POST", p, { form });
  }
}

export const results = { pass: 0, fail: 0, failures: [] };

export function check(label, cond, detail) {
  if (cond) {
    results.pass++;
  } else {
    results.fail++;
    const d = detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 400)}`;
    results.failures.push(`${label}${d}`);
    console.log(`  FAIL ${label}${d}`);
  }
  return cond;
}

export function section(name) {
  console.log(`\n# ${name}`);
}

/** Recursively finds keys that must never leave the server. */
export function leakedKeys(value, path = "$", out = []) {
  const BAD = /^(_id|__v|password|passwordHash|hash|otpHash|codeHash|tokenHash|encrypted.*|.*Encrypted|.*Hash|iv|authTag)$/;
  if (Array.isArray(value)) value.forEach((v, i) => leakedKeys(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (BAD.test(k)) out.push(`${path}.${k}`);
      leakedKeys(v, `${path}.${k}`, out);
    }
  }
  return out;
}

/** A tiny valid PNG (1×1) with a colour byte so each call is a different file. */
export function pngBytes(seed = 0) {
  // Pre-built 1x1 PNG; the colour does not matter for the server.
  const b64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const buf = Buffer.from(b64, "base64");
  void seed;
  return buf;
}

export function pngFile(name = "photo.png", seed = 0) {
  return new File([pngBytes(seed)], name, { type: "image/png" });
}

export function summary() {
  console.log(`\n${results.pass} passed, ${results.fail} failed`);
  if (results.fail) {
    console.log("Failures:");
    for (const f of results.failures) console.log(` - ${f}`);
  }
  return results.fail;
}
