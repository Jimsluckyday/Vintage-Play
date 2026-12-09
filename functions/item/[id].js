// /item/<id> -- one plain page per item that Google (and Facebook / Kijiji link
// previews) can read without running the shop's JavaScript: title, price in CAD,
// condition, description, photo, and Product data for Google Shopping-style results.
// The button sends shoppers to the real shop page with the item open (/?item=<id>).
// Sold, held or unknown items answer 404 so Google drops them.
// Same public read the shop page uses (anon key, public columns only -- never
// cost_basis or internal_notes).
const SUPABASE_URL = "https://smgzxdgmrxykfwpyzyea.supabase.co";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNtZ3p4ZGdtcnh5a2Z3cHl6eWVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0Mjk2OTEsImV4cCI6MjEwNTAwNTY5MX0.HSS42x8_K5lLpT_qFjtBtn-_AqL9btP_kvtIK53X-Zc";
const SITE = "https://www.vintageplay.ca";
const COLS =
  "id,title,category,brand,condition_grade,completeness,release_year,highlight_note,description,condition_notes,asking_price,quantity,status,photo_urls";

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function q(env, path) {
  const key = (env && env.SUPABASE_ANON_KEY) || ANON_KEY;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`database ${res.status}`);
  return res.json();
}

function absPhoto(u) {
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `${SITE}${u.startsWith("/") ? "" : "/"}${u}`;
}

