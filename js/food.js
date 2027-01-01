// Phase 12 · Food page (Health → Diet). Loads last.
// You tell Claude what you ate; Claude sends the meal through the MyFit connector to your server (KV "fd:…").
// Here meals are collected, saved in S.food {id: meal} and then deleted from the server. Targets: S.foodT.
// Removed meals keep {id, del:1, u} so iPhone and iPad agree. Newest u wins. Nothing personal is in this file.
let fdDay = null, fdBusy = false, fdArm = "";
const FT = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snack"], ["drink", "Drink"]];
const FD_CUP = sv('<path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3"/>');
const fdAll = () => Object.values(S.food || {}).filter(m => m && !m.del && m.d);
const fdOf = d => fdAll().filter(m => m.d === d).sort((a, b) => (a.t || "99") < (b.t || "99") ? -1 : 1);
const fdSum = (L, k) => L.reduce((s, m) => s + (+m[k] || 0), 0);
const fdN = v => Math.round(v).toLocaleString(), fdG = v => `${v >= 20 ? Math.round(v) : r1(v)} g`;
const fdTime = t => { if (!t) return "Time not known"; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const fdShift = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return ymd(x); };
const fdMin = m => `${Math.floor(m / 60)} h ${Math.round(m % 60)}`;

async function fdPull() {
  if (fdBusy || !GH.url || !GH.key || navigator.onLine === false) return; fdBusy = true;
  try {
    const j = await cbFetch("/api/food"); let n = 0; const done = [];
    for (const x of j.list || []) {
      S.food = S.food || {};
      for (const m of x.meals || []) { const o = S.food[m.id]; if (m.id && (!o || (m.u || 0) > (o.u || 0))) { S.food[m.id] = m; n++; } }
      if (x.targets && (x.targets.u || 0) > (S.foodT?.u || 0)) S.foodT = x.targets;
      if (x.review?.by && (x.review.u || 0) > (S.rev?.[x.review.by]?.u || 0)) { S.rev = { ...(S.rev || {}), [x.review.by]: x.review }; toast("New review in Insights"); }
      done.push(x.id);
    }
    if (done.length) {
      save();
      // delete from the server only when this device really holds them
      const k = JSON.parse(localStorage.getItem(KEY) || "{}"), ok = (j.list || []).every(x => (!x.review || (k.rev?.[x.review.by]?.u || 0) >= (x.review.u || 0)) && (x.meals || []).every(m => (k.food?.[m.id]?.u || 0) >= (m.u || 0)));
      renderAll(); if (ok) { if (n) toast(`${n} meal${n > 1 ? "s" : ""} updated`); for (const id of done) await cbFetch("/api/food/done?id=" + encodeURIComponent(id), "POST"); }
      else toast("Couldn't save meals – storage full?");
    }
  } catch (e) { /* offline or older server: try again later */ }
  fdBusy = false;
}

