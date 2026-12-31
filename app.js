const PC = "/pc"; // same-origin proxy to the PowerContext Server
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

// tabs
document.getElementById("tab-handoff").onclick = () => switchTab("handoff");
document.getElementById("tab-pickup").onclick = () => switchTab("pickup");
function switchTab(which) {
  for (const id of ["handoff","pickup"]) {
    document.getElementById("tab-"+id).classList.toggle("active", id===which);
    document.getElementById("screen-"+id).classList.toggle("hidden", id!==which);
  }
  if (which === "pickup") showLatest();
}

// scope setup (asked once, stored locally)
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

// HAND OFF: each filled field becomes one versioned memory in the Scope
document.getElementById("handoff-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!ensureScope()) return;
  const out = document.getElementById("seal-result");
  const saved = [];
  try {
    for (const [id, kind] of Object.entries(KINDS)) {
      const text = document.getElementById(id).value.trim();
      if (!text) continue;
      for (const line of text.split("\n").filter(Boolean)) {
        await pc("/v1/memory/remember", { scope_id: state.scope, kind, text: line, reason: "handoff card" });
        saved.push([kind, line]);
      }
    }
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Sealed</h3>" + (saved.length
      ? saved.map(([k,t]) => `<div class="row"><b>${k}</b><span>${esc(t)}</span></div>`).join("")
      : '<div class="muted">Nothing written: all fields empty.</div>');
  } catch (err) {
    out.classList.remove("hidden");
    out.innerHTML = `<h3>Failed</h3><div class="muted">${esc(String(err.message||err))}</div>`;
  }
};

// PICK UP: the latest entries are the card; search filters them
async function showLatest(){ renderCard(await pc("/v1/memory/entries/list", { scope_id: state.scope })); }
document.getElementById("q-go").onclick = async () => {
  if (!ensureScope()) return;
  const q = document.getElementById("q").value.trim();
  if (!q) return showLatest();
  const r = await pc("/v1/memory/search", { scope_id: state.scope, query: q, limit: 8 });
  renderCard({ entries: (r.hits||[]).map(h => h.memory) });
};

function renderCard(data) {
  const card = document.getElementById("card");
  card.classList.remove("hidden");
  const entries = (data && data.entries) || [];
  if (!entries.length) { card.innerHTML = "<h3>Handoff</h3><div class='muted'>Empty memory. Seal a handoff first.</div>"; return; }
  const byKind = {};
  for (const e of entries) (byKind[e.kind] = byKind[e.kind] || []).push(e.text);
  card.innerHTML = "<h3>Pick up here</h3>" +
    ["goal","decision","next-step","constraint","source"]
      .filter(k => byKind[k])
      .map(k => `<div class="row"><b>${k}</b><span>${esc(byKind[k].join("\n"))}</span></div>`).join("");
}

function esc(s){ return s.replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }
