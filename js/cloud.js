// Phase 5a – Encrypted cloud backup through your own sync server (server/worker.js, /api/backup).
// Everything is locked ON THIS DEVICE first: gzip → AES-GCM 256, key made from your backup password (PBKDF2-SHA256,
// 310,000 rounds, new salt each time). The server, Cloudflare and Google only ever see locked data.
// Settings live in localStorage "workout_cloud" = {pw, auto, last:{t,size,dev}, hash, err} – outside S and outside backups.
const CBK = "workout_cloud";
let CB = (() => { try { return JSON.parse(localStorage.getItem(CBK)) || {}; } catch { return {}; } })();
const cbSave = () => { try { localStorage.setItem(CBK, JSON.stringify(CB)); } catch {} };
let cbBusy = "", cbShow = false, cbAt = 0;
const cbOn = () => !!(GH.url && GH.key && CB.pw);
const cbDev = () => { const u = navigator.userAgent; return /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? "iPad" : /iPhone/.test(u) ? "iPhone" : "Browser"; };
const cbB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const cbUn64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const cbGz = typeof CompressionStream !== "undefined";
const cbPipe = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
async function cbKey(pw, salt, it) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: it, hash: "SHA-256" }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function cbLock(obj, pw) {
  const raw = new TextEncoder().encode(JSON.stringify(obj)), z = cbGz ? await cbPipe(raw, new CompressionStream("gzip")) : raw;
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), it = 310000;
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cbKey(pw, salt, it), z));
  return { v: 1, app: "workout", alg: "AES-GCM-256", kdf: "PBKDF2-SHA256", it, salt: cbB64(salt), iv: cbB64(iv), gz: cbGz ? 1 : 0, dev: cbDev(), data: cbB64(c) };
}
async function cbOpen(e, pw) {
  let z; try { z = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: cbUn64(e.iv) }, await cbKey(pw, cbUn64(e.salt), e.it), cbUn64(e.data))); }
  catch { throw new Error("Wrong backup password"); }
  return JSON.parse(new TextDecoder().decode(e.gz ? await cbPipe(z, new DecompressionStream("gzip")) : z));
}
async function cbFetch(path, method = "GET", body) {
  const r = await fetch(GH.url.replace(/\/+$/, "") + path, { method, body, cache: "no-store",
    headers: { "X-App-Key": GH.key || "", ...(body ? { "Content-Type": "application/json" } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Server error " + r.status);
  return j;
}
async function cbHash(o) { const { saved, ...rest } = o; return cbB64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(rest))))).slice(0, 24); }

// Make, check and send one locked copy. Skips (auto only) when nothing changed since the last copy.
async function cbBackup(manual) {
  const o = backupJSON(), h = await cbHash(o);
  if (!manual && h === CB.hash) return false;
  const e = await cbLock(o, CB.pw);
  const back = await cbOpen(e, CB.pw); // prove it unlocks before it leaves the device
  if (JSON.stringify(back.data) !== JSON.stringify(o.data)) throw new Error("Backup check failed – nothing was sent");
  const r = await cbFetch("/api/backup", "PUT", JSON.stringify(e));
  CB.last = { t: r.t, size: r.size, dev: cbDev() }; CB.hash = h; CB.err = null; cbSave();
  return true;
}
const cbRe = () => { if ($("settings").classList.contains("open")) renderSettings(); };
async function cbRun(what, fn) {
  if (cbBusy) return; cbBusy = what; cbRe();
  try { await fn(); } catch (e) { CB.err = { t: Date.now(), m: String(e.message || e).slice(0, 80) }; cbSave(); if (what !== "auto") toast(CB.err.m.length > 50 ? "Couldn't reach the server" : CB.err.m); }
  cbBusy = ""; cbRe();
}
// Automatic: on open, when leaving the app and every 15 min while open – only if data changed, at most every 15 min.
function cbAuto() {
  if (!cbOn() || CB.auto === false || cbBusy || navigator.onLine === false) return;
  if (Date.now() - Math.max(CB.last?.t || 0, cbAt) < (CB.sync !== false ? 1 : 15) * 6e4) return; // 5b: changes leave within a minute when sync is on
  cbAt = Date.now(); cbRun("auto", () => cbBackup(false));
}
document.addEventListener("visibilitychange", () => { if (document.hidden) cbAuto(); else setTimeout(cbAuto, 4000); });
setTimeout(cbAuto, 6000); setInterval(cbAuto, 15 * 6e4);

const cbAgo = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? "Just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }); };
const cbWhen = t => new Date(t).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const cbMB = n => n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";