// one bar: value against a limit ("max") or a goal ("min"). Bars over the limit show where the limit sits.
function fdBar(n, v, lim, kind, txt, f) {
  const over = kind === "max" && v > lim, full = Math.max(v, lim) || 1, c = over ? "--orange" : kind === "min" && v < lim ? "--cyan" : "--green";
  return `<div class="fdb"><p><b>${n}</b><span><em class="${over ? "o" : ""}">${f(v)}</em> · ${txt}</span></p><u><i style="width:${v / full * 100}%;background:var(${c})"></i>${over ? `<s style="left:${lim / full * 100}%"></s>` : ""}</u></div>`;
}
function fdDayCard(d, L) {
  const T = S.foodT || {}, k = fdSum(L, "kcal"), now = d === today();
  const st = T.kHi ? k > T.kHi ? `<span class="o">${fdN(k - T.kHi)} over</span>` : now ? `<span>${fdN(T.kHi - k)} left</span>` : T.kLo && k < T.kLo ? `<span>${fdN(T.kLo - k)} under</span>` : `<span class="g">On target</span>` : "";
  return `<div class="card"><div class="fdk"><span class="n">${fdN(k)}<small>kcal${now ? " so far" : ""}</small></span>${st}</div>
    ${T.kHi ? fdBar("Calories", k, T.kHi, "max", `target ${T.kLo ? fdN(T.kLo) + "–" : ""}${fdN(T.kHi)}`, fdN) : ""}
    ${T.sf ? fdBar("Saturated fat", fdSum(L, "sf"), T.sf, "max", `under ${T.sf} g`, fdG) : ""}
    ${T.na ? fdBar("Salt", fdSum(L, "na"), T.na, "max", `under ${T.na} g`, fdG) : ""}
    ${T.fi ? fdBar("Fibre", fdSum(L, "fi"), T.fi, "min", `goal ${T.fi} g`, fdG) : ""}
    ${T.p ? fdBar("Protein", fdSum(L, "p"), T.p, "min", `goal ${T.p} g`, fdG) : ""}
    <div class="fdm">${[["Protein", "p"], ["Carbs", "c"], ["Sugar", "su"], ["Fat", "f"]].map(([n, q]) => `<span><b>${fdG(fdSum(L, q))}</b>${n}</span>`).join("")}</div></div>`;
}
const fdRow = m => `<button class="cell fdr" data-food="${esc(m.id)}"><span class="fdi">${m.type === "drink" ? FD_CUP : G.fork}</span><span class="ct"><span class="t1">${esc(m.name)}</span><span class="t2">${fdTime(m.t)} · ${(FT.find(x => x[0] === m.type) || FT[3])[1]}</span></span><span class="acc">${m.kcal != null ? fdN(m.kcal) + " kcal" : "—"}</span></button>`;

