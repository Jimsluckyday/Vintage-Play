// Phone alerts: pushes a short notice to the owner's phone (through the free ntfy app) the moment an order request,
// a card checkout or an offer comes in on the site, so nothing waits unseen in an inbox.
// The notice never carries a customer's name, email or phone number: only what came in and where to look.
//
//   POST /api/notify {kind: "order" | "card" | "offer" | "lot_offer" | "test", ...a few numbers and an item title}
//
// Needs one Pages environment variable: NTFY_TOPIC (add it as a Secret). It is the long private topic name the
// phone app is subscribed to; anyone who knows it could read the alerts, so it is never put in the site's code.
// Optional: NTFY_SERVER (defaults to https://ntfy.sh).
// Safeguards: only the shop's own pages (same address as the function) may call it, the text is built here from a few validated fields (nothing a
// visitor types is passed on except an item title, trimmed), and each visitor is limited to a handful of alerts per 10 minutes.
const SITE = "https://www.vintageplay.ca";
const MAX_ALERTS_PER_WINDOW = 8;
const WINDOW_MS = 10 * 60 * 1000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// Only the shop's own pages may call this: the request must come from the same address the function itself is served on
// (the apex, www and any Cloudflare address all work), or from a local test page. Other websites are turned away.
const originOk = (o, requestUrl) => {
  if (!o) return false;
  try { if (o === new URL(requestUrl).origin) return true; } catch (e) { /* fall through */ }
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
};
const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
const money = (n) => "$" + n.toFixed(2);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Each visitor (by IP) may fire a few alerts per 10 minutes. Uses the edge cache as a tiny counter.
async function overLimit(request) {
  try {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const win = Math.floor(Date.now() / WINDOW_MS);
    const key = new Request(`https://notify-limit.internal/${encodeURIComponent(ip)}/${win}`);
    const cache = caches.default;
    const hit = await cache.match(key);
    const n = hit ? Number(await hit.text()) || 0 : 0;
    if (n >= MAX_ALERTS_PER_WINDOW) return true;
    await cache.put(key, new Response(String(n + 1), { headers: { "cache-control": "max-age=600" } }));
  } catch (e) { /* no cache available (for example when testing): let the alert through */ }
  return false;
}

// The notice text is made here from validated numbers, so a visitor can't write their own message.
function describe(b) {
  const kind = String(b.kind || "");
  const items = num(b.items, 999), total = num(b.total, 100000);
  const how = b.delivery === "ship" ? "shipping" : b.delivery === "pickup" ? "local pickup" : "";
  if (kind === "test") return { title: "Test alert", body: "Phone alerts are working. This was only a test.", priority: "default", tags: "white_check_mark" };
  if (kind === "order" && items != null && total != null)
    return { title: "New order request", body: `${plural(items, "item")}, ${money(total)} CAD${how ? ", " + how : ""}. Open the admin page (Orders) to reply.`, priority: "high", tags: "shopping_cart" };
  if (kind === "card" && items != null && total != null)
    return { title: "Card checkout started", body: `${plural(items, "item")}, ${money(total)} CAD${how ? ", " + how : ""}. Check Square to see if it was paid, and reply from the admin page (Orders).`, priority: "high", tags: "credit_card" };
  const offer = num(b.offer, 100000), price = num(b.price, 100000);
  if (kind === "offer" && offer != null && price) {
    const t = clean(b.title, 80) || "an item";
    return { title: "New offer", body: `${t}: offer ${money(offer)} on ${money(price)} (${Math.round((offer / price) * 100)}%). Open the admin page to review it.`, priority: "default", tags: "moneybag" };
  }
  if (kind === "lot_offer" && items != null && offer != null && price)
    return { title: "New offer on a lot", body: `${plural(items, "item")}: offer ${money(offer)} on ${money(price)} (${Math.round((offer / price) * 100)}%). Open the admin page to review it.`, priority: "default", tags: "moneybag" };
  return null;
}

export async function onRequestPost({ request, env }) {
  if (!originOk(request.headers.get("origin"), request.url)) return json({ error: "not allowed" }, 403);
  const raw = await request.text();
  if (raw.length > 2000) return json({ error: "too big" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch (e) { return json({ error: "bad request" }, 400); }
  const msg = describe(body || {});
  if (!msg) return json({ error: "bad request" }, 400);
  // Alerts that are switched off just say so: the site carries on as normal either way.
  if (!env.NTFY_TOPIC) return json({ ok: false, reason: "not_configured" });
  if (await overLimit(request)) return json({ ok: false, reason: "slow_down" }, 429);

  const server = String(env.NTFY_SERVER || "https://ntfy.sh").replace(/\/+$/, "");
  try {
    const resp = await fetch(`${server}/${encodeURIComponent(env.NTFY_TOPIC)}`, {
      method: "POST",
      body: msg.body,
      headers: { Title: msg.title, Priority: msg.priority, Tags: msg.tags, Click: `${SITE}/admin.html` },
    });
    return json({ ok: resp.ok, ...(resp.ok ? {} : { reason: "ntfy_" + resp.status }) });
  } catch (e) {
    return json({ ok: false, reason: "ntfy_unreachable" });
  }
}
