// Comeback plan + readiness version (Phase 8). Loads after report.js, before gym.js.
// Comeback: days off since the last workout → 4–7 = short break (Upper → Lower → back to day 1),
// 8+ = long break (Full body → Upper → Lower → back to day 1). Worked out from S.sessions only.
// Comeback days are extra day objects (keys cbf/cbu/cbl) opened with S.view = -1 and S.cbk.
// Readiness version: S.gyV = {d, v: "light"|"medium"|"full"} for today only; changes plan() and nSets() for that day.

const CB_DAYS = (() => {
  const all = ALLDAYS.filter(d => ["ua", "la", "ub", "lb"].includes(d.key)).flatMap(d => d.lib);
  const lib = (names, rx) => names.map(n => all.find(e => e[0] === n)).filter(Boolean).map(e => [e[0], e[1], e[2], rx]);
  const full = ["Leg press", "Romanian deadlift", "Barbell bench press", "Chest-supported row", "Wide lat pulldown", "Seated dumbbell press", "Standing calf raise", "Plank"];
  const up = ["Barbell bench press", "Wide lat pulldown", "Seated cable row", "Seated dumbbell press", "Dumbbell lateral raise", "Hammer curl", "Rope pushdown"];
  const lo = ["Leg press", "Romanian deadlift", "Seated leg curl", "Leg extension", "Standing calf raise", "Plank"];
  return [
    { key: "cbf", name: ["Full Body", ""], tag: "Every muscle, light", short: "Full Body", color: "--red", icon: "ua", groups: [...UL_UP, ...UL_LO], lib: lib(full, "2 × 12–15"), ph: "ua", base: ["ua", "la"] },
    { key: "cbu", name: ["Upper Body", ""], tag: "Chest · back · shoulders · arms", short: "Upper", color: "--orange", icon: "ub", groups: UL_UP, lib: lib(up, "3 × 10–12"), ph: "ub", base: ["ua"] },
    { key: "cbl", name: ["Lower Body", ""], tag: "Legs · glutes · core", short: "Lower", color: "--green", icon: "la", groups: UL_LO, lib: lib(lo, "3 × 10–12"), ph: "la", base: ["la"] }];
})();
CB_DAYS.forEach(d => {
  const k = d.key, n = d.lib.map(e => e[0]), b = d.base;
  ALLDAYS.push(d);
  ESS[k] = n.slice(0, k === "cbf" ? 6 : 4); DEFAULT[k] = n.slice(); REC[k] = n.slice();
  SUPER[k] = []; NOTE[k] = {};
  AREAS[k] = Object.assign({}, ...b.map(x => AREAS[x] || {}));
  WARM[k] = b.length > 1 ? [...WARM.ua, ...WARM.la.filter(w => !WARM.ua.some(u => u[0] === w[0]))] : WARM[b[0]];
  FIN[k] = FIN[b[0]]; DAYPH[k] = DAYPH[d.ph]; G.tab[k] = G.tab[d.icon];
});

const CB_PLAN = { short: ["cbu", "cbl"], long: ["cbf", "cbu", "cbl"] };
const CB_KG = { short: [1, 1], long: [0.7, 0.9, 0.9] };
const cbDays = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
const cbType = off => off >= 8 ? "long" : off >= 4 ? "short" : null;

// Where you are in a comeback, or null
function cbState() {
  const ses = (S.sessions || []).filter(x => x && x.d && x.done > 0).map(x => x.d).sort();
  if (!ses.length) return null;
  const last = ses[ses.length - 1], td = today(), offNow = cbDays(last, td) - 1;
  let st = null;
  if (cbType(offNow) && last < td) st = { key: last, type: cbType(offNow), off: offNow, step: 0 };
  else {
    const dd = [...new Set(ses)];
    for (let i = dd.length - 1; i > 0; i--) {
      const off = cbDays(dd[i - 1], dd[i]) - 1;
      if (cbType(off)) { const did = S.sessions.filter(x => x && x.done > 0 && x.d >= dd[i]).map(x => x.k); st = { key: dd[i - 1], type: cbType(off), off, step: did.length, did }; break; }
    }
    // today's session already counted: the next step is shown
  }
  if (!st) return null;
  const plan = CB_PLAN[st.type];
  if (st.step >= plan.length || S.cbSkip?.[st.key]) return null;
  return { ...st, plan, next: plan[st.step], kg: CB_KG[st.type][st.step] };
}

