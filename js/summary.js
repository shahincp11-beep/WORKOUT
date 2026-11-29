// Phase 6a – After-workout summary. Opens after Finish, and from Recent → tap (Edit Workout is inside).
// Reads the saved session only (S.sessions[i]); heart rate and calories come from Fitbit (HD.ex session that
// overlaps the workout, else today's 15-min heart rate). Nothing new is stored except t0/t1 and s (sets per exercise).
let SMI = -1;
const smNames = x => [...new Set([...Object.keys(x.s || {}), ...Object.keys(x.w || {}), ...Object.keys(x.r || {}), ...Object.keys(x.x || {})])];
const smGrp = (k, n) => dayByKey(k)?.lib.find(e => e[0] === n)?.[1] || "Other";
const smSets = (x, n) => x.s?.[n] ?? x.r?.[n]?.length ?? 0;
const smVol = (x, n) => { const kg = x.w?.[n], r = x.r?.[n]; return kg && r ? kg * r.reduce((a, b) => a + b, 0) : 0; };
const smVolT = x => smNames(x).reduce((a, n) => a + smVol(x, n), 0);
const smE1 = (x, n) => { const kg = x.w?.[n], r = x.r?.[n]; return kg && r?.length ? kg * (1 + Math.max(...r) / 30) : 0; }; // Epley
const smKg = v => (Math.round(v * 10) / 10).toLocaleString();
const smD = (v, u, dp = 0) => { if (!v) return ""; const s = (v > 0 ? "+" : "−") + (dp ? Math.abs(v).toFixed(dp) : Math.round(Math.abs(v)).toLocaleString()); return `<span class="smd ${v > 0 ? "up" : "dn"}">${s}${u}</span>`; };

// Fitbit: a recorded session overlapping the workout (not walk/swim/run), else today's heart-rate points
function smFit(x) {
  const t0 = x.t0, t1 = x.t1 || (t0 && x.mins ? t0 + x.mins * 6e4 : null), cardio = /walk|hik|treadmill|swim|run/i;
  const e = HD.ex.find(e => { const a = Date.parse(e.start), b = Date.parse(e.stop || e.start) || a;
    return t0 ? a < t1 + 6e5 && b > t0 - 6e5 : cdDay(e) === x.d && !cardio.test((e.type || "") + " " + (e.name || "")); });
  if (e && (e.hr || e.kcal)) return { hr: e.hr, max: e.hrMax, kcal: e.kcal, zones: e.zones, src: "Fitbit workout" };
  if (t0 && HD.hrToday?.d === x.d) {
    const p = HD.hrToday.pts.filter(p => { const t = Date.parse(p[0]); return t >= t0 - 9e5 && t <= t1; });
    if (p.length) return { hr: p.reduce((a, q) => a + q[1], 0) / p.length, max: Math.max(...p.map(q => q[3] || q[1])), src: "Fitbit heart rate" };
  }
  return null;
}
// Personal records against every earlier workout that had the same exercise
function smPRs(i) {
  const x = S.sessions[i], before = S.sessions.filter((y, j) => j !== i && (y.d < x.d || (y.d === x.d && j < i))), out = {};
  smNames(x).forEach(n => {
    const kg = x.w?.[n], e1 = smE1(x, n), prev = before.filter(y => y.w?.[n]); if (!kg || !prev.length) return;
    const pk = Math.max(...prev.map(y => y.w[n])), pe = Math.max(...prev.map(y => smE1(y, n)));
    if (kg > pk) out[n] = `Heaviest weight · ${smKg(kg)} kg (was ${smKg(pk)})`;
    else if (e1 > pe + 0.05 && pe) out[n] = `Best estimated 1-rep max · ${smKg(e1)} kg (was ${smKg(pe)})`;
  });
  return out;
}

function smOpen(i) { SMI = i; smRender(); openSheet("sum"); $("sumBody").scrollTop = 0;
  const x = S.sessions[i]; if (x && x.d === today() && !smFit(x) && typeof hdSync === "function") hdSync(false).then(() => { if ($("sum").classList.contains("open")) smRender(); }); }

