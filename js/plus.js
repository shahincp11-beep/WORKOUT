// Phase 11 – daily training intensity with workload, your own workout days, tidier Settings, sending workouts to Google Health.
// Loads last. Wraps functions from gym.js, comeback.js, app.js and health.js.

// ---------- 1 · training intensity: readiness + workload ----------
// Load of a day = sets done × 3 + cardio minutes logged + Fitbit active zone minutes. Compared: last 7 days vs last 28 (both end yesterday).
const plLoad = d => S.sessions.filter(x => x.d === d).reduce((a, x) => a + (x.done || 0) * 3 + (x.cm || 0), 0) + (HD.days[d]?.azm || 0);
function plWork() {
  const old = Math.min(...S.sessions.map(x => Date.parse(x.d + "T00:00")), ...Object.keys(HD.days).map(d => Date.parse(d + "T00:00")), Date.now());
  if (Date.now() - old < 21 * 864e5) return null; // needs 3 weeks to compare
  const avg = n => { let t = 0; for (let i = 1; i <= n; i++) t += plLoad(daysAgo(i)); return t / n; }, w = avg(7), m = avg(28);
  if (m < 3) return null;
  const r = w / m, v = r <= 1.2 ? 1 : r >= 1.7 ? .1 : 1 - (r - 1.2) / .5 * .9;
  return { r, v, pct: Math.round((r - 1) * 100), lab: r > 1.5 ? "Much higher than usual" : r > 1.2 ? "Higher than usual" : r < .7 ? "Lower than usual" : "Normal" };
}
const _gymReadyPl = gymReady;
gymReady = function () {
  const r = _gymReadyPl(); if (!r) return r;
  const w = plWork(), sl = hdMain(today()); let sc = w ? Math.round(r.sc * .85 + w.v * 15) : r.sc; const short = sl?.asleep != null && sl.asleep < 300;
  if (short) sc = Math.min(sc, 49);
  const lv = sc >= 75 ? ["Heavy", "--green", "Go for your top weights. Add a set on your main lift if it feels good."] : sc >= 50 ? ["Medium", "--orange", "Normal weights. Stop each set 1–2 reps before failure."]
    : ["Light", "--red", short ? "You slept under 5 hours. Rest, or keep it light with about 20% less weight." : "Drop weights by about 20% and skip optional exercises. Keep the walk easy."];
  return { ...r, sc, lv: lv[0], c: lv[1], tip: lv[2], why: r.why + (w ? ` · Workload ${w.lab.toLowerCase()}` : "") };
};
function plBars() {
  const td = today(), D0 = HD.days, s = hdMain(td), base = k => { const v = []; for (let i = 1; i <= 30; i++) { const x = D0[daysAgo(i)]?.[k]; if (x != null) v.push(+x); } return v.length >= 3 ? anAvg(v) : null; }, cl = v => Math.max(0, Math.min(1, v)), out = [];
  if (s?.asleep != null) out.push(["Sleep", hdHMt(s.asleep), s.asleep < 300 ? .3 : Math.min((hdScore(s) || 0) / 100, s.asleep / 450)]);
  const hv = D0[td]?.hrv, ha = base("hrv"); if (hv != null && ha) out.push(["HRV", `${Math.round(hv)} ms, usual ${Math.round(ha)}`, cl((hv / ha - .85) / .2)]);
  const rh = D0[td]?.rhr, ra = base("rhr"); if (rh != null && ra) out.push(["Resting heart rate", `${Math.round(rh)}, usual ${Math.round(ra)}`, cl((ra + 5 - rh) / 7)]);
  const w = plWork(); if (w) out.push(["Workload, 7 days", w.lab + (Math.abs(w.pct) >= 5 ? ` (${w.pct > 0 ? "+" : "−"}${Math.abs(w.pct)}%)` : ""), w.v]);
  return out.map(([n, t, v]) => `<div class="plb"><span>${n}</span><b>${esc(t)}</b><i><u style="width:${Math.max(4, Math.round(v * 100))}%;background:var(${v >= .7 ? "--green" : v >= .4 ? "--orange" : "--red"})"></u></i></div>`).join("");
}
function plCard() {
  const r = gymReady(); if (!r) return "";
  return `<section class="sec" id="plToday"><div class="sh"><h2>Today's Training</h2></div><div class="card"><div class="gyrd" style="--rc:var(${r.c});background:none;padding:0"><div class="gyrs" style="--p:${r.sc}"><b>${r.sc}</b><span>ready</span></div><div class="gyrt"><span>Suggested load</span><b>${r.lv}</b><p>${esc(r.tip)}</p></div></div>
    <div class="plbs">${plBars()}</div><p class="t2" style="margin:10px 0 0">A guide from MyFit, not medical advice. If you feel ill or very sleepy, rest.</p></div></section>`;
}
const _renderAllPl = renderAll;
renderAll = function () {
  _renderAllPl(); const sc = $("scr-insights"); if (!sc) return; let el = $("plBox");
  if (!el) { el = document.createElement("div"); el.id = "plBox"; ($("inBox") || sc.querySelector("header.top")).after(el); }
  const h = S.tab === "insights" ? plCard() : ""; if (el.innerHTML !== h) el.innerHTML = h; el.hidden = !h;
};

