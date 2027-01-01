// Phase 9 · changes from MyFit Insights + "Connect Claude" link. Loads last.
// The artifact locks the changes with your backup password (same lock as Cloud Backup) and sends them through the
// MyFit connector to your server (KV "in:<time>"). Here they are fetched, unlocked on this device, kept in S.inbox,
// and removed from the server. Nothing changes until you tap Apply; a safety copy goes to split4v3_presync first
// (Settings → iPhone & iPad Sync → Undo Last Sync Change).
// Allowed changes only: ops.wts {"day|exercise": kg}, ops.nsx {"day|exercise": sets}, ops.drop {day: [exercise…]}.

let inBusy = false, inUrl = null, inLive = null, inNew = false;
async function inLiveGet(on) { try { inLive = await cbFetch("/api/live" + (on == null ? "" : "?on=" + (on ? 1 : 0)), on == null ? "GET" : "POST"); if (on != null) toast(on ? "Claude can read your Fitbit data" : "Turned off"); } catch (e) { if (on != null) toast("Could not change it: " + e.message); } if ($("settings").classList.contains("open")) renderSettings(); }
const inOK = () => !!(GH.url && GH.key && CB.pw);

async function inPull() {
  if (inBusy || !inOK() || !navigator.onLine) return; inBusy = true;
  try {
    const j = await cbFetch("/api/inbox"); let n = 0;
    for (const x of j.list || []) {
      let o; try { o = await cbOpen(x.locked, CB.pw); } catch (e) { continue; } // other password: leave it on the server
      S.inbox = S.inbox || [];
      for (const c of o.changes || []) if (c && c.id && !S.inbox.some(y => y.id === c.id && y.at === o.at)) { S.inbox.push({ ...c, at: o.at || x.t, st: "new" }); n++; }
      await cbFetch("/api/inbox/done?id=" + encodeURIComponent(x.id), "POST");
    }
    if (n) { save(); renderAll(); toast(`${n} change${n > 1 ? "s" : ""} from MyFit Insights`); }
  } catch (e) { /* offline or server busy: try again later */ }
  inBusy = false;
}

function inCanApply(c) { const o = c.ops || {}; return !!(o.wts || o.nsx || o.drop); }
function inApply(ids) {
  const L = S.inbox.filter(c => ids.includes(c.id) && c.st === "new" && inCanApply(c)); if (!L.length) return;
  try { localStorage.setItem(KEY + "_presync", JSON.stringify(S)); } catch (e) {}
  for (const c of L) {
    const o = c.ops;
    for (const [id, kg] of Object.entries(o.wts || {})) { const [k] = id.split("|"); if (dayByKey(k) && +kg > 0 && +kg < 500) S.wts[id] = +kg; }
    for (const [id, n] of Object.entries(o.nsx || {})) { const [k] = id.split("|"); if (dayByKey(k) && n >= 1 && n <= 8) (S.nsx = S.nsx || {})[id] = n | 0; }
    for (const [k, names] of Object.entries(o.drop || {})) { const d = dayByKey(k); if (!d) continue; const p = planFor(d); (names || []).forEach(n => { const i = p.indexOf(n); if (i >= 0 && !isEss(k, n)) p.splice(i, 1); }); }
    c.st = "done"; c.done = Date.now();
  }
  save(); renderAll(); toast(`Applied ${L.length} change${L.length > 1 ? "s" : ""}. Undo in Settings → Sync.`);
}
function inHTML() {
  const L = (S.inbox || []).filter(c => c.st === "new" || (c.st === "done" && Date.now() - c.done < 864e5)); if (!L.length) return "";
  const nw = L.filter(c => c.st === "new"), can = nw.filter(inCanApply), at = Math.max(...L.map(c => c.at || 0));
  if (S.inSkip && S.inSkip > at) return "";
  const row = c => `<div class="inr"><div class="ct"><b>${esc(c.t)}</b><span>${esc(c.c || "")}</span></div>${c.st === "done" ? `<span class="intag">✓ Applied</span>`
    : inCanApply(c) ? `<button class="inb" data-inapply="${esc(c.id)}">Apply</button>`
    : c.built ? `<button class="inb g" data-indone="${esc(c.id)}">Already in MyFit</button>` : `<button class="inb g" data-indone="${esc(c.id)}">Noted</button>`}</div>`;
  const later = nw.filter(c => !inCanApply(c) && !c.built);
  return `<div class="inbox"><div class="inban"><b>${nw.length ? `${nw.length} change${nw.length > 1 ? "s" : ""} from MyFit Insights` : "Changes from MyFit Insights"}</b><span>Sent ${fmtD(new Date(at).toISOString().slice(0, 10))} · nothing changes until you tap Apply</span></div>
    <div class="inl">${L.map(row).join("")}
    ${can.length > 1 ? `<div class="inall"><button class="inb" data-inapply="${can.map(c => esc(c.id)).join(",")}">Apply all</button><button class="inb g" data-inskip="1">Skip for now</button></div>` : ""}
    ${later.length ? `<p class="inf">"Noted" ones need new app features. Ask Claude to build them in the next update.</p>` : `<p class="inf">Applied changes can be undone in Settings → iPhone &amp; iPad Sync → Undo Last Sync Change.</p>`}</div></div>`;
}