// Full days only: before today, with 3 or more meals saved. Fewer means missing data, not little eating.
function fdDays(n = 7) { const o = []; for (let i = 1; i <= n; i++) { const d = daysAgo(i), L = fdOf(d); if (L.length >= 3) o.push({ d, L }); } return o.reverse(); }
// Food part of the overall score (Insights): calories in range, saturated fat, salt, fibre. Eating too little loses points too.
function fdDayScore(L) {
  const T = S.foodT || {}, c = v => Math.max(0, Math.min(100, v)), p = [], k = fdSum(L, "kcal"), lim = (v, m) => c(100 - Math.max(0, v / m - 1) * 100);
  if (T.kHi && T.kLo) p.push(c(100 - (k > T.kHi ? k / T.kHi - 1 : k < T.kLo ? 1 - k / T.kLo : 0) * 250));
  if (T.sf) p.push(lim(fdSum(L, "sf"), T.sf)); if (T.na) p.push(lim(fdSum(L, "na"), T.na)); if (T.fi) p.push(c(fdSum(L, "fi") / T.fi * 100));
  return p.length ? p.reduce((a, b) => a + b) / p.length : null;
}
function fdScore(ds) { const v = ds.filter(d => d < today()).map(fdOf).filter(L => L.length >= 3).map(fdDayScore).filter(x => x != null); return v.length >= 2 ? v.reduce((a, b) => a + b) / v.length : null; }
function fdLine(t, sub, rows, mx) {
  return `<div class="card"><div class="chh"><b>${t}</b><span>${sub}</span></div><div class="fdw">${rows.map(r => `<span>${fmtD(r.d, { weekday: "short" })}</span><u>${r.v != null ? `<i style="width:${r.v / mx * 100}%;background:var(${r.c})"></i>` : ""}${r.m ? `<s style="left:${r.m / mx * 100}%"></s>` : ""}</u><b>${r.v != null ? r.t : "—"}</b>`).join("")}</div></div>`;
}
function fdBody(D) {
  const T = S.foodT || {}, kc = D.map(x => ({ d: x.d, v: fdSum(x.L, "kcal"), m: HD.days[x.d]?.kcal })), sf = D.map(x => ({ d: x.d, v: fdSum(x.L, "sf"), m: T.sf })), sl = D.map(x => ({ d: x.d, v: hdMain(x.d)?.asleep ?? null, m: 420 }));
  const mx = R => Math.max(1, ...R.map(r => Math.max(r.v || 0, r.m || 0))) * 1.08;
  return `<section class="sec"><div class="sh"><h2>Food and Your Body</h2><span class="hacc">${D.length} full day${D.length > 1 ? "s" : ""}</span></div><div class="charts">
    ${fdLine("Calories eaten", kc.some(r => r.m) ? "line = burned (Fitbit)" : "", kc.map(r => ({ ...r, c: "--orange", t: fdN(r.v) })), mx(kc))}
    ${fdLine("Saturated fat", T.sf ? `line = ${T.sf} g limit` : "", sf.map(r => ({ ...r, c: T.sf && r.v > T.sf ? "--red" : "--green", t: fdG(r.v) })), mx(sf))}
    ${sl.some(r => r.v != null) ? fdLine("Sleep the night before", "line = 7 h", sl.map(r => ({ ...r, c: "--indigo", t: r.v != null ? fdMin(r.v) : "" })), mx(sl)) : ""}</div></section>`;
}
// Habits: plain sums over the last 7 days, no AI in the app
function fdHabits(D) {
  const T = S.foodT || {}, n = D.length, out = [], all = D.flatMap(x => x.L), av = k => fdSum(all, k) / n;
  const add = (c, t, s) => out.push(`<div class="cell"><i class="fdd" style="background:var(${c})"></i><span class="ct"><span class="t1">${t}</span><span class="t2">${s}</span></span></div>`);
  if (T.sf) { const v = av("sf"), top = [...all].sort((a, b) => (b.sf || 0) - (a.sf || 0)).slice(0, 2).filter(m => m.sf);
    v > T.sf ? add("--red", "Saturated fat is high", `${fdG(v)} a day, limit ${T.sf} g. Most came from ${top.map(m => `${esc(m.name)} (${fdG(m.sf)})`).join(" and ")}.`) : add("--green", "Saturated fat is in range", `${fdG(v)} a day, limit ${T.sf} g.`); }
  const sn = all.filter(m => m.type === "snack"); if (sn.length) add("--orange", "Snacks", `${fdN(fdSum(sn, "kcal") / n)} kcal and ${fdG(fdSum(sn, "sf") / n)} of saturated fat a day.`);
  const lt = all.filter(m => m.t >= "20:30"); if (lt.length) add("--indigo", "Late eating", `Food or drink after 8:30 pm on ${new Set(lt.map(m => m.d)).size} of ${n} days.`);
  if (T.na && av("na") > T.na) add("--orange", "Salt is high", `${fdG(av("na"))} a day, limit ${T.na} g.`);
  if (T.fi) { const v = av("fi"); add(v >= T.fi ? "--green" : "--cyan", v >= T.fi ? "Fibre goal reached" : "A little more fibre", `${fdG(v)} a day, goal ${T.fi} g.`); }
  return out.length ? `<section class="sec" id="fdHab"><div class="sh"><h2>Your Food Habits</h2><span class="hacc">Last 7 days</span></div><div class="group">${out.join("")}</div><p class="gf">${n < 5 ? `Only ${n} full day${n > 1 ? "s" : ""} so far, too short to show a trend. ` : ""}Days with fewer than 3 meals saved are left out. General guidance, not medical advice.</p></section>` : "";
}
function fdHTML() {
  const d = fdDay && fdDay <= today() ? fdDay : today(), L = fdOf(d), D = fdDays(), nm = d === today() ? "Today" : d === daysAgo(1) ? "Yesterday" : fmtD(d, { weekday: "long" });
  return `<div id="fdTop"><div class="fdn"><button data-fdgo="${fdShift(d, -1)}" aria-label="Day before">${sv('<path d="M15 5l-7 7 7 7"/>')}</button><b>${nm}, ${fmtD(d, { day: "numeric", month: "long" })}</b><button data-fdgo="${fdShift(d, 1)}" aria-label="Next day"${d >= today() ? " disabled" : ""}>${sv('<path d="M9 5l7 7-7 7"/>')}</button></div>
    ${L.length ? fdDayCard(d, L) : ""}
    <section class="sec"><div class="sh"><h2>Meals</h2><span class="hacc">${L.length ? L.length + " saved" : ""}</span></div><div class="group">${L.length ? L.map(fdRow).join("") : emptyCell("No meals saved", d === today() ? "Tell Claude what you ate and it shows up here." : "Nothing was saved for this day.")}</div>
    ${L.length ? `<p class="gf">Sent by Claude from what you said. All figures are estimates.</p>` : ""}</section>
    ${D.length ? fdHabits(D) + fdBody(D) : ""}</div>`;
}
function fdOpen(id) {
  const m = S.food?.[id]; if (!m || m.del) return; fdArm = "";
  const row = (a, b) => `<div class="cell"><span class="ct"><span class="t1">${a}</span></span><span class="acc">${b}</span></div>`;
  $("foodTtl").textContent = (FT.find(x => x[0] === m.type) || FT[3])[1];
  $("foodBody").innerHTML = `<div class="fdh"><h2>${esc(m.name)}</h2><span class="t2">${fmtD(m.d, { weekday: "long", day: "numeric", month: "long" })} · ${fdTime(m.t)}</span></div>
    ${m.kcal != null ? `<div class="fdk fdp"><span class="n">${fdN(m.kcal)}<small>kcal</small></span>${m.lo != null && m.hi != null ? `<span>range ${fdN(m.lo)}–${fdN(m.hi)}</span>` : ""}</div>` : ""}
    <div class="group">${[["Protein", "p"], ["Carbs", "c"], ["Sugar", "su"], ["Fibre", "fi"], ["Fat", "f"], ["Saturated fat", "sf"], ["Salt", "na"]].filter(x => m[x[1]] != null).map(([n, k]) => row(n, r1(m[k]) + " g")).join("")}</div>
    ${m.foods?.length ? `<div class="lh">What you ate</div><div class="group">${m.foods.map(x => row(esc(x.n), esc(x.q || ""))).join("")}</div>` : ""}
    <p class="lf">${m.sure ? `How sure: ${esc(m.sure)}. ` : ""}${esc(m.note || "")} To correct it, tell Claude what was different.</p>
    <div class="group"><button class="cell delrow" id="fdDel" data-id="${esc(id)}">Remove Meal</button></div>`;
  openSheet("food"); $("foodBody").scrollTop = 0;
}
const _dietFd = renderDiet; renderDiet = function () { _dietFd(); $("healthBody").insertAdjacentHTML("afterbegin", fdHTML()); };

document.addEventListener("click", e => {
  const t = e.target.closest("[data-fdgo],[data-food],#fdDel,#closeFood"); if (!t) return;
  if (t.id === "closeFood") return closeSheets();
  if (t.dataset.fdgo) { fdDay = t.dataset.fdgo; renderAll(); return; }
  if (t.dataset.food) return fdOpen(t.dataset.food);
  if (t.id === "fdDel") {
    if (fdArm !== t.dataset.id) { fdArm = t.dataset.id; t.textContent = "Tap Again to Remove"; return; }
    S.food[t.dataset.id] = { id: t.dataset.id, del: 1, u: Date.now() }; save(); closeSheets(); renderAll(); toast("Meal removed");
  }
});
setTimeout(fdPull, 2000); setInterval(fdPull, 15 * 6e4);
document.addEventListener("visibilitychange", () => { if (!document.hidden) fdPull(); });
renderAll();
