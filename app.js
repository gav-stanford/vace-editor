const $ = (id) => document.getElementById(id);
const icons = {
  folder: "M2 5h8l2 3h10v12H2z",
  save: "M4 3h13l4 4v14H3V3z M8 3v6h8V3 M7 21v-8h10v8",
  download: "M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  plan: "M3 3h18v18H3z M3 12h18M12 3v18",
  section: "M2 5h20v14H2zM2 11q5-4 10 0t10 0M2 15q5-4 10 0t10 0",
  cut: "M3 17v4h4v-4zM17 3v4h4V3zM7 17 17 7",
  undo: "M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3",
  redo: "M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h3",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  pointer: "M4 3l6 18 3-8 8-3z",
  point: "M8 3v10M3 8h10 M20 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  pan: "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3",
  edit: "M3 21l1-5L17 3l4 4L8 20zM14 6l4 4",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
};
function icon(k) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    icons[k] +
    '"/></svg>'
  );
}
document.querySelectorAll("[data-icon]").forEach((b) => {
  if (!b.title) b.title = b.textContent.trim();
  b.innerHTML = icon(b.dataset.icon) + b.innerHTML;
});
function esc(v) {
  return String(v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}
let timer;
function notify(s) {
  $("notice").textContent = s;
  $("notice").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("notice").hidden = true), 4000);
}
const key = "vace.project.";
let model, mesh, active, selected, view, tool, draft, drag, dirty, zoom, offset, undo, redo, bounds;
const factor = () => units[model.unit];
const fmt = (n) => Number(n.toPrecision(8));
const display = (n) => fmt(n / factor());
const corner = (p) => [0, model.length].includes(p.x) && [0, model.width].includes(p.y);
const len = () => lineLength(model.cut);
const currentLayer = () => model.layers[active] ?? model.layers.at(-1);
function sectionPosition(p) {
  let d = 0;
  const xy = [p.x, p.y];
  for (let i = 1; i < model.cut.length; i++) {
    const a = model.cut[i - 1],
      b = model.cut[i];
    if (onSegment(xy, a, b)) return d + distance(a, xy);
    d += distance(a, b);
  }
}
function save() {
  try {
    $("status").textContent = "Saving…";
    localStorage.setItem(key + model.id, JSON.stringify(model));
    localStorage.setItem("vace.current", model.id);
    dirty = false;
    $("status").textContent = "Saved locally";
  } catch {
    $("status").textContent = "Save failed";
    notify("Browser storage unavailable. Export a copy to keep your changes.");
  }
}
function load(m) {
  checkStructure(m);
  model = m;
  active = m.layers.length > 2 ? 2 : 0;
  selected = -1;
  view = m.layers.length > 2 ? "section" : "plan";
  undo = [];
  redo = [];
  drag = null;
  resetCamera();
  setTool("select");
  refresh();
  save();
}
function resetCamera() {
  zoom = 1;
  offset = [0, 0];
  let low = Infinity,
    high = -Infinity;
  for (const p of model.points)
    for (const z of p.z) {
      low = Math.min(low, z);
      high = Math.max(high, z);
    }
  const pad = Math.max((high - low) * 0.09, 0.001);
  bounds = [low - pad, high + pad];
}
function record(before) {
  if (JSON.stringify(before) !== JSON.stringify(model)) {
    undo.push(before);
    if (undo.length > 80) undo.shift();
    redo = [];
    markDirty();
  }
  refresh();
}
function markDirty() {
  dirty = true;
  $("status").textContent = "Unsaved changes";
}
function change(fn, fit = false) {
  const before = structuredClone(model);
  try {
    fn();
    checkStructure(model);
  } catch (e) {
    model = before;
    refresh();
    throw e;
  }
  if (fit) resetCamera();
  record(before);
}
function historyMove(from, to) {
  if (!from.length) return;
  to.push(model);
  model = from.pop();
  selected = -1;
  active = Math.min(active, model.layers.length);
  resetCamera();
  markDirty();
  refresh();
}
$("undo").onclick = () => historyMove(undo, redo);
$("redo").onclick = () => historyMove(redo, undo);
$("save").onclick = () => {
  save();
  if (!dirty) notify("Project saved in this browser");
};
setInterval(() => {
  if (dirty && !drag) save();
}, 15000);
window.addEventListener("pagehide", () => {
  if (dirty) save();
});
$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(model)], { type: "application/json" }));
  a.download = model.name + ".vace";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
