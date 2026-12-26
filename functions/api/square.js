// Debit / credit card payments through Square's hosted checkout page.
//
//   GET  /api/square                    -> { enabled }  (the cart only shows the card button when true)
//   POST /api/square {action: "cart"}   -> a Square checkout link for a cart, picked up or shipped within
//                                          Canada (delivery: "pickup" | "ship"). Prices and the shipping rate
//                                          are worked out here from the database, so a shopper can't edit them.
//   POST /api/square {action: "quote"}  -> the flat shipping rate for a cart (works without Square set up).
//   POST /api/square {action: "link"}   -> admin only: a card payment link for an order request, with the
//                                          shipping cost the owner typed in.
//
// The card details are typed on Square's own page; they never touch this site.
// Needs two Pages environment variables: SQUARE_ACCESS_TOKEN (a Secret) and SQUARE_LOCATION_ID.
// Optional: SQUARE_ENV = "sandbox" to test with Square's sandbox and test cards.
const SUPABASE_URL = "https://smgzxdgmrxykfwpyzyea.supabase.co";
// Public "anon" key -- the same one already shipped in config.js.
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNtZ3p4ZGdtcnh5a2Z3cHl6eWVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0Mjk2OTEsImV4cCI6MjEwNTAwNTY5MX0.HSS42x8_K5lLpT_qFjtBtn-_AqL9btP_kvtIK53X-Zc";
const SITE = "https://www.vintageplay.ca";
const SQUARE_VERSION = "2024-10-17";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const configured = (env) => !!(env.SQUARE_ACCESS_TOKEN && env.SQUARE_LOCATION_ID);
const squareBase = (env) =>
  env.SQUARE_ENV === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
const cents = (n) => Math.round(Number(n) * 100);

// Same sale rules as the storefront (config.js): best single discount per item, rounded down to .99.
function promoIsLive(p, now = new Date()) {
  if (!p || !p.active) return false;
  if (p.starts_at && new Date(p.starts_at) > now) return false;
  if (p.ends_at && new Date(p.ends_at) < now) return false;
  return true;
}
function promoApplies(p, item) {
  if (!promoIsLive(p)) return false;
  if (p.category && item.category !== p.category) return false;
  if (p.brand && item.brand !== p.brand) return false;
  if (p.condition_grade && item.condition_grade !== p.condition_grade) return false;
  if ((p.exclude_brands || []).includes(item.brand)) return false;
  return true;
}
function salePriceFor(price, percent) {
  const exact = Number(price) * (1 - Number(percent) / 100);
  const rounded = Math.floor(exact + 0.01) - 0.01;
  return Math.max(0.99, Math.round(rounded * 100) / 100);
}

// Flat shipping rates within Canada (CAD). The box size is picked from what is in the cart. An order too big for one
// large box gets no rate and is quoted by hand. 2026-12-16 the rates were 24.99 / 29.99 / 39.99 (Canada Post counter based).
// 2026-12-25 the owner moved to Chit Chats (Select 6 to 10 dollars for the small and medium boxes, 7.59 to 19.95 for the
// large one, plus the box) and approved free shipping at 100 dollars or more for the small and medium boxes.
const SHIPPING = {
  letter: { price: 6.99, label: "letter mail, no tracking" },
  small: { price: 12.99, label: "small parcel" },
  medium: { price: 14.99, label: "medium box" },
  large: { price: 24.99, label: "large box" },
};
// Orders of this much or more (after any promo discount) ship free within Canada, small and medium boxes only.
const FREE_SHIPPING_MIN = 100;

// 'letter' = a single thin disc case, 'small' = fits a small parcel, 'bulky' = needs a box,
// 'large' = needs the big box, 'console' = a game console.
function unitSize(item) {
  const title = String(item.title || "");
  if (item.item_type === "consoles") return "console";
  if (item.category === "board-games" || /\bcrate\b/i.test(title)) return "large";
  if (item.category === "books" && /\b(lot|set)\b/i.test(title)) return "large";
  if (item.category === "electronics" || item.item_type === "accessories") return "bulky";
  if (/\b(clock|banner|poster|bag|statue)\b/i.test(title)) return "bulky";
  if (item.category === "toys") {
    // Loose wrestling and He-Man figures fit a small parcel; other toys need a box.
    const figure = ["wrestling", "he-man"].includes(item.brand) && !/boxed|sealed|in box|carded|castle|playset|vehicle/i.test(title);
    return figure ? "small" : "bulky";
  }
  const disc = (item.category === "music" && item.brand === "cd") || (item.category === "movies" && ["dvd", "blu-ray"].includes(item.brand));
  const thick = /season|series|collection|box set|boxed set|trilogy|anthology|\b\d\s*-?\s*(disc|film|movie)s?\b/i.test(title);
  if (disc && !thick) return "letter";
  return "small";
}