// Usual weight for an exercise: newest kg in any day, then × factor, rounded to 2.5
function cbKg(n, f) {
  for (let i = S.sessions.length - 1; i >= 0; i--) { const w = S.sessions[i].w?.[n]; if (w) return Math.max(2.5, Math.round(w * f / 2.5) * 2.5); }
  return null;
}
function cbOpen(k, start) {
  const st = cbState(), f = st && st.next === k ? st.kg : 1, r = gymReady(), lf = r && r.lv === "Light" ? 0.9 : 1;
  dayByKey(k).lib.forEach(e => { const id = k + "|" + e[0]; if (S.wts[id] == null || S.cbW !== st?.key) { const kg = cbKg(e[0], f * lf); if (kg) S.wts[id] = kg; } });
  S.cbW = st?.key || S.cbW;
  S.cbk = k; S.view = -1; S.edit = false; S.tab = "workout";
  if (start) { $("ghpop")?.remove(); const r2 = gymReady(); S.gyRd = r2 ? { sc: r2.sc, lv: r2.lv } : null; gyStart(k); } $("q").value = ""; renderAll(); scrollTo({ top: 0 });
}
const CB_TXT = {
  long: (o) => `You've had ${o} days off. Ease back in so you don't get sore or injured: one full-body day, then upper, then lower, then your normal rotation.`,
  short: (o) => `You've had ${o} days off. Train each half once, then go back to your normal rotation.`
};
function cbCardHTML() {
  const st = cbState(); if (!st) return "";
  const d = dayByKey(st.next), r = gymReady(), im = ph(DAYPH[st.next], true);
  const steps = st.plan.map((k, i) => `<span class="cbst ${i < st.step ? "ok" : i === st.step ? "on" : ""}">${i < st.step ? "✓ " + esc(dayByKey(st.did?.[i])?.name[0] || dayByKey(k).name[0]) : esc(dayByKey(k).name[0])}</span>`).join('<span class="cbar">›</span>')
    + `<span class="cbar">›</span><span class="cbst">${esc(DAYS[0].name[0])}</span>`;
  const kg = st.kg < 1 ? `Weights set to about ${Math.round(st.kg * 100)}% of your usual.` : "Your usual weights.";
  const rd = r ? ` Readiness ${r.sc}${r.lv === "Light" ? ": weights a further 10% lighter today." : "."}` : "";
  return `<div class="cbcard ${im ? "ph" : ""}" style="--c:var(${d.color})${im ? `;--img:url(${im})` : ""}">
    <div class="cbh"><span class="badge">Comeback · Day ${st.step + 1} of ${st.plan.length}</span><button class="cbx" data-cbskip="${st.key}" aria-label="Skip the comeback plan">Skip</button></div>
    <b class="cbt">${esc(d.name[0])}</b><p>${esc(CB_TXT[st.type](st.off))}</p>
    <div class="cbsteps">${steps}</div>
    <p class="cbm">${d.lib.length} exercises · ${esc(d.lib[0][3])} · ${kg}${esc(rd)}</p>
    <button class="cbgo" data-cbgo="${st.next}">Start ${esc(d.name[0])}</button></div>`;
}

