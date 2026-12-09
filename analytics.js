// Visitor counter (Cloudflare Web Analytics: free, no cookies, no personal data).
// Loaded on the public pages only: shop (index.html), link page (go.html) and the /item/<id> pages.
// The owner's own devices are skipped so his checking and refreshing never count:
// opening admin.html on a device marks it (localStorage "vp_owner"), and from then on
// this file loads nothing on that device. Blank token = counter off.
(function () {
  var CF_ANALYTICS_TOKEN = "f0816820924a47da937d75743f97ea41";
  if (!CF_ANALYTICS_TOKEN) return;
  try {
    if (localStorage.getItem("vp_owner") === "1") return;
  } catch (e) { /* storage blocked: count the visit */ }
  var s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  // spa: also counts moving between categories in the shop (the page changes its address without reloading).
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: CF_ANALYTICS_TOKEN, spa: true }));
  document.head.appendChild(s);
})();
