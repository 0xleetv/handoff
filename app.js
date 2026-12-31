const PC = "/pc"; // same-origin proxy to the local PowerContext Server
const state = { scope: localStorage.getItem("handoff.scope") || "" };

const KINDS = { "f-goal":"goal", "f-decided":"decision", "f-next":"next-step",
                "f-constraint":"constraint", "f-source":"source" };

async function pc(path, body) {
  const r = await fetch(PC + path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

/* demo scope handed over by the host (scope.json), so a visitor needs zero setup */
fetch("/scope.json").then(r => r.ok ? r.json() : null).then(d => {
  if (d && d.scope_id && !localStorage.getItem("handoff.scope")) {
    state.scope = d.scope_id; localStorage.setItem("handoff.scope", state.scope); scopeLine();
  }
}).catch(() => {});

/* ---------- tabs ---------- */
document.getElementById("tab-handoff").onclick = () => switchTab("handoff");
document.getElementById("tab-pickup").onclick = () => switchTab("pickup");
function switchTab(which) {
  for (const id of ["handoff","pickup"]) {
    document.getElementById("tab-"+id).classList.toggle("active", id===which);
    document.getElementById("screen-"+id).classList.toggle("hidden", id!==which);
  }
  if (which === "pickup") showPickup();
}

/* ---------- scope ---------- */
function ensureScope() {
  if (state.scope) return true;
  const v = prompt("Scope ID to store the handoff in (create one with: powercontext scope create --title handoff-demo)");
  if (!v) return false;
  state.scope = v.trim(); localStorage.setItem("handoff.scope", state.scope);
  scopeLine(); return true;
}
function scopeLine(){ document.getElementById("scope-line").textContent = state.scope ? "scope: "+state.scope : "no scope set"; }
document.getElementById("scope-line").onclick = () => {
  const v = prompt("Scope ID", state.scope);
  if (v !== null) { state.scope = v.trim(); localStorage.setItem("handoff.scope", state.scope); scopeLine(); }
};
scopeLine();

/* ---------- helpers ---------- */
const cite = (art) => [{ kind: "artifact",
  artifact_ref: { family: art.family || "atomic-memory", artifact_id: art.artifact_id, revision: art.revision } }];
const esc = (s) => s.replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- HAND OFF ---------- */
document.getElementById("handoff-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!ensureScope()) return;
  const out = document.getElementById("seal-result");
  out.classList.add("hidden");
  const lines = { goal:[], decision:[], "next-step":[], constraint:[], source:[] };
  try {
    // 1. every line becomes one versioned memory in the Scope
    for (const [id, kind] of Object.entries(KINDS)) {
      const raw = document.getElementById(id).value.trim();
      for (const line of raw.split("\n").map(s => s.trim()).filter(Boolean)) {
        const r = await pc("/v1/memory/remember", { scope_id: state.scope, kind, text: line, reason: "handoff card" });
        lines[kind].push({ text: line, artifact: r.records[0].artifact });
      }
    }
    if (!lines.decision.length && !lines.constraint.length && !lines["next-step"].length && !lines.goal.length) {
      out.classList.remove("hidden");
      out.innerHTML = "<h3>Nothing to seal</h3><div class='muted'>All fields empty.</div>";
      return;
    }
    // 2. build the handoff content from those memories and commit it
    const stateStmts = [...lines.decision, ...lines.constraint]
      .map(l => ({ text: l.text, citations: cite(l.artifact) }));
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
    const committed = await pc("/v1/handoff/commit", {
      scope_id: state.scope,
      handoff: {
        schema: "powercontext.prepared-handoff.v1",
        scope_id: state.scope,
        base: null,
        content: {
          schema: "powercontext.handoff.v1",
          objective, state: stateStmts, disposition, next_action: nextAction, omissions: []
        }
      }
    });
    // 3. show the sealed card
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Sealed, revision " + (committed.reference ? committed.reference.revision : "?") + "</h3>" +
      '<div class="row"><b>objective</b><span>' + esc(objective) + "</span></div>" +
      stateStmts.map(s => '<div class="row"><b>decided</b><span>' + esc(s.text) + "</span></div>").join("") +
      (nextAction ? '<div class="row"><b>next step</b><span>' + esc(nextAction.text) + "</span></div>" : "") +
      '<div class="row"><b>state</b><span>' + esc(disposition) + "</span></div>" +
      '<div class="muted">Saved as versioned PowerContext memory. The next session picks it up on the Pick up tab.</div>';
  } catch (err) {
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Failed</h3><div class='muted'>" + esc(String(err.message || err)) + "</div>";
  }
};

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
function renderHandoff(c) {
  const card = document.getElementById("card");
  card.classList.remove("hidden");
  card.innerHTML = "<h3>Pick up here " + dispositionBadge(c.disposition) + "</h3>" +
    '<div class="row"><b>objective</b><span>' + esc(c.objective) + "</span></div>" +
    (c.state || []).map(s => '<div class="row"><b>decided</b><span>' + esc(s.text) + "</span></div>").join("") +
    (c.next_action ? '<div class="row"><b>next step</b><span>' + esc(c.next_action.text) + "</span></div>" : "") +
    '<div class="muted">Straight from the PowerContext handoff artifact.</div>';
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
