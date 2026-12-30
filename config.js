// Bump this by 1 every time this file (or admin.html/index.html) is redeployed.
// Lets the page detect and warn if the browser is running a stale cached copy.
const LOCAL_VERSION = "211";

// Public site URL — used in the Kijiji/FB listing generator to point buyers back to the full catalog.
const SITE_URL = "https://www.vintageplay.ca";

// Shown in the "Contact" panel so someone who finds the site without coming
// from one of these listings (e.g. a shared link) can see where else this
// inventory is for sale. A blank url hides that platform's button until
// it's filled in — no need to remove entries you haven't gotten to yet.
const SELLER_PROFILES = [
  { label: "Kijiji", url: "" },
  { label: "Facebook", url: "https://www.facebook.com/james.herder.7" },
  { label: "Instagram", url: "https://www.instagram.com/vintageplay/" },
  { label: "Facebook Marketplace", url: "" },
  { label: "eBay", url: "" },
];

// Standing rule for Kijiji/FB Marketplace listing text: no payment details in the ad
// itself (arranged privately once a real buyer reaches out) — pickup location/shipping
// and the bundle-deal note instead.
const PICKUP_LOCATION_NOTE = "Based in Brampton, ON (online only for now) - local pickup, drop-off, or meetup can be arranged.";
const LISTING_SHIPPING_NOTE = "Shipping available for buyers outside our general area - cost quoted separately after the item is weighed and packed.";

// EmailJS lets the static site send a real email on order request with no backend.
// The public key is designed by EmailJS to be safely exposed in client-side code.
const EMAILJS_PUBLIC_KEY = "Wi-0Gg95ueHU1Puti";
const EMAILJS_SERVICE_ID = "service_s37rjpc";
const EMAILJS_TEMPLATE_ID = "template_xu2hlwo";
// Second EmailJS template, used only by receipt.html to email a receipt to a customer.
// Paste its Template ID here once it's created in the EmailJS dashboard (blank = the Email button says it isn't set up yet).
const RECEIPT_TEMPLATE_ID = "template_a9cqeyo";

// Where the cart's "Pay with PayPal" button sends buyers — paypal.me/<this>
const PAYPAL_ME_HANDLE = "vintageplay";

// Public contact address shown in the site's Contact panel. Forwards (Cloudflare
// Email Routing) to the seller's sales inbox, so personal email stays private.
const CONTACT_EMAIL = "info@vintageplay.ca";

// Where new order-request emails are sent. Forwards (Cloudflare Email Routing)
// to the dedicated sales inbox, so orders stand out and that inbox stays private.
const ORDER_NOTIFY_EMAIL = "orders@vintageplay.ca";

// Phone alert: tells the owner's phone (through /api/notify and the ntfy app) that something just came in. It carries no
// customer details and can never hold up or break an order: if it fails, the order email and the admin record are still there.
function pushAlert(kind, info) {
  try {
    fetch("/api/notify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.assign({ kind }, info || {})),
      keepalive: true,
    }).catch(() => {});
  } catch (e) { /* ignore */ }
}

// Additional manual payment options shown in the cart's "How to Pay" section.
const ETRANSFER_EMAIL = "Jamesherder@yahoo.ca";
const CRYPTO_OPTIONS = [
  { label: "BTC", address: "bc1qjxt4ew7f3cvh0gvaux0h0ajfeyj9zzh8w38rznjw4jz377rl3pqsrucea4" },
];
const SHIPPING_NOTE = "Local pickup in Brampton is free. Shipping within Canada is a flat rate by parcel size, shown in your cart, and free on orders of $100 or more (standard parcels).";

// Supabase project connection details.
// The anon key is safe to expose in client-side code — Row Level Security
// policies on the database (not this key) control what it's allowed to do.
const SUPABASE_URL = "https://smgzxdgmrxykfwpyzyea.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNtZ3p4ZGdtcnh5a2Z3cHl6eWVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0Mjk2OTEsImV4cCI6MjEwNTAwNTY5MX0.HSS42x8_K5lLpT_qFjtBtn-_AqL9btP_kvtIK53X-Zc";

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Fetches the live config.js from the server (bypassing cache) and checks
// whether its LOCAL_VERSION differs from the one this page loaded with.
async function isNewerVersionAvailable() {
  try {
    const res = await fetch(`/config.js?cb=${Date.now()}`, { cache: "no-store" });
    const text = await res.text();
    const match = text.match(/LOCAL_VERSION\s*=\s*"([^"]+)"/);
    return match ? match[1] !== LOCAL_VERSION : false;
  } catch (e) {
    return false;
  }
}