// Settings → Cloud Backup: link for the MyFit connector in Claude
const _cbUI = cbUI;
cbUI = function () {
  const on = GH.url && GH.key;
  return _cbUI() + `<div class="lh">MyFit Insights (Claude)</div><div class="group">
    <button class="cell action" id="inLink"${on ? "" : ' disabled style="opacity:.4"'}><span class="lbl">${inUrl ? "Copy Connector Link Again" : "Get Connector Link"}</span></button>
    <label class="cell"><span class="ct"><span class="t1">Let Claude Read Fitbit</span><span class="t2">${inLive?.last ? "Last read " + cbAgo(inLive.last) : "Newest sleep, heart and steps when you ask"}</span></span><input type="checkbox" class="sw" id="inLive" ${inLive?.on ? "checked" : ""}${on && inLive ? "" : " disabled"}></label>
    <button class="cell danger" id="inNew"${on ? "" : ' disabled style="opacity:.4"'}>${inNew ? "Tap Again: the Old Link Stops Working" : "Make New Link"}</button>
    ${inUrl ? `<div class="cell"><span class="ct"><span class="t2" style="word-break:break-all;user-select:all">${esc(inUrl)}</span></span></div>` : ""}</div>
    <p class="lf">One-time setup: in Claude, open Settings → Connectors → Add custom connector, name it <b>MyFit</b> and paste this link. Then the Sync button in MyFit Insights reads your locked backup and can send changes here. Keep the link private: it is the key. While Let Claude Read Fitbit is on, anyone with the link can read your Fitbit data (not blood tests). If someone else sees it, tap Make New Link and add the new one in Claude.</p>`;
};

const _renderAllIn = renderAll;
renderAll = function () {
  _renderAllIn();
  const sc = $("scr-insights"); if (!sc) return;
  let el = $("inBox"); if (!el) { el = document.createElement("div"); el.id = "inBox"; sc.querySelector("header.top").after(el); }
  const h = S.tab === "insights" ? inHTML() : ""; if (el.innerHTML !== h) el.innerHTML = h; el.hidden = !h;
};

document.addEventListener("click", async e => {
  const t = e.target.closest("[data-inapply],[data-indone],[data-inskip],#inLink,#inNew"); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  if (t.id === "inNew") {
    if (!inNew) { inNew = true; renderSettings(); setTimeout(() => { inNew = false; if ($("settings").classList.contains("open")) renderSettings(); }, 5000); return; }
    inNew = false; try { inUrl = (await cbFetch("/api/mcp-setup?new=1", "POST")).url; toast("New link made. Add it in Claude"); } catch (err) { toast("Could not make a new link: " + err.message); } renderSettings(); return;
  }
  if (t.id === "inLink") {
    try { if (!inUrl) inUrl = (await cbFetch("/api/mcp-setup", "POST")).url; await navigator.clipboard?.writeText(inUrl).catch(() => {}); toast("Connector link copied"); }
    catch (err) { toast("Could not get the link: " + err.message); }
    renderAll(); return;
  }
  if (t.dataset.inapply) { inApply(t.dataset.inapply.split(",")); return; }
  if (t.dataset.indone) { const c = S.inbox.find(x => x.id === t.dataset.indone && x.st === "new"); if (c) { c.st = "done"; c.done = Date.now(); save(); renderAll(); } return; }
  if (t.dataset.inskip) { S.inSkip = Date.now(); save(); renderAll(); toast("Hidden until MyFit Insights sends new changes"); }
}, true);

// Check for changes on open, on return to the app, and every 15 min while open
setTimeout(inPull, 2500);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") inPull(); });
setInterval(inPull, 15 * 60e3);
renderAll();
document.addEventListener("change", e => { if (e.target.id === "inLive") inLiveGet(e.target.checked); });
const _openSetIn = openSettings; openSettings = function () { _openSetIn(); if (GH.url && GH.key) inLiveGet(); };