// ---------- 2 · your own workout days (S.cdays) ----------
// Kept days are added to the program they were made in. Deleted ones stay readable for old workouts.
const PL_BASE = Object.fromEntries(Object.entries(PROGRAMS).map(([k, p]) => [k, p.days.slice()]));
const PL_COL = ["--purple", "--indigo", "--mint", "--pink"], PL_LEG = ["Quads", "Hamstrings", "Glutes", "Calves"];
const plLib = () => { const m = new Map(); Object.values(PL_BASE).flat().forEach(d => d.lib.forEach(e => m.has(e[0]) || m.set(e[0], e))); return [...m.values()]; };
function plDays() {
  const L = plLib(), all = L.map(e => [...e]), gs = [...new Set(all.map(e => e[1]))];
  for (const p in PROGRAMS) PROGRAMS[p].days.splice(0, PROGRAMS[p].days.length, ...PL_BASE[p]);
  (S.cdays || []).forEach((c, i) => {
    const k = c.id, ex = c.ex.filter(n => all.some(e => e[0] === n)); if (!ex.length) return;
    const legs = ex.filter(n => PL_LEG.includes(all.find(e => e[0] === n)[1])).length > ex.length / 2, bk = legs ? "la" : "ua", old = ALLDAYS.findIndex(d => d.key === k);
    const d = { key: k, name: [c.name, ""], tag: "Your own day", short: c.name, color: PL_COL[i % 4], icon: legs ? "legs" : "chest", groups: gs, lib: all.map(e => [...e]) };
    old >= 0 ? ALLDAYS.splice(old, 1, d) : ALLDAYS.push(d);
    ESS[k] = ex.slice(0, 3); DEFAULT[k] = ex.slice(); REC[k] = ex.slice(3); SUPER[k] = []; NOTE[k] = {};
    const used = new Set(ex.map(n => all.find(e => e[0] === n)[1])); AREAS[k] = {}; used.forEach(g => AREAS[k][g] = all.filter(e => e[1] === g).map(e => e[0]));
    WARM[k] = WARM[bk]; FIN[k] = FIN[bk]; DAYPH[k] = DAYPH[bk]; G.tab[k] = G.tab[d.icon];
    if (!c.del && PROGRAMS[c.p]) PROGRAMS[c.p].days.push(d);
  });
  gyLoadCustom();
}
const _normPl = norm;
norm = function () { S.cdays = Array.isArray(S.cdays) ? S.cdays : []; plDays(); _normPl(); };
{ const v = S.view, e = S.edit; norm(); S.view = v; S.edit = e; }