function smRender() {
  const i = SMI, x = S.sessions[i]; if (!x) return; const d = dayByKey(x.k), names = smNames(x);
  const prev = S.sessions.slice(0, i).filter(y => y.k === x.k).pop() || S.sessions.filter((y, j) => j !== i && y.k === x.k && y.d < x.d).pop();
  const f = smFit(x), pr = smPRs(i), vol = smVolT(x), tm = x.mins || Object.values(x.x || {}).reduce((a, b) => a + b, 0) || null;
  const when = x.t0 ? new Date(x.t0).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + (x.t1 ? "–" + new Date(x.t1).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") : "";
  $("sumTtl").textContent = d ? dname(d) : "Workout";
  $("sumSub").textContent = fmtD(x.d, { weekday: "short", day: "numeric", month: "short" }) + (when ? " · " + when : "");
  const T = [[G.pulse, "Total Time", "--tint", tm ? Math.round(tm) : null, "min"], [G.check, "Sets", "--green", x.done != null ? `${x.done}/${x.total}` : null, ""],
    [G.bolt, "Volume", "--orange", vol ? Math.round(vol).toLocaleString() : null, "kg"], [G.heart, "Avg Heart Rate", "--red", f?.hr ? Math.round(f.hr) : null, "bpm"],
    [G.heart, "Max Heart Rate", "--pink", f?.max ? Math.round(f.max) : null, "bpm"], [G.flame, "Calories", "--pink", f?.kcal ? Math.round(f.kcal) : null, "kcal"]];
  let h = `<div class="tiles">${T.map(([ic, nm, c, v, u]) => `<div class="mt" style="--c:var(${c})"><span class="mk">${ic}${nm}</span><span class="mv ${v == null ? "none" : ""}">${v ?? "—"}${v != null && u ? `<small>${u}</small>` : ""}</span></div>`).join("")}</div>
    <p class="lf">${f ? "Heart rate from your " + f.src + "." : "Heart rate and calories appear once your Fitbit Air has synced to Google Health. Start an exercise on the Fitbit at the gym for full workout data."}${x.rd ? ` Readiness ${x.rd.sc} · ${esc(x.rd.lv || "")} day.` : ""}</p>`;
  const P = Object.entries(pr);
  if (P.length) h += `<div class="lh">${G.star}Personal Records · ${P.length}</div><div class="group">${P.map(([n, t]) => `<div class="cell"><span class="itile" style="--ic:var(--yellow)">${G.star}</span><span class="ct"><span class="t1">${esc(n)}</span><span class="t2">${t}</span></span></div>`).join("")}</div>`;
  if (prev) { const pt = prev.mins || null, pv = smVolT(prev);
    h += `<div class="lh">vs Last Time · ${fmtD(prev.d, { day: "numeric", month: "short" })}</div><div class="group">
      ${[["Total time", tm ? Math.round(tm) + " min" : "—", tm && pt ? smD(tm - pt, " min") : ""], ["Sets", `${x.done}/${x.total}`, smD(x.done - prev.done, "")], ["Volume", vol ? Math.round(vol).toLocaleString() + " kg" : "—", vol && pv ? smD(vol - pv, " kg") : ""]]
        .map(([a, b, c]) => `<div class="cell"><span class="ct"><span class="t1">${a}</span></span><span class="t2 smv">${b} ${c}</span></div>`).join("")}</div>`; }
  const xs = names.filter(n => x.x?.[n]).sort((a, b) => x.x[b] - x.x[a]), mx = Math.max(1, ...xs.map(n => x.x[n]));
  if (xs.length) h += `<div class="chart" style="margin-top:18px"><div class="chh"><b>Time per Exercise</b><span>${Math.round(xs.reduce((a, n) => a + x.x[n], 0))} min</span></div><div class="zbars smz">${xs.map(n => `<div class="zb" style="--c:var(--tint)"><span>${esc(n)}</span><i><b style="width:${x.x[n] / mx * 100}%"></b></i><em>${x.x[n]} min</em></div>`).join("")}</div></div>`;
  const M = {}; names.forEach(n => { const s = smSets(x, n); if (s) M[smGrp(x.k, n)] = (M[smGrp(x.k, n)] || 0) + s; });
  const ms = Object.entries(M).sort((a, b) => b[1] - a[1]), mm = Math.max(1, ...ms.map(m => m[1]));
  if (ms.length) h += `<div class="chart" style="margin-top:14px"><div class="chh"><b>Muscles Trained</b><span>${ms.length} groups</span></div><div class="zbars smz">${ms.map(([g, s]) => `<div class="zb" style="--c:var(--green)"><span>${esc(g)}</span><i><b style="width:${s / mm * 100}%"></b></i><em>${s} set${s > 1 ? "s" : ""}</em></div>`).join("")}</div></div>`;
  if (f?.zones?.some(Boolean)) h += `<div class="chart" style="margin-top:14px"><div class="chh"><b>Heart Rate Zones</b><span>Fitbit</span></div><div class="zbars">${hdBars({ LIGHT: f.zones[0] / 60, MODERATE: f.zones[1] / 60, VIGOROUS: f.zones[2] / 60, PEAK: f.zones[3] / 60 })}</div></div>`;
  if (names.length) h += `<div class="lh">Exercises</div><div class="group">${names.map(n => { const r = x.r?.[n] || [], kg = x.w?.[n], pk = prev?.w?.[n];
    const t2 = [r.length ? `${r.length} × ${r.join(", ")}` : smSets(x, n) ? smSets(x, n) + " sets" : "", kg ? smKg(kg) + " kg" : "", x.x?.[n] ? x.x[n] + " min" : ""].filter(Boolean).join(" · ");
    return `<div class="cell"><span class="ct"><span class="t1">${esc(n)}</span><span class="t2">${esc(smGrp(x.k, n))}${t2 ? " · " + t2 : ""}</span></span>${kg && pk ? `<span class="t2 smv">${smD(kg - pk, " kg", 1) || "same kg"}</span>` : ""}</div>`; }).join("")}</div>`;
  h += `<div class="group" style="margin-top:18px"><button class="cell action" id="smEdit"><span class="lbl">Edit Workout</span></button></div><p class="lf">Correct the date, times, sets, reps or kg, or delete this workout.</p><div style="height:20px"></div>`;
  $("sumBody").innerHTML = h;
}
document.addEventListener("click", e => {
  const id = e.target.closest("button")?.id;
  if (id === "closeSum") closeSheets();
  if (id === "smEdit") { const i = SMI; closeSheets(); setTimeout(() => gyEditSess(i), 280); }
});