function page({ title, description, canonical, image, jsonLd, body, status = 200, noindex = false }) {
  const html = `<!doctype html>
<html lang="en-CA">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  ${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(canonical)}" />`}
  <meta property="og:site_name" content="Vintage Play Collectables" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  ${canonical ? `<meta property="og:url" content="${esc(canonical)}" />` : ""}
  ${image ? `<meta property="og:image" content="${esc(image)}" />` : ""}
  <meta property="og:type" content="${jsonLd ? "product" : "website"}" />
  <meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Nunito:wght@400;700;800&display=swap" rel="stylesheet" />
  <script src="/analytics.js"></script>
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
  <style>
    :root { --bg:#f2e8d5; --card:#fffaf0; --ink:#2e2118; --soft:#6b5a48; --brick:#c2452f; --teal:#2f7d78; --line:#d8c7a8; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Nunito', system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); }
    header { background: var(--brick); border-bottom: 6px solid var(--ink); padding: 0.75rem 16px; text-align: center; }
    header a { display: inline-block; }
    header img { height: 64px; width: auto; display: block; }
    main { max-width: 960px; margin: 0 auto; padding-block: 1.5rem 3rem; padding-inline: 16px; }
    .crumbs { font-size: 0.9rem; color: var(--soft); margin-bottom: 1rem; }
    .crumbs a { color: var(--teal); }
    .item { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; background: var(--card); border: 2px solid var(--ink); border-radius: 10px; padding: 1rem; }
    @media (max-width: 700px) { .item { grid-template-columns: 1fr; } }
    .photos img { width: 100%; height: auto; border-radius: 6px; display: block; background: #fff; }
    .thumbs { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
    .thumbs img { width: 72px; height: 72px; object-fit: cover; border: 1px solid var(--line); border-radius: 4px; }
    .nophoto { aspect-ratio: 1 / 1; display: grid; place-items: center; background: #fff; border-radius: 6px; color: var(--soft); }
    h1 { font-size: 1.6rem; line-height: 1.2; margin: 0 0 0.5rem; text-wrap: balance; }
    .price { font-size: 1.8rem; font-weight: 800; color: var(--brick); margin: 0.25rem 0 0.75rem; }
    .price small { font-size: 0.9rem; color: var(--soft); font-weight: 700; }
    .meta { margin: 0 0 0.75rem; padding: 0; list-style: none; display: grid; gap: 0.25rem; }
    .meta li span { color: var(--soft); }
    .desc { line-height: 1.55; max-width: 65ch; }
    .notes { font-size: 0.95rem; color: var(--soft); border-top: 1px solid var(--line); padding-top: 0.75rem; }
    .highlight { background: #fbe6c8; border-radius: 6px; padding: 0.4rem 0.6rem; font-weight: 700; display: inline-block; margin-bottom: 0.5rem; }
    .cta { display: inline-block; background: var(--teal); color: #fff; text-decoration: none; font-weight: 800; padding: 0.75rem 1.25rem; border-radius: 8px; border: 2px solid var(--ink); margin-top: 0.5rem; }
    .cta:focus-visible, a:focus-visible { outline: 3px solid var(--brick); outline-offset: 2px; }
    .more { margin-top: 1rem; font-size: 0.95rem; }
    .more a { color: var(--teal); }
    footer { text-align: center; color: var(--soft); font-size: 0.85rem; padding: 0 16px 2rem; }
  </style>
</head>
<body>
  <header><a href="/" aria-label="Vintage Play Collectables home"><img src="/logo.png" alt="Vintage Play Collectables" width="200" height="64" /></a></header>
  <main>${body}</main>
  <footer>Vintage Play Collectables &middot; retro video games, movies, music, toys and collectibles &middot; Brampton, ON, shipping across Canada &middot; <a href="/">vintageplay.ca</a></footer>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": status === 200 ? "public, max-age=600" : "public, max-age=120",
    },
  });
}

function notFound() {
  return page({
    title: "Item no longer available | Vintage Play Collectables",
    description: "This item has sold or is no longer listed. See everything we have for sale at vintageplay.ca.",
    status: 404,
    noindex: true,
    body: `<h1>This item is no longer available</h1>
      <p class="desc">It may have sold. Everything we have for sale right now is in our shop.</p>
      <a class="cta" href="/">See everything for sale</a>`,
  });
}

export async function onRequestGet({ params, env }) {
  const id = String(params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound();

  let item, cats, brands;
  try {
    const rows = await q(env, `items?select=${COLS}&id=eq.${id}&status=neq.sold&on_hold_at=is.null&limit=1`);
    item = rows[0];
    if (!item) return notFound();
    [cats, brands] = await Promise.all([
      q(env, `categories?select=slug,label&slug=eq.${encodeURIComponent(item.category || "")}`),
      item.brand ? q(env, `brands?select=slug,label&slug=eq.${encodeURIComponent(item.brand)}&limit=1`) : Promise.resolve([]),
    ]);
  } catch (e) {
    return new Response("Temporarily unavailable, please try again shortly.", { status: 503, headers: { "retry-after": "120" } });
  }

  const catLabel = (cats[0] && cats[0].label) || item.category || "";
  const brandLabel = (brands[0] && brands[0].label) || "";
  const price = Number(item.asking_price || 0).toFixed(2);
  const photos = (item.photo_urls || []).map(absPhoto).filter(Boolean);
  const canonical = `${SITE}/item/${item.id}`;
  const sealed = /sealed|new/i.test(item.condition_grade || "") && !/used/i.test(item.condition_grade || "");
  const where = [brandLabel, catLabel].filter(Boolean).join(" ");
  const titleTag = `${item.title}${brandLabel && !item.title.toLowerCase().includes(brandLabel.toLowerCase()) ? ` (${brandLabel})` : ""} - $${price} CAD | Vintage Play Collectables`;
  const descBits = [
    `${item.title} for sale in Canada for $${price} CAD.`,
    item.condition_grade ? `${item.condition_grade}${item.completeness ? `, ${item.completeness}` : ""}.` : "",
    item.description || "",
    "Shipping across Canada, local pickup in Brampton, ON by arrangement.",
  ].filter(Boolean).join(" ");
  const metaDesc = descBits.length > 300 ? `${descBits.slice(0, 297)}...` : descBits;
  const shopUrl = `/?item=${item.id}`;
  const catUrl = item.category ? `/?category=${encodeURIComponent(item.category)}` : "/";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.title,
    sku: item.id,
    description: item.description || item.title,
    category: where || undefined,
    image: photos.length ? photos : undefined,
    brand: brandLabel ? { "@type": "Brand", name: brandLabel } : undefined,
    offers: {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "CAD",
      price,
      availability: "https://schema.org/InStock",
      itemCondition: sealed ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
      seller: { "@type": "Organization", name: "Vintage Play Collectables", url: SITE },
    },
  };

  const photoHtml = photos.length
    ? `<img src="${esc(photos[0])}" alt="${esc(item.title)}" />${
        photos.length > 1
          ? `<div class="thumbs">${photos.slice(1, 8).map((p, i) => `<img src="${esc(p)}" alt="${esc(item.title)} photo ${i + 2}" loading="lazy" />`).join("")}</div>`
          : ""
      }`
    : `<div class="nophoto">Photo coming soon</div>`;

  const meta = [
    where ? `<li><span>Section:</span> ${esc(where)}</li>` : "",
    item.condition_grade ? `<li><span>Condition:</span> ${esc(item.condition_grade)}${item.completeness ? `, ${esc(item.completeness)}` : ""}</li>` : "",
    item.release_year ? `<li><span>Year:</span> ${esc(item.release_year)}</li>` : "",
    Number(item.quantity) > 1 ? `<li><span>In stock:</span> ${esc(item.quantity)}</li>` : "",
  ].join("");

  const body = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Shop</a> &rsaquo; <a href="${esc(catUrl)}">${esc(catLabel || "All items")}</a>${brandLabel ? ` &rsaquo; ${esc(brandLabel)}` : ""}</nav>
    <article class="item">
      <div class="photos">${photoHtml}</div>
      <div>
        <h1>${esc(item.title)}</h1>
        ${item.highlight_note ? `<div class="highlight">${esc(item.highlight_note)}</div>` : ""}
        <p class="price">$${price} <small>CAD</small></p>
        <ul class="meta">${meta}</ul>
        ${item.description ? `<p class="desc">${esc(item.description)}</p>` : ""}
        ${item.condition_notes ? `<p class="notes">${esc(item.condition_notes)}</p>` : ""}
        <a class="cta" href="${esc(shopUrl)}">Buy it in our shop</a>
        <p class="more">Online only for now: shipping across Canada, local pickup in Brampton, ON by arrangement. <a href="${esc(catUrl)}">More ${esc(catLabel || "items")}</a></p>
      </div>
    </article>`;

  return page({ title: titleTag, description: metaDesc, canonical, image: photos[0], jsonLd, body });
}

export const onRequestHead = onRequestGet;
