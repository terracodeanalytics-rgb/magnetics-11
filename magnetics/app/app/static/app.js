/* ═══════════════════════════════════════════════════
   GAIA MAGNETICS — Terracode Analytics
   Professional Geophysics Workspace JS v2
   ═══════════════════════════════════════════════════ */

const headerCandidates = {
  x:   ["x", "easting", "lon", "longitude", "x_coord"],
  y:   ["y", "northing", "lat", "latitude",  "y_coord"],
  mag: ["mag", "magnetic", "magnetic_field", "tmi", "total_field", "mag_value"],
  line:["line", "line_id", "flightline", "profile", "traverse"],
};

const DEFAULT_STATE = {
  projectId: "",
  projectName: "",
  description: "",
  surveyType: "drone",
  dataKind: "raw",
  scenario: "sparse",
  columnMap: { x: "", y: "", mag: "", line: "" },
  outputSpacing: "",
  corrections: { diurnal: true, igrf: true, spike: true, heading: true, lag: true },
  analysis: { method: "hybrid", blend: false, rtp: false, analytic: false, spacing: "" },
  runId: "",
  runOutput: null,
  reportPlan: {
    audience: "technical",
    objective: "",
    findings: "",
    risks: "",
    approved: false,
    approvedAt: "",
  },
  theme: "dark",
  completedSteps: [],
  aiMessages: [],
};

function loadState() {
  try {
    const raw = localStorage.getItem("gaia_state");
    if (!raw) return structuredClone(DEFAULT_STATE);
    return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
  } catch { return structuredClone(DEFAULT_STATE); }
}

function saveState(s) { localStorage.setItem("gaia_state", JSON.stringify(s)); }

let appState = loadState();

function setStatus(id, msg, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.className = "status" + (type ? ` ${type}` : "");
}
function normalizeHeader(n) { return String(n || "").trim().toLowerCase().replaceAll(" ", "_"); }

function parseApiError(text) {
  try { const p = JSON.parse(text); if (p.detail) return typeof p.detail === "string" ? p.detail : JSON.stringify(p.detail); } catch {}
  return text;
}

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(parseApiError(await res.text()));
  return res.json();
}

async function patch(url, body) {
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(parseApiError(await res.text()));
  return res.json();
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(parseApiError(await res.text()));
  return res.json();
}

async function parseCsvHeaders(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const firstLine = text.split(/\r?\n/)[0] || "";
      const headers = firstLine.replace(/^\uFEFF/, "").split(",").map(s => s.trim().replace(/^"|"$/g, "")).filter(s => s.length > 0);
      if (!headers.length) { reject(new Error("Could not detect CSV headers")); return; }
      resolve(headers);
    };
    reader.onerror = () => reject(new Error("Failed to read CSV file"));
    reader.readAsText(file.slice(0, 64 * 1024));
  });
}

function guessHeader(headers, role) {
  const normalized = headers.map(h => normalizeHeader(h));
  for (const c of headerCandidates[role] || []) { const idx = normalized.indexOf(c); if (idx >= 0) return headers[idx]; }
  return role === "line" ? "" : (headers[0] || "");
}

function fillSelect(id, headers, includeNone) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = "";
  if (includeNone) { const o = document.createElement("option"); o.value = ""; o.textContent = "(none)"; el.appendChild(o); }
  headers.forEach(h => { const o = document.createElement("option"); o.value = h; o.textContent = h; el.appendChild(o); });
}

function selectedColumnMap() {
  return {
    x:    document.getElementById("colX")?.value    || "",
    y:    document.getElementById("colY")?.value    || "",
    mag:  document.getElementById("colMag")?.value  || "",
    line: document.getElementById("colLine")?.value || null,
  };
}

/* ── STEP COMPLETION TRACKING ── */
function markStep(step) {
  if (!appState.completedSteps.includes(step)) { appState.completedSteps.push(step); saveState(appState); }
}

function ensureReportPlanShape() {
  const defaults = { audience: "technical", objective: "", findings: "", risks: "", approved: false, approvedAt: "" };
  appState.reportPlan = { ...defaults, ...(appState.reportPlan || {}) };
}