function shippingFor(lines, subtotal = 0) {
  let units = 0, letter = 0, bulky = 0, large = 0, consoles = 0;
  for (const l of lines) {
    const size = unitSize(l.item);
    units += l.qty;
    if (size === "letter") letter += l.qty;
    if (size === "bulky") bulky += l.qty;
    if (size === "large") large += l.qty;
    if (size === "console") consoles += l.qty;
  }
  if (!units || consoles > 1 || large > 1 || bulky > 4 || units > 30) return null;
  let tier = "small";
  if (units === 1 && letter === 1) tier = "letter";
  if (bulky === 1 || units > 4) tier = "medium";
  if (consoles === 1 || large === 1 || bulky > 1 || units > 12) tier = "large";
  if (Number(subtotal) >= FREE_SHIPPING_MIN && (tier === "small" || tier === "medium" || tier === "letter")) {
    return { tier, price: 0, label: "free shipping", free: true };
  }
  return { tier, ...SHIPPING[tier], free: false };
}

async function supa(path, init = {}) {
  const resp = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  if (!resp.ok) throw new Error(`database ${resp.status}`);
  return resp.json();
}

async function adminEmail(request, env) {
  const allowed = (env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !allowed.length) return null;
  const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!resp.ok) return null;
  const email = ((await resp.json()).email || "").toLowerCase();
  return allowed.includes(email) ? email : null;
}

function newReference() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "VP-" + Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