// ---------- readiness version ----------
const gyVer = () => S.gyV && S.gyV.d === today() ? S.gyV.v : null;
const GY_VER = {
  light: ["Light", "Must-do exercises only · 2 sets each · weights about 20% lower · ~30 min"],
  medium: ["Medium", "Normal weights · one set fewer on optional exercises"],
  full: ["Full workout", "Your complete plan"]
};
function gyVerSuggest(r) { return !r ? null : r.sc < 50 ? "light" : r.sc < 75 ? "medium" : "full"; }
function gyVerHTML(r) {
  if (!r) return "";
  const sg = gyVerSuggest(r), cur = gyVer() || sg;
  if (sg === "full" && !gyVer()) return "";
  const opt = v => `<button class="gyv ${cur === v ? "on" : ""}" data-gyver="${v}"><b>${GY_VER[v][0]}${v === sg ? " · suggested" : ""}</b><span>${GY_VER[v][1]}</span></button>`;
  return `<div class="gyvs">${opt(sg)}${sg !== "full" ? `<button class="gyv ${cur === "full" ? "on" : ""}" data-gyver="full"><b>I feel good · full workout</b><span>${GY_VER.full[1]}</span></button>` : ""}</div>`;
}
// plan() and nSets() follow today's version
const _planFor = planFor;
plan = () => {
  const d = D(), p = _planFor(d), v = gyVer();
  return v === "light" ? p.filter(n => isEss(d.key, n)) : p;
};
const _nSets = nSets;
nSets = (e, k) => {
  const n = _nSets(e, k), v = gyVer();
  if (v === "light") return Math.min(n, 2);
  if (v === "medium" && k && !isEss(k, e[0])) return Math.max(1, n - 1);
  return n;
};

// ---------- hooks ----------
const _renderHome = renderHome;
renderHome = function () {
  _renderHome();
  let el = $("cbHome"); const h = cbCardHTML();
  if (!el) { el = document.createElement("div"); el.id = "cbHome"; $("homeSum").after(el); }
  el.innerHTML = h; el.hidden = !h;
};
const _renderDay = renderDay;
renderDay = function () {
  _renderDay();
  if (S.view === -1) { const st = cbState(); $("dayno").textContent = `Comeback${st && st.next === S.cbk ? ` · Day ${st.step + 1} of ${st.plan.length}` : ""} · ${D().tag}`; }
  let el = $("gyVerDay"); const r = gymReady(), h = gyVerHTML(r);
  if (!el) { el = document.createElement("div"); el.id = "gyVerDay"; $("plan").before(el); }
  const v = gyVer();
  el.innerHTML = h ? `<div class="gyvd"><span>Readiness ${r.sc} · ${esc(r.why)}</span>${h}</div>` : "";
  el.hidden = !h;
  if (v === "light") { const n = $("plan"); n.insertAdjacentHTML("afterbegin", `<p class="gyvnote">Light version: use about 80% of your usual weights. Optional exercises are hidden today.</p>`); }
};
const _gyReadyUI = gyReadyUI;
gyReadyUI = function () { const r = gymReady(); return _gyReadyUI() + gyVerHTML(r); };
// Start Workout picker: the comeback day sits above the four workouts
const _gymPick = gymPick;
gymPick = function () {
  _gymPick(); const st = cbState(), g = document.querySelector("#ghpop .gpg"); if (!st || !g) return;
  const d = dayByKey(st.next);
  g.insertAdjacentHTML("beforebegin", `<button class="cbgo cbpk" data-cbgo="${st.next}" style="--c:var(${d.color})"><span>Comeback · Day ${st.step + 1} of ${st.plan.length}</span>${esc(d.name[0])}</button><p class="cbor">or pick your usual workout</p>`);
};

document.addEventListener("click", e => {
  const t = e.target.closest("[data-cbgo],[data-cbskip],[data-gyver]"); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const ds = t.dataset;
  if (ds.cbgo) { cbOpen(ds.cbgo, !!t.closest("#ghpop")); return; }
  if (ds.cbskip) { (S.cbSkip = S.cbSkip || {})[ds.cbskip] = 1; save(); renderAll(); toast("Comeback plan skipped. Your normal rotation is up next."); return; }
  if (ds.gyver) {
    S.gyV = { d: today(), v: ds.gyver }; save();
    document.querySelectorAll("[data-gyver]").forEach(b => b.classList.toggle("on", b.dataset.gyver === ds.gyver));
    if (S.view != null) renderAll();
  }
}, true);

renderAll();