/* ── THEME ── */
function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.body.setAttribute("data-theme", t);
  const label = document.getElementById("themeLabel");
  const icon  = document.getElementById("themeIcon");
  if (label) label.textContent = t === "light" ? "Dark mode" : "Light mode";
  if (icon) {
    if (t === "light") {
      icon.innerHTML = `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`;
    } else {
      icon.innerHTML = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>`;
    }
  }
}

function initTheme() {
  applyTheme(appState.theme);
  const toggle = document.getElementById("themeToggle");
  if (!toggle) return;
  toggle.addEventListener("click", () => {
    appState.theme = appState.theme === "light" ? "dark" : "light";
    applyTheme(appState.theme);
    saveState(appState);
  });
}

/* ── SIDEBAR ── */
function updateSidebar() {
  const page = document.body.dataset.page;

  document.querySelectorAll(".nav-item").forEach(item => {
    const nav = item.getAttribute("data-nav");
    item.classList.remove("active", "done", "locked");
    if (nav === page)                              item.classList.add("active");
    else if (appState.completedSteps.includes(nav)) item.classList.add("done");

    const badge = document.getElementById(`badge-${nav}`);
    if (badge) {
      if (nav === page)                              { badge.textContent = "Active"; badge.className = "step-badge badge-active"; }
      else if (appState.completedSteps.includes(nav)) { badge.textContent = "Done";   badge.className = "step-badge badge-done"; }
      else                                           { badge.textContent = "Next";   badge.className = "step-badge badge-next"; }
    }
  });

  const s1 = document.getElementById("sub-step1");
  if (s1 && appState.projectName) s1.textContent = `${appState.surveyType || "Drone"} · ${appState.dataKind === "pre_corrected" ? "Pre-corrected" : "Raw"}`;

  const s2 = document.getElementById("sub-step2");
  if (s2 && appState.columnMap?.x) s2.textContent = `${appState.scenario || "Sparse"} · ${appState.outputSpacing ? appState.outputSpacing + "m spacing" : "Default spacing"}`;

  const s3 = document.getElementById("sub-step3");
  if (s3 && appState.completedSteps.includes("step3")) {
    const active = [];
    if (appState.corrections.diurnal) active.push("Diurnal");
    if (appState.corrections.igrf)    active.push("IGRF");
    if (appState.corrections.spike)   active.push("Spike");
    if (appState.corrections.heading) active.push("Heading");
    if (appState.corrections.lag)     active.push("Lag");
    s3.textContent = active.join(" · ") || "None";
  }

  const s4 = document.getElementById("sub-step4");
  if (s4 && appState.completedSteps.includes("step4")) {
    const sp = appState.analysis.spacing || appState.outputSpacing;
    s4.textContent = `${appState.analysis.method} · ${sp ? sp + "m" : "Default"}`;
  }

  const s5 = document.getElementById("sub-step5");
  if (s5 && appState.runOutput) {
    const views = ["Heatmap"];
    if (appState.analysis.rtp)     views.push("RTP");
    if (appState.analysis.analytic) views.push("Analytic");
    s5.textContent = views.join(" · ");
  }

  const topName = document.getElementById("topProjectName");
  if (topName) topName.textContent = appState.projectName || "—";
}

/* ── PAGE TRANSITIONS ── */
function initPageTransitions() {
  document.querySelectorAll("a[href^='/']").forEach(link => {
    link.addEventListener("click", e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const href = link.getAttribute("href");
      if (!href) return;
      e.preventDefault();
      document.body.classList.add("page-leave");
      setTimeout(() => { window.location.href = href; }, 160);
    });
  });
}

/* ── AI ASSISTANT (AURORA) ── */
function initAssistant() {
  const askBtn     = document.getElementById("assistantAsk");
  const input      = document.getElementById("assistantInput");
  const messagesEl = document.getElementById("aiMessages");
  const suggestEl  = document.getElementById("aiSuggestions");
  if (!askBtn || !input || !messagesEl) return;

  const page = document.body.dataset.page;

  const hints = {
    step1: ["What project naming convention should I use?", "Difference between raw and pre-corrected data?"],
    step2: ["My CSV has Easting/Northing — will it map correctly?", "What output spacing for 25m line spacing?"],
    step3: ["Which corrections apply to drone surveys?", "When should I skip IGRF removal?"],
    step4: ["Difference between Kriging and ML?", "When should I enable RTP?"],
    step5: ["Explain the anomaly zones in my results", "What does high uncertainty indicate?"],
    step6: ["Draft executive summary", "Summarise results for a non-technical client"],
    step7: ["Which formats does a GIS client need?", "What is the GeoJSON export used for?"],
  };

  if (suggestEl && hints[page]) {
    suggestEl.innerHTML = `<div class="sugg-label">Suggested</div>` +
      hints[page].map(c => `<div class="sugg-chip" data-prompt="${c}">${c}<span class="arrow">→</span></div>`).join("");
    suggestEl.querySelectorAll(".sugg-chip").forEach(chip => {
      chip.addEventListener("click", () => { input.value = chip.dataset.prompt; sendMsg(); });
    });
  }

  if (appState.aiMessages?.length) {
    messagesEl.innerHTML = "";
    appState.aiMessages.forEach(m => appendMsg(m.role, m.text));
  }

  askBtn.addEventListener("click", sendMsg);
  input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(); } });

  /* Toggle panel open/close */
  const toggleBtn = document.getElementById("assistantToggle");
  const panel     = document.getElementById("assistantPanel");
  if (toggleBtn && panel) {
    toggleBtn.addEventListener("click", () => {
      panel.style.display = panel.style.display === "none" ? "" : "none";
    });
  }

  async function sendMsg() {
    const prompt = input.value.trim();
    if (!prompt) return;
    appendMsg("user", prompt);
    appState.aiMessages.push({ role: "user", text: prompt });
    input.value = "";
    try {
      const data = await post("/api/ai/assistant", { prompt, step: page, run_id: appState.runId || null });
      appendMsg("assistant", data.reply);
      appState.aiMessages.push({ role: "assistant", text: data.reply });
    } catch (err) {
      appendMsg("assistant", "Error: " + err.message);
    }
    saveState(appState);
  }

  function appendMsg(role, text) {
    const div = document.createElement("div");
    div.className = `msg ${role === "user" ? "user" : "assistant"}`;
    div.innerHTML = `<div class="msg-role">${role === "user" ? "YOU" : "AURORA"}</div><div class="msg-body">${escapeHtml(text)}</div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
}

function escapeHtml(s) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

/* ── DASHBOARD ── */
function renderDashboard() {
  const cards       = document.getElementById("projectCards");
  const btn         = document.getElementById("newProjectBtn");
  const btn2        = document.getElementById("newProjectBtn2");
  const searchInput = document.getElementById("projectSearch");
  const dateInput   = document.getElementById("projectDate");
  const clearBtn    = document.getElementById("clearFilters");
  if (!cards || !btn) return;

  async function renderCards() {
    let projects = [];
    try { projects = await getJson("/api/projects"); } catch (e) { setStatus("dashboardStatus", e.message); return; }

    /* Update stats */
    const statTotal    = document.getElementById("statTotal");
    const statActive   = document.getElementById("statActive");
    const statComplete = document.getElementById("statComplete");
    if (statTotal)    statTotal.textContent    = projects.length;
    if (statActive)   statActive.textContent   = projects.filter(p => p.status === "active").length;
    if (statComplete) statComplete.textContent = projects.filter(p => p.status === "complete").length;

    const sv = (searchInput?.value || "").trim().toLowerCase();
    const dv = dateInput?.value || "";
    const filtered = projects.filter(p => {
      const byName = !sv || p.name.toLowerCase().includes(sv);
      const byDate = !dv || (p.created_at || "").startsWith(dv);
      return byName && byDate;
    });

    if (!filtered.length) {
      cards.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 0">
        <div style="font-size:40px;opacity:.2;margin-bottom:12px">📡</div>
        <p class="helper">No projects found. Create your first survey to get started.</p>
      </div>`;
      return;
    }

    cards.innerHTML = filtered.map(p => `
      <article class="project-card">
        <div class="project-card-accent"></div>
        <div style="padding-left:8px">
          <h3>${escapeHtml(p.name)}</h3>
          <span class="project-badge">${p.status}</span>
          <div class="project-meta">
            <div class="project-meta-row">
              <span style="opacity:.5">📅</span>
              <span>${new Date(p.created_at).toLocaleDateString("en-GB", { day:"numeric", month:"short", year:"numeric" })}</span>
            </div>
            ${p.description ? `<div class="project-meta-row"><span style="opacity:.5">📝</span><span>${escapeHtml(p.description.slice(0,60))}${p.description.length>60?"…":""}</span></div>` : ""}
          </div>
          <button class="resume-btn" data-pid="${p.id}" data-pname="${escapeHtml(p.name)}">Resume Survey →</button>
        </div>
      </article>
    `).join("");

    cards.querySelectorAll(".resume-btn").forEach(rb => {
      rb.addEventListener("click", () => {
        appState.projectId   = rb.dataset.pid;
        appState.projectName = rb.dataset.pname;
        saveState(appState);
        window.location.href = "/step/2";
      });
    });
  }

  renderCards();
  searchInput?.addEventListener("input", renderCards);
  dateInput?.addEventListener("change", renderCards);
  clearBtn?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    if (dateInput)   dateInput.value   = "";
    renderCards();
  });
  btn.addEventListener("click", () => { window.location.href = "/step/1"; });
  if (btn2) btn2.addEventListener("click", () => { window.location.href = "/step/1"; });
}

/* ── STEP 1 ── */
function initStep1() {
  const name    = document.getElementById("projectName");
  const desc    = document.getElementById("projectDescription");
  const survey  = document.getElementById("surveyType");
  const kind    = document.getElementById("dataKind");
  const saveBtn = document.getElementById("saveSetupBtn");
  if (!name || !desc || !survey || !kind || !saveBtn) return;

  name.value   = appState.projectName || "";
  desc.value   = appState.description || "";
  survey.value = appState.surveyType  || "drone";
  kind.value   = appState.dataKind    || "raw";

  saveBtn.addEventListener("click", async () => {
    const pn = name.value.trim();
    if (!pn) { setStatus("step1Status", "Project name is required.", "err"); return; }

    appState.projectName = pn;
    appState.description = desc.value.trim();
    appState.surveyType  = survey.value;
    appState.dataKind    = kind.value;

    try {
      if (!appState.projectId) {
        const data = await post("/api/projects", { name: pn, description: appState.description, survey_type: appState.surveyType, data_kind: appState.dataKind });
        appState.projectId = data.id;
      } else {
        await patch(`/api/projects/${appState.projectId}`, { name: pn, description: appState.description, survey_type: appState.surveyType, data_kind: appState.dataKind });
      }
    } catch (err) { setStatus("step1Status", err.message, "err"); return; }

    markStep("step1");
    saveState(appState);
    setStatus("step1Status", "✓ Project saved — redirecting…", "ok");
    setTimeout(() => { window.location.href = "/step/2"; }, 500);
  });
}

/* ── STEP 2 ── */
function initStep2() {
  const scenario   = document.getElementById("scenarioType");
  const fileInput  = document.getElementById("dataFile");
  const dropZone   = document.getElementById("dropZone");
  const uploadRaw  = document.getElementById("uploadRawBtn");
  const uploadCorr = document.getElementById("uploadCorrectedBtn");
  const spacingIn  = document.getElementById("outputSpacing");
  const magSel     = document.getElementById("colMag");
  const previewCard = document.getElementById("previewCard");
  if (!scenario || !fileInput || !uploadRaw || !uploadCorr || !spacingIn || !magSel) return;

  scenario.value  = appState.scenario || "sparse";
  spacingIn.value = appState.outputSpacing || "";

  function applyScenarioView() {
    const isExplicit = scenario.value === "explicit";
    magSel.disabled   = isExplicit;
    spacingIn.disabled = isExplicit;
    if (isExplicit) { magSel.value = ""; spacingIn.value = ""; appState.outputSpacing = ""; }
    appState.scenario = scenario.value;
    saveState(appState);
  }
  scenario.addEventListener("change", applyScenarioView);
  applyScenarioView();

  /* Drop zone drag/drop */
  if (dropZone) {
    dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
    dropZone.addEventListener("drop", e => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    });
  }

  fileInput.addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  });

  async function handleFile(file) {
    try {
      const headers = await parseCsvHeaders(file);
      fillSelect("colX", headers, false);
      fillSelect("colY", headers, false);
      fillSelect("colMag", headers, false);
      fillSelect("colLine", headers, true);
      document.getElementById("colX").value   = guessHeader(headers, "x");
      document.getElementById("colY").value   = guessHeader(headers, "y");
      if (scenario.value !== "explicit") document.getElementById("colMag").value = guessHeader(headers, "mag");
      document.getElementById("colLine").value = guessHeader(headers, "line");
      const text = await file.text();
      renderPreview(headers, text);
      if (previewCard) previewCard.style.display = "";
      setStatus("mappingStatus", `✓ Detected ${headers.length} columns. Confirm mapping below.`, "ok");
    } catch (err) { setStatus("mappingStatus", err.message, "err"); }
  }

  async function upload(kind) {
    if (!appState.projectId) { setStatus("uploadStatus", "Complete Step 1 first.", "err"); return; }
    const file = fileInput.files?.[0];
    if (!file) { setStatus("uploadStatus", "Select a CSV file first.", "err"); return; }
    appState.columnMap = selectedColumnMap();
    if (!appState.columnMap.x || !appState.columnMap.y) { setStatus("mappingStatus", "X and Y columns are required.", "err"); return; }
    if (scenario.value === "sparse" && !appState.columnMap.mag) { setStatus("mappingStatus", "Sparse scenario requires a Magnetic column.", "err"); return; }
    appState.outputSpacing = spacingIn.value.trim();
    saveState(appState);

    const form = new FormData();
    form.append("file", file);
    setStatus("uploadStatus", "Uploading…");
    const res = await fetch(`/api/projects/${appState.projectId}/upload?kind=${kind}`, { method: "POST", body: form });
    if (!res.ok) { setStatus("uploadStatus", parseApiError(await res.text()), "err"); return; }
    markStep("step2");
    saveState(appState);
    setStatus("uploadStatus", `✓ ${kind === "raw" ? "Raw" : "Pre-corrected"} file uploaded. Proceed to corrections.`, "ok");
  }

  uploadRaw.addEventListener("click", () => upload("raw"));
  uploadCorr.addEventListener("click", () => upload("corrected"));
}

function renderPreview(headers, csvText) {
  const head = document.getElementById("previewHead");
  const body = document.getElementById("previewBody");
  if (!head || !body) return;
  head.innerHTML = `<tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;
  const rows = csvText.split(/\r?\n/).slice(1, 11);
  body.innerHTML = rows.filter(r => r.trim()).map(r => {
    const cols = r.split(",").map(c => c.trim());
    return `<tr>${headers.map((_, i) => `<td>${escapeHtml(cols[i] || "")}</td>`).join("")}</tr>`;
  }).join("");
}

/* ── STEP 3 — CORRECTIONS WIZARD ── */
function initStep3() {
  const controls = {
    diurnal: {
      title: "Diurnal Correction",
      desc:  "Removes time-varying external magnetic field drift measured over the survey period. Essential for surveys spanning multiple hours — the Earth's field fluctuates with solar activity.",
      icon:  "🌅",
    },
    igrf: {
      title: "IGRF Removal",
      desc:  "Subtracts the IGRF global background field so local geological anomalies stand out clearly. The International Geomagnetic Reference Field defines the large-scale regional trend.",
      icon:  "🌍",
    },
    spike: {
      title: "Spike & Noise Removal",
      desc:  "Suppresses transient spikes and statistical outliers arising from instrument artefacts, electromagnetic interference, or movement noise during acquisition.",
      icon:  "⚡",
    },
    heading: {
      title: "Heading Correction",
      desc:  "Compensates for systematic directional bias between alternating flight or traverse lines — often caused by aircraft magnetic signature varying with heading.",
      icon:  "🧭",
    },
    lag: {
      title: "Lag Correction",
      desc:  "Aligns the timing offset between the magnetic sensor response and the GPS position log, improving spatial accuracy of anomaly placement along traverse lines.",
      icon:  "⏱",
    },
  };
  const order = ["diurnal", "igrf", "spike", "heading", "lag"];
  let stepIndex = 0;

  const progressLabel = document.getElementById("corrProgressLabel");
  const stepperEl     = document.getElementById("corrStepper");
  const stepTag       = document.getElementById("corrStepTag");
  const titleEl       = document.getElementById("corrTitle");
  const descEl        = document.getElementById("corrDescription");
  const applyBtn      = document.getElementById("corrApplyBtn");
  const skipBtn       = document.getElementById("corrSkipBtn");
  const jumpList      = document.getElementById("corrJumpList");
  const summaryEl     = document.getElementById("corrSummary");
  const saveBtn       = document.getElementById("saveCorrectionsBtn");
  if (!saveBtn || !stepTag || !titleEl || !descEl || !applyBtn || !skipBtn) return;

  function getStepState(key) {
    // "pending" if no decision yet made in this session (use saved value as default)
    return appState.corrections[key] ? "enabled" : "skipped";
  }

  function renderStepper() {
    if (!stepperEl) return;
    stepperEl.innerHTML = order.map((key, idx) => {
      let cls = "wiz-step";
      if (idx === stepIndex) cls += " active";
      else if (appState.corrections[key]) cls += " done";
      else cls += " skipped";

      return `<div class="${cls}" data-idx="${idx}">
        <div class="wiz-step-dot">${idx < stepIndex ? "✓" : (idx === stepIndex ? (idx + 1) : (idx + 1))}</div>
        <div class="wiz-step-label">${controls[key].title.split(" ")[0]}</div>
      </div>`;
    }).join("");

    stepperEl.querySelectorAll(".wiz-step").forEach(dot => {
      dot.addEventListener("click", () => {
        stepIndex = Number(dot.dataset.idx);
        renderWizard(false);
      });
    });
  }

  function renderJumpList() {
    if (!jumpList) return;
    jumpList.innerHTML = order.map((key, idx) => {
      const state = getStepState(key);
      const isActive = idx === stepIndex;
      return `
        <button class="corr-jump-btn ${isActive ? "active" : ""} state-${state}" type="button" data-index="${idx}">
          <span style="font-size:16px">${controls[key].icon}</span>
          <span style="font-size:11px;font-weight:500">${controls[key].title.split(" ")[0]}</span>
          <span class="corr-state-badge ${state}">${state}</span>
        </button>`;
    }).join("");

    jumpList.querySelectorAll(".corr-jump-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        stepIndex = Number(btn.dataset.index);
        renderWizard(false);
      });
    });
  }

  function renderSummary() {
    if (!summaryEl) return;
    const enabled = order.filter(k => appState.corrections[k]).map(k => controls[k].title);
    const skipped = order.filter(k => !appState.corrections[k]).map(k => controls[k].title);
    summaryEl.innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <strong style="font-size:11px;color:var(--tx2);font-family:var(--font-mono);text-transform:uppercase;letter-spacing:.06em">Enabled</strong>
        ${enabled.length ? enabled.map(t => `<span class="corr-tag">${t}</span>`).join("") : "<span style='color:var(--tx2);font-size:11px'>None</span>"}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px">
        <strong style="font-size:11px;color:var(--tx2);font-family:var(--font-mono);text-transform:uppercase;letter-spacing:.06em">Skipped</strong>
        ${skipped.length ? skipped.map(t => `<span class="corr-state-badge skipped">${t}</span>`).join("") : "<span style='color:var(--tx2);font-size:11px'>None</span>"}
      </div>`;
  }

  function renderWizard(animate = true) {
    const key  = order[stepIndex];
    const ctrl = controls[key];
    const isLast = stepIndex === order.length - 1;

    if (animate) {
      const card = document.getElementById("corrCard");
      if (card) {
        card.style.animation = "none";
        card.offsetHeight; // reflow
        card.style.animation = "";
      }
    }

    if (stepTag)  stepTag.textContent  = `Correction ${stepIndex + 1} of ${order.length}`;
    if (titleEl)  titleEl.textContent  = ctrl.title;
    if (descEl)   descEl.textContent   = ctrl.desc;
    if (applyBtn) applyBtn.textContent = isLast ? "Apply & Finish ✓" : "Apply & Next →";
    if (skipBtn)  skipBtn.textContent  = isLast ? "Skip & Finish"    : "Skip";
    if (progressLabel) progressLabel.textContent = `Correction ${stepIndex + 1} of ${order.length}`;

    renderStepper();
    renderJumpList();
    renderSummary();
  }

  function advanceWith(enabled) {
    const key = order[stepIndex];
    appState.corrections[key] = enabled;
    saveState(appState);
    setStatus("step3Status", `${controls[key].title} ${enabled ? "enabled" : "skipped"}.`);

    if (stepIndex < order.length - 1) {
      stepIndex += 1;
      renderWizard(true);
    } else {
      // All done
      renderWizard(false);
      setStatus("step3Status", "All corrections reviewed. Click Save & Continue.", "ok");
    }
  }

  applyBtn.addEventListener("click", () => advanceWith(true));
  skipBtn.addEventListener("click",  () => advanceWith(false));
  renderWizard(false);

  saveBtn.addEventListener("click", () => {
    markStep("step3");
    saveState(appState);
    setStatus("step3Status", "✓ Corrections saved — redirecting…", "ok");
    setTimeout(() => { window.location.href = "/step/4"; }, 500);
  });
}

/* ── STEP 4 ── */
function initStep4() {
  const methodInput = document.getElementById("method");
  const spacing     = document.getElementById("analysisSpacing");
  const saveBtn     = document.getElementById("saveAnalysisBtn");
  if (!methodInput || !spacing || !saveBtn) return;

  spacing.value = appState.analysis.spacing || appState.outputSpacing || "";

  /* Method cards */
  const cards = document.querySelectorAll(".method-card");
  function selectMethod(m) {
    methodInput.value = m;
    cards.forEach(c => {
      const isSelected = c.dataset.method === m;
      c.classList.toggle("selected", isSelected);
      const check = c.querySelector(".method-card-check");
      if (check) check.textContent = isSelected ? "✓" : "";
    });
  }
  selectMethod(appState.analysis.method || "hybrid");
  cards.forEach(c => c.addEventListener("click", () => selectMethod(c.dataset.method)));

  /* Addon cards */
  function initAddon(cardId, checkId, stateKey) {
    const card  = document.getElementById(cardId);
    const check = document.getElementById(checkId);
    if (!card || !check) return;
    function syncAddon() {
      card.classList.toggle("active", check.checked);
    }
    check.checked = appState.analysis[stateKey] || false;
    syncAddon();
    card.addEventListener("click", () => {
      check.checked = !check.checked;
      appState.analysis[stateKey] = check.checked;
      syncAddon();
      saveState(appState);
    });
  }
  initAddon("addonBlend",    "blend",    "blend");
  initAddon("addonRtp",     "rtp",      "rtp");
  initAddon("addonAnalytic","analytic",  "analytic");

  saveBtn.addEventListener("click", () => {
    appState.analysis.method  = methodInput.value;
    appState.analysis.spacing = spacing.value.trim();
    markStep("step4");
    saveState(appState);
    setStatus("step4Status", "✓ Analysis config saved.", "ok");
  });
}

/* ── STEP 5 ── */
function initStep5() {
  const runBtn     = document.getElementById("runBtn");
  const image      = document.getElementById("heatmapImage");
  const placeholder = document.getElementById("mapPlaceholder");
  const layerBadge = document.getElementById("activeLayerBadge");
  const layerName  = document.getElementById("activeLayerName");
  const colorbar   = document.getElementById("colorbar");
  if (!runBtn || !image) return;

  if (appState.runOutput) {
    showMap(appState.runOutput);
    renderStatsPanel(appState.runOutput);
  }

  document.querySelectorAll(".vis-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!appState.runOutput) return;
      document.querySelectorAll(".vis-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const view  = btn.dataset.view;
      const names = { heatmap: "TMI Predicted", contour: "Contour Map", rtp: "Reduction to Pole", analytic: "Analytic Signal", uncertainty: "Uncertainty Index" };
      if (layerName) layerName.textContent = names[view] || view;
      if (view === "contour") image.src = appState.runOutput.contour_url || appState.runOutput.contour_png || image.src;
      else image.src = appState.runOutput.heatmap_url || appState.runOutput.heatmap_png;
    });
  });

  function showMap(output) {
    image.src = output.heatmap_url || output.heatmap_png;
    image.style.display = "block";
    if (placeholder) placeholder.style.display = "none";
    if (layerBadge)  layerBadge.style.display  = "block";
    if (colorbar) {
      colorbar.style.display = "flex";
      const s = output.summary || {};
      const cbMin = document.getElementById("cbMin");
      const cbMax = document.getElementById("cbMax");
      if (cbMin) cbMin.textContent = (s.surface_min?.toFixed?.(0) || "—") + " nT";
      if (cbMax) cbMax.textContent = (s.surface_max?.toFixed?.(0) || "—") + " nT";
    }
  }

  runBtn.addEventListener("click", async () => {
    if (!appState.projectId) { setStatus("runStatus", "Complete Step 1 and upload data first.", "err"); return; }

    const spacing     = appState.analysis.spacing || appState.outputSpacing || "";
    const spacingVal  = spacing ? Number(spacing) : null;
    const requiresMag = appState.scenario !== "explicit";
    if (!appState.columnMap.x || !appState.columnMap.y || (requiresMag && !appState.columnMap.mag)) {
      setStatus("runStatus", "Complete column mapping in Step 2 before running.", "err");
      return;
    }

    const options = {
      diurnal_correction:     appState.corrections.diurnal,
      igrf_removal:           appState.corrections.igrf,
      spike_noise_removal:    appState.corrections.spike,
      heading_correction:     appState.corrections.heading,
      lag_correction:         appState.corrections.lag,
      kriging_prediction:     true, ml_prediction_xgboost: true, hybrid_prediction: true, multi_line_processing: true,
      blend_with_emag2:       appState.analysis.blend,
      uncertainty_map:        true,
      reduction_to_pole:      appState.analysis.rtp,
      analytic_signal:        appState.analysis.analytic,
      output_spacing:         Number.isFinite(spacingVal) && spacingVal > 0 ? spacingVal : null,
    };
    const columnMap = {
      x: appState.columnMap.x, y: appState.columnMap.y,
      mag:  requiresMag ? appState.columnMap.mag : appState.columnMap.y,
      line: appState.columnMap.line || null,
    };

    const stages = ["Loading data…", "Applying corrections…", "Predicting magnetic surface…", "Generating maps…", "Finalising…"];
    let stageIdx = 0;
    const progress = document.getElementById("runProgress");

    setStatus("runStage", stages[0]);
    if (progress) progress.style.width = "10%";
    runBtn.disabled    = true;
    runBtn.textContent = "⟳ Processing…";

    const stageTimer = setInterval(() => {
      stageIdx = Math.min(stageIdx + 1, stages.length - 1);
      setStatus("runStage", stages[stageIdx]);
      if (progress) progress.style.width = `${Math.min(15 + stageIdx * 18, 88)}%`;
    }, 1800);

    try {
      const data = await post("/api/runs", { project_id: appState.projectId, method: appState.analysis.method, options, column_map: columnMap });
      clearInterval(stageTimer);
      if (progress) progress.style.width = "100%";
      setStatus("runStage", "✓ Analysis complete");

      appState.runId     = data.id;
      appState.runOutput = data.output;
      markStep("step5");
      saveState(appState);

      showMap(data.output);
      renderStatsPanel(data.output);
      setStatus("runStatus", "Analysis completed successfully.", "ok");
    } catch (err) {
      clearInterval(stageTimer);
      setStatus("runStage", "Processing failed");
      setStatus("runStatus", err.message, "err");
    }

    runBtn.disabled    = false;
    runBtn.textContent = "▶ Start Analysis";
  });
}

function renderStatsPanel(output) {
  const panel = document.getElementById("statsPanel");
  if (!panel || !output) return;
  panel.style.display = "block";
  const s  = output.summary || {};
  const g  = output.grid    || {};
  const cr = output.correction_report || {};
  const steps = cr.steps_applied || [];
  const labels = { diurnal_correction:"Diurnal", igrf_removal:"IGRF", spike_noise_removal:"Spike/noise", heading_correction:"Heading", lag_correction:"Lag" };
  const corrTags = steps.map(st => `<span class="corr-tag">${labels[st] || st}</span>`).join("");

  panel.innerHTML = `
    <div class="stats-panel-grid">
      <div class="stats-block">
        <strong>Surface Statistics</strong>
        <div class="stat-row"><span class="stat-k">Min</span><span class="stat-v">${s.surface_min?.toFixed?.(1) || "—"} nT</span></div>
        <div class="stat-row"><span class="stat-k">Max</span><span class="stat-v acc">${s.surface_max?.toFixed?.(1) || "—"} nT</span></div>
        <div class="stat-row"><span class="stat-k">Mean</span><span class="stat-v">${s.surface_mean?.toFixed?.(1) || "—"} nT</span></div>
        <div class="stat-row"><span class="stat-k">Uncertainty (mean)</span><span class="stat-v amb">${s.uncertainty_mean?.toFixed?.(3) || "—"}</span></div>
      </div>
      <div class="stats-block">
        <strong>Run Parameters</strong>
        <div class="stat-row"><span class="stat-k">Method</span><span class="stat-v pur">${output.method || "—"}</span></div>
        <div class="stat-row"><span class="stat-k">Grid spacing</span><span class="stat-v">${g.requested_spacing || "Default"}</span></div>
        <div class="stat-row"><span class="stat-k">Grid dimensions</span><span class="stat-v">${g.nx || "—"} × ${g.ny || "—"}</span></div>
        <div class="stat-row"><span class="stat-k">Scenario</span><span class="stat-v">${g.mode || "—"}</span></div>
      </div>
    </div>
    ${corrTags ? `<div style="margin-top:14px"><strong style="font-family:var(--font-mono);font-size:10px;color:var(--tx2);text-transform:uppercase;letter-spacing:.08em">Corrections Applied</strong><div class="corr-tags" style="margin-top:8px">${corrTags}</div></div>` : ""}
    ${output.rtp_npy ? `<div style="margin-top:10px;font-family:var(--font-mono);font-size:11px;color:var(--acc)">RTP: Enabled &nbsp;·&nbsp; Analytic Signal: ${output.analytic_npy ? "Enabled" : "Disabled"}</div>` : ""}
  `;
}

/* ── STEP 6 ── */
function initStep6() {
  const reportBtn     = document.getElementById("reportBtn");
  const slideBtn      = document.getElementById("pptxBtn");
  const audience      = document.getElementById("audience");
  const reportText    = document.getElementById("reportText");
  const reportCard    = document.getElementById("reportOutputCard");
  const objective     = document.getElementById("reportObjective");
  const findings      = document.getElementById("reportKeyFindings");
  const risks         = document.getElementById("reportRisks");
  const savePlanBtn   = document.getElementById("savePlanBtn");
  const approvePlanBtn = document.getElementById("approvePlanBtn");
  const vitalInfo     = document.getElementById("planVitalInfo");
  const gateEl6       = document.getElementById("exportPlanningGate");
  if (!reportBtn || !slideBtn || !audience || !reportText || !objective || !findings || !risks || !savePlanBtn || !approvePlanBtn || !vitalInfo) return;

  ensureReportPlanShape();
  audience.value  = appState.reportPlan.audience  || "technical";
  objective.value = appState.reportPlan.objective || "";
  findings.value  = appState.reportPlan.findings  || "";
  risks.value     = appState.reportPlan.risks      || "";

  function renderVitalInfo() {
    const out  = appState.runOutput || {};
    const sum  = out.summary || {};
    const grid = out.grid    || {};
    const corr = out.correction_report?.steps_applied || [];
    const lmap = { diurnal_correction:"Diurnal", igrf_removal:"IGRF", spike_noise_removal:"Spike/noise", heading_correction:"Heading", lag_correction:"Lag" };
    const corrStr  = corr.length ? corr.map(s => lmap[s] || s).join(", ") : "None";
    const method   = appState.analysis?.method || out.method || "—";
    const spacing  = appState.analysis?.spacing || grid.requested_spacing || appState.outputSpacing || "Default";
    const scenario = appState.scenario || grid.mode || "—";
    const minV     = typeof sum.surface_min  === "number" ? `${sum.surface_min.toFixed(1)} nT`  : "—";
    const maxV     = typeof sum.surface_max  === "number" ? `${sum.surface_max.toFixed(1)} nT`  : "—";
    const meanV    = typeof sum.surface_mean === "number" ? `${sum.surface_mean.toFixed(1)} nT` : "—";
    const uncV     = typeof sum.uncertainty_mean === "number" ? sum.uncertainty_mean.toFixed(3) : "—";

    vitalInfo.innerHTML = [
      ["Project",           escapeHtml(appState.projectName || "—")],
      ["Run Method",        escapeHtml(String(method))],
      ["Grid Spacing",      escapeHtml(String(spacing))],
      ["Scenario",          escapeHtml(String(scenario))],
      ["Corrections",       escapeHtml(corrStr)],
      ["Surface Min",       minV],
      ["Surface Max",       maxV],
      ["Surface Mean",      meanV],
      ["Mean Uncertainty",  uncV],
      ["Grid Dimensions",   grid.nx ? `${grid.nx} × ${grid.ny}` : "—"],
    ].map(([lbl, val]) => `
      <div class="vital-item">
        <span class="vital-label">${lbl}</span>
        <span class="vital-value">${val}</span>
      </div>`).join("");
  }

  function updateGate() {
    const approvedBadge = document.getElementById("planApprovalBadge");
    if (appState.reportPlan.approved) {
      const when = appState.reportPlan.approvedAt ? new Date(appState.reportPlan.approvedAt).toLocaleString() : "";
      setStatus("planStatus", `✓ Planning approved for PDF/PPTX export.${when ? " Approved " + when : ""}`, "ok");
      if (approvePlanBtn) { approvePlanBtn.textContent = "✓ Planning Approved"; approvePlanBtn.disabled = true; }
      if (gateEl6) {
        gateEl6.className = "planning-gate open";
        gateEl6.innerHTML = `<div class="planning-gate-icon">✅</div><div class="planning-gate-body"><div class="planning-gate-title">Export Unlocked</div><div class="planning-gate-desc">PDF and PPTX export are now available in Step 7.${when ? " Approved at " + when + "." : ""}</div></div>`;
      }
      if (approvedBadge) approvedBadge.innerHTML = `<span class="corr-state-badge enabled" style="font-size:11px;padding:5px 12px">✓ Planning Approved</span>`;
    } else {
      if (approvePlanBtn) { approvePlanBtn.textContent = "Approve & Unlock Export"; approvePlanBtn.disabled = false; }
      if (gateEl6) {
        gateEl6.className = "planning-gate locked";
        gateEl6.innerHTML = `<div class="planning-gate-icon">🔒</div><div class="planning-gate-body"><div class="planning-gate-title">Export Locked</div><div class="planning-gate-desc">Complete and approve this planning brief to unlock PDF and PPTX generation in Step 7.</div></div>`;
      }
      if (approvedBadge) approvedBadge.innerHTML = "";
    }
  }

  function persistDraft(revokeApproval) {
    appState.reportPlan.audience  = audience.value;
    appState.reportPlan.objective = objective.value.trim();
    appState.reportPlan.findings  = findings.value.trim();
    appState.reportPlan.risks     = risks.value.trim();
    if (revokeApproval && appState.reportPlan.approved) {
      appState.reportPlan.approved  = false;
      appState.reportPlan.approvedAt = "";
      setStatus("planStatus", "Planning changed — re-approve to unlock PDF/PPTX.");
    }
    saveState(appState);
    updateGate();
  }

  renderVitalInfo();
  updateGate();

  [audience, objective, findings, risks].forEach(el => {
    el.addEventListener("input",  () => persistDraft(true));
    el.addEventListener("change", () => persistDraft(true));
  });

  savePlanBtn.addEventListener("click", () => { persistDraft(false); setStatus("planStatus", "Planning draft saved."); });

  approvePlanBtn.addEventListener("click", () => {
    persistDraft(false);
    if (!appState.runId) { setStatus("planStatus", "Run analysis in Step 5 first — vital statistics must be populated.", "err"); return; }
    if (!appState.reportPlan.objective || !appState.reportPlan.findings) {
      setStatus("planStatus", "Add Report Objective and Priority Findings before approving.", "err");
      return;
    }
    appState.reportPlan.approved   = true;
    appState.reportPlan.approvedAt = new Date().toISOString();
    saveState(appState);
    updateGate();
  });

  reportBtn.addEventListener("click", async () => {
    if (!appState.runId) { setStatus("aiStatus", "Run analysis in Step 5 first.", "err"); return; }
    persistDraft(false);
    reportBtn.disabled    = true;
    reportBtn.textContent = "Generating…";
    try {
      const data = await post("/api/ai/report", { run_id: appState.runId, audience: audience.value });
      reportText.value = data.report;
      if (reportCard) reportCard.style.display = "";
      markStep("step6");
      saveState(appState);
      setStatus("aiStatus", "✓ Report generated.", "ok");
    } catch (err) { setStatus("aiStatus", err.message, "err"); }
    reportBtn.disabled    = false;
    reportBtn.textContent = "Generate Report";
  });

  slideBtn.addEventListener("click", async () => {
    if (!appState.runId) { setStatus("aiStatus", "Run analysis in Step 5 first.", "err"); return; }
    persistDraft(false);
    slideBtn.disabled    = true;
    slideBtn.textContent = "Generating…";
    try {
      const data  = await post("/api/ai/slide-plan", { run_id: appState.runId, title: appState.projectName || "GAIA Magnetics Analysis" });
      const count = data.slide_plan?.slides?.length || 0;
      setStatus("aiStatus", `✓ Slide plan generated (${count} slides). Export as PPTX in Step 7.`, "ok");
    } catch (err) { setStatus("aiStatus", err.message, "err"); }
    slideBtn.disabled    = false;
    slideBtn.textContent = "Generate Slide Plan";
  });
}

/* ── STEP 7 ── */
function initStep7() {
  const selectedBtn  = document.getElementById("downloadSelectedBtn");
  const allBtn       = document.getElementById("downloadAllBtn");
  const links        = document.getElementById("exportLinks");
  const gateEl       = document.getElementById("exportPlanningGate");
  const formatGrid   = document.getElementById("formatGrid");
  if (!selectedBtn || !allBtn || !links) return;

  ensureReportPlanShape();

  /* Format cards click-to-select */
  if (formatGrid) {
    formatGrid.querySelectorAll(".format-card").forEach(card => {
      const check = card.querySelector("input[type='checkbox']");
      const fmtCheck = card.querySelector(".format-check");
      function sync() {
        card.classList.toggle("selected", check.checked);
        if (fmtCheck) fmtCheck.textContent = check.checked ? "✓" : "";
      }
      sync();
      card.addEventListener("click", e => {
        if (e.target === check) return;
        e.preventDefault();
        if (card.classList.contains("disabled")) return;
        check.checked = !check.checked;
        sync();
      });
    });
  }

  function syncPlanningGate() {
    const pdfPpt = [...document.querySelectorAll(".exportCheck")].filter(el => ["pdf","pptx"].includes(el.value));
    const pdfCard  = document.querySelector('[data-format="pdf"]');
    const pptxCard = document.querySelector('[data-format="pptx"]');

    if (appState.reportPlan.approved) {
      if (gateEl) {
        gateEl.className = "planning-gate open";
        gateEl.innerHTML = `<div class="planning-gate-icon">✅</div><div class="planning-gate-body"><div class="planning-gate-title">Planning Approved</div><div class="planning-gate-desc">PDF and PPTX exports are unlocked.${appState.reportPlan.approvedAt ? " Approved at " + new Date(appState.reportPlan.approvedAt).toLocaleString() + "." : ""}</div></div>`;
      }
      pdfCard?.classList.remove("disabled");
      pptxCard?.classList.remove("disabled");
      pdfPpt.forEach(el => { el.disabled = false; });
    } else {
      if (gateEl) {
        gateEl.className = "planning-gate locked";
        gateEl.innerHTML = `<div class="planning-gate-icon">🔒</div><div class="planning-gate-body"><div class="planning-gate-title">Planning Required for PDF &amp; PPTX</div><div class="planning-gate-desc">Complete and approve the Planning Brief in Step 6 to unlock PDF and PPTX export.</div></div>`;
      }
      pdfCard?.classList.add("disabled");
      pptxCard?.classList.add("disabled");
      pdfPpt.forEach(el => { el.checked = false; el.disabled = true; });
    }
  }

  syncPlanningGate();

  async function runExport(types) {
    if (!appState.runId) { setStatus("exportStatus", "Run analysis in Step 5 first.", "err"); return; }
    const needsPlan = types.includes("pdf") || types.includes("pptx");
    if (needsPlan && !appState.reportPlan.approved) {
      setStatus("exportStatus", "Planning approval required in Step 6 before PDF or PPTX export.", "err");
      syncPlanningGate();
      return;
    }
    links.innerHTML = "";
    setStatus("exportStatus", "Generating exports…");
    for (const type of types) {
      try {
        const data = await post("/api/exports", { run_id: appState.runId, export_type: type });
        const a    = document.createElement("a");
        a.href      = data.download_url;
        a.textContent = `↓ ${type.toUpperCase()}`;
        a.target    = "_blank";
        links.appendChild(a);
      } catch (err) { setStatus("exportStatus", err.message, "err"); return; }
    }
    markStep("step7");
    saveState(appState);
    setStatus("exportStatus", "✓ Exports ready for download.", "ok");
  }

  selectedBtn.addEventListener("click", () => {
    const checked = [...document.querySelectorAll(".exportCheck:checked")].map(el => el.value);
    if (!checked.length) { setStatus("exportStatus", "Select at least one format.", "err"); return; }
    runExport(checked);
  });

  allBtn.addEventListener("click", () => runExport(["csv","png","pdf","geojson","kml","xyz","pptx"]));
}

/* ── INIT ── */
function initPage() {
  initTheme();
  updateSidebar();
  initPageTransitions();
  initAssistant();

  const page = document.body.dataset.page;
  if (page === "dashboard") renderDashboard();
  if (page === "step1")     initStep1();
  if (page === "step2")     initStep2();
  if (page === "step3")     initStep3();
  if (page === "step4")     initStep4();
  if (page === "step5")     initStep5();
  if (page === "step6")     initStep6();
  if (page === "step7")     initStep7();
}

initPage();
