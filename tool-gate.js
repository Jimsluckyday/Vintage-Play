// Owner-only gate for the internal tool pages (ad maker, daily pick, receipts, thank-you flyer).
// Same Supabase login as admin.html (email + password); only the owner's account exists and
// sign-ups are switched off. Without a login the page shows only a log-in box.
// Needs the supabase library and /config.js loaded before this file.
// Note: this stops visitors from using the tools. What actually protects the data is the database
// rules (a visitor's key can only read public item columns and cannot write anything).
(function () {
  var css = document.createElement("style");
  css.textContent =
    "html.vp-locked body > *:not(#vpGate){display:none!important}" +
    "#vpGate{font-family:'Nunito',system-ui,-apple-system,sans-serif;min-height:100vh;display:grid;place-items:center;padding:16px;background:#f2e8d5;color:#2e2118}" +
    "#vpGate form{background:#fffaf0;border:2px solid #2e2118;border-radius:10px;padding:1.25rem;width:100%;max-width:340px;display:grid;gap:.6rem}" +
    "#vpGate h1{font-size:1.2rem;margin:0}#vpGate p{margin:0;font-size:.9rem;color:#6b5a48}" +
    "#vpGate label{font-weight:700;font-size:.85rem}#vpGate input{padding:.6rem;border:1px solid #d8c7a8;border-radius:6px;font:inherit;width:100%}" +
    "#vpGate button{background:#2f7d78;color:#fff;border:2px solid #2e2118;border-radius:8px;padding:.65rem;font:inherit;font-weight:800;cursor:pointer}" +
    "#vpGate .err{color:#c2452f;font-weight:700}";
  document.head.appendChild(css);
  document.documentElement.classList.add("vp-locked");

  function unlock() {
    document.documentElement.classList.remove("vp-locked");
    var g = document.getElementById("vpGate");
    if (g) g.remove();
  }

  function showLogin() {
    if (document.getElementById("vpGate")) return;
    var box = document.createElement("div");
    box.id = "vpGate";
    box.innerHTML =
      '<form id="vpGateForm"><h1>Vintage Play tools</h1><p>Owner log-in required.</p>' +
      '<label for="vpGateEmail">Email</label><input id="vpGateEmail" type="email" autocomplete="username" required />' +
      '<label for="vpGatePass">Password</label><input id="vpGatePass" type="password" autocomplete="current-password" required />' +
      '<button type="submit">Log in</button><p class="err" id="vpGateErr" role="alert" hidden></p></form>';
    document.body.appendChild(box);
    document.getElementById("vpGateForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var err = document.getElementById("vpGateErr");
      err.hidden = true;
      try {
        var res = await supabaseClient.auth.signInWithPassword({
          email: document.getElementById("vpGateEmail").value.trim(),
          password: document.getElementById("vpGatePass").value,
        });
        if (res.error) throw res.error;
        location.reload();
      } catch (ex) {
        err.textContent = "That email or password didn't work.";
        err.hidden = false;
      }
    });
  }

  async function check() {
    try {
      var r = await supabaseClient.auth.getSession();
      if (r && r.data && r.data.session) return unlock();
    } catch (e) { /* fall through to the log-in box */ }
    showLogin();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check);
  else check();
})();