async function createLink(env, { reference, lineItems, note, buyerEmail, redirect, askAddress = false }) {
  const body = {
    idempotency_key: crypto.randomUUID(),
    order: { location_id: env.SQUARE_LOCATION_ID, reference_id: reference, line_items: lineItems },
    // Promo codes are applied in the site's own cart, so Square's coupon box is turned off.
    checkout_options: { redirect_url: redirect, allow_tipping: false, ask_for_shipping_address: askAddress, enable_coupon: false },
    payment_note: note.slice(0, 500),
  };
  if (buyerEmail) body.pre_populated_data = { buyer_email: buyerEmail };
  const resp = await fetch(`${squareBase(env)}/v2/online-checkout/payment-links`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.SQUARE_ACCESS_TOKEN}`,
      "square-version": SQUARE_VERSION,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.payment_link) {
    const detail = (data.errors || []).map((e) => e.detail || e.code).join("; ");
    throw new Error(`Square: ${detail || resp.status}`);
  }
  return { url: data.payment_link.url, square_order_id: data.payment_link.order_id };
}

const lineItem = (name, qty, price) => ({
  name: String(name).slice(0, 500),
  quantity: String(qty),
  base_price_money: { amount: cents(price), currency: "CAD" },
});

export async function onRequestGet({ env }) {
  return json({ enabled: configured(env) });
}

export async function onRequestPost({ request, env }) {
  let input;
  try {
    input = await request.json();
  } catch (e) {
    return json({ error: "Bad request" }, 400);
  }

  try {
    if (input.action === "quote") return await shippingQuote(input);
    if (!configured(env)) return json({ error: "Card payments aren't set up yet." }, 503);
    if (input.action === "link") return await adminLink(request, env, input);
    return await cartCheckout(env, input);
  } catch (err) {
    return json({ error: err.message || "Something went wrong" }, 502);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function shippingQuote(input) {
  const wanted = Array.isArray(input.items) ? input.items.slice(0, 60) : [];
  const ids = [...new Set(wanted.map((w) => String(w.id || "")).filter((s) => UUID.test(s)))];
  if (!ids.length) return json({ error: "Your cart is empty." }, 400);
  const items = await supa(`/rest/v1/items?id=in.(${ids.join(",")})&select=id,title,category,brand,item_type`);
  const lines = wanted
    .map((w) => ({ item: items.find((i) => i.id === String(w.id)), qty: Math.max(1, Math.floor(Number(w.qty) || 1)) }))
    .filter((l) => l.item);
  // The subtotal only decides what the cart SHOWS; the real checkout below works the subtotal out again from the database prices.
  const shown = Math.max(0, Math.min(100000, Number(input.subtotal) || 0));
  return json({ shipping: shippingFor(lines, shown), free_min: FREE_SHIPPING_MIN });
}

async function cartCheckout(env, input) {
  const wanted = Array.isArray(input.items) ? input.items.slice(0, 60) : [];
  const ids = [...new Set(wanted.map((w) => String(w.id || "")).filter((s) => UUID.test(s)))];
  if (!ids.length) return json({ error: "Your cart is empty." }, 400);

  const items = await supa(
    `/rest/v1/items?id=in.(${ids.join(",")})&select=id,title,asking_price,quantity,status,on_hold_at,category,brand,item_type,condition_grade`
  );
  const promos = (await supa(`/rest/v1/promotions?select=*`).catch(() => [])).filter((p) => !p.code);
  let codePromo = null;
  const code = String(input.promo_code || "").trim();
  if (code) {
    const found = await supa(`/rest/v1/rpc/check_promo_code`, { method: "POST", body: JSON.stringify({ p_code: code }) }).catch(() => []);
    codePromo = (found && found[0]) || null;
  }

  const lines = [];
  const sized = [];
  const problems = [];
  for (const w of wanted) {
    const item = items.find((i) => i.id === String(w.id));
    const qty = Math.max(1, Math.floor(Number(w.qty) || 1));
    if (!item || item.status !== "available" || item.on_hold_at) {
      problems.push(item ? item.title : "An item");
      continue;
    }
    if (qty > Number(item.quantity || 1)) {
      problems.push(`${item.title} (only ${item.quantity} left)`);
      continue;
    }
    let best = null;
    for (const p of [...promos, ...(codePromo ? [codePromo] : [])]) {
      if (promoApplies(p, item) && (!best || Number(p.percent) > Number(best.percent))) best = p;
    }
    const list = Number(item.asking_price);
    const price = best ? Math.min(list, salePriceFor(list, best.percent)) : list;
    lines.push({ id: item.id, title: item.title, qty, price, list_price: list, promo: best ? best.code || null : null });
    sized.push({ item, qty });
  }
  if (problems.length) {
    return json({ error: `No longer available: ${problems.join(", ")}. Please remove it from your cart.` }, 409);
  }

  const ship = input.delivery === "ship";
  const subtotal = lines.reduce((t, l) => t + cents(l.price) * l.qty, 0) / 100;
  const shipping = ship ? shippingFor(sized, subtotal) : null;
  if (ship && !shipping) {
    return json({ error: "This order is too big for a flat shipping rate. Please send an order request and we'll quote the shipping." }, 409);
  }

  const reference = newReference();
  const customer = input.customer || {};
  const contact = String(customer.contact || "").trim();
  const how = ship ? `SHIP (${shipping.label}, ${shipping.price.toFixed(2)})` : "LOCAL PICKUP";
  const note = `${reference} - ${how} - ${String(customer.name || "").trim()} (${contact}) - ` +
    lines.map((l) => `${l.qty}x ${l.title}`).join(", ");
  const link = await createLink(env, {
    reference,
    lineItems: [
      ...lines.map((l) => lineItem(l.title, l.qty, l.price)),
      ...(ship && shipping.price > 0 ? [lineItem(`Shipping within Canada (${shipping.label})`, 1, shipping.price)] : []),
    ],
    note,
    buyerEmail: contact.includes("@") ? contact : "",
    redirect: `${SITE}/?paid=${reference}${ship ? "&ship=1" : ""}`,
    askAddress: ship,
  });
  const total = (lines.reduce((t, l) => t + cents(l.price) * l.qty, 0) + (ship ? cents(shipping.price) : 0)) / 100;
  const codeUsed = codePromo && lines.some((l) => l.promo === codePromo.code);
  return json({ ...link, reference, lines, total, shipping, promo_code: codeUsed ? codePromo.code : null });
}

async function adminLink(request, env, input) {
  if (!(await adminEmail(request, env))) return json({ error: "Only the shop admin can make payment links." }, 403);
  const lines = (Array.isArray(input.lines) ? input.lines : [])
    .map((l) => ({ title: String(l.title || "Item"), qty: Math.max(1, Math.floor(Number(l.qty) || 1)), price: Number(l.price) }))
    .filter((l) => l.price > 0);
  if (!lines.length) return json({ error: "That order has no priced items." }, 400);
  const shipping = Math.max(0, Number(input.shipping) || 0);
  const lineItems = lines.map((l) => lineItem(l.title, l.qty, l.price));
  if (shipping > 0) lineItems.push(lineItem("Shipping", 1, shipping));
  const reference = String(input.reference || newReference()).slice(0, 40);
  const link = await createLink(env, {
    reference,
    lineItems,
    note: `${reference} - ${String(input.customer || "").slice(0, 120)}`,
    buyerEmail: String(input.buyer_email || "").includes("@") ? String(input.buyer_email) : "",
    redirect: `${SITE}/?paid=${encodeURIComponent(reference)}`,
  });
  const total = (lines.reduce((t, l) => t + cents(l.price) * l.qty, 0) + cents(shipping)) / 100;
  return json({ ...link, reference, total });
}