function cbUI() {
  const L = CB.last, srv = GH.url && GH.key, b = w => cbBusy === w ? " …" : "", dis = c => c ? "" : ` disabled style="opacity:.4"`;
  return `<div class="lh">Cloud Backup</div>
  <div class="group">
    ${ghRow("Last backup", (L ? cbAgo(L.t) + " · " + L.dev : "None yet") + b("auto"), CB.err ? "Last try failed: " + esc(CB.err.m) : L ? cbMB(L.size) + ", locked" : "")}
    <label class="cell field"><span class="t1">Password</span><input id="cbPw" type="${cbShow ? "text" : "password"}" style="width:180px" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="new-password" placeholder="At least 8 characters" value="${esc(CB.pw || "")}"></label>
    <button class="cell action" id="cbEye"><span class="lbl">${cbShow ? "Hide" : "Show"} Password</span></button>
    <label class="cell"><span class="ct"><span class="t1">Automatic Backup</span><span class="t2">When your data changes, at most every ${CB.sync !== false ? "minute (sync is on)" : "15 min"}</span></span><input type="checkbox" class="sw" id="cbAuto" ${CB.auto !== false ? "checked" : ""}${cbOn() ? "" : " disabled"}></label>
    <button class="cell action" id="cbNow"${dis(cbOn())}><span class="lbl">Back Up Now${b("now")}</span></button>
    <button class="cell action" id="cbRestore"${dis(srv)}><span class="lbl">Restore From Cloud${b("list")}</span></button>
  </div>
  <p class="lf">${srv ? "" : "Set up the server under Google Health first. "}Your workouts, settings, photos and Google Health data are locked with this password on this device before they leave it — the server only keeps locked copies nobody else can open. Use the same password on your iPad. Write it down: without it, cloud copies can't be opened (data on this device is not affected). Keeps the newest 10 copies plus one per day for 60 days.</p>`;
}

document.addEventListener("change", e => {
  if (e.target.id === "cbPw") {
    const v = e.target.value;
    if (v && v.length < 8) { toast("Use at least 8 characters"); e.target.value = CB.pw || ""; return; }
    if (CB.pw && v !== CB.pw) toast("New password set – older copies still open with the old one");
    CB.pw = v || ""; CB.hash = null; cbSave(); cbRe(); if (v) setTimeout(cbAuto, 300);
  }
  if (e.target.id === "cbAuto") { CB.auto = e.target.checked; cbSave(); }
});
document.addEventListener("click", e => {
  const bt = e.target.closest("button"), id = bt?.id; if (!bt) return;
  if (id === "cbEye") { cbShow = !cbShow; cbRe(); }
  if (id === "cbNow") cbRun("now", async () => { await cbBackup(true); toast("Backed up ✓"); });
  if (id === "cbRestore") cbRun("list", async () => { cbPick((await cbFetch("/api/backups")).list || []); });
  if (bt.dataset.cbid) cbGet(bt.dataset.cbid, +bt.dataset.cbt, bt.dataset.cbdev);
  if (id === "cbGo" && CBR) { const o = CBR; CBR = null; hdPopClose(); closeSheets();
    if (applyBackup(o)) { CB.hash = null; cbSave(); toast("Cloud backup restored"); } }
  if (id === "cbCancel") { CBR = null; hdPopClose(); }
});

// Restore: pick a copy → unlock on this device → show what's inside → confirm.
let CBR = null;
function cbPop(inner) { hdPopClose(); const el = document.createElement("div"); el.className = "ghpop"; el.id = "ghpop";
  el.innerHTML = `<div class="gpc" role="dialog" aria-modal="true" style="max-height:80vh;overflow:auto">${inner}</div>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add("open")); }
function cbPick(list) {
  if (!list.length) return cbPop(`<b>No cloud backups yet</b><p>Tap Back Up Now to make the first one.</p><button class="btn2" id="cbCancel">Close</button>`);
  cbPop(`<b>Restore From Cloud</b><p>Pick a copy. It's unlocked on this device with your password.</p>
    ${list.slice(0, 30).map((x, i) => `<button class="${i ? "btn2" : "big"}" data-cbid="${esc(x.id)}" data-cbt="${x.t}" data-cbdev="${esc(x.dev || "")}">${cbWhen(x.t)} · ${esc(x.dev || "?")} · ${cbMB(x.size || 0)}</button>`).join("")}
    <button class="btn2" id="cbCancel">Cancel</button>`);
}
async function cbGet(id, t, dev) {
  cbPop(`<b>Unlocking…</b><p>${cbWhen(t)}</p>`);
  try {
    const e = await cbFetch("/api/backup?id=" + encodeURIComponent(id)), o = await cbOpen(e, CB.pw || "");
    if (!o || o.app !== "workout" || !o.data) throw new Error("That copy isn't a Workout backup");
    const ss = o.data.sessions || [], lastW = ss.length ? ss[ss.length - 1].d : null;
    CBR = o;
    cbPop(`<b>Restore this backup?</b><p>${cbWhen(t)} · ${esc(dev || "?")}</p>
      <p>${ss.length} workouts${lastW ? " (last " + ghD(lastW) + ")" : ""} · ${Object.keys(o.photos || {}).length} photos · ${Object.keys(o.health?.days || {}).length} days of Google Health data</p>
      <p>This replaces the data on this device. Your current data is kept as a safety copy first; Google Health days are merged, none are lost.</p>
      <button class="big" id="cbGo">Restore This Backup</button><button class="btn2" id="cbCancel">Cancel</button>`);
  } catch (err) {
    cbPop(`<b>Couldn't open this copy</b><p>${esc(err.message === "Wrong backup password" ? "The password in Settings doesn't match this copy. If you changed it, type the old one into Password, restore, then set the new one again." : err.message)}</p><button class="btn2" id="cbCancel">Close</button>`);
  }
}