let plEd = null; // {id, name, ex:[], q}
function plEdUI() {
  const L = plLib(), gs = [...new Set(L.map(e => e[1]))], g = plEd.g || gs[0];
  return `<button class="hbtn" id="plBack" style="margin:14px 0 0 4px">‹ Settings</button><div class="lh">${plEd.id ? "Edit" : "New"} Workout Day</div>
    <div class="group"><label class="cell field"><span class="t1">Name</span><input id="plName" maxlength="24" placeholder="e.g. Arms" value="${esc(plEd.name)}" style="width:190px"></label></div>
    <div class="lh">Chosen · ${plEd.ex.length} of ${MAX}</div><div class="group">${plEd.ex.length ? plEd.ex.map((n, i) => `<div class="cell"><span class="ct"><span class="t1">${esc(n)}</span><span class="t2">${i < 3 ? "Must-do" : "Recommended"}</span></span><button class="hbtn" data-plup="${i}" aria-label="Move ${esc(n)} up"${i ? "" : ' style="visibility:hidden"'}>↑</button><button class="hbtn danger" data-plrm="${i}" aria-label="Remove ${esc(n)}">✕</button></div>`).join("") : `<div class="cell"><span class="t2">Pick 3 to ${MAX} exercises below. The first three are your must-dos.</span></div>`}</div>
    <div class="lh">Add Exercises</div><div class="seg" role="tablist" style="overflow-x:auto">${gs.map(x => `<button class="${x === g ? "on" : ""}" data-plg="${esc(x)}">${esc(x)}</button>`).join("")}</div>
    <div class="group" style="margin-top:10px">${L.filter(e => e[1] === g).map(e => { const on = plEd.ex.includes(e[0]); return `<button class="cell" data-plad="${esc(e[0])}"><span class="ct"><span class="t1">${esc(e[0])}</span><span class="t2">${esc(e[2])} · ${esc(e[3])}</span></span><span style="color:var(--tint);font-weight:700">${on ? "✓" : "+"}</span></button>`; }).join("")}</div>
    <button class="big" id="plSave" style="margin:18px 0 8px">Save Workout Day</button>${plEd.id ? `<div class="group"><button class="cell danger" id="plDel">${plEd.arm ? "Tap Again to Delete" : "Delete This Day"}</button></div><p class="lf">Workouts you already did on this day stay in your history.</p>` : ""}`;
}
const plDayUI = () => `<div class="lh">Workout Days</div><div class="group">${DAYS.map((d, i) => { const own = (S.cdays || []).some(c => c.id === d.key); return `<${own ? `button data-pled="${d.key}"` : "div"} class="cell"><span class="ct"><span class="t1">${esc(dname(d))}</span><span class="t2">Day ${i + 1} · ${own ? "Your own day, tap to edit" : "Built in"}</span></span>${own ? '<span class="chev">›</span>' : ""}</${own ? "button" : "div"}>`; }).join("")}
    <button class="cell action" id="plAdd">${G.addRow || ""}<span class="lbl">Add Workout Day</span></button></div><p class="lf">New days join the ${esc(PROGRAMS[S.prog].name)} rotation after the last day.</p>`;

