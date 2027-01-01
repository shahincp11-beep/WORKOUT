// Phase 5b – iPhone ⇄ iPad two-way sync. Rides on the Phase 5a locked cloud copies (no server change):
// pull the other device's newest copy → unlock here → merge (nothing is dropped) → push the merged copy.
// Merge: workouts, checkups, body logs, cardio log are joined (deletes travel as "gone" marks, edits by their u time);
// per-day logs and videos are joined key by key; every other setting takes the side that changed it last (S._k stamps).
// Kept per device: open tab, filters, a running workout. Safety copy before each merge: split4v3_presync.
const SY_LOCAL = ["edit", "view", "tab", "hseg", "aseg", "filter", "started", "gyT", "gyLast", "gyRd", "_k"];
const SY_LIVE = ["sets", "checks", "reps", "nsx", "wts", "rpc"];
const SY_JOIN = ["act", "meals", "protein", "vids", "shx"];
const syRnd = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// ids: workouts saved before this update get the same id on both devices; new ones a random id
function syIds(s) {
  const L = s.sessions || [];
  if (!s.syV) { const n = {}; L.forEach(x => { if (!x.id) { const b = x.d + "|" + x.k; n[b] = (n[b] || 0) + 1; x.id = x.t0 ? "t" + x.t0 : "o" + b + "|" + n[b]; } }); s.syV = 1; }
  L.forEach(x => { if (!x.id) x.id = syRnd(); });
}
function syGone(id) { if (id) (S.gone || (S.gone = {}))[id] = Date.now(); }
// remember when each setting last changed on this device
let syPrev = null;
function syStamp() {
  syIds(S); const now = Date.now(), cur = {}; S._k = S._k || {};
  for (const k in S) if (!SY_LOCAL.includes(k)) cur[k] = JSON.stringify(S[k]);
  if (syPrev) for (const k in cur) if (cur[k] !== syPrev[k]) S._k[k] = now;
  syPrev = cur;
}
syStamp();
const syBaseSave = save;
save = function () { try { syStamp(); } catch (e) {} syBaseSave(); };

const syById = (a, b, keep) => { const m = new Map(); [...(a || []), ...(b || [])].forEach(x => { const o = m.get(x.id); if (!o || keep(x, o)) m.set(x.id, x); }); return [...m.values()]; };
function syMerge(L, R) {
  syIds(L); syIds(R);
  const lk = L._k || {}, rk = R._k || {}, tie = (R.sessions || []).length > (L.sessions || []).length;
  const rNew = k => (rk[k] || 0) > (lk[k] || 0) || ((rk[k] || 0) === (lk[k] || 0) && tie && !lk[k]);
  const O = {}, K = {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    if (SY_LOCAL.includes(k)) { if (k in L) O[k] = L[k]; continue; }
    if (L.started && SY_LIVE.includes(k)) { if (k in L) O[k] = L[k]; continue; }
    const src = (k in R) && (!(k in L) || rNew(k)) ? R : L; O[k] = src[k];
    K[k] = Math.max(lk[k] || 0, rk[k] || 0);
  }
  const gone = { ...(R.gone || {}), ...(L.gone || {}) }; O.gone = gone;
  // workouts: join by id, the later edit wins, deleted ones stay deleted
  const ss = syById(R.sessions, L.sessions, (x, o) => (x.u || 0) >= (o.u || 0)).filter(x => !gone[x.id]).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0).slice(-500);
  const lid = new Set((L.sessions || []).map(x => x.id)), mid = new Set(ss.map(x => x.id));
  O.sessions = ss; O.count = Math.max(0, (L.count || 0) + ss.filter(x => !lid.has(x.id)).length - [...lid].filter(i => !mid.has(i)).length);
  for (const k of ["checkups", "body"]) { const [a, b] = rNew(k) ? [L[k], R[k]] : [R[k], L[k]]; O[k] = syById(a, b, () => true).filter(x => !gone[x.id]); }
  { const m = new Map(); [...(R.log || []), ...(L.log || [])].forEach(x => m.set(x.d + "|" + x.m, x)); O.log = [...m.values()].sort((a, b) => a.d < b.d ? -1 : 1); }
  for (const k of SY_JOIN) if (L[k] || R[k]) O[k] = rNew(k) ? { ...(L[k] || {}), ...(R[k] || {}) } : { ...(R[k] || {}), ...(L[k] || {}) };
  if (L.food || R.food) { O.food = { ...(L.food || {}) }; for (const [i, m] of Object.entries(R.food || {})) if (!O.food[i] || (m.u || 0) > (O.food[i].u || 0)) O.food[i] = m; } // meals: newest version wins
  if (L.rev || R.rev) { O.rev = { ...(L.rev || {}) }; for (const [b, v] of Object.entries(R.rev || {})) if ((v.u || 0) > (O.rev[b]?.u || 0)) O.rev[b] = v; }
  if (L.custom || R.custom) { O.custom = {}; for (const d of new Set([...Object.keys(L.custom || {}), ...Object.keys(R.custom || {})])) { const m = new Map(); [...(R.custom?.[d] || []), ...(L.custom?.[d] || [])].forEach(e => m.set(e[0], e)); O.custom[d] = [...m.values()]; } }
  O._k = { ...lk, ...K }; return O;
}
function syHD(h) {
  if (!h?.days) return;
  for (const [d, v] of Object.entries(h.days)) HD.days[d] = { ...v, ...(HD.days[d] || {}) };
  ["sleep", "ex", "weight"].forEach(k => { const m = new Map([...(h[k] || []), ...(HD[k] || [])].map(x => [Array.isArray(x) ? x[0] : x.start, x])); HD[k] = [...m.values()]; });
  HD.sleep.sort((a, b) => b.start.localeCompare(a.start)); HD.ex.sort((a, b) => b.start.localeCompare(a.start)); HD.weight.sort((a, b) => b[0].localeCompare(a[0]));
  if ((h.at || 0) > (HD.at || 0)) HD.at = h.at; hdSave();
}
const syJ = s => { const o = {}; Object.keys(s).sort().forEach(k => { if (!SY_LOCAL.includes(k)) o[k] = s[k]; }); return JSON.stringify(o); };

