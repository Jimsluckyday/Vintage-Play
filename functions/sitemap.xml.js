// /sitemap.xml -- built live from the database so every item that is for sale
// (not sold, not on hold) is listed for Google, with its own /item/<id> page.
// Same public read the shop page uses (anon key, public columns only).
const SUPABASE_URL = "https://smgzxdgmrxykfwpyzyea.supabase.co";
const SITE = "https://www.vintageplay.ca";

function anonKey(env) {
  return (env && env.SUPABASE_ANON_KEY) || ANON_KEY;
}
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNtZ3p4ZGdtcnh5a2Z3cHl6eWVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0Mjk2OTEsImV4cCI6MjEwNTAwNTY5MX0.HSS42x8_K5lLpT_qFjtBtn-_AqL9btP_kvtIK53X-Zc";

async function fetchAll(env, path) {
  const key = anonKey(env);
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 50000; offset += pageSize) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${offset}-${offset + pageSize - 1}` },
    });
    if (!res.ok) throw new Error(`database ${res.status}`);
    const data = await res.json();
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function onRequestGet({ env, request, waitUntil }) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  let items, categories;
  try {
    [items, categories] = await Promise.all([
      fetchAll(env, "items?select=id,listed_at&status=neq.sold&on_hold_at=is.null&order=id.asc"),
      fetchAll(env, "categories?select=slug"),
    ]);
  } catch (e) {
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "600" } });
  }
  const urls = [`<url><loc>${SITE}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${SITE}/returns</loc><changefreq>monthly</changefreq><priority>0.3</priority></url>`];
  for (const c of categories) {
    urls.push(`<url><loc>${esc(`${SITE}/?category=${encodeURIComponent(c.slug)}`)}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`);
  }
  for (const it of items) {
    const lastmod = it.listed_at ? `<lastmod>${String(it.listed_at).slice(0, 10)}</lastmod>` : "";
    urls.push(`<url><loc>${SITE}/item/${esc(it.id)}</loc>${lastmod}</url>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  const response = new Response(xml, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
  if (cache) waitUntil(cache.put(request, response.clone()));
  return response;
}