// ---------- 3 · send workouts to Google Health ----------
// Settings in localStorage "workout_send" = {on, from}. x.gs on a workout: 1 = sent, 2 = Fitbit already has it.
const PSK = "workout_send"; let PS = (() => { try { return JSON.parse(localStorage.getItem(PSK)) || {}; } catch { return {}; } })();
const psSave = () => { try { localStorage.setItem(PSK, JSON.stringify(PS)); } catch {} }; let psBusy = false;
const psCan = () => (GH.st?.scopes || []).includes("activity_and_fitness.writeonly");
const psTodo = all => S.sessions.filter(x => x.t0 && x.t1 > x.t0 + 3e5 && x.t1 - x.t0 < 6 * 36e5 && x.done && !x.gs && (all || x.t0 >= (PS.from || Infinity)) && (HD.at || 0) > x.t1 + 18e5);
const psFit = x => HD.ex.some(e => { const a = Date.parse(e.start), b = Date.parse(e.stop || e.start); return Math.min(b, x.t1) - Math.max(a, x.t0) > (x.t1 - x.t0) * .4; });
async function psSend(all) {
  if (psBusy || !GH.url || !GH.key || !psCan()) return; psBusy = true; let n = 0;
  try {
    for (const x of psTodo(all).slice(0, 40)) {
      if (psFit(x)) { x.gs = 2; x.u = Date.now(); continue; }
      const d = dayByKey(x.k); await cbFetch("/api/exercise", "POST", JSON.stringify({ t0: x.t0, t1: x.t1, off: -new Date(x.t0).getTimezoneOffset() * 60, name: "MyFit " + (d ? dname(d) : "Workout") })); x.gs = 1; x.u = Date.now(); n++;
    }
    PS.err = null; if (all) toast(n ? `${n} workout${n > 1 ? "s" : ""} sent to Google Health` : "Nothing new to send");
  } catch (e) { PS.err = String(e.message || e).slice(0, 80); if (all) toast(PS.err); }
  psBusy = false; psSave(); save(); ghRe();
}
const _hdSyncPl = hdSync; hdSync = async function (m) { await _hdSyncPl(m); if (PS.on) await psSend(false); };
const psUI = () => { if (!GH.url || !GH.key) return ""; const sent = S.sessions.filter(x => x.gs === 1).length, left = psTodo(true).length;
  return `<div class="lh">Send Workouts to Google Health</div><div class="group"><label class="cell"><span class="ct"><span class="t1">Send New Workouts</span><span class="t2">${PS.err ? "Last try failed: " + esc(PS.err) : `${sent} sent so far`}</span></span><input type="checkbox" class="sw" id="psOn" ${PS.on ? "checked" : ""}></label>
    ${PS.on && !psCan() ? `<button class="cell action" id="psGo"><span class="lbl">Allow in Google</span></button>` : PS.on && left ? `<button class="cell action" id="psAll"><span class="lbl">Send Past Workouts (${left})</span></button>` : ""}</div>
    <p class="lf">Sends the name, start time and length after the next Fitbit sync. Sets and kg stay in MyFit because Google Health has no place for them. A workout your Fitbit already recorded is skipped, so nothing counts twice.</p>`; };
async function psAllow(w) { const { url } = await cbFetch("/auth/start?write=" + w, "POST"); location.assign(url); }

// ---------- 4 · tidier Settings: headings first, details on tap ----------
const SET_G = [["workout", "Workouts", "Program, days, gym, videos, rest timer", /^(Workout Type|Workout Days|Gym Mode|Exercise Videos|Rest Timer)/], ["look", "Look", "Light or dark, photos, colour", /^(Appearance|Look|Photos|Accent)/], ["me", "Profile", "Age and height", /^Profile/],
  ["google", "Fitbit & Google Health", "Connection, sync, send workouts", /^(Google Health|Sync$|Test|My Data|Send Workouts)/], ["claude", "Claude & Cloud", "Data copy, backup, iPhone and iPad", /^(Claude Data|What Claude|Cloud Backup|MyFit Insights|iPhone)/], ["data", "Data", "Export, import, reset", /^Data/]];