async function sySync() {
  const list = (await cbFetch("/api/backups")).list || [], me = cbDev();
  const it = list.find(b => b.dev && b.dev !== me && b.t > (CB.syT || 0));
  if (it) {
    let o; try { o = await cbOpen(await cbFetch("/api/backup?id=" + encodeURIComponent(it.id)), CB.pw); }
    catch (e) { throw new Error(e.message === "Wrong backup password" ? `Your ${it.dev} uses a different backup password` : e.message); }
    if (o?.app === "workout" && o.data) {
      const { edit, view, ...L } = S, before = syJ(L);
      const M = syMerge(JSON.parse(JSON.stringify(L)), JSON.parse(JSON.stringify(o.data)));
      if (syJ(M) !== before) {
        try { localStorage.setItem(KEY + "_presync", JSON.stringify(L)); } catch (e) {}
        S = M; norm(); syPrev = null; syStamp(); syBaseSave(); applyLook(); applyAccent(); renderAll();
        CB.syN = { t: Date.now(), dev: it.dev }; toast("Synced with your " + it.dev);
      }
      syHD(o.health);
      if (o.photos) { const rp = (o.data._k?.phx || 0) > (L._k?.phx || 0); Promise.all(Object.entries(o.photos).filter(([k, v]) => PH[k] && /^data:image\//.test(v) && (rp ? PHD[k] !== v : !PHD[k])).map(([k, v]) => phSave(k, v))).then(n => n.length && renderAll()).catch(() => {}); }
    }
    CB.syT = it.t; CB.syDev = it.dev;
  }
  CB.syAt = Date.now(); CB.err = null; cbSave();
  await cbBackup(false); // send this device's (merged) data if it changed
}
const syOn = () => cbOn() && CB.sync !== false;
function syAuto() { if (!syOn() || cbBusy || document.hidden || navigator.onLine === false) return; if (Date.now() - (CB.syAt || 0) < 60000) return; cbRun("sync", sySync); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(syAuto, 2500); });
setTimeout(syAuto, 3000); setInterval(syAuto, 15 * 6e4);

function syUI() {
  const b = cbBusy === "sync" ? " …" : "", dis = syOn() ? "" : ` disabled style="opacity:.4"`, pre = !!localStorage.getItem(KEY + "_presync");
  return `<div class="lh">iPhone &amp; iPad Sync</div><div class="group">
    <label class="cell"><span class="ct"><span class="t1">Sync My Devices</span><span class="t2">Keeps this ${cbDev()} and your other device in step</span></span><input type="checkbox" class="sw" id="syOn" ${CB.sync !== false ? "checked" : ""}${cbOn() ? "" : " disabled"}></label>
    ${ghRow("Last sync", CB.syAt ? cbAgo(CB.syAt) + b : "Not yet" + b, CB.syN ? "Last change from your " + esc(CB.syN.dev) + " · " + cbAgo(CB.syN.t) : CB.syDev ? "Up to date with your " + esc(CB.syDev) : "")}
    <button class="cell action" id="syNow"${dis}><span class="lbl">Sync Now${b}</span></button>
    ${pre ? `<button class="cell action" id="syUndo"><span class="lbl">Undo Last Sync Change</span></button>` : ""}
  </div><p class="lf">${cbOn() ? "" : "Set a Cloud Backup password first. "}Use the same server, app key and backup password on both devices. Syncs when you open the app, when you come back to it and every 15 minutes; your changes are sent when you leave the app. Workouts, logs and checkups from both devices are joined — nothing is dropped; for settings the latest change wins. A workout in progress stays on its own device until you finish it.</p>`;
}
document.addEventListener("change", e => { if (e.target.id === "syOn") { CB.sync = e.target.checked; cbSave(); if (CB.sync) { CB.syAt = 0; syAuto(); } } });
document.addEventListener("click", e => {
  const id = e.target.closest("button")?.id;
  if (id === "syNow") { CB.syAt = 0; cbRun("sync", async () => { await sySync(); toast("Sync done ✓"); }); }
  if (id === "syUndo") { const o = readKey(KEY + "_presync"); if (!o) return; localStorage.removeItem(KEY + "_presync"); S = o; norm(); syPrev = null; syStamp(); syBaseSave(); applyLook(); applyAccent(); renderAll(); cbRe(); toast("Last sync change undone"); }
});