function dialog(title, fields, label, apply) {
  $("heading").textContent = title;
  $("fields").innerHTML = fields;
  $("confirm").textContent = label;
  $("error").textContent = "";
  $("form").onsubmit = (e) => {
    e.preventDefault();
    try {
      apply();
      $("modal").close();
    } catch (err) {
      $("error").textContent = err.message;
    }
  };
  $("modal").showModal();
}
$("cancel").onclick = $("close").onclick = () => $("modal").close();
function field(id, label, v = "", type = "text", optional = false) {
  return (
    "<label>" +
    label +
    '<input id="' +
    id +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    (optional ? "" : "required") +
    (type === "number" ? ' step="any"' : "") +
    "></label>"
  );
}
const numberField = (id, label, v, optional) => field(id, label, v, "number", optional);
const unitOptions = Object.keys(units)
  .map((k) => "<option>" + k + "</option>")
  .join("");
$("unit").innerHTML = unitOptions;
$("unit").onchange = () => change(() => (model.unit = $("unit").value));
$("create").onclick = () => {
  dialog(
    "Create project",
    field("name", "Project name") +
      '<label>Length units<select id="units">' +
      unitOptions +
      '</select></label><div class="pair">' +
      numberField("length", "Length (X)", 1000) +
      numberField("width", "Width (Y)", 500) +
      '</div><div class="pair">' +
      numberField("topZ", "Top elevation", 100) +
      numberField("baseZ", "Base elevation", 0) +
      "</div><p>Start with flat surfaces. Drag points or edit their elevations to shape the terrain.</p>",
    "Start project",
    () => {
      const u = $("units").value;
      const [x, y, top, base] = ["length", "width", "topZ", "baseZ"].map(
        (k) => Number($(k).value) * units[u],
      );
      if (!(x > 0 && y > 0 && top > base && $("name").value.trim()))
        throw Error("Enter a name, positive dimensions and a top above the base.");
      save();
      load(createTerrain($("name").value.trim(), x, y, u, top, base));
    },
  );
};
$("title").onclick = () =>
  dialog(
    "Project settings",
    field("name", "Project name", model.name) +
      "<p>Footprint · " +
      display(model.length) +
      " × " +
      display(model.width) +
      " " +
      model.unit +
      "</p>",
    "Save",
    () => change(() => (model.name = $("name").value.trim())),
  );
