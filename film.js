/* Matcheck demo · film review: pick a round, tag yourself, mark and correct exchanges, choose a focus. */
(function(){
"use strict";
const $ = id => document.getElementById(id);
const v = $("fVideo");
const KEY = "matcheck.demo.reviews.v1";
const TYPES = { feet: "Stood up from guard", pass: "Guard passed", unclear: "Unclear", note: "Note" };
const MAX_TRIM = 600;
const clock = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

let R = null, pendingOpen = null, url = null, replay = null, half = false, loopOn = false, selId = null, practiceId = null, undo = [], aiAbort = null, scanning = false;

/* ---------- storage (annotations only, never video) ---------- */
function loadAll(){ try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (_){ return []; } }
function persist(){ if (!R) return; try { const all = loadAll().filter(x => x.id !== R.id); all.unshift(R); localStorage.setItem(KEY, JSON.stringify(all.slice(0, 20))); } catch (_){} }
function removeReview(id){ try { localStorage.setItem(KEY, JSON.stringify(loadAll().filter(x => x.id !== id))); } catch (_){} }
function edit(fn){ undo.push(JSON.stringify(R.moments)); if (undo.length > 40) undo.shift(); fn(); persist(); render(); }
const author = () => $("fAuthor").value === "coach" ? "coach" : "athlete";
const who = a => a === "coach" ? "Coach" : a === "ai" ? "AI" : "Athlete";

/* ---------- start panel ---------- */
function renderSaved(){
  const all = loadAll(), box = $("fSavedList");
  $("fSaved").hidden = !all.length; box.textContent = "";
  all.forEach(r => {
    const row = el("div", "rev");
    const n = r.moments.filter(m => m.status === "confirmed").length;
    row.appendChild(el("span", null, new Date(r.date).toLocaleDateString([], { month: "short", day: "numeric" }) + " · " + r.file.name + " · " + n + " confirmed"));
    const open = el("button", "ghost", "Open"); open.type = "button";
    open.onclick = () => { pendingOpen = r; $("fStartMsg").textContent = "Pick the same video: " + r.file.name; $("fFile").value = ""; $("fFile").click(); };
    const del = el("button", "ghost", "Delete"); del.type = "button";
    del.onclick = () => { removeReview(r.id); if (pendingOpen && pendingOpen.id === r.id) pendingOpen = null; $("fStartMsg").textContent = "Review deleted. Your video in Photos is untouched."; renderSaved(); };
    row.appendChild(open); row.appendChild(del); box.appendChild(row);
  });
}
$("fFile").onchange = () => {
  const f = $("fFile").files[0]; if (!f) return;
  if (pendingOpen){
    if (f.name !== pendingOpen.file.name || f.size !== pendingOpen.file.size){ $("fStartMsg").textContent = "That is a different file. This review used " + pendingOpen.file.name + ". Pick that video to reopen it."; $("fFile").value = ""; return; }
    R = pendingOpen; pendingOpen = null;
  } else {
    R = { id: Date.now().toString(36), date: new Date().toISOString(), file: { name: f.name, size: f.size, duration: 0 }, trim: { a: 0, b: 0 }, me: null, moments: [], partial: false, scannedTo: null };
  }
  undo = []; selId = null; practiceId = null; replay = null;
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(f);
  v.onerror = () => { $("fStartMsg").textContent = "This video will not play here. On iPhone, export it as MP4 or MOV (Photos > Share > Save to Files) and try again."; closeReview(false); };
  v.onloadedmetadata = () => {
    const d = isFinite(v.duration) ? v.duration : 0;
    if (!R.file.duration){ R.file.duration = d; R.trim = { a: 0, b: Math.min(d, MAX_TRIM) }; }
    $("fWear").value = R.me && R.me.label ? R.me.label : "";
    $("fStart").hidden = true; $("fWork").hidden = false; $("fStartMsg").textContent = "";
    persist(); render();
  };
  v.src = url; v.load();
};
function closeReview(keepMsg){
  cancelScan();
  try { v.pause(); v.removeAttribute("src"); v.load(); } catch (_){}
  if (url){ URL.revokeObjectURL(url); url = null; }
  R = null; replay = null; $("fFile").value = "";
  $("fWork").hidden = true; $("fStart").hidden = false;
  if (keepMsg !== false) $("fStartMsg").textContent = "";
  renderSaved();
}
$("fClose").onclick = () => closeReview();

/* ---------- playback: replay window, speed, loop ---------- */
function playReplay(m){
  const end = R.trim.b || v.duration || 0;
  replay = { a: Math.max(R.trim.a, m.t - 8), b: Math.min(end, m.t + 4) };
  try { v.currentTime = replay.a; v.playbackRate = half ? 0.5 : 1; v.play().catch(() => {}); } catch (_){}
}
v.addEventListener("timeupdate", () => {
  if (!replay || v.currentTime < replay.b) return;
  if (loopOn){ v.currentTime = replay.a; v.play().catch(() => {}); } else { v.pause(); replay = null; }
});
v.addEventListener("seeking", () => { if (replay && (v.currentTime < replay.a - 0.6 || v.currentTime > replay.b + 0.6)) replay = null; });
v.addEventListener("play", () => { v.playbackRate = half ? 0.5 : 1; $("fDot").hidden = true; });
$("fHalf").onclick = () => { half = !half; v.playbackRate = half ? 0.5 : 1; $("fHalf").classList.toggle("on2", half); };
$("fLoop").onclick = () => { loopOn = !loopOn; $("fLoop").classList.toggle("on2", loopOn); };
$("fUndo").onclick = () => { if (!undo.length) return; R.moments = JSON.parse(undo.pop()); persist(); render(); };

/* ---------- trim and athlete tag ---------- */
$("fTrimA").onclick = () => {
  const t = v.currentTime; if (t >= R.trim.b - 1){ R.trim.b = Math.min(R.file.duration, t + MAX_TRIM); }
  R.trim.a = t; if (R.trim.b - R.trim.a > MAX_TRIM) R.trim.b = R.trim.a + MAX_TRIM; persist(); render();
};
$("fTrimB").onclick = () => {
  const t = v.currentTime;
  if (t <= R.trim.a + 1){ $("fTrimLine").textContent = "The end has to come after the start. Scrub later in the video first."; return; }
  R.trim.b = t; if (R.trim.b - R.trim.a > MAX_TRIM) R.trim.a = R.trim.b - MAX_TRIM; persist(); render();
};
$("fTag").onclick = () => { try { v.pause(); } catch (_){} v.controls = false; $("fTap").hidden = false; };
$("fTap").onclick = e => {
  const r = v.getBoundingClientRect();
  R.me = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, t: v.currentTime, label: $("fWear").value.trim() };
  $("fTap").hidden = true; v.controls = true; persist(); render(); showDot();
};
$("fWear").onchange = () => { if (R && R.me){ R.me.label = $("fWear").value.trim(); persist(); render(); } };
function showDot(){ if (!R || !R.me) return; const d = $("fDot"); d.style.left = (R.me.x * 100) + "%"; d.style.top = (R.me.y * 100) + "%"; d.hidden = false; }

/* ---------- moments ---------- */
document.querySelectorAll("#film [data-add]").forEach(b => { b.onclick = () => {
  if (!R) return; const t = v.currentTime, type = b.dataset.add, id = "m" + Date.now().toString(36);
  edit(() => { R.moments.push({ id, type, t, status: "confirmed", source: author(), confirmedBy: author(), evidence: "", note: "", original: null, focus: null }); });
  selId = id; practiceId = null; render();
}; });
const find = id => R.moments.find(m => m.id === id);

function editorFor(m){
  const box = el("div", "med");
  if (m.source === "ai" && m.evidence) box.appendChild(el("p", null, "AI saw: " + m.evidence));
  if (m.original && (m.original.type !== m.type || Math.abs(m.original.t - m.t) > 0.5)) box.appendChild(el("p", null, "Original suggestion: " + TYPES[m.original.type] + " at " + clock(m.original.t)));
  if (m.status === "confirmed" && m.confirmedBy) box.appendChild(el("p", null, "Confirmed by " + who(m.confirmedBy).toLowerCase()));

  const row1 = el("div", "btns three");
  const mk = (label, fn, cls) => { const b = el("button", cls || "ghost", label); b.type = "button"; b.onclick = ev => { ev.stopPropagation(); fn(); }; return b; };
  row1.appendChild(mk("− 1 s", () => edit(() => { m.t = Math.max(0, m.t - 1); })));
  row1.appendChild(mk("Set to now", () => edit(() => { m.t = v.currentTime; })));
  row1.appendChild(mk("+ 1 s", () => edit(() => { m.t = m.t + 1; })));
  box.appendChild(row1);

  const row2 = el("div", "btns");
  const sel = el("select"); sel.setAttribute("aria-label", "Relabel");
  Object.keys(TYPES).forEach(k => { const o = el("option", null, TYPES[k]); o.value = k; if (k === m.type) o.selected = true; sel.appendChild(o); });
  sel.onclick = ev => ev.stopPropagation();
  sel.onchange = () => edit(() => { m.type = sel.value; });
  row2.appendChild(sel);
  if (m.status !== "confirmed") row2.appendChild(mk("Accept", () => edit(() => { m.status = "confirmed"; m.confirmedBy = author(); }), "pri"));
  else if (m.source === "ai") row2.appendChild(mk("Reject", () => edit(() => { m.status = "rejected"; })));
  else row2.appendChild(mk("Delete", () => { edit(() => { R.moments = R.moments.filter(x => x.id !== m.id); }); selId = null; render(); }));
  box.appendChild(row2);
  if (m.source === "ai" && m.status === "pending"){ const r = el("div", "btns"); r.style.gridTemplateColumns = "1fr"; r.appendChild(mk("Reject", () => edit(() => { m.status = "rejected"; }))); box.appendChild(r); }

  const note = el("input"); note.type = "text"; note.placeholder = "Note for class, e.g. ask about the grip"; note.maxLength = 140; note.value = m.note || ""; note.style.marginTop = "8px";
  note.onclick = ev => ev.stopPropagation();
  note.onchange = () => edit(() => { m.note = note.value.trim(); });
  box.appendChild(note);

  if (m.status === "confirmed" && (m.type === "feet" || m.type === "pass")){
    const r = el("div", "btns"); r.style.gridTemplateColumns = "1fr";
    r.appendChild(mk(m.focus ? "Change practice focus" : "Practice this", () => { practiceId = practiceId === m.id ? null : m.id; render(); }, "pri"));
    box.appendChild(r);
    if (practiceId === m.id) box.appendChild(practiceFor(m));
  }
  if (m.focus) box.appendChild(el("p", null, focusLine(m))).style.margin = "8px 0 0";
  return box;
}
function focusLine(m){
  const f = m.focus;
  let s = "Practice focus (" + who(f.author).toLowerCase() + (f.approved ? ", coach-approved" : "") + "): " + f.text;
  if (f.set) s += " · Drill result: " + f.set.summary;
  return s;
}
function practiceFor(m){
  const box = el("div"); box.style.marginTop = "8px";
  const save = (kind, text) => edit(() => { const a = author(); m.focus = { kind, text, author: a, approved: a === "coach", set: null }; });
  const mk = (label, fn) => { const b = el("button", "ghost", label); b.type = "button"; b.style.marginTop = "6px"; b.onclick = ev => { ev.stopPropagation(); fn(); }; return b; };
  if (m.type === "feet"){
    box.appendChild(el("p", null, "Technical stand-up · 5 reps · base width. You set a fresh reference facing the camera. This clip's angle cannot be the target."));
    box.appendChild(mk("Start the live drill", () => { save("drill", "Technical stand-up, 5 reps, base width"); practiceId = null; try { v.pause(); } catch (_){} window.mc.startLinkedDrill({ reviewId: R.id, momentId: m.id, t: m.t }); }));
    box.appendChild(mk("Save as a class note instead", () => { save("note", "Compare finishing stance with coach"); practiceId = null; render(); }));
  } else {
    box.appendChild(el("p", null, "Which matters more for this pass? Neither starts the stance check."));
    box.appendChild(mk("Class note: keep my guard before the pass", () => { save("note", "Retain guard before the pass"); practiceId = null; render(); }));
    box.appendChild(mk("Class note: escape after the pass", () => { save("note", "Escape side control or mount after the pass"); practiceId = null; render(); }));
  }
  return box;
}

/* ---------- render ---------- */
function summaryLines(){
  const conf = R.moments.filter(m => m.status === "confirmed").sort((a, b) => a.t - b.t);
  const feet = conf.filter(m => m.type === "feet"), pass = conf.filter(m => m.type === "pass"), unclear = conf.filter(m => m.type === "unclear");
  const pending = R.moments.filter(m => m.status === "pending").length;
  const times = a => a.map(m => clock(m.t)).join(", ");
  const count = n => n === 1 ? "once" : n === 2 ? "twice" : n + " times";
  const L = [];
  if (feet.length) L.push("You stood up from guard " + count(feet.length) + ": " + times(feet) + "." + (feet.length >= 2 ? " Repeated." : ""));
  if (pass.length) L.push("Your guard was passed " + count(pass.length) + ": " + times(pass) + "." + (pass.length >= 2 ? " Repeated." : ""));
  if (unclear.length) L.push(unclear.length + " unclear exchange" + (unclear.length > 1 ? "s" : "") + ": " + times(unclear) + ".");
  if (pending) L.push(pending + " AI suggestion" + (pending > 1 ? "s" : "") + " waiting for review. Not counted yet.");
  if (R.partial) L.push("The AI scan is partial" + (R.scannedTo != null ? ". It covered up to " + clock(R.scannedTo) : "") + ".");
  let focus;
  if (pass.length >= 2) focus = "Suggested focus: the guard pass. Open one pass and choose keep-guard or escape as a class note.";
  else if (feet.length >= 2) focus = "Suggested focus: compare your finishes at " + times(feet) + " with your coach. Were you adjusting your base or following your opponent? If the stance differs, drill the technical stand-up.";
  else if (feet.length || pass.length) focus = "One confirmed example so far. Two are needed before calling it repeated. You can still practice it.";
  else focus = "No confirmed exchanges yet. Mark moments by hand, or run AI suggestions and review them.";
  L.push(focus);
  conf.filter(m => m.focus).forEach(m => L.push(clock(m.t) + " · " + focusLine(m)));
  conf.filter(m => m.note).forEach(m => L.push(clock(m.t) + " · Note: " + m.note));
  return L;
}
function render(){
  if (!R) return;
  $("fUndo").disabled = !undo.length;
  $("fTrimLine").textContent = "Round: " + clock(R.trim.a) + " to " + clock(R.trim.b) + " · " + R.file.name;
  $("fMeLine").textContent = R.me ? "You: " + (R.me.label || "tagged athlete") + " · tagged at " + clock(R.me.t) + ". Retag after a scramble or cut." : "Not tagged yet. Pause on a clear frame, then tap yourself.";
  const list = $("fList"); list.textContent = "";
  const ms = [...R.moments].sort((a, b) => a.t - b.t);
  $("fEmpty").hidden = ms.length > 0;
  ms.forEach(m => {
    const row = el("div", "mrow");
    row.appendChild(el("span", "tm", clock(m.t)));
    row.appendChild(el("span", "lb", TYPES[m.type] + (m.note ? " · " + m.note : "")));
    row.appendChild(el("span", "chip", who(m.source)));
    row.appendChild(el("span", "chip " + (m.status === "confirmed" ? "c" : m.status === "pending" ? "p" : "x"), m.status === "confirmed" ? "Confirmed" : m.status === "pending" ? "Suggested" : "Rejected"));
    row.onclick = () => { if (selId === m.id){ selId = null; } else { selId = m.id; playReplay(m); } practiceId = null; render(); };
    list.appendChild(row);
    if (selId === m.id) list.appendChild(editorFor(m));
  });
  const rep = $("fReport"); rep.textContent = "";
  summaryLines().forEach(t => rep.appendChild(el("p", null, t)));
}
$("fCopy").onclick = async () => {
  if (!R) return;
  const text = ["Matcheck demo · film review · " + R.file.name, "Round " + clock(R.trim.a) + " to " + clock(R.trim.b) + (R.me && R.me.label ? " · athlete: " + R.me.label : "")].concat(summaryLines(), ["Observations only. Coach judgment is labeled where given."]).join("\n");
  try { await navigator.clipboard.writeText(text); $("fCopy").textContent = "Copied"; } catch (_){ $("fCopy").textContent = "Copy not available here"; }
  setTimeout(() => { $("fCopy").textContent = "Copy summary"; }, 1800);
};

/* ---------- AI suggestions (opt-in, still frames only) ---------- */
const STEP = 2, COLS = 3, ROWS = 2, FW = 384;
const wait = (ms) => new Promise(r => setTimeout(r, ms));
function seekTo(g, t){ return new Promise(res => { let done = false; const fin = () => { if (done) return; done = true; g.removeEventListener("seeked", fin); res(); }; g.addEventListener("seeked", fin); try { g.currentTime = t; } catch (_){ fin(); } setTimeout(fin, 4000); }); }
const toBlob = c => new Promise(res => c.toBlob(b => res(b), "image/jpeg", 0.72));
function cancelScan(){ if (aiAbort){ try { aiAbort.abort(); } catch (_){} } }
$("fCancel").onclick = cancelScan;

function prompt(carry, hasRef){
  const label = R.me && R.me.label ? R.me.label.replace(/["\\]/g, "") : "";
  return [
    "You are reviewing still frames from one Brazilian jiu-jitsu training round, in time order.",
    "Frames are " + STEP + " seconds apart. Each frame has its video time printed in its top-left corner as m:ss.",
    hasRef ? "The first image is a reference: the selected athlete is circled in yellow." + (label ? " The athlete describes themselves as: " + label + "." : "") + " Track only this athlete in the frames that follow."
           : (label ? "The selected athlete describes themselves as: " + label + ". Track only this athlete." : "No athlete was selected. Mark sure_of_athlete false on every event."),
    "Report only these events for the selected athlete:",
    "- return_to_feet: the athlete starts on the bottom with legs engaged in guard, rises, and stays on both feet for about two seconds. time_s is the first frame of stable standing.",
    "- guard_passed: the opponent clears the athlete's legs and settles into side control or mount for about two seconds. time_s is the start of control. Side control to mount is the same pass, not a new one.",
    "- unclear: the pair is hidden or out of frame, or you cannot tell which athlete is which, for a stretch where an event may have happened.",
    "Rules: report only what is visible in the frames. Never invent a transition you cannot see. If in doubt, use unclear or report nothing. An empty list is a good answer.",
    "Situation at the end of the previous frames: " + (carry || "none, this is the start of the round") + ".",
    'Reply with JSON only, in this shape: {"events":[{"type":"return_to_feet","time_s":0,"evidence":"under 15 words on what is visible","sure_of_athlete":true}],"end_state":"one sentence on who is on top, on bottom or standing in the last frame"}'
  ].join("\n");
}
async function runScan(){
  if (!R || scanning) return;
  const msg = t => { $("fAIMsg").textContent = t; };
  if (!$("fConsent").checked){ msg("Tick the box first. Nothing leaves this phone without it."); return; }
  scanning = true; $("fFind").disabled = true; msg("Connecting…");
  let g = null;
  try {
    const use = window.claude && window.claude.use ? window.claude.use("sample") : Promise.resolve(null);
    const sample = await Promise.race([use, wait(15000).then(() => null)]);
    if (!sample){ msg("AI suggestions are not available in this view. Manual marking still works."); return; }
    let lim = {}; try { lim = await sample.limits(); } catch (_){}
    if (!lim || !lim.images){ msg("This view cannot send images to Claude. Manual marking still works."); return; }
    const maxImgs = Math.min(5, Math.max(2, Number(lim.maxImages) || (Number(lim.images) > 1 ? Number(lim.images) : 4)));
    aiAbort = new AbortController(); $("fCancel").disabled = false;
    try { v.pause(); } catch (_){}

    g = document.createElement("video"); g.muted = true; g.playsInline = true; g.setAttribute("playsinline", ""); g.preload = "auto"; g.src = url;
    await new Promise(res => { g.onloadeddata = res; g.onerror = res; setTimeout(res, 8000); g.load(); });
    try { await g.play(); g.pause(); } catch (_){}
    if (!g.videoWidth){ msg("Could not read frames from this video here."); return; }
    const fh = Math.round(FW * g.videoHeight / g.videoWidth);
    const c = document.createElement("canvas"), x = c.getContext("2d");

    let ref = null;
    if (R.me){
      await seekTo(g, R.me.t); c.width = 640; c.height = Math.round(640 * g.videoHeight / g.videoWidth);
      x.drawImage(g, 0, 0, c.width, c.height);
      x.strokeStyle = "#ffd84d"; x.lineWidth = 5; x.beginPath(); x.arc(R.me.x * c.width, R.me.y * c.height, c.width * 0.09, 0, 6.3); x.stroke();
      ref = await toBlob(c);
    }
    const times = []; for (let t = R.trim.a; t <= R.trim.b; t += STEP) times.push(t);
    const perSheet = COLS * ROWS, sheetsPerCall = Math.max(1, maxImgs - (ref ? 1 : 0)), perCall = perSheet * sheetsPerCall;
    let carry = "", added = 0; R.partial = true; R.scannedTo = null;

    for (let i = 0; i < times.length; i += perCall){
      if (aiAbort.signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
      const chunk = times.slice(i, i + perCall), images = ref ? [ref] : [];
      for (let s = 0; s < chunk.length; s += perSheet){
        const part = chunk.slice(s, s + perSheet);
        c.width = FW * COLS; c.height = fh * ROWS; x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
        for (let k = 0; k < part.length; k++){
          if (aiAbort.signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
          await seekTo(g, part[k]);
          const px = (k % COLS) * FW, py = Math.floor(k / COLS) * fh;
          x.drawImage(g, px, py, FW, fh);
          x.fillStyle = "rgba(0,0,0,.75)"; x.fillRect(px, py, 70, 26); x.fillStyle = "#fff"; x.font = "bold 18px sans-serif"; x.fillText(clock(part[k]), px + 6, py + 19);
        }
        images.push(await toBlob(c));
        msg("Reading frames… " + clock(part[part.length - 1]) + " of " + clock(R.trim.b));
      }
      msg("Asking Claude about " + clock(chunk[0]) + " to " + clock(chunk[chunk.length - 1]) + "…");
      const out = await sample.json(prompt(carry, !!ref), { images, signal: aiAbort.signal, cache: false });
      const events = out && Array.isArray(out.events) ? out.events : [];
      carry = out && typeof out.end_state === "string" ? out.end_state.slice(0, 200) : "";
      const map = { return_to_feet: "feet", guard_passed: "pass", unclear: "unclear" };
      const fresh = [];
      events.forEach(e => {
        const type = map[e && e.type], t = Number(e && e.time_s);
        if (!type || !isFinite(t) || t < R.trim.a - STEP || t > R.trim.b + STEP) return;
        if (R.moments.concat(fresh).some(m => m.type === type && Math.abs(m.t - t) <= 3)) return;
        let ev = typeof e.evidence === "string" ? e.evidence.slice(0, 140) : "";
        if (e.sure_of_athlete === false) ev = (ev ? ev + " " : "") + "Athlete uncertain. Confirm who is who.";
        fresh.push({ id: "a" + Date.now().toString(36) + fresh.length + i, type, t, status: "pending", source: "ai", confirmedBy: null, evidence: ev, note: "", original: { type, t }, focus: null });
      });
      R.scannedTo = chunk[chunk.length - 1];
      if (fresh.length){ edit(() => { R.moments.push(...fresh); }); added += fresh.length; } else { persist(); render(); }
    }
    R.partial = false; persist(); render();
    msg(added ? "Scan done. " + added + " suggestion" + (added > 1 ? "s" : "") + " to review in the timeline." : "Scan done. No exchanges suggested. Mark them by hand if you see one.");
  } catch (err){
    const code = err && (err.code || err.name);
    const upTo = R && R.scannedTo != null ? " Covered up to " + clock(R.scannedTo) + "." : "";
    if (code === "AbortError" || (aiAbort && aiAbort.signal.aborted)) msg("Scan cancelled." + upTo + " Your notes are kept.");
    else if (code === "not_granted") msg("AI access was not allowed. Manual marking still works.");
    else if (code === "rate_limited") msg("Claude is rate limited right now." + upTo + " Try again in a few minutes. Your notes are kept.");
    else msg("The scan stopped early." + upTo + " Your notes are kept. You can try again.");
    if (R){ persist(); render(); }
  } finally {
    if (g){ try { g.removeAttribute("src"); g.load(); } catch (_){} }
    scanning = false; aiAbort = null; $("fFind").disabled = false; $("fCancel").disabled = true;
  }
}
$("fFind").onclick = runScan;

/* ---------- link back from a finished live set ---------- */
window.mcFilm = {
  onSetDone(set, summary){
    const l = set.link; if (!l) return;
    const apply = rev => { const m = rev.moments.find(x => x.id === l.momentId); if (m && m.focus){ m.focus.set = { date: set.date, summary }; return true; } return false; };
    if (R && R.id === l.reviewId){ if (apply(R)){ persist(); render(); } return; }
    try { const all = loadAll(); const rev = all.find(x => x.id === l.reviewId); if (rev && apply(rev)) localStorage.setItem(KEY, JSON.stringify(all)); } catch (_){}
  }
};
renderSaved();
})();
