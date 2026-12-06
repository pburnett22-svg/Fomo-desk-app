// Desk app (STEP 10). Plain JS. The phone watches. Every FOMO link comes from the API (links.py), never built here.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const usd = (n) => n == null ? "—" : (n < 0 ? "-$" : "$") + Math.abs(n).toFixed(2);
const tm = (ts) => new Date(ts * 1000).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
const COLORS = {scanner: "#64d2ff", analyst: "#ffd60a", brain: "#bf5af2", executor: "#00d35a", risk: "#ff6b9a"};
const NAMES = {scanner: "Scanner", analyst: "Analyst", brain: "Brain", executor: "Executor", risk: "Risk"};

// Two ways in. Local/own host: {URL}#t={APP_TOKEN} (token in localStorage, /api calls). GitHub Pages (STEP 4 option B):
// {URL}#d={DATA_PATH} (kept in localStorage, polls an encrypted snapshot, read-only; settings and pause go through Telegram).
(function () {
  const t = location.hash.match(/[#&]t=([^&]+)/), d = location.hash.match(/[#&]d=([^&]+)/);
  if (t) localStorage.setItem("desk_t", decodeURIComponent(t[1]));
  if (d) localStorage.setItem("desk_d", decodeURIComponent(d[1]));
  if (t || d) history.replaceState(null, "", location.pathname);
})();
const TOKEN = () => localStorage.getItem("desk_t") || "";
const DATA = () => localStorage.getItem("desk_d") || "";
const DATAMODE = !!DATA() && (!TOKEN() || location.hostname.endsWith("github.io"));
const STALE_S = 900;
let B = null, bundleAt = 0;
async function sha256(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }
const hex = (u8) => [...u8].map(x => x.toString(16).padStart(2, "0")).join("");
const b64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function dataUrl(id) {
  const m = location.hostname.match(/^(.+)\.github\.io$/), repo = location.pathname.split("/")[1];
  const base = m && repo ? `https://raw.githubusercontent.com/${m[1]}/${repo}/data/` : "";
  return `${base}d/${id}/bundle.json?c=${Math.floor(Date.now() / 60000)}`;
}
async function loadBundle() {
  const dp = DATA(), id = hex(await sha256("id:" + dp)).slice(0, 40);
  const r = await fetch(dataUrl(id), {cache: "no-store"});
  if (!r.ok) throw new Error("snapshot " + r.status);
  const j = JSON.parse(await r.text());
  const key = await crypto.subtle.importKey("raw", await sha256("key:" + dp), "AES-GCM", false, ["decrypt"]);
  const pt = await crypto.subtle.decrypt({name: "AES-GCM", iv: b64(j.iv)}, key, b64(j.ct));
  B = JSON.parse(new TextDecoder().decode(pt)); bundleAt = Date.now();
}
const fomoLink = (url, label) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label || "Open on FOMO")}</a>` : "";

let lastGood = 0, failN = 0, retryAt = 0, state = null, range = "LIVE";
async function api(path, opts = {}) {
  if (DATAMODE) {
    if (opts.method && opts.method !== "GET") throw new Error("Read-only here · use Telegram");
    if (path === "/api/state" || !B) await loadBundle();
    if (Date.now() / 1000 - B.generated > STALE_S) throw new Error("stale");
    if (!(path in B.responses)) throw new Error("not in the latest snapshot");
    return B.responses[path];
  }
  const r = await fetch(path, {...opts, headers: {...(opts.headers || {}), Authorization: "Bearer " + TOKEN(), "Content-Type": "application/json"}});
  if (r.status === 401) throw new Error("401");
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail || j)); e.status = r.status; throw e; }
  return j;
}
function showError(e) {
  failN++; const n = Math.min(30, 5 * failN); retryAt = Date.now() + n * 1000;
  const msg = e.message === "401" ? "Not signed in · open the link with #t= once" :
    `Desk offline · retrying in ${n}s · last update ${lastGood ? tm(lastGood / 1000) : "—"}`;
  $("err").textContent = msg; $("err").classList.remove("hidden");
}
function ok() { failN = 0; lastGood = Date.now(); $("err").classList.add("hidden"); }

// ---- balance odometer: changed digits roll 600ms ease-out, 30ms stagger ----
function setBalance(v) {
  const el = $("balance"); el.classList.remove("skel");
  const s = usd(v), old = el.dataset.v || "";
  if (old.length !== s.length) {
    el.innerHTML = [...s].map(ch => /\d/.test(ch) ? `<span class="digit"><span style="transform:translateY(-${+ch * 10}%)">${[...Array(10).keys()].map(d => `<div>${d}</div>`).join("")}</span></span>` : `<span>${esc(ch)}</span>`).join("");
  } else {
    let k = 0;
    [...s].forEach((ch, i) => {
      const node = el.children[i];
      if (/\d/.test(ch) && node && node.firstChild && ch !== old[i]) {
        node.firstChild.style.transitionDelay = (30 * k++) + "ms";
        node.firstChild.style.transform = `translateY(-${+ch * 10}%)`;
      }
    });
  }
  el.dataset.v = s;
}

// ---- Home ----
async function loadHome() {
  const s = await api("/api/state"); state = s; ok();
  setBalance(s.balance);
  $("paper").classList.toggle("hidden", s.mode !== "PAPER");
  $("today").textContent = (s.today_pct >= 0 ? "+" : "") + s.today_pct.toFixed(2) + "%";
  $("today").className = "num " + (s.today_pct >= 0 ? "pos" : "neg");
  $("mult").textContent = s.multiplier.toFixed(2) + "×";
  const lane = s.lane ? `<span style="color:${COLORS[s.lane]}">${NAMES[s.lane] || "Pat"} · ${esc(s.lane_state)}</span>` : "Idle";
  $("lane").innerHTML = lane;
  const o = s.last_order;
  $("lastorder").innerHTML = o ? `${o.side === "buy" ? "Bought" : "Sold"} ${esc(o.symbol)} · ${usd(o.fill_usd ?? o.usd)} · ${esc(o.status)}` +
    ["screen_ok", "api_ok", "chain_ok"].map(k => `<span class="chk" title="${k}: ${esc(o[k])}">${o[k] === "1" || o[k] === "True" ? "✓" : "○"}</span>`).join("") +
    ` <span class="secondary small">(${esc(o.api_ok)})</span>` : "No orders yet";
  $("running").textContent = `${s.bots.filter(b => b.alive && !b.paused).length} running`;
  $("carousel").innerHTML = s.bots.map(botCard).join("");
  $("belldot").classList.toggle("hidden", !s.positions.length);
  updateScreen(s.screen);
}
function botCard(b) {
  const c = COLORS[b.name];
  let body = "";
  if (b.name === "scanner") body = (b.feed || []).map(d => d.verdict === "kill" ? `<div class="small killed">${esc(d.symbol || d.mint.slice(0, 6))} · ${esc(d.reason)}</div>` :
    `<div class="small">${esc(d.symbol || d.mint.slice(0, 6))} ${d.verdict === "pass" ? "→ Analyst" : esc(d.reason)}</div>`).join("");
  if (b.name === "analyst") body = `<div class="strips">${[0,1,2,3,4,5,6,7].map(i => { const L = (b.layers || [])[i]; return `<div class="strip ${L ? (L.pass === 1 ? "ok" : L.pass === 0 ? "no" : "") : ""}"></div>`; }).join("")}</div>
    <div class="small">score ${b.last_score ?? "—"} / 100 · <span class="secondary">${esc(b.social)}</span></div>`;
  if (b.name === "brain") body = `<div class="small">${esc(b.line || "Nothing sized yet")}</div><div class="small secondary">${esc(b.rule)}</div>`;
  if (b.name === "executor") body = `<div class="small">${esc(b.bar)}</div>`;
  if (b.name === "risk") body = `<div class="pills">${b.pills.map((p, i) => `<span class="tp ${i ? "green" : "red"}">${esc(p)}</span>`).join("")}</div>`;
  return `<div class="bc"><div class="name" style="color:${c}"><span class="sdot ${b.alive && !b.paused ? "" : "off"}"></span>${NAMES[b.name]}</div>
    <div class="big">${esc(b.title)}</div>${body}</div>`;
}

// LIVE SCREEN: plan B refresh every 15s, double buffered (load into the hidden img, then swap).
let shotFront = "shotA", lastShot = 0;
function updateScreen(sc) {
  const age = sc.ts ? Date.now() / 1000 - sc.ts : null;
  $("livedot").className = "ldot " + (age != null && age < 5 ? "red" : "grey");
  $("livelabel").textContent = age != null && age < 5 ? "Live · Bot's computer" : (sc.ts ? `Last frame ${tm(sc.ts)}` : "Last frame —");
  if (!sc.exists || DATAMODE) { $("noframe").classList.remove("hidden"); return; }
  if (Date.now() - lastShot < 15000) return;
  lastShot = Date.now();
  const back = shotFront === "shotA" ? "shotB" : "shotA", img = $(back);
  img.onload = () => { img.classList.remove("hidden"); $(shotFront).classList.add("hidden"); shotFront = back; $("noframe").classList.add("hidden"); };
  img.src = "/api/screen.jpg?t=" + encodeURIComponent(TOKEN()) + "&_=" + Date.now();
}
$("screencard").onclick = () => {
  const img = $(shotFront); if (!img.src) return;
  const d = document.createElement("div"); d.className = "full"; d.innerHTML = `<img src="${img.src}">`;
  d.onclick = () => d.remove(); document.body.appendChild(d);
};

async function loadChart() {
  try { const c = await api("/api/chart?range=" + range); drawLine($("chart"), c.points, c.marks, c.start); } catch (e) {}
}
$("ranges").onclick = (e) => {
  if (e.target.tagName !== "BUTTON") return;
  [...$("ranges").children].forEach(b => b.classList.toggle("on", b === e.target)); range = e.target.textContent; loadChart();
};

// ---- Activity ----
function actRow(a) {
  const v = a.value || "", cls = v.startsWith("+") ? "pos" : v.startsWith("-") ? "neg" : "secondary";
  return `<div class="ar" data-mint="${esc(a.mint)}" data-kind="${esc(a.kind)}"><div class="t"><div class="t1">${esc(a.title)}</div>
    <div class="t2">${esc(a.subtitle)} · ${tm(a.ts)}</div></div><div class="v"><div class="${cls}">${esc(v)}</div>${a.link ? `<div class="small">${fomoLink(a.link)}</div>` : ""}</div></div>`;
}
function bindRows(root) {
  root.querySelectorAll(".ar[data-mint]").forEach(r => r.onclick = (e) => {
    if (e.target.tagName === "A" || !r.dataset.mint) return;
    (r.dataset.kind === "rejected" ? openAudit(r.dataset.mint) : openCoin(r.dataset.mint)).catch(err => alert(err.message));
  });
}
let actBefore = null;
async function loadActivity(more) {
  const rows = await api("/api/activity" + (more && actBefore ? "?before=" + actBefore : ""));
  if (!more) {
    $("act5").innerHTML = rows.slice(0, 5).map(actRow).join("") || `<div class="empty">Waiting for the first trade</div>`;
    $("actlist").innerHTML = rows.map(actRow).join("") || `<div class="empty">Nothing yet tonight</div>`;
  } else $("actlist").insertAdjacentHTML("beforeend", rows.map(actRow).join(""));
  if (rows.length) actBefore = rows[rows.length - 1].ts;
  $("more").classList.toggle("hidden", rows.length < 30);
  bindRows($("act5")); bindRows($("actlist"));
}
$("more").onclick = () => loadActivity(true);

// ---- Bots tab ----
async function loadBots() {
  if (!state) return;
  const out = [];
  for (const b of state.bots) {
    const dec = await api(`/api/bots/${b.name}/decisions`);
    const locked = b.name === "risk" && state.positions.length > 0;
    out.push(`<div class="bot-card"><div class="row-between"><div class="name" style="color:${COLORS[b.name]};font-weight:700;display:flex;gap:8px;align-items:center">
      <span class="sdot ${b.alive && !b.paused ? "" : "off"}"></span>${NAMES[b.name]} · ${esc(b.title)}</div>
      <button class="switch ${b.paused ? "" : "on"} ${locked ? "locked" : ""}" data-bot="${b.name}" data-paused="${b.paused ? 1 : 0}" ${locked ? "disabled" : ""} aria-label="pause"></button></div>
      ${dec.map(d => `<div class="dec"><span>${d.link ? fomoLink(d.link, d.symbol || d.mint.slice(0, 6)) : ""} ${esc(d.verdict)}</span><span class="secondary">${esc(d.reason)} · ${tm(d.ts)}</span></div>`).join("") || `<div class="empty">Nothing yet tonight</div>`}
      <button class="link" data-go="account">Settings</button></div>`);
  }
  $("botlist").innerHTML = out.join("");
  $("botlist").querySelectorAll(".switch").forEach(sw => sw.onclick = async () => {
    try { await api(`/api/bots/${sw.dataset.bot}/${sw.dataset.paused === "1" ? "resume" : "pause"}`, {method: "POST"}); await loadHome(); loadBots(); }
    catch (e) { alert(e.message); }
  });
  bindGo($("botlist"));
}

// ---- Audit screen: 8 discs, a cyan beam reads each layer ----
async function openAudit(mint) {
  const a = await api("/api/audit/" + mint);
  const sh = $("sheet"); sh.classList.remove("hidden");
  sh.innerHTML = `<button class="back" id="back">‹ Back</button><h1>${esc(a.symbol)}</h1>${fomoLink(a.link)}
    <div class="discs">${a.layers.map((L, i) => `<div class="disc grey" id="disc${i}">${L.n}</div>`).join("")}</div>
    <div class="list">${a.layers.map((L, i) => `<div class="ar" id="lrow${i}" style="opacity:.3"><div class="t"><div class="t1">${L.n} ${esc(L.name)}</div><div class="t2">${esc(L.source || "")}</div></div><div class="v ${L.pass === 1 ? "pos" : L.pass === 0 ? "neg" : "secondary"}">${esc(L.value)}</div></div>`).join("")}
    <div class="ar"><div class="t"><div class="t1">${esc(a.social)}</div><div class="t2">score ${a.score ? a.score.score : "—"} · ${a.score ? esc(a.score.reason || "passed") : ""}</div></div></div></div>`;
  $("back").onclick = () => sh.classList.add("hidden");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  a.layers.forEach((L, i) => setTimeout(() => {
    const d = $("disc" + i); if (!d) return;
    d.classList.add("beam"); setTimeout(() => d.classList.remove("beam"), 250);
    d.className = "disc " + (L.pass === 1 ? "ok" : L.pass === 0 ? "no" : "grey"); d.textContent = L.pass === 1 ? "✓" : L.pass === 0 ? "✕" : L.n;
    $("lrow" + i).style.opacity = 1;
  }, reduce ? 0 : 300 * i));
}

// ---- Coin screen ----
async function openCoin(mint) {
  const c = await api("/api/coin/" + mint);
  const p = c.position, ageH = c.migrated_at ? ((Date.now() / 1000 - c.migrated_at) / 3600) : null;
  const since = p && c.price ? (c.price / p.entry_price - 1) * 100 : null;
  const sh = $("sheet"); sh.classList.remove("hidden");
  sh.innerHTML = `<button class="back" id="back">‹ Back</button>
    <div class="row-between"><h1>${esc(c.name || c.symbol || mint.slice(0, 6))}</h1>${c.mode === "PAPER" ? `<span class="pill orange">PAPER</span>` : ""}</div>
    <div class="secondary">${esc(c.symbol)} · Solana · ${ageH == null ? "—" : ageH < 1 ? Math.round(ageH * 60) + "m old" : ageH.toFixed(0) + "h old"} <span class="chip">${esc(c.shield)}</span></div>
    <div class="bigprice num">${c.price != null ? "$" + Number(c.price).toPrecision(4) : "—"}</div>
    <div class="${since >= 0 ? "pos" : "neg"}">${since == null ? "" : (since >= 0 ? "▲ " : "▼ ") + Math.abs(since).toFixed(1) + "% since entry"}</div>
    <div style="height:200px;margin:12px -16px"><canvas id="candles"></canvas></div>
    <div class="stats"><div class="stat"><div class="k">Market cap</div><div>n/a</div></div>
      <div class="stat"><div class="k">Liquidity</div><div>${c.scan && c.scan.liquidity_usd ? usd(c.scan.liquidity_usd) : "—"}</div></div>
      <div class="stat"><div class="k">Holders</div><div>${c.holders ?? "—"}</div></div></div>
    <div class="ar"><div class="t"><div class="t1">Your position</div><div class="t2">${p && !p.closed_at ? usd(p.size_usd) + " in · Executor" : "None"}</div></div></div>
    <div class="two"><a class="btn ghost" href="${esc(c.link)}" target="_blank" rel="noopener">Open on FOMO</a>
      ${p && !p.closed_at ? `<button class="btn red" id="sellnow">Sell now</button>` : ""}</div><div id="sellsheet"></div>`;
  $("back").onclick = () => sh.classList.add("hidden");
  drawCandles($("candles"), c.candles, p && !p.closed_at ? p.stop_price : null);
  const sn = $("sellnow");
  if (sn) sn.onclick = () => {
    $("sellsheet").innerHTML = `<div class="card">${[25, 50, 100].map(x => `<button class="rowlink" data-pct="${x}">${x}%</button>`).join("")}</div>`;
    $("sellsheet").querySelectorAll("[data-pct]").forEach(b => b.onclick = () => {
      $("sellsheet").innerHTML = `<button class="btn red" id="confirm">Confirm sell ${b.dataset.pct}%</button>`;
      $("confirm").onclick = async () => {
        try { await api("/api/sell/" + mint, {method: "POST", body: JSON.stringify({pct: +b.dataset.pct, confirm: true})}); $("sellsheet").textContent = "Queued · Executor sells it"; }
        catch (e) { $("sellsheet").textContent = e.message; }
      };
    });
  };
}

// ---- Account ----
async function loadAccount() {
  const a = await api("/api/account");
  $("cash").textContent = usd(a.cash);
  if (DATAMODE) $("pushstate").parentElement.insertAdjacentHTML("afterend", `<div class="secondary small">Read-only app · change settings, pause and sell through Telegram.</div>`);
  if (a.profile_url) $("profile").href = a.profile_url; else $("profile").classList.add("hidden");
  $("invite").onclick = async () => {
    try { if (navigator.share) { await navigator.share({url: a.signup_url}); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(a.signup_url); } catch (e) {}
    $("copied").classList.remove("hidden"); setTimeout(() => $("copied").classList.add("hidden"), 2000);
  };
  $("pushstate").textContent = a.push.connected ? "connected" : "not connected";
  $("m-paper").classList.toggle("on", a.mode === "PAPER"); $("m-live").classList.toggle("on", a.mode === "LIVE");
  const set = await api("/api/settings");
  const order = ["scanner", "analyst", "social", "brain", "executor", "risk", "desk"];
  $("settings").innerHTML = order.filter(g => set[g]).map(g => `<h2 class="h">${g[0].toUpperCase() + g.slice(1)}</h2><div class="card">${set[g].map(x => {
    if (x.min == null) return `<div class="set"><div class="row-between"><span>${esc(x.name)}</span>${x.key === "desk.mode" || x.key === "desk.fomo_solana_address" ? `<span class="secondary small">${esc(x.value)}</span>` :
      typeof x.value === "boolean" ? `<button class="switch ${x.value ? "on" : ""}" data-key="${x.key}" data-bool="1"></button>` :
      `<input data-key="${x.key}" value="${esc(x.value)}" style="width:160px">`}</div><div class="msg"></div></div>`;
    const step = (x.max - x.min) > 50 ? 1 : 0.05;
    return `<div class="set"><div class="row-between"><span>${esc(x.name)}</span><input class="num" data-key="${x.key}" inputmode="decimal" value="${x.value}"></div>
      <input type="range" data-slider="${x.key}" min="${x.min}" max="${x.max}" step="${step}" value="${x.value}"><div class="msg"></div></div>`;
  }).join("")}</div>`).join("");
  const save = async (key, value, el) => {
    const msg = el.closest(".set").querySelector(".msg");
    try { const r = await api("/api/settings", {method: "POST", body: JSON.stringify({key, value})}); msg.style.color = "var(--sec)"; msg.textContent = `${r.old} → ${r.new}`; }
    catch (e) { msg.style.color = "var(--red)"; msg.textContent = e.message; }
  };
  $("settings").querySelectorAll("input[data-key]").forEach(i => i.onchange = () => save(i.dataset.key, i.value, i));
  $("settings").querySelectorAll("input[data-slider]").forEach(r => {
    r.oninput = () => { r.closest(".set").querySelector("input[data-key]").value = r.value; };
    r.onchange = () => save(r.dataset.slider, r.value, r);
  });
  $("settings").querySelectorAll("button[data-bool]").forEach(b => b.onclick = () => { b.classList.toggle("on"); save(b.dataset.key, b.classList.contains("on"), b); });
}
$("m-live").onclick = () => $("livebox").classList.remove("hidden");
$("m-paper").onclick = () => $("livebox").classList.add("hidden");
$("livego").onclick = async () => {
  try { await api("/api/mode", {method: "POST", body: JSON.stringify({mode: "LIVE", confirm: $("livein").value.trim()})}); }
  catch (e) { $("livemsg").textContent = "Not yet: " + e.message; }
};
$("testpush").onclick = async () => { try { const r = await api("/api/push", {method: "POST", body: JSON.stringify({test: true})}); $("testpush").textContent = "Sent · " + r.channel; } catch (e) { showError(e); } };

// ---- search ----
$("search").onkeydown = async (e) => {
  if (e.key !== "Enter") return;
  const q = $("search").value.trim(); if (!q) return;
  try { await openCoin(q); } catch (err) { $("search").value = ""; $("search").placeholder = "Not found · try the mint"; }
};

// ---- navigation ----
function go(tab) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.id === tab));
  document.querySelectorAll(".tabbar button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  $("sheet").classList.add("hidden");
  if (tab === "bots") loadBots().catch(showError);
  if (tab === "account") loadAccount().catch(showError);
  if (tab === "activity") loadActivity().catch(showError);
}
function bindGo(root) { root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go)); }
document.querySelectorAll(".tabbar button").forEach(b => b.onclick = () => go(b.dataset.tab));
bindGo(document);

// ---- loop: keep the last good numbers, never a blank screen, never a made-up number ----
async function tick() {
  if (Date.now() < retryAt) return;
  try { await loadHome(); await loadActivity(); await loadChart(); } catch (e) { showError(e); }
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
tick(); setInterval(tick, DATAMODE ? 30000 : 5000);
setInterval(() => { if (failN && Date.now() < retryAt) $("err").textContent = $("err").textContent.replace(/in \d+s/, `in ${Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))}s`); }, 1000);
window.addEventListener("resize", loadChart);