$("projects").onclick = () => {
  save();
  const projects = [];
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(key)) {
        try {
          const m = JSON.parse(localStorage[k]);
          checkStructure(m);
          projects.push(m);
        } catch {
          notify("A saved project could not be read.");
        }
      }
  } catch {}
  dialog(
    "Projects",
    projects
      .map(
        (m, i) =>
          '<button type="button" id="project' +
          i +
          '">' +
          icon("folder") +
          esc(m.name) +
          " · " +
          m.layers.length +
          " layers</button>",
      )
      .join("") + '<button type="button" id="open">Open .vace file</button>',
    "New project",
    () => {},
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    $("modal").close();
    $("create").click();
  };
  projects.forEach(
    (m, i) =>
      ($("project" + i).onclick = () => {
        load(m);
        $("modal").close();
      }),
  );
  $("open").onclick = () => $("file").click();
};
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  try {
    const m = JSON.parse(await file.text());
    checkStructure(m);
    m.id = crypto.randomUUID();
    load(m);
    $("modal").close();
  } catch (e) {
    $("error").textContent = "Cannot open this project. " + e.message;
  }
  $("file").value = "";
};
function layerDialog(i, adding = false) {
  const l = adding
    ? {
        name: "Layer " + (model.layers.length + 1),
        color: colors[model.layers.length % colors.length],
      }
    : model.layers[i];
  const layers = model.layers
    .map(
      (a, j) =>
        '<option value="' +
        j +
        '" ' +
        (i === j ? "selected" : "") +
        ">" +
        esc(a.name) +
        "</option>",
    )
    .join("");
  const rate = (k) => (k ? display(k) : "");
  dialog(
    adding ? "Add layer" : "Layer properties",
    field("name", "Layer name", l.name) +
      (adding
        ? '<label>Split layer<select id="parent">' +
          layers +
          "</select></label>" +
          numberField("fraction", "Depth of new contact (% of layer thickness)", 50) +
          "<p>The new layer occupies the lower part of the split.</p>"
        : "") +
      field("color", "Layer color", l.color, "color") +
      "<p>Hydraulic conductivity (" +
      model.unit +
      '/day)</p><div class="pair">' +
      numberField("kh", "Horizontal Kₕ", rate(l.kh), true) +
      numberField("kv", "Vertical Kᵥ", rate(l.kv), true) +
      "</div>" +
      (!adding && model.layers.length > 1
        ? '<button type="button" id="removeLayer" class="danger">Remove layer and merge with neighbor</button>'
        : ""),
    adding ? "Add layer" : "Apply",
    () => {
      const read = (id) => ($(id).value === "" ? null : Number($(id).value) * factor());
      const props = {
        name: $("name").value.trim(),
        color: $("color").value,
        kh: read("kh"),
        kv: read("kv"),
      };
      if (adding) {
        const j = Number($("parent").value),
          f = Number($("fraction").value) / 100;
        if (!(f > 0 && f < 1)) throw Error("Depth must be between 0 and 100%.");
        change(() => {
          if (model.layers[j].outline) props.outline = structuredClone(model.layers[j].outline);
          model.layers.splice(j + 1, 0, props);
          for (const p of model.points) p.z.splice(j + 1, 0, p.z[j] * (1 - f) + p.z[j + 1] * f);
        });
        active = j + 1;
        refresh();
      } else change(() => Object.assign(model.layers[i], props));
    },
  );
  if ($("removeLayer"))
    $("removeLayer").onclick = () => {
      change(() => {
        model.layers.splice(i, 1);
        model.points.forEach((p) => p.z.splice(Math.max(1, i), 1));
        active = Math.min(i, model.layers.length - 1);
      });
      $("modal").close();
    };
}
$("addLayer").onclick = () => layerDialog(Math.min(active, model.layers.length - 1), true);
$("surface").onchange = () => {
  active = +$("surface").value;
  refresh();
};
function refresh() {
  mesh = triangulate(model);
  $("title").textContent = model.name;
  $("unit").value = model.unit;
  $("undo").disabled = !undo.length;
  $("redo").disabled = !redo.length;
  $("layers").innerHTML = model.layers
    .map(
      (l, i) =>
        '<div class="layer ' +
        (i === active ? "current" : "") +
        '"><button title="Edit upper surface"><i class="swatch" style="background:' +
        l.color +
        '"></i>' +
        esc(l.name) +
        '</button><button title="Edit layer properties">' +
        icon("edit") +
        "</button></div>",
    )
    .join("");
  Array.from($("layers").children).forEach((row, i) => {
    row.firstChild.onclick = () => {
      active = i;
      refresh();
    };
    row.lastChild.onclick = () => layerDialog(i);
  });
  $("surface").innerHTML =
    model.layers
      .map((l, i) => "<option>" + (i ? "Contact" : "Top") + " · " + esc(l.name) + "</option>")
      .join("") + "<option>Model base</option>";
  $("surface").selectedIndex = active;
  $("pointHead").innerHTML = ["Point", "X", "Y", "Z"].map((s) => "<span>" + s + "</span>").join("");
  const warnings = issues(model);
  $("health").className = warnings.length ? "bad" : "";
  $("health").innerHTML = warnings.length
    ? warnings.length + (warnings.length === 1 ? " draft issue" : " draft issues")
    : icon("check") + "Terrain valid";
  $("health").onclick = () =>
    dialog(
      "Terrain validation",
      warnings.length
        ? warnings.map((w) => "<p>" + esc(w) + "</p>").join("")
        : "<p>Layer thicknesses and hydraulic conductivities are positive.</p>",
      "Done",
      () => {},
    );
  refreshRows();
  draw();
}
function refreshRows() {
  let html = "",
    count = 0;
  model.points.forEach((p, i) => {
    if (
      !contains(currentLayer(), [p.x, p.y]) ||
      (view === "section" && sectionPosition(p) === undefined)
    )
      return;
    count++;
    html +=
      '<div class="row ' +
      (i === selected ? "chosen" : "") +
      '" data-index="' +
      i +
      '">' +
      [p.name, display(p.x), display(p.y), display(p.z[active])]
        .map(
          (v, j) =>
            '<input aria-label="' +
            ["Name", "X", "Y", "Z"][j] +
            '" value="' +
            esc(v) +
            '" ' +
            (j ? 'inputmode="decimal"' : "") +
            (corner(p) && (j === 1 || j === 2) ? ' readonly title="Fixed corner"' : "") +
            " >",
        )
        .join("") +
      '<button title="Remove point" ' +
      (corner(p) ? "disabled" : "") +
      ">" +
      icon("close") +
      "</button></div>";
  });
  $("rows").innerHTML =
    html || '<p style="padding:0 18px">Add points along this section to edit the surface here.</p>';
  $("count").textContent = count;
}
function choose(i) {
  selected = i;
  for (const row of $("rows").children)
    row.classList.toggle("chosen", row.dataset.index === String(i));
  draw();
}
$("rows").onfocusin = (e) => choose(+e.target.parentElement.dataset.index);
$("rows").onkeydown = (e) => {
  if (e.target.tagName === "INPUT" && e.key === "Enter") e.target.blur();
};
$("rows").onchange = (e) => {
  const row = e.target.parentElement,
    i = +row.dataset.index,
    j = Array.from(row.children).indexOf(e.target);
  const v = e.target.value.trim();
  try {
    change(() => {
      if (!v) throw Error("A value is required.");
      const p = model.points[i];
      if (!j) p.name = v;
      else if (j === 3) p.z[active] = Number(v) * factor();
      else p[j === 1 ? "x" : "y"] = Number(v) * factor();
    }, j === 3);
  } catch (err) {
    notify(err.message);
  }
};
$("rows").onclick = (e) => {
  const b = e.target.closest("button");
  if (b)
    change(() => {
      model.points.splice(+b.parentElement.dataset.index, 1);
      selected = -1;
    });
};
const canvas = $("plot"),
  ctx = canvas.getContext("2d");