function startVersionWatch() {
  const banner = document.getElementById("versionBanner");
  const refreshBtn = document.getElementById("versionRefreshBtn");
  const label = document.getElementById("versionLabel");
  if (label) label.textContent = LOCAL_VERSION;
  if (!banner) return;

  // A plain reload can hand back a copy of config.js / style.css that the
  // browser (or Cloudflare's default 4-hour browser cache on the custom domain)
  // kept, so the banner would come straight back. Re-fetch them with
  // cache: "reload" first so the stored copies are replaced, then reload.
  refreshBtn?.addEventListener("click", async () => {
    refreshBtn.disabled = true;
    try {
      await Promise.all(
        ["/config.js", "/style.css", location.pathname].map((u) => fetch(u, { cache: "reload" }))
      );
    } catch (e) {
      // offline or blocked -- fall through to a normal reload
    }
    location.reload();
  });

  const check = async () => {
    if (await isNewerVersionAvailable()) banner.hidden = false;
  };
  check();
  setInterval(check, 60000);
}

// ---- Sales / promo codes (shared by the store and the admin page) ----
// A promotion row (see Inventory/promotions_setup.sql) covers a category, optionally
// one subcategory ("brand"), optionally one condition, minus any excluded subcategories.
function promoIsLive(promo, now = new Date()) {
  if (!promo || !promo.active) return false;
  if (promo.starts_at && new Date(promo.starts_at) > now) return false;
  if (promo.ends_at && new Date(promo.ends_at) < now) return false;
  return true;
}

function promoApplies(promo, item) {
  if (!promoIsLive(promo)) return false;
  if (promo.category && item.category !== promo.category) return false;
  if (promo.brand && item.brand !== promo.brand) return false;
  if (promo.condition_grade && item.condition_grade !== promo.condition_grade) return false;
  if ((promo.exclude_brands || []).includes(item.brand)) return false;
  return true;
}

// Rounds DOWN to a .99 ending so the shopper never pays more than the exact
// discount (14.99 at 20% off = 11.99), keeping the shop's .99 pricing rule.
function salePriceFor(price, percent) {
  const exact = Number(price) * (1 - Number(percent) / 100);
  const rounded = Math.floor(exact + 0.01) - 0.01;
  return Math.max(0.99, Math.round(rounded * 100) / 100);
}

// Populated by loadCategories() before the page renders.
let ALL_CATEGORIES = [];

async function loadCategories() {
  const { data, error } = await supabaseClient
    .from("categories")
    .select("*")
    .order("label", { ascending: true });
  if (!error) ALL_CATEGORIES = data;
  return ALL_CATEGORIES;
}

function categoryLabel(slug) {
  const match = ALL_CATEGORIES.find((c) => c.slug === slug);
  return match ? match.label : slug;
}

// Populated by loadBrands() before the page renders. A "brand" is a
// sub-grouping within a category (e.g. DC / Marvel / Image within Comics)
// used to show cover-image tiles instead of a flat list when there are many items.
let ALL_BRANDS = [];

async function loadBrands() {
  const { data, error } = await supabaseClient
    .from("brands")
    .select("*")
    .order("label", { ascending: true });
  if (!error) ALL_BRANDS = data;
  return ALL_BRANDS;
}

function brandsForCategory(categorySlug) {
  return ALL_BRANDS.filter((b) => b.category === categorySlug);
}

// Populated by loadItemTypes() before the page renders. An "item type" is a
// top-level split within a category (e.g. Consoles / Games / Accessories
// within Video Games) — used only by categories set to the "tree" browsing
// style; other categories simply have none.
let ALL_ITEM_TYPES = [];

async function loadItemTypes() {
  const { data, error } = await supabaseClient
    .from("item_types")
    .select("*")
    .order("label", { ascending: true });
  if (!error) ALL_ITEM_TYPES = data;
  return ALL_ITEM_TYPES;
}

function itemTypesForCategory(categorySlug) {
  return ALL_ITEM_TYPES.filter((t) => t.category === categorySlug);
}

// Populated by loadBrandGroups() before the page renders. A "brand group" is
// the controlled list of manufacturer names (e.g. "Sega", "Nintendo") a
// subcategory can optionally belong to — a fixed list instead of free text so
// "Sega" vs "sega" typos can't split one manufacturer into two tree branches.
let ALL_BRAND_GROUPS = [];

async function loadBrandGroups() {
  const { data, error } = await supabaseClient
    .from("brand_groups")
    .select("*")
    .order("label", { ascending: true });
  if (!error) ALL_BRAND_GROUPS = data;
  return ALL_BRAND_GROUPS;
}

function brandGroupsForCategory(categorySlug) {
  return ALL_BRAND_GROUPS.filter((g) => g.category === categorySlug);
}

function slugify(label) {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
