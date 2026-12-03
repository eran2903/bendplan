import { parse } from "./imports.mjs";
import { geometry, draftInventory, project } from "./engine.mjs";
import { compare } from "./compare.mjs";
import { demo } from "./demo.mjs";
import { guide } from "./guide.mjs";
import { serializeProject, restoreProject, csvCell } from "./project.mjs";
let sources = [],
  tab = "overview",
  lengthTolerance = 0.01,
  angleTolerance = 0.5,
  filter = "all",
  query = "";
let inspectedRows = [];
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "—").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const fmt = (v, d = 2) =>
  v == null ? "—" : typeof v === "number" ? v.toFixed(d) : esc(v);
const badge = (s) => `<span class="badge ${esc(s)}">${esc(s)}</span>`;
function state() {
  const rows = (role) =>
    sources.filter((s) => s.role === role).flatMap((s) => s.rows);
  const ip = rows("ip"),
    ids = new Set(ip.map((p) => p.id));
  const invalid =
    ids.size !== ip.length || sources.filter((s) => s.role === "ip").length > 1;
  const geo = geometry(invalid ? [] : ip);
  const conflicts = ["ip", "stringing", "manual"].filter(
    (role) => sources.filter((s) => s.role === role).length > 1,
  );
  const inventory = draftInventory(
      conflicts.includes("stringing") ? [] : rows("stringing"),
    ),
    manual = conflicts.includes("manual") ? [] : rows("manual");
  return {
    ...geo,
    inventory,
    manual,
    ground: rows("ground"),
    utilities: rows("utilities"),
    invalid,
    conflicts,
    report: compare(inventory, geo.bends, manual, {
      lengthTolerance,
      angleTolerance,
    }),
  };
}
function table(rows, cols) {
  if (!rows.length)
    return '<div class="empty">No records available. Import the relevant sources.</div>';
  return `<div class="table-wrap"><table><thead><tr>${cols.map(([label]) => `<th>${esc(label)}</th>`).join("")}<th>Evidence</th></tr></thead><tbody>${rows
    .map((r) => {
      const id = inspectedRows.push(r) - 1;
      return `<tr>${cols.map(([label, key, render]) => `<td class="${key === "source" ? "source" : ""}">${render ? (render === fmt ? fmt(r[key]) : render(r[key], r)) : esc(r[key])}</td>`).join("")}<td><button class="inspect" data-inspect="${id}" aria-label="Inspect ${esc(r.id || r.pipe || r.source)}">Details</button></td></tr>`;
    })
    .join("")}</tbody></table></div>`;
}
function routeSVG(s) {
  if (s.route.length < 2)
    return '<div class="empty">Import an IP coordinate CSV to draw the alignment.</div>';
  const xs = s.route.map((p) => p.x),
    ys = s.route.map((p) => p.y),
    xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const scale = Math.min(
    650 / Math.max(1, xmax - xmin),
    290 / Math.max(1, ymax - ymin),
  );
  const xy = (p) => [45 + (p.x - xmin) * scale, 320 - (p.y - ymin) * scale];
  return `<svg viewBox="0 0 740 350" role="img" aria-label="Horizontal route in local survey coordinates"><defs><pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#dce4e9"/></pattern></defs><rect width="740" height="350" fill="url(#grid)"/><polyline points="${s.route.map((p) => xy(p).join(",")).join(" ")}" fill="none" stroke="#078f84" stroke-width="3"/>${s.route
    .map((p, i) => {
      const [x, y] = xy(p);
      return `<circle cx="${x}" cy="${y}" r="4" fill="white" stroke="#078f84" stroke-width="2"><title>${esc(p.id)} · ${fmt(p.station)} m from first IP</title></circle>${i % Math.max(1, Math.floor(s.route.length / 8)) === 0 ? `<text x="${x + 8}" y="${y - 8}">${esc(p.id)}</text>` : ""}`;
    })
    .join("")}<text x="610" y="30">N ↑ · metres</text></svg>`;
}
function profileSVG(s) {
  const pts = s.ground
    .filter((p) => p.z != null)
    .map((p) => project(p, s.route))
    .filter((p) => p && p.offset <= 20)
    .sort((a, b) => a.station - b.station);
  if (pts.length < 2)
    return '<div class="empty">No survey elevations within 20 m of the alignment.</div>';
  const zmin = Math.min(...pts.map((p) => p.z)),
    zmax = Math.max(...pts.map((p) => p.z)),
    end = s.route.at(-1).station;
  return `<p class="muted">${pts.length} survey samples within 20 m of the IP polyline. Ground elevations only; these are not the designed pipe profile. Vertical scale exaggerated.</p><svg viewBox="0 0 740 350" role="img" aria-label="Survey elevation scatter plot">${[0, 0.25, 0.5, 0.75, 1].map((t) => `<line x1="60" x2="710" y1="${300 - t * 260}" y2="${300 - t * 260}" stroke="#e1e8ed"/><text x="5" y="${305 - t * 260}">${fmt(zmin + t * (zmax - zmin), 1)}</text>`).join("")}${pts.map((p) => `<circle cx="${60 + (650 * p.station) / Math.max(1, end)}" cy="${300 - (260 * (p.z - zmin)) / Math.max(1, zmax - zmin)}" r="2" fill="#9a7757"><title>${esc(p.id)} · ${fmt(p.station)} m · elevation ${fmt(p.z)} m · offset ${fmt(p.offset)} m</title></circle>`).join("")}<text x="60" y="335">0 m</text><text x="590" y="335">${fmt(end, 0)} m from first IP</text></svg>`;
}
function render() {
  inspectedRows = [];
  const s = state(),
    r = s.report,
    summary = r.summary;
  document.body.classList.toggle("has-project", sources.length > 0);
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $("#heading").textContent = {
    overview: "Project overview",
    geometry: "Alignment & survey",
    inventory: "Pipe inventory",
    compare: "Manual comparison",
    sources: "Sources & issues",
    guide: "How it works",
  }[tab];
  let html = "";
  if (tab === "guide") html = guide;
  if (tab === "overview") {
    html = `<div class="hero"><img src="assets/pipeline-hero.jpg" alt="Large steel pipeline elbows and pipe sections in a fabrication yard"><div class="hero-copy"><div class="hero-label">PRECISION IN EVERY TURN</div><h2>Omer will bend<br>your pipes</h2><p>Bring your alignment, pipe inventory, and bending plan into one clear engineering workspace.</p><div class="hero-tags"><span>Geometry you can trace</span><span>Files that stay yours</span></div></div></div><div class="stats">${[
      [sources.length, "Source files"],
      [s.route.length, "Alignment points"],
      [s.inventory.length, "Inventory pipes"],
      [summary.unvalidated, "Pipe bends not validated"],
    ]
      .map(
        ([n, l]) =>
          `<div class="stat"><strong>${n}</strong><span>${l}</span></div>`,
      )
      .join("")}</div>`;
    if (!sources.length)
      html += `<div class="big-empty"><div class="eyebrow">START A REVIEW</div><h2>From project files to a traceable comparison.</h2><p>Import your alignment, pipe stringing list, and manual bending plan. Review independently calculated horizontal geometry and inventory differences alongside the original sources.</p><p class="muted">Use “Load demo” to explore a synthetic project, or “Import files” for your own data.</p></div>`;
    else
      html += `<div class="grid"><div class="panel"><h2>Route at a glance</h2><div class="legend"><b>● IP alignment</b><span>Increasing natural IP order · X east / Y north assumed</span></div>${routeSVG(s)}</div><div class="panel"><h2>Comparison coverage</h2><p class="muted">Matches apply only to the checks below.</p><div class="checkline"><span>Pipe lengths</span><strong>${summary.lengths.match} / ${summary.lengths.total}</strong></div><div class="checkline"><span>Explicit IP angle notes</span><strong>${summary.turns.match} / ${summary.turns.total}</strong></div><div class="checkline"><span>Construction readiness</span>${badge("blocked")}</div><p class="muted">Vertical bends, bend-center positions, compound bends, and rotation have no independent prediction yet. Missing inputs are never counted as passing.</p><button id="go-compare">Review differences</button></div></div>`;
  }
  if (tab === "geometry")
    html = `<p class="tab-intro">Horizontal deflections calculated from three consecutive IP coordinates. Stations are planar distance from the first IP, not approved project chainage. These are vertex demands, not manufacturing instructions.</p><div class="grid"><div class="panel"><h2>Plan view</h2>${routeSVG(s)}</div><div class="panel"><h2>Ground survey</h2>${profileSVG(s)}</div></div><div class="panel"><h2>Calculated horizontal turns</h2>${table(
      s.bends,
      [
        ["IP", "id"],
        ["Relative station · m", "station", fmt],
        ["Direction", "direction"],
        ["Angle · °", "angle", fmt],
        ["Pipe assignment", "pipe"],
        ["Source points", "source"],
      ],
    )}</div>`;
  if (tab === "inventory")
    html = `<p class="tab-intro">Lengths are accumulated in the supplied stringing order. This inventory draft excludes cuts, tie-ins, and allowances; cumulative distance is not project chainage.</p><div class="panel">${table(
      s.inventory,
      [
        ["Pipe", "pipe"],
        ["Section", "section"],
        ["Length · m", "length", fmt],
        ["Wall · mm", "wall", fmt],
        ["Start · m", "start", fmt],
        ["End · m", "end", fmt],
        ["Source", "source"],
      ],
    )}</div>`;
  if (tab === "compare") {
    const selected = (rows) =>
      rows.filter(
        (x) =>
          (filter === "all" || x.status === filter) &&
          (!query ||
            JSON.stringify(x).toLowerCase().includes(query.toLowerCase())),
      );
    html = `<p class="tab-intro">The manual workbook is a held-out reference. Horizontal geometry is computed from the IP file; inventory lengths come from the stringing file. A matched IP note does not validate a pipe-level bend.</p><div class="controls"><label>Length tolerance · m <input id="length-tol" type="number" min="0" step=".01" value="${lengthTolerance}"></label><label>Angle tolerance · ° <input id="angle-tol" type="number" min="0" step=".1" value="${angleTolerance}"></label><button id="recompare">Recompare</button><label>Status <select id="filter">${["all", "match", "difference", "unmatched", "blocked"].map((v) => `<option ${v === filter ? "selected" : ""}>${v}</option>`).join("")}</select></label><input id="search" aria-label="Search comparisons" placeholder="Find pipe or IP" value="${esc(query)}"></div><p class="muted">Tolerances are provisional review settings, not approved construction tolerances.</p><div class="stats">${[
      [summary.lengths.match, "Length matches"],
      [summary.lengths.difference, "Length differences"],
      [summary.turns.match, "IP-note matches"],
      [summary.unvalidated, "Unvalidated pipe bends"],
    ]
      .map(
        ([n, l]) =>
          `<div class="stat"><strong>${n}</strong><span>${l}</span></div>`,
      )
      .join(
        "",
      )}</div><div class="panel"><h2>Pipe length reconciliation</h2><p class="muted">${summary.lengths.total} reference rows; ${summary.lengths.unmatched} unmatched. Cuts, replacement pieces, and repeated PUP/HOT BEND labels require review.</p>${table(
      selected(r.lengths),
      [
        ["Pipe", "pipe"],
        ["Reference · m", "reference", fmt],
        ["Inventory · m", "computed", fmt],
        ["Difference · m", "delta", fmt],
        ["Result", "status", badge],
        ["Manual source", "source"],
        ["Input source", "inputSource"],
      ],
    )}</div><div class="panel"><h2>IP geometry versus design-angle notes</h2><p class="muted">Only notes with an explicit IP, direction, and angle are compared. Individual horizontal bends may be distributed across multiple pipes.</p>${table(
      selected(r.turns),
      [
        ["IP", "id"],
        ["Reference · °", "reference", fmt],
        ["Computed · °", "computed", fmt],
        ["Difference · °", "delta", fmt],
        ["Reference direction", "referenceDirection"],
        ["Computed direction", "direction"],
        ["Result", "status", badge],
        ["Manual source", "source"],
        ["Input points", "inputSource"],
      ],
    )}</div><div class="panel"><h2>Pipe-level bends awaiting inputs</h2><p class="muted">No generated values for bend centers, vertical angles, total bends or rotation. Reference values below are displayed for review only.</p>${table(
      selected(r.unvalidated),
      [
        ["Pipe", "pipe"],
        ["Horizontal · °", "h", fmt],
        ["Vertical · °", "v", fmt],
        ["Center · m", "center", fmt],
        ["Rotation · mm", "rotation", fmt],
        ["Result", "status", badge],
        ["Reference source", "source"],
      ],
    )}</div>`;
  }
  if (tab === "sources")
    html = `<div class="panel"><h2>Source register</h2>${sources.map((f, i) => `<div class="file"><div><strong>${esc(f.name)}</strong><div class="muted">${esc(f.role)} · ${f.rows.length} records</div></div><button data-remove="${i}">Remove</button></div>`).join("") || '<p class="muted">No files imported.</p>'}</div><div class="panel"><h2>Review queue</h2>${s.invalid ? "<p>Multiple or duplicate IP inputs: geometry blocked. Keep one alignment file.</p>" : ""}${sources.flatMap((f) => f.issues.map((issue) => `<div class="issue">${badge(issue.level)} <strong>${esc(f.name)}</strong><p>${esc(issue.message)}</p></div>`)).join("")}<div class="issue">${badge("blocked")}<p>Approved vertical profile, station mapping, bend radius and end allowances, weld exclusions, clearance requirements, and rotation reference are not configured.</p></div><div class="issue">${badge("review")}<p>Coordinate system and units must be confirmed. The pilot assumes metres and X=easting, Y=northing. IP zero elevations are not used as pipe elevations.</p></div></div><div class="panel"><h2>Supporting workbook records</h2><p class="muted">Indexed source rows only. No automatic extraction of engineering constraints.</p>${sources
      .filter((f) => ["sounding", "borings"].includes(f.role))
      .map(
        (f) =>
          `<details><summary>${esc(f.name)}</summary>${table(f.rows, [
            ["Source", "source"],
            [
              "Original cells",
              "values",
              (v) => esc(v.filter((x) => x != null).join(" | ")),
            ],
          ])}</details>`,
      )
      .join("")}</div>`;
  if (s.conflicts.length)
    html =
      `<div class="conflict" role="alert"><strong>Conflicting source revisions</strong><p>Keep one file for each of these roles: ${s.conflicts.map(esc).join(", ")}. Remove superseded files in Sources & issues. Dependent calculations are blocked.</p></div>` +
      html;
  if (tab === "overview" && !sources.length)
    html += `<div class="feature-grid"><article><span class="feature-icon">01</span><h3>Bring the source files</h3><p>Excel schedules and survey CSVs, processed privately in your browser.</p></article><article><span class="feature-icon">02</span><h3>See every difference</h3><p>Compare against the manual reference with visible tolerances and coverage.</p></article><article><span class="feature-icon">03</span><h3>Keep the evidence</h3><p>Trace results to the original rows. Save a project and pick up where you left off.</p></article></div>`;
  if (tab === "compare" && !s.manual.length)
    html =
      `<div class="onboard"><h2>Add your manual reference</h2><p>Import a bending-plan XLSX to compare against the IP alignment and stringing list. Reference values never feed the geometry calculation.</p><button class="primary" data-open-import>Choose reference files</button></div>` +
      html;
  if (tab === "sources")
    html =
      `<div class="panel"><h2>Input readiness</h2><div class="readiness">${[
        ["ip", "IP alignment", "Unlocks horizontal turn calculations"],
        [
          "stringing",
          "Stringing inventory",
          "Unlocks pipe length reconciliation",
        ],
        [
          "manual",
          "Manual bending plan",
          "Unlocks comparison against the reference",
        ],
        ["ground", "Ground survey", "Adds elevation context"],
      ]
        .map(
          ([role, label, help]) =>
            `<div><span class="readiness-dot ${sources.some((f) => f.role === role) ? "ready" : ""}"></span><section><strong>${label}</strong><p>${help}</p></section><span>${sources.some((f) => f.role === role) ? "Imported" : "Needed"}</span></div>`,
        )
        .join("")}</div></div>` + html;
  $("#content").innerHTML = html;
  function updateExample() {
    const angle = Number($("#example-angle").value),
      rad = (angle * Math.PI) / 180;
    const points = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 100, y: 0 },
      { id: "C", x: 100 + 100 * Math.cos(rad), y: 100 * Math.sin(rad) },
    ];
    const b = geometry(points).bends[0];
    $("#example-value").textContent = angle + "°";
    $("#example-svg").innerHTML =
      `<path d="M60 150 L220 150 L${220 + 160 * Math.cos(rad)} ${150 - 120 * Math.sin(rad)}" fill="none" stroke="#078f84" stroke-width="5" stroke-linecap="round"/><circle cx="220" cy="150" r="7" fill="#102c3c"/><text x="50" y="175">A</text><text x="210" y="175">B</text><text x="${230 + 160 * Math.cos(rad)}" y="${150 - 120 * Math.sin(rad)}">C</text>`;
    $("#example-result").textContent =
      `Calculated turn: ${b.angle.toFixed(2)}° · ${b.direction}`;
  }
  if ($("#example-angle")) {
    $("#example-angle").oninput = updateExample;
    updateExample();
  }
  document.querySelectorAll("[data-inspect]").forEach(
    (b) =>
      (b.onclick = () => {
        const record = inspectedRows[Number(b.dataset.inspect)];
        $("#evidence-title").textContent =
          record.id || record.pipe || "Source record";
        $("#evidence-body").innerHTML =
          `<p class="muted">${esc(record.reason || record.status || "Imported source data. No approval is implied.")}</p><dl>${Object.entries(
            record,
          )
            .map(
              ([key, value]) =>
                `<div><dt>${esc(key)}</dt><dd>${value == null ? "Not available" : esc(Array.isArray(value) ? JSON.stringify(value) : value)}</dd></div>`,
            )
            .join("")}</dl>`;
        $("#evidence-dialog").showModal();
      }),
  );
  document
    .querySelectorAll("[data-open-import]")
    .forEach((b) => (b.onclick = () => $("#import-dialog").showModal()));
  $("#go-compare")?.addEventListener("click", () => {
    tab = "compare";
    render();
  });
  $("#recompare")?.addEventListener("click", () => {
    const l = Number($("#length-tol").value),
      a = Number($("#angle-tol").value);
    if (!Number.isFinite(l) || l < 0 || !Number.isFinite(a) || a < 0) {
      $("#notice").textContent = "Enter nonnegative finite tolerances.";
      return;
    }
    lengthTolerance = l;
    angleTolerance = a;
    render();
  });
  $("#filter")?.addEventListener("change", (e) => {
    filter = e.target.value;
    render();
  });
  $("#search")?.addEventListener("input", (e) => {
    query = e.target.value;
    const pos = e.target.selectionStart;
    render();
    $("#search").focus();
    $("#search").setSelectionRange(pos, pos);
  });
  document.querySelectorAll("[data-remove]").forEach(
    (b) =>
      (b.onclick = () => {
        sources.splice(Number(b.dataset.remove), 1);
        render();
      }),
  );
}
document.querySelectorAll("[data-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.tab;
      render();
    }),
);
$("#import").onclick = () => $("#import-dialog").showModal();
$("#clear").onclick = () => {
  sources = [];
  render();
  $("#import-status").textContent = "Workspace cleared.";
};
$("#demo").onclick = () => {
  if (
    sources.length &&
    !confirm("Replace the current workspace with synthetic demo data?")
  )
    return;
  sources = demo();
  $("#notice").textContent =
    "Synthetic demo loaded. No real project data is included.";
  render();
};
function parseAsync(name, bytes, role) {
  if (typeof Worker === "undefined")
    return Promise.resolve(parse(name, bytes, role));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./import-worker.mjs", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(Error("Parsing timed out after 30 seconds"));
    }, 30000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onmessage = ({ data }) => {
      finish();
      data.error ? reject(Error(data.error)) : resolve(data.source);
    };
    worker.onerror = () => {
      finish();
      reject(Error("Import worker failed. Check the file format."));
    };
    worker.postMessage({ name, bytes, role }, [bytes]);
  });
}
let importing = false;
async function importFiles(files) {
  if (importing) return;
  if (files.length + sources.length > 40) {
    $("#import-status").textContent = "Maximum 40 source files per workspace.";
    return;
  }
  importing = true;
  $("#files").disabled = true;
  $("#clear").disabled = true;
  const results = [];
  let failures = 0;
  for (const f of files) {
    $("#import-status").textContent =
      `Reading ${f.name}… (${results.length + 1}/${files.length})`;
    try {
      if (f.size > 15 * 1024 * 1024) throw Error("Maximum file size is 15 MB");
      const source = await parseAsync(
        f.name,
        await f.arrayBuffer(),
        $("#role").value === "auto" ? undefined : $("#role").value,
      );
      if (
        source.rows.length +
          sources
            .filter((x) => x.name !== f.name)
            .reduce((n, x) => n + x.rows.length, 0) >
        100000
      )
        throw Error("Workspace exceeds 100,000 records");
      sources = sources.filter((x) => x.name !== f.name);
      sources.push(source);
      results.push(`✓ ${f.name}: ${source.rows.length} records`);
    } catch (error) {
      failures++;
      results.push(`✕ ${f.name}: ${error.message}`);
    }
  }
  $("#import-status").textContent = results.join("\n");
  $("#import-status").style.whiteSpace = "pre-wrap";
  $("#notice").textContent =
    `${results.length - failures} files imported${failures ? `; ${failures} need attention` : ""}. Review Sources & issues for data gaps.`;
  importing = false;
  $("#files").disabled = false;
  $("#clear").disabled = false;
  render();
}
$("#files").onchange = async (e) => {
  await importFiles([...e.target.files]);
  e.target.value = "";
};
const drop = $(".drop");
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add("dragging");
};
drop.ondragleave = () => drop.classList.remove("dragging");
drop.ondrop = async (e) => {
  e.preventDefault();
  drop.classList.remove("dragging");
  await importFiles([...e.dataTransfer.files]);
};
function download(name, text, type = "application/json") {
  const u = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
$("#save-project").onclick = () => {
  if (!sources.length) {
    $("#notice").textContent =
      "Import sources or load the demo before saving a project.";
    return;
  }
  download(
    "workspace.bendplan.json",
    serializeProject(sources, { lengthTolerance, angleTolerance }),
  );
  $("#notice").textContent =
    "Project saved locally. It contains your imported data—share it only with intended reviewers.";
};
$("#open-project").onclick = () => $("#project-file").click();
$("#project-file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 30 * 1024 * 1024)
      throw Error("Maximum project size is 30 MB");
    const p = restoreProject(await file.text());
    if (
      sources.length &&
      !confirm("Replace the current workspace with this saved project?")
    )
      return;
    sources = p.sources;
    ({ lengthTolerance, angleTolerance } = p.settings);
    $("#notice").textContent =
      "Project restored. All processing remains local.";
    render();
  } catch (error) {
    $("#notice").textContent = "Could not open project: " + error.message;
  } finally {
    e.target.value = "";
  }
};
$("#export").onclick = () => {
  const report = state().report;
  const rows = [
    ["DRAFT COMPARISON — NOT CONSTRUCTION INSTRUCTIONS"],
    [
      "Length tolerance m",
      lengthTolerance,
      "Angle tolerance degrees",
      angleTolerance,
    ],
    [
      "Category",
      "ID",
      "Reference",
      "Computed",
      "Delta",
      "Status",
      "Source",
      "Input source",
      "Reason",
    ],
  ];
  for (const [category, list] of Object.entries({
    length: report.lengths,
    ip_note: report.turns,
    pipe_bend: report.unvalidated,
  }))
    for (const r of list)
      rows.push([
        category,
        r.id || r.pipe,
        r.reference,
        r.computed,
        r.delta,
        r.status,
        r.source,
        r.inputSource,
        r.reason,
      ]);
  const blob = new Blob(
      ["\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "bendplan-comparison.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
render();