let frame;
function path(points, stroke, width = 1, fill) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function label(s, x, y, align = "center", color = "#52697a", bold = false) {
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.font = (bold ? "600 13px" : "12px") + " Roboto, sans-serif";
  ctx.fillText(s, x, y);
}
function circle(x, y, r, color, stroke, width) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function texture(i) {
  const tile = document.createElement("canvas");
  tile.width = 48;
  tile.height = 32;
  const c = tile.getContext("2d");
  c.strokeStyle = "#273c4650";
  c.lineWidth = 1;
  for (let k = 0; k < 14; k++) {
    const x = (k * 31 + 7) % 48,
      y = (k * 13 + 2) % 32;
    c.beginPath();
    switch (i % 5) {
      case 0:
        c.arc(x, y, k % 2 ? 0.6 : 1, 0, Math.PI * 2);
        break;
      case 1:
        c.moveTo(x, y);
        c.lineTo(x + 2, y);
        break;
      case 2:
        if (k < 6) {
          c.moveTo(x, y);
          c.lineTo(x + 11, y);
        }
        break;
      case 3:
        if (k < 7) c.ellipse(x, y, 2 + (k % 3), 1.6, k * 0.3, 0, Math.PI * 2);
        break;
      case 4:
        if (k < 5) {
          c.moveTo(x, y);
          c.lineTo(x - 6, y + 7);
        }
        break;
    }
    c.stroke();
  }
  return ctx.createPattern(tile, "repeat");
}
const textures = colors.map((_, i) => texture(i));
function ticks(low, high, step, fn) {
  const size = 10 ** Math.floor(Math.log10(step));
  const delta = [1, 2, 5, 10].find((v) => v * size >= step) * size;
  for (let i = Math.ceil(low / delta), j = 0; i * delta <= high && j < 200; i++, j++) fn(i * delta);
}
function elevationShade(rgb, fraction) {
  const target = fraction < 0.5 ? 255 : 0;
  const strength = Math.abs(fraction - 0.5) * (fraction < 0.5 ? 1 : 0.6);
  const channels = rgb.map((value) => Math.round(value + (target - value) * strength));
  return "rgb(" + channels.join(",") + ")";
}
function sectionLetter(index) {
  let name = "";
  do {
    name = String.fromCharCode(65 + (index % 26)) + name;
    index = Math.floor(index / 26) - 1;
  } while (index >= 0);
  return name;
}
function drawSectionLabels(plan) {
  const { X, Y, left, right, high, low } = frame;
  const color = "#993b24";
  let station = 0;
  const placed = [];
  model.cut.forEach((point, i) => {
    if (i) station += distance(model.cut[i - 1], point);
    const x = X(plan ? point[0] : station);
    const y = plan ? Y(point[1]) : high;
    if (x < left - 1 || x > right + 1 || y < high - 1 || y > low + 1) return;
    const name = sectionLetter(i);
    const radius = 10 + (name.length - 1) * 4;
    let labelY = y - 18;
    while (placed.some((p) => Math.hypot(p.x - x, p.y - labelY) < p.radius + radius + 2)) {
      labelY += 2 * radius + 3;
    }
    placed.push({x, y: labelY, radius});
    if (plan) {
      circle(x, y, 3, color, "white", 1);
    } else {
      ctx.setLineDash([4, 4]);
      path([[x, high], [x, low]], "#69311e80", 1.2);
      ctx.setLineDash([]);
    }
    circle(x, labelY, radius, "white", color, 1.5);
    label(name, x, labelY, "center", color, true);
  });
}
function draw() {
  if (!model) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    r = devicePixelRatio;
  if (!w || !h) return;
  canvas.width = w * r;
  canvas.height = h * r;
  ctx.scale(r, r);
  const plan = view === "plan",
    width = plan ? model.length : len(),
    [bottom, top] = plan ? [0, model.width] : bounds;
  const left = w < 550 ? 65 : 84,
    right = w - (w < 550 ? 54 : 74),
    high = 88,
    low = h - 108;
  const sx =
    zoom * (plan ? Math.min((right - left) / width, (low - high) / top) : (right - left) / width);
  const sy = plan ? sx : (zoom * (low - high)) / (top - bottom);
  const X = (v) => (left + right) / 2 + (v - width / 2) * sx + offset[0],
    Y = (v) => (high + low) / 2 - (v - (bottom + top) / 2) * sy + offset[1];
  const invX = (x) => (x - X(0)) / sx,
    invY = (y) => (Y(0) - y) / sy;
  frame = { X, Y, invX, invY, left, right, high, low, width, handles: [] };
  $("viewName").textContent = plan ? "Plan view" : "Section A – " + sectionLetter(model.cut.length - 1);
  $("details").textContent = plan
    ? display(model.length) + " × " + display(model.width) + " " + model.unit
    : "Vertical exaggeration " + fmt(Number((sy / sx).toPrecision(3))) + "×";
  $("scale").textContent = Math.round(zoom * 100) + "%";
  const u = model.unit;
  ctx.fillStyle = "white";
  ctx.fillRect(left, high, right - left, low - high);
  ticks(invX(left) / factor(), invX(right) / factor(), 76 / sx / factor(), (v) => {
    const x = X(v * factor());
    path(
      [
        [x, high],
        [x, low],
      ],
      "#e4ebf0",
    );
    label(fmt(v), x, low + 17);
  });
  ticks(invY(low) / factor(), invY(high) / factor(), 43 / sy / factor(), (v) => {
    const y = Y(v * factor());
    path(
      [
        [left, y],
        [right, y],
      ],
      "#e4ebf0",
    );
    label(fmt(v), left - 10, y, "right");
  });
  label((plan ? "X" : "Distance") + " (" + u + ")", (left + right) / 2, low + 42);
  ctx.save();
  ctx.translate(18, (high + low) / 2);
  ctx.rotate(-Math.PI / 2);
  label((plan ? "Y" : "Elevation") + " (" + u + ")", 0, 0);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 9, high - 9, right - left + 18, low - high + 18);
  ctx.clip();
  if (plan) {
    // The model base belongs to the bottom layer.
    const layer = model.layers[active] ?? model.layers.at(-1);
    const rgb = layer.color
      .slice(1)
      .match(/../g)
      .map((hex) => parseInt(hex, 16));
    const values = model.points.map((p) => p.z[active]),
      min = Math.min(...values),
      max = Math.max(...values);
    const screen = ([x, y]) => [X(x), Y(y)];
    const ring = footprint(model, layer).map(screen);
    ctx.save();
    path(ring);
    ctx.clip();
    for (const tri of mesh) {
      const coords = tri.map((p) => [X(p.x), Y(p.y)]);
      const mean = tri.reduce((sum, p) => sum + p.z[active], 0) / 3;
      const fraction = max === min ? 0.5 : (mean - min) / (max - min);
      path(coords, "#ffffff80", 1.2, elevationShade(rgb, fraction));
    }
    ctx.restore();
    path([...ring, ring[0]], elevationShade(rgb, 1), 1.5);
    if (!draft) {
      ctx.setLineDash([7, 4]);
      path(model.cut.map(screen), "#b34429", 2);
      ctx.setLineDash([]);
    } else {
      const vertices = draft.points.map(screen);
      const shape = draft.kind === "outline";
      if (shape && vertices.length >= 3)
        path([...vertices, vertices[0]], "#056e69", 2, "#30af961f");
      else path(vertices, "#b34429", 2.5);
      if (draft.hover && vertices.length && !drag) {
        ctx.setLineDash([4, 4]);
        path([vertices.at(-1), screen(draft.hover)], "#145867", 1.5);
        ctx.setLineDash([]);
      }
      vertices.forEach(([x, y], i) => {
        const name = shape ? String(i + 1) : sectionLetter(i);
        circle(x, y, 10 + (name.length - 1) * 4, "white", "#056e69", 2);
        label(name, x, y, "center", "#056e69", true);
      });
    }
  } else {
    const pieces = sectionPieces(model, mesh);
    const lines = [];
    model.layers.forEach((l, i) => {
      for (const part of pieces[i]) {
        const line = (k) => part.map((p) => [X(p.d), Y(p.z[k])]);
        const poly = line(i).concat(line(i + 1).reverse());
        path(poly, null, 0, l.color);
        path(poly, "#243d4866", 1.2, textures[i % 5]);
        if (l === currentLayer()) lines.push(line(active));
      }
    });
    lines.forEach((line) => path(line, "#056e69", 2.7));
    if (!pieces.some((parts) => parts.length))
      label("Section misses all layers", (left + right) / 2, (high + low) / 2);
  }
  model.points.forEach((p, i) => {
    if (draft || !contains(currentLayer(), [p.x, p.y])) return;
    const d = plan ? p.x : sectionPosition(p);
    if (d === undefined) return;
    const x = X(d),
      y = Y(plan ? p.y : p.z[active]);
    if (x < left - 1 || x > right + 1 || y < high - 1 || y > low + 1) return;
    frame.handles.push({ x, y, i });
    if (i === selected) circle(x, y, 10, "#006e6850");
    circle(x, y, i === selected ? 6 : 4.6, i === selected ? "#0c8c80" : "white", "#056e69", 2);
  });
  ctx.restore();
  if (!draft) drawSectionLabels(plan);
}
function setTool(next) {
  tool = next;
  for (const k of ["select", "add", "pan", "cut"]) $(k).classList.toggle("active", k === tool);
  for (const k of ["plan", "section"]) $(k).classList.toggle("active", k === view);
  canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair";
  $("hint").textContent = {
    pan: "Drag to pan · Scroll to zoom",
    cut: "Pick a starting point for the section · Esc to cancel",
    add: "Click to add a control point · Esc to finish",
    select:
      view === "plan"
        ? "Drag points in X and Y · Edit Z in the sidebar"
        : "Drag a point to change elevation · Click a layer to select it",
  }[tool];
}
function switchView(next) {
  view = next;
  resetCamera();
  setTool("select");
  refresh();
}
$("plan").onclick = () => switchView("plan");
$("section").onclick = () => switchView("section");
function startSketch(kind) {
  const shape = kind === "outline";
  const points = shape ? structuredClone(footprint(model, currentLayer())) : [];
  draft = { kind, points, returnView: view, button: $(kind), original: $(kind).innerHTML };
  switchView("plan");
  document.body.classList.add("drawing");
  document.body.classList.toggle("sectionDraft", !shape);
  $("sketch").hidden = false;
  $("rectangle").hidden = !shape;
  $("sketchTitle").textContent = shape ? currentLayer().name + " outline" : "Section line";
  $("instructions").textContent = shape
    ? "Drag corners or click an edge to insert a corner. Clear points to draw a new polygon."
    : "Click two or more points in order. Drag a point to adjust the line, then choose Done to open the vertical section.";
  for (const id of [
    "section",
    "plan",
    "unit",
    "cut",
    "projects",
    "create",
    "title",
    "save",
    "export",
  ])
    $(id).disabled = true;
  draft.button.textContent = "Done";
  draft.button.title = "Done";
  canvas.style.cursor = "crosshair";
  updateSketch();
}
function updateSketch() {
  const { kind, points, button } = draft;
  const shape = kind === "outline";
  button.disabled = shape
    ? !validOutline(points)
    : points.length < 2 || points.some((p, i) => i && distance(p, points[i - 1]) < 1e-8);
  $("hint").textContent = shape
    ? points.length < 3
      ? "Select at least three corners"
      : button.disabled
        ? "Fix crossing or overlapping edges"
        : "Drag corners · Click an edge to add a point"
    : points.length +
      " points · " +
      display(lineLength(points)) +
      " " +
      model.unit +
      " · Esc to cancel";
  $("vertices").innerHTML = points
    .map(
      (point, i) =>
        "<div><b>" +
        (shape ? i + 1 : sectionLetter(i)) +
        "</b>" +
        point
          .map(
            (v, j) =>
              '<input type="number" step="any" aria-label="' +
              (j ? "Y" : "X") +
              " " +
              (shape ? i + 1 : sectionLetter(i)) +
              " (" +
              model.unit +
              ')" value="' +
              display(v) +
              '">',
          )
          .join("") +
        '<button title="Remove vertex">' +
        icon("close") +
        "</button></div>",
    )
    .join("");
  Array.from($("vertices").children).forEach((row, i) => {
    row.lastChild.onclick = () => {
      points.splice(i, 1);
      updateSketch();
    };
    row.querySelectorAll("input").forEach(
      (input, j) =>
        (input.onchange = () => {
          const v = Number(input.value) * factor();
          if (input.value && v >= 0 && v <= (j ? model.width : model.length)) points[i][j] = v;
          else notify("Choose a coordinate inside the project.");
          updateSketch();
        }),
    );
  });
  draw();
}
function editSketch(e, x, y) {
  const { points, kind } = draft;
  const pixel = ([a, b]) => [frame.X(a), frame.Y(b)];
  const cursor = [e.offsetX, e.offsetY];
  let vertex = points.findIndex((p) => distance(pixel(p), cursor) < 10);
  if (vertex < 0) {
    vertex = points.length;
    if (kind === "outline" && points.length >= 3) {
      const edge = points.findIndex((p, i) => {
        const a = pixel(p),
          b = pixel(points[(i + 1) % points.length]);
        return distance(cursor, mix(a, b, projection(cursor, a, b))) < 8;
      });
      if (edge >= 0) vertex = edge + 1;
    }
    points.splice(vertex, 0, [x, y]);
  }
  drag = { vertex };
  canvas.setPointerCapture(e.pointerId);
  updateSketch();
}
function endSketch(apply) {
  const { kind, points, button, original, returnView } = draft;
  if (apply && button.disabled) return;
  if (apply)
    change(() => {
      if (kind === "cut") model.cut = points;
      else currentLayer().outline = points;
    });
  button.innerHTML = original;
  button.title = button.textContent.trim();
  for (const id of [
    "section",
    "plan",
    "unit",
    "cut",
    "projects",
    "create",
    "title",
    "save",
    "export",
    "outline",
  ])
    $(id).disabled = false;
  $("sketch").hidden = true;
  document.body.classList.remove("drawing", "sectionDraft");
  draft = null;
  drag = null;
  switchView(apply ? (kind === "cut" ? "section" : "plan") : returnView);
}
$("cut").onclick = () => (draft ? endSketch(true) : startSketch("cut"));
$("outline").onclick = () => (draft ? endSketch(true) : startSketch("outline"));
$("clearSketch").onclick = () => {
  draft.points = [];
  updateSketch();
};
$("rectangle").onclick = () => {
  draft.points = footprint(model, {});
  updateSketch();
};
$("cancelSketch").onclick = () => endSketch(false);
for (const k of ["pan", "select", "add"]) $(k).onclick = () => setTool(k);
$("newPoint").onclick = () => setTool("add");
$("fit").onclick = () => {
  resetCamera();
  draw();
};
function magnify(r, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  const next = Math.max(0.25, Math.min(40, zoom * r));
  const dx = x - (frame.left + frame.right) / 2,
    dy = y - (frame.low + frame.high) / 2;
  offset = [dx + ((offset[0] - dx) * next) / zoom, dy + ((offset[1] - dy) * next) / zoom];
  zoom = next;
  draw();
}
$("zoomIn").onclick = () => magnify(1.25);
$("zoomOut").onclick = () => magnify(0.8);
canvas.onwheel = (e) => {
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * 0.001), e.offsetX, e.offsetY);
};
function clamp(n, l, h) {
  return Math.min(h, Math.max(l, n));
}
function at(e) {
  const d = clamp(frame.invX(e.offsetX), 0, frame.width);
  const height = frame.invY(e.offsetY);
  const [x, y] = view === "plan" ? [d, clamp(height, 0, model.width)] : along(model.cut, d);
  return { x, y, d, height };
}
canvas.onpointerdown = (e) => {
  const px = e.offsetX,
    py = e.offsetY;
  if (e.button === 1 || tool === "pan") {
    drag = { px, py, offset };
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (e.button !== 0) return;
  const { x, y, d, height } = at(e);
  if (draft) {
    if (Math.abs(px - frame.X(x)) <= 9 && Math.abs(py - frame.Y(y)) <= 9) editSketch(e, x, y);
    return;
  }
  const hit = frame.handles.find((h) => Math.hypot(px - h.x, py - h.y) < 10);
  if (hit && tool === "select") {
    choose(hit.i);
    $("rows").querySelector(".chosen")?.scrollIntoView({ block: "nearest" });
    drag = { i: hit.i, before: structuredClone(model) };
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (
    Math.abs(px - frame.X(d)) > 3 ||
    py < frame.high ||
    py > frame.low ||
    (view === "plan" && Math.abs(py - frame.Y(y)) > 3)
  )
    return;
  if (tool === "add" && !contains(currentLayer(), [x, y]))
    return notify("Choose a location inside the layer outline.");
  const z = interpolate(mesh, x, y);
  if (!z) return;
  if (tool === "add") {
    if (hit) {
      notify("A point already exists here.");
      return;
    }
    if (view === "section") z[active] = height;
    let n = model.points.length + 1;
    while (model.points.some((p) => p.name === "P" + n)) n++;
    try {
      change(() => model.points.push({ name: "P" + n, x, y, z }));
      choose(model.points.length - 1);
      $("rows").lastElementChild?.scrollIntoView({ block: "nearest" });
    } catch (err) {
      notify(err.message);
    }
  } else if (view === "section") {
    const i = model.layers.findIndex(
      (l, i) => contains(l, [x, y]) && height <= z[i] && height >= z[i + 1],
    );
    if (i >= 0) {
      active = i;
      selected = -1;
      refresh();
    }
  }
};
canvas.onpointermove = (e) => {
  const { x, y, height } = at(e);
  const z =
    view === "plan"
      ? contains(currentLayer(), [x, y])
        ? interpolate(mesh, x, y)?.[active]
        : undefined
      : height;
  $("coords").textContent =
    "X  " +
    display(x).toFixed(3) +
    "    Y  " +
    display(y).toFixed(3) +
    "    Z  " +
    (z === undefined ? "—" : display(z).toFixed(3)) +
    " " +
    model.unit;
  if (draft && !drag) {
    draft.hover = [x, y];
    draw();
  }
  if (!drag) return;
  if (drag.offset) {
    offset = [drag.offset[0] + e.offsetX - drag.px, drag.offset[1] + e.offsetY - drag.py];
    draw();
    return;
  }
  if (draft) {
    draft.points[drag.vertex] = [x, y];
    updateSketch();
    return;
  }
  const p = model.points[drag.i];
  if (view === "section") p.z[active] = height;
  else if (
    contains(currentLayer(), [x, y]) &&
    !corner(p) &&
    !model.points.some((q) => q !== p && q.x === x && q.y === y)
  ) {
    p.x = x;
    p.y = y;
    mesh = triangulate(model);
  }
  refreshRows();
  draw();
};
canvas.onpointerup = () => {
  const before = drag?.before;
  drag = null;
  if (before) record(before);
  if (draft) updateSketch();
};
canvas.onpointercancel = () => {
  if (drag?.before) model = drag.before;
  drag = null;
  refresh();
};
canvas.onpointerleave = () => {
  $("coords").textContent = "";
  if (draft) {
    draft.hover = null;
    draw();
  }
};
document.onkeydown = (e) => {
  if ($("modal").open) return;
  if (draft) {
    if (e.key === "Escape") endSketch(false);
    if (e.key === "Enter") endSketch(true);
    return;
  }
  if (e.key === "Escape") setTool("select");
  if (e.metaKey || e.ctrlKey) {
    if (e.key === "s") {
      e.preventDefault();
      $("save").click();
    }
    if (e.key.toLowerCase() === "z" && e.target.tagName !== "INPUT") {
      e.preventDefault();
      $(e.shiftKey ? "redo" : "undo").click();
    }
  }
};
try {
  const last = localStorage.getItem("vace.current");
  load(last ? JSON.parse(localStorage.getItem(key + last)) : example());
} catch {
  load(example());
  notify("Could not open the last project. Showing the example.");
}
new ResizeObserver(draw).observe(canvas);
