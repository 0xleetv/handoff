const PC = "/pc"; // same-origin proxy to the local PowerContext Server
const state = { scope: localStorage.getItem("handoff.scope") || "" };

/* switching mobile <-> desktop view makes the browser reload the page; a reload inside the
   same session lands settled: same tab, same typed text, no intro replay */
const DKEY="handoff.draft"; let draft={};
try{ draft=JSON.parse(localStorage.getItem(DKEY)||"{}")||{} }catch(e){ draft={} }
if (sessionStorage.getItem("handoff.seen")) document.documentElement.classList.add("settled");
sessionStorage.setItem("handoff.seen","1");
(function restoreDraft(){
  try{
    if (draft.fields) for (const id in draft.fields){ const el=document.getElementById(id); if (el) el.value=draft.fields[id]; }
    if (draft.tab==="pickup") switchTab("pickup");
  }catch(e){}
})();

const KINDS = { "f-goal":"goal", "f-decided":"decision", "f-next":"next-step",
                "f-constraint":"constraint", "f-source":"source" };

async function pc(path, body, _healed) {
  const r = await fetch(PC + path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const t = await r.text();
  if (!r.ok) {
    /* the Space can restart and mint a fresh demo scope; heal a stale one once */
    if (!_healed && t.indexOf("scope_not_found") !== -1) {
      localStorage.removeItem("handoff.scope"); state.scope = "";
      try {
        const s = await fetch("/scope.json?cb=" + Date.now()).then(x => x.ok ? x.json() : null);
        if (s && s.scope_id) { state.scope = s.scope_id; localStorage.setItem("handoff.scope", state.scope); scopeLine(); }
      } catch (e) {}
      if (body && typeof body === "object" && "scope_id" in body) body.scope_id = state.scope;
      return pc(path, body, true);
    }
    throw new Error(t);
  }
  try { return JSON.parse(t); } catch (e) { return t; }
}

/* demo scope handed over by the host (scope.json), so a visitor needs zero setup */
fetch("/scope.json?cb=" + Date.now()).then(r => r.ok ? r.json() : null).then(d => {
  if (d && d.scope_id && d.scope_id !== state.scope) {
    state.scope = d.scope_id; localStorage.setItem("handoff.scope", state.scope); scopeLine();
  }
}).catch(() => {});

/* ---------- tabs ---------- */
document.getElementById("tab-handoff").onclick = () => switchTab("handoff");
document.getElementById("tab-pickup").onclick = () => switchTab("pickup");
function showScreen(n){ n.classList.remove("hidden"); n.classList.remove("enter"); void n.offsetWidth; n.classList.add("enter"); }
function switchTab(which) {
  state.tab=which; saveDraft();
  for (const id of ["handoff","pickup"]) document.getElementById("tab-"+id).classList.toggle("active", id===which);
  const next=document.getElementById("screen-"+which);
  const cur=document.querySelector(".screen:not(.hidden)");
  if (cur && cur!==next) {
    cur.classList.add("leave");
    setTimeout(()=>{ cur.classList.add("hidden"); cur.classList.remove("leave"); showScreen(next); }, 230);
  } else showScreen(next);
  if (which === "pickup") showPickup();
}
/* brand letters: blue that fades into white across the word, each letter glowing blue into the white */
(function(){
  const el=document.getElementById("brand"); if(!el) return;
  const from=[0x1d,0x5e,0xff], to=[0xf4,0xf7,0xff], text=[...el.textContent];
  el.innerHTML=text.map((c,i)=>{ const t=text.length>1?i/(text.length-1):0;
    const col="rgb("+from.map((f,k)=>Math.round(f+(to[k]-f)*t)).join(",")+")";
    return '<span style="color:'+col+';animation-delay:'+(0.05+i*0.055).toFixed(2)+'s;text-shadow:0 0 16px rgba(29,94,255,'+(0.55-0.35*t).toFixed(2)+')">'+c+"</span>";
  }).join("");
})();

/* field labels: the same blue-into-white treatment as the brand word, letter by letter */
(function(){
  document.querySelectorAll("#handoff-form > label").forEach(function(lab){
    const tn=lab.firstChild; if(!tn||tn.nodeType!==3) return;
    const txt=tn.nodeValue.trim(); if(!txt) return;
    const from=[0x1d,0x5e,0xff], to=[0xf4,0xf7,0xff], chars=[...txt];
    const span=document.createElement("span"); span.className="flabel";
    span.innerHTML=chars.map((ch,i)=>{const t=chars.length>1?i/(chars.length-1):0;
      const col="rgb("+from.map((f,k)=>Math.round(f+(to[k]-f)*t)).join(",")+")";
      return '<span style="color:'+col+';text-shadow:0 0 14px rgba(29,94,255,'+(0.5-0.3*t).toFixed(2)+')">'+ch+"</span>";}).join("");
    lab.replaceChild(span,tn);
  });
})();

/* ---------- scope ---------- */
function ensureScope() {
  if (state.scope) return true;
  const v = prompt("Scope ID to store the handoff in (create one with: powercontext scope create --title handoff-demo)");
  if (!v) return false;
  state.scope = v.trim(); localStorage.setItem("handoff.scope", state.scope);
  scopeLine(); return true;
}
function scopeLine(){ const el=document.getElementById("scope-line");
  if (state.scope) { el.innerHTML='<span class="dot"></span>memory linked'; el.title="scope "+state.scope; }
  else { el.textContent="no scope set"; el.title=""; } }
document.getElementById("scope-line").onclick = () => {
  const v = prompt("Scope ID", state.scope);
  if (v !== null) { state.scope = v.trim(); localStorage.setItem("handoff.scope", state.scope); scopeLine(); }
};
scopeLine();

/* ---------- helpers ---------- */
const cite = (art) => [{ kind: "artifact",
  artifact_ref: { family: art.family || "atomic-memory", artifact_id: art.artifact_id, revision: art.revision } }];
const esc = (s) => s.replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const row = (label, text) => '<div class="row"><b>' + label + '</b><span>' + esc(text) + '</span></div>';

/* ---------- HAND OFF ---------- */
document.getElementById("handoff-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!ensureScope()) return;
  const out = document.getElementById("seal-result");
  out.classList.add("hidden");
  /* the seal button becomes its own progress: a spinning ring plus how far the seal
     has come, so nobody clicks and waits blind; when it lands, the card pops in */
  const sealBtn = document.querySelector("#handoff-form .cta");
  const sealLabel = sealBtn.textContent;
  const sealStep = (t) => { sealBtn.classList.add("sealing"); sealBtn.disabled = true;
    sealBtn.innerHTML = '<span class="spin"></span><span>' + esc(t) + "</span>"; };
  const sealDone = () => { sealBtn.classList.remove("sealing"); sealBtn.disabled = false; sealBtn.textContent = sealLabel; };
  let totalLines = 0;
  for (const id of Object.keys(KINDS)) {
    const el = document.getElementById(id);
    if (el) totalLines += el.value.split("\n").map(s => s.trim()).filter(Boolean).length;
  }
  const lines = { goal:[], decision:[], "next-step":[], constraint:[], source:[] };
  try {
    // 1. every line becomes one versioned memory in the Scope
    let done = 0;
    for (const [id, kind] of Object.entries(KINDS)) {
      const el = document.getElementById(id);
      if (!el) continue; /* a section the current layout does not show */
      const raw = el.value.trim();
      for (const line of raw.split("\n").map(s => s.trim()).filter(Boolean)) {
        sealStep("Sealing " + (done + 1) + "/" + totalLines);
        const r = await pc("/v1/memory/remember", { scope_id: state.scope, kind, text: line, reason: "handoff card" });
        lines[kind].push({ text: line, artifact: r.records[0].artifact });
        done++;
      }
    }
    if (!lines.decision.length && !lines.constraint.length && !lines["next-step"].length && !lines.goal.length) {
      out.classList.remove("hidden");
      out.innerHTML = "<h3>Nothing to seal</h3><div class='muted'>All fields empty.</div>";
      return;
    }
    // 2. build the handoff content from those memories and commit it
    const stmt = (l) => ({ text: l.text, citations: cite(l.artifact) });
    const stateStmts = lines.decision.map(stmt);
    const omissions = lines.constraint.map(l => ({ text: l.text, citation: cite(l.artifact)[0] }));
    let nextAction = null;
    if (lines["next-step"].length) {
      const l = lines["next-step"][0];
      nextAction = { text: l.text, citations: cite(l.artifact) };
    }
    const objective = lines.goal.length ? lines.goal[0].text
      : (stateStmts[0] ? stateStmts[0].text : (nextAction ? nextAction.text : "Session ended"));
    if (!stateStmts.length) {
      const fallback = lines.goal[0] || lines["next-step"][0];
      stateStmts.push({ text: objective, citations: cite(fallback.artifact) });
    }
    const disposition = document.getElementById("f-disposition").value;
    sealStep("Committing the revision\u2026");
    const committed = await sealCommit({
      schema: "powercontext.prepared-handoff.v1",
      scope_id: state.scope,
      content: {
        schema: "powercontext.handoff.v1",
        objective, state: stateStmts, disposition, next_action: nextAction, omissions
      }
    });
    // 3. show the sealed card
    sealDone();
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Sealed, revision " + (committed.reference ? committed.reference.revision : "?") + "</h3>" +
      '<div class="row"><b>objective</b><span>' + esc(objective) + "</span></div>" +
      stateStmts.map(s => row("decided", s.text)).join("") +
      omissions.map(o => row("constraint", o.text)).join("") +
      (nextAction ? '<div class="row"><b>next step</b><span>' + esc(nextAction.text) + "</span></div>" : "") +
      '<div class="row"><b>state</b><span>' + esc(disposition) + "</span></div>" +
      '<div class="muted">Saved as versioned PowerContext memory. The next session picks it up on the Pick up tab.</div>';
  } catch (err) {
    sealDone();
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Failed</h3><div class='muted'>" + esc(String(err.message || err)) + "</div>";
  }
};

/* re-seal safety: committing over an existing handoff needs that handoff's current
   revision as the base; a stale base is rejected as revision_conflict, so read the
   live head first and retry once on a conflict */
async function currentHandoffBase() {
  try {
    const rep = await pc("/v1/handoff-reports/get", { selection: { mode: "exact", scope_ids: [state.scope] } });
    const sc = rep.report && rep.report.scopes && rep.report.scopes[0];
    if (sc && sc.handoff && sc.handoff.artifact) return sc.handoff.artifact;
  } catch (e) {}
  return null;
}
async function sealCommit(handoffObj) {
  handoffObj.base = await currentHandoffBase();
  try {
    return await pc("/v1/handoff/commit", { scope_id: state.scope, handoff: handoffObj });
  } catch (err) {
    if (String((err && err.message) || err).indexOf("revision_conflict") === -1) throw err;
    handoffObj.base = await currentHandoffBase();
    return await pc("/v1/handoff/commit", { scope_id: state.scope, handoff: handoffObj });
  }
}

/* ---------- PICK UP ---------- */
async function showPickup() {
  if (!state.scope) { renderEmpty(); return; }
  try {
    const rep = await pc("/v1/handoff-reports/get", { selection: { mode: "exact", scope_ids: [state.scope] } });
    const sc = rep.report && rep.report.scopes && rep.report.scopes[0];
    if (sc && sc.content) return renderHandoff(sc.content);
  } catch (e) { /* fall through to memory view */ }
  const data = await pc("/v1/memory/entries/list", { scope_id: state.scope });
  renderMemoryCard(data.entries || []);
}
function renderEmpty() {
  const card = document.getElementById("card");
  card.classList.remove("hidden");
  card.innerHTML = "<h3>Pick up here</h3><div class='muted'>No scope set yet. Seal a handoff first.</div>";
}
function dispositionBadge(d) {
  const map = { continuable: "continuable", blocked: "blocked", complete: "complete" };
  return '<span class="badge ' + (map[d] || "") + '">' + esc(d || "unknown") + "</span>";
}
async function renderHandoff(c) {
  const card = document.getElementById("card");
  card.classList.remove("hidden");
  /* the versioned memory behind the card: every sealed line, deduped, with its kind */
  let log = "";
  try {
    const data = await pc("/v1/memory/entries/list", { scope_id: state.scope });
    const seen = {};
    const entries = (data.entries || []).filter(e => {
      if (!e || !e.text) return false;
      const key = (e.kind || "") + "|" + e.text;
      if (seen[key]) return false;
      seen[key] = true; return true;
    });
    if (entries.length) {
      log = '<div class="log"><span class="loghead">Versioned memory</span>' + entries.map(e =>
        '<div class="logline"><span class="k">' + esc(e.kind || "memory") + '</span><span class="t">' + esc(e.text) + "</span></div>"
      ).join("") + "</div>";
    }
  } catch (e2) { /* the handoff rows stand on their own */ }
  card.innerHTML = "<h3>Pick up here " + dispositionBadge(c.disposition) + "</h3>" +
    '<div class="row"><b>objective</b><span>' + esc(c.objective) + "</span></div>" +
    (c.state || []).map(s => row("decided", s.text)).join("") +
    (c.omissions || []).map(o => row("constraint", o.text)).join("") +
    (c.next_action ? '<div class="row"><b>next step</b><span>' + esc(c.next_action.text) + "</span></div>" : "") +
    '<div class="muted">Straight from the PowerContext handoff artifact.</div>' + log;
}
function renderMemoryCard(entries) {
  const card = document.getElementById("card");
  card.classList.remove("hidden");
  if (!entries.length) { card.innerHTML = "<h3>Pick up here</h3><div class='muted'>Empty memory. Seal a handoff first.</div>"; return; }
  const byKind = {};
  for (const e of entries) (byKind[e.kind] = byKind[e.kind] || []).push(e.text);
  card.innerHTML = "<h3>Pick up here</h3>" +
    ["goal","decision","next-step","constraint","source"]
      .filter(k => byKind[k])
      .map(k => '<div class="row"><b>' + k + '</b><span>' + esc(byKind[k].join("\n")) + "</span></div>").join("");
}

document.getElementById("q-go").onclick = async () => {
  if (!ensureScope()) return;
  const q = document.getElementById("q").value.trim();
  if (!q) return showPickup();
  const r = await pc("/v1/memory/search", { scope_id: state.scope, query: q, limit: 8 });
  renderMemoryCard((r.hits || []).map(h => h.memory));
};

/* draft persistence: typed text and the open tab survive a reload, so a view switch loses nothing */
function saveDraft(){
  try{
    const f={};
    for (const id of ["f-goal","f-decided","f-next","f-constraint","f-disposition","q"]) {
      const el=document.getElementById(id); if (el) f[id]=el.value;
    }
    localStorage.setItem(DKEY, JSON.stringify({ tab: state.tab||"handoff", fields: f }));
  }catch(e){}
}
document.addEventListener("input",e=>{ const t=e.target;
  if (t && (((t.id||"").indexOf("f-")===0) || t.id==="q")) saveDraft(); });
document.addEventListener("change",e=>{ const t=e.target;
  if (t && (((t.id||"").indexOf("f-")===0) || t.id==="q")) saveDraft(); });