const plQ = new URLSearchParams(location.search); let setOpen = plQ.has("google") ? "google" : plQ.has("drive") ? "claude" : "";
const setSub = { google: () => GH.st?.connected ? "Connected" : GH.url ? "Not connected" : "Not set up", claude: () => DR.st?.connected ? "Data copy on" : "" };
const _renderSetPl = renderSettings;
renderSettings = function () {
  const b = $("setBody"); if (plEd) { b.innerHTML = plEdUI(); return; }
  _renderSetPl(); const ver = b.querySelector(".ver"), box = {}; let cur = "workout";
  SET_G.forEach(([k]) => { box[k] = document.createElement("div"); box[k].className = "setin"; box[k].id = "set-" + k; });
  [...b.children].forEach(el => { if (el === ver) return; if (el.classList.contains("lh")) { const t = el.textContent.trim(), g = SET_G.find(g => g[3].test(t)); if (g) cur = g[0]; } box[cur].appendChild(el); });
  box.workout.querySelector(".lf")?.insertAdjacentHTML("afterend", plDayUI()); box.google.insertAdjacentHTML("beforeend", psUI());
  b.innerHTML = ""; SET_G.forEach(([k, n, s]) => { const on = setOpen === k, h = document.createElement("div"); h.className = "group setg";
    h.innerHTML = `<button class="cell" data-setg="${k}" aria-expanded="${on}" aria-controls="set-${k}"><span class="ct"><span class="t1">${esc(n)}</span><span class="t2">${esc(setSub[k]?.() || s)}</span></span><span class="chev" style="transform:rotate(${on ? 90 : 0}deg)">›</span></button>`; box[k].hidden = !on; b.append(h, box[k]); });
  ver && b.append(ver);
};
document.addEventListener("click", e => {
  const t = e.target.closest("[data-setg],[data-pled],[data-plg],[data-plad],[data-plrm],[data-plup],#plAdd,#plBack,#plSave,#plDel,#psGo,#psAll"); if (!t || !$("setBody").contains(t)) return;
  const ds = t.dataset, nm = $("plName"), sb = $("setBody"), y = sb.scrollTop; if (plEd && nm) plEd.name = nm.value;
  const re = top => { renderSettings(); sb.scrollTop = top ?? y; };
  if (ds.setg) { setOpen = setOpen === ds.setg ? "" : ds.setg; re(0); if (setOpen) sb.scrollTop = Math.max(0, t.closest(".group").offsetTop - 8), sb.querySelector(`[data-setg="${setOpen}"]`).scrollIntoView({ block: "start" }); return; }
  if (t.id === "plAdd") { plEd = { name: "", ex: [] }; return re(0); }
  if (ds.pled) { const c = S.cdays.find(c => c.id === ds.pled); plEd = { id: c.id, name: c.name, ex: c.ex.slice() }; return re(0); }
  if (t.id === "plBack") { plEd = null; setOpen = "workout"; return re(0); }
  if (ds.plg) { plEd.g = ds.plg; return re(); }
  if (ds.plad) { const i = plEd.ex.indexOf(ds.plad); if (i >= 0) plEd.ex.splice(i, 1); else if (plEd.ex.length >= MAX) return toast(`Up to ${MAX} exercises`); else plEd.ex.push(ds.plad); return re(); }
  if (ds.plrm) { plEd.ex.splice(+ds.plrm, 1); return re(); }
  if (ds.plup) { const i = +ds.plup; plEd.ex.splice(i - 1, 0, plEd.ex.splice(i, 1)[0]); return re(); }
  if (t.id === "plSave" || t.id === "plDel") {
    if (S.started && plEd.id === S.started.k) return toast("Finish the running workout first");
    if (t.id === "plDel" && !plEd.arm) { plEd.arm = true; return re(); }
    const name = plEd.name.replace(/[<>&"]/g, "").trim().slice(0, 24), curKey = DAYS[S.day]?.key;
    if (t.id === "plSave") { if (!name) return toast("Give the day a name"); if (plEd.ex.length < 3) return toast("Pick at least 3 exercises");
      if (plEd.id) { S.cdays = S.cdays.map(c => c.id === plEd.id ? { ...c, name, ex: plEd.ex.slice() } : c); S.plans[plEd.id] = plEd.ex.slice(); delete S.swaps[plEd.id]; } else S.cdays = [...S.cdays, { id: "cd" + uid(), p: S.prog, name, ex: plEd.ex.slice() }]; }
    else S.cdays = S.cdays.map(c => c.id === plEd.id ? { ...c, del: 1 } : c);
    plDays(); const i = DAYS.findIndex(d => d.key === curKey); S.day = i >= 0 ? i : 0; S.nextBy[S.prog] = S.day; S.view = null; plEd = null; setOpen = "workout"; save(); renderAll(); toast(t.id === "plSave" ? "Workout day saved" : "Workout day deleted"); return re(0);
  }
  if (t.id === "psGo") psAllow(1).catch(e => toast(String(e.message).slice(0, 60)));
  if (t.id === "psAll") psSend(true);
});
document.addEventListener("change", e => { if (e.target.id === "psOn") { PS.on = e.target.checked; if (PS.on && !PS.from) PS.from = Date.now(); PS.err = null; psSave(); ghRe(); } if (e.target.id === "plName" && plEd) plEd.name = e.target.value; });
const _closeShPl = closeSheets; closeSheets = function () { plEd = null; _closeShPl(); };
const _openSetPl = openSettings; openSettings = function () { plEd = null; _openSetPl(); };
renderAll();
