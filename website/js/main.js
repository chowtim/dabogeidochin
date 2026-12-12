import { assess, formatExactHkd, formatHkd, halfHoursOf, parseDecimal, renderShareMessage } from "./logic.js";
import { loadMemory, saveMemory } from "./store.js";

const memory = loadMemory(safeStorage());
const state = {
  shuttlecocks: "",
  pricePerTube: memory.pricePerTube,
  perTube: "12",
  courts: "1",
  hours: "2",
  sameEveryHour: memory.sameEveryHour,
  hourlyFee: memory.hourlyFee,
  hourlyFees: memory.hourlyFees.slice(),
  totalFeePerCourt: memory.totalFeePerCourt,
  participants: "",
  shareTemplate: memory.shareTemplate,
};

let started = false;
let feeShape = "";
let shareAmount = null;

const $ = (id) => document.getElementById(id);

$("pricePerTube").value = state.pricePerTube;
$("perTube").value = state.perTube;
$("courts").value = state.courts;
$("hours").value = state.hours;
$("share-template").value = state.shareTemplate;

$("share-template").addEventListener("input", () => {
  state.shareTemplate = $("share-template").value;
  saveShareTemplate();
  paintSharePreview();
  $("share-status").textContent = "";
});
$("copy-message").addEventListener("click", () => copyRendered());
$("share-message").addEventListener("click", () => shareRendered());

bindStepper("shuttlecocks", "shuttle-minus", "shuttle-plus", 1, 0);
bindStepper("courts", "courts-minus", "courts-plus", 1, 1);
bindStepper("hours", "hours-minus", "hours-plus", 0.5, 0.5);
bindStepper("participants", "people-minus", "people-plus", 1, 0);

$("pricePerTube").addEventListener("input", () => {
  started = true;
  state.pricePerTube = $("pricePerTube").value;
  persist();
  settle();
});

$("perTube").addEventListener("input", () => {
  started = true;
  state.perTube = $("perTube").value;
  $("per-tube-shown").textContent = state.perTube.trim() || "12";
  settle();
});

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  started = true;
  syncFees();
  settle();
  $("slip").scrollIntoView({ block: "nearest" });
});

settle();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

function bindStepper(id, minusId, plusId, step, min) {
  const input = $(id);
  $(minusId).addEventListener("click", () => shift(-step));
  $(plusId).addEventListener("click", () => shift(step));
  input.addEventListener("input", () => {
    started = true;
    state[id] = input.value;
    persist();
    settle();
  });

  function shift(delta) {
    started = true;
    const parsed = parseDecimal(input.value);
    let next;
    if (!parsed.ok) next = delta > 0 ? Math.max(min, 1) : min;
    else next = Math.max(min, roundToStep(parsed.value + delta, step));
    input.value = formatStep(next, step);
    state[id] = input.value;
    persist();
    settle();
  }
}

function roundToStep(value, step) {
  const units = Math.round(value / step);
  const snapped = units * step;
  return step === 0.5 ? Math.round(snapped * 2) / 2 : Math.round(snapped);
}

function formatStep(value, step) {
  if (step === 0.5) {
    const halves = Math.round(value * 2);
    return halves % 2 === 0 ? String(halves / 2) : (halves / 2).toFixed(1);
  }
  return String(Math.round(value));
}

function syncFees() {
  const hourly = document.querySelector("[data-fee='hourly']");
  if (hourly) state.hourlyFee = hourly.value;
  const total = document.querySelector("[data-fee='total']");
  if (total) state.totalFeePerCourt = total.value;
  document.querySelectorAll("[data-fee='hour']").forEach((input) => {
    state.hourlyFees[Number(input.dataset.index)] = input.value;
  });
  const same = document.querySelector("[data-fee='same']");
  if (same) state.sameEveryHour = same.checked;
}

function shapeNow() {
  const parsed = parseDecimal(state.hours);
  if (!parsed.ok) return "invalid";
  const halves = halfHoursOf(parsed.value);
  if (halves == null) return "invalid";
  if (halves % 2 !== 0) return "total";
  const hourCount = halves / 2;
  if (hourCount > 1 && state.sameEveryHour === false) return `each:${hourCount}`;
  return hourCount > 1 ? "hourly-check" : "hourly";
}

function renderFees() {
  const shape = shapeNow();
  if (shape === feeShape) return;
  feeShape = shape;
  const mount = $("court-fees");
  mount.replaceChildren();
  if (shape === "invalid") {
    mount.append(hint("時數要係 0.5 個鐘一格，先至可以填場租。"));
    return;
  }
  if (shape === "total") {
    mount.append(hint("呢個數係一個場由頭到尾嘅場租。幾多個場就乘幾多。"));
    mount.append(moneyField("一個場成個時段幾多錢", state.totalFeePerCourt, { fee: "total", id: "totalFeePerCourt" }));
    return;
  }
  if (shape === "hourly-check" || shape.startsWith("each:")) mount.append(sameBox());
  if (shape.startsWith("each:")) {
    const count = Number(shape.slice(5));
    mount.append(hint("每個鐘填一個場嘅場租，之後再乘場地數目。"));
    for (let index = 0; index < count; index += 1) {
      mount.append(moneyField(
        `第 ${index + 1} 個鐘，一個場幾多錢`,
        state.hourlyFees[index] ?? "",
        { fee: "hour", index: String(index), id: `hourly-${index}` },
      ));
    }
    return;
  }
  mount.append(moneyField("每個鐘一個場幾多錢", state.hourlyFee, { fee: "hourly", id: "hourlyFee" }));
}

function sameBox() {
  const label = document.createElement("label");
  label.className = "check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.dataset.fee = "same";
  input.checked = state.sameEveryHour;
  const text = document.createElement("span");
  text.textContent = "每個鐘場租一樣";
  input.addEventListener("change", () => {
    started = true;
    state.sameEveryHour = input.checked;
    if (input.checked && !isMoney(state.hourlyFee)) {
      const found = state.hourlyFees.find((fee) => isMoney(fee));
      if (found) state.hourlyFee = found;
    }
    if (!input.checked && isMoney(state.hourlyFee)) {
      const parsed = parseDecimal(state.hours);
      const halves = parsed.ok ? halfHoursOf(parsed.value) : null;
      const count = halves != null && halves % 2 === 0 ? halves / 2 : 0;
      for (let index = 0; index < count; index += 1) {
        if (!isMoney(state.hourlyFees[index])) state.hourlyFees[index] = state.hourlyFee;
      }
    }
    persist();
    settle();
  });
  label.append(input, text);
  return label;
}

function moneyField(labelText, value, meta) {
  const label = document.createElement("label");
  label.className = "money-field";
  const span = document.createElement("span");
  span.textContent = labelText;
  const wrap = document.createElement("span");
  wrap.className = "money-input";
  const prefix = document.createElement("span");
  prefix.className = "prefix";
  prefix.setAttribute("aria-hidden", "true");
  prefix.textContent = "HK$";
  const input = document.createElement("input");
  input.id = meta.id;
  input.type = "text";
  input.inputMode = "decimal";
  input.enterKeyHint = "done";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = value;
  input.dataset.fee = meta.fee;
  if (meta.index != null) input.dataset.index = meta.index;
  input.addEventListener("input", () => {
    started = true;
    if (meta.fee === "hourly") state.hourlyFee = input.value;
    if (meta.fee === "total") state.totalFeePerCourt = input.value;
    if (meta.fee === "hour") state.hourlyFees[Number(meta.index)] = input.value;
    persist();
    settle();
  });
  wrap.append(prefix, input);
  label.append(span, wrap);
  return label;
}

function hint(text) {
  const node = document.createElement("p");
  node.className = "hint";
  node.textContent = text;
  return node;
}

function persist() {
  const previous = loadMemory(safeStorage());
  const next = {
    ...previous,
    hourlyFees: previous.hourlyFees.slice(),
    sameEveryHour: state.sameEveryHour,
  };
  if (isMoney(state.pricePerTube)) next.pricePerTube = state.pricePerTube.trim();
  if (isMoney(state.hourlyFee)) next.hourlyFee = state.hourlyFee.trim();
  if (isMoney(state.totalFeePerCourt)) next.totalFeePerCourt = state.totalFeePerCourt.trim();
  state.hourlyFees.forEach((fee, index) => {
    if (isMoney(fee)) next.hourlyFees[index] = fee.trim();
  });
  try {
    saveMemory(next, safeStorage());
  } catch {
    /* 私人瀏覽可能拒絕寫入，計數仍然可以繼續。 */
  }
}

function isMoney(raw) {
  const parsed = parseDecimal(raw);
  return parsed.ok && parsed.value >= 0;
}

function settle() {
  renderFees();
  const result = assess({
    shuttlecocks: state.shuttlecocks,
    pricePerTube: state.pricePerTube,
    perTube: state.perTube,
    courts: state.courts,
    hours: state.hours,
    sameEveryHour: state.sameEveryHour,
    hourlyFee: state.hourlyFee,
    hourlyFees: state.hourlyFees,
    totalFeePerCourt: state.totalFeePerCourt,
    participants: state.participants,
  });
  const slip = $("slip");
  const bar = $("bar");
  slip.replaceChildren();
  markFields(result);

  if (!started) {
    slip.append(prompt("填好用球、場租同人數，就會計每人幾多。"));
    hideBar();
    syncShare(null);
    return;
  }
  showBar();
  if (!result.ok) {
    const list = document.createElement("ul");
    list.id = "errors";
    list.className = "errors";
    for (const error of result.errors) {
      const item = document.createElement("li");
      item.textContent = error.message;
      list.append(item);
    }
    slip.append(list);
    bar.textContent = result.errors[0]?.message || "未計到";
    syncShare(null);
    return;
  }

  slip.append(billLine("羽毛球", formatHkd(result.shuttlecockCost), "shuttlecock-cost"));
  slip.append(billLine("場租", formatHkd(result.courtCost), "court-cost"));
  slip.append(billLine("總數", formatHkd(result.total), "total-cost"));
  slip.append(serviceLine());
  slip.append(billLine("每人", formatHkd(result.perPerson, 1), "per-person", true));
  if (result.roundedUp) {
    const note = document.createElement("p");
    note.className = "round-note";
    note.id = "round-note";
    note.textContent = `原本每人 ${formatExactHkd(result.exactShare)}，因為唔係剛剛好到一個位小數，所以向上捨入到 ${formatHkd(result.perPerson, 1)}。`;
    slip.append(note);
  }
  bar.textContent = `每人 ${formatHkd(result.perPerson, 1)}`;
  syncShare(result);
}

function syncShare(result) {
  const box = $("share-box");
  if (!result?.ok) {
    box.hidden = true;
    shareAmount = null;
    return;
  }
  if (shareAmount !== result.perPerson) $("share-status").textContent = "";
  shareAmount = result.perPerson;
  box.hidden = false;
  paintSharePreview();
}

function paintSharePreview() {
  if (shareAmount == null) return;
  $("share-preview").textContent = renderShareMessage($("share-template").value, shareAmount);
}

function renderedMessage() {
  return renderShareMessage(state.shareTemplate, shareAmount);
}

function saveShareTemplate() {
  try {
    const previous = loadMemory(safeStorage());
    saveMemory({ ...previous, shareTemplate: state.shareTemplate }, safeStorage());
  } catch {
    /* 私人瀏覽可能拒絕寫入。 */
  }
}

async function copyRendered() {
  const ok = await copyText(renderedMessage());
  $("share-status").textContent = ok ? "已複製。" : "複製唔到。";
}

async function shareRendered() {
  const text = renderedMessage();
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      $("share-status").textContent = "";
      return;
    } catch (error) {
      if (error && error.name === "AbortError") {
        $("share-status").textContent = "";
        return;
      }
    }
  }
  const ok = await copyText(text);
  $("share-status").textContent = ok ? "呢部機開唔到分享，已複製訊息。" : "複製唔到。";
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* 再用選取複製。 */
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.fontSize = "16px";
  area.style.opacity = "0";
  document.body.append(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function hideBar() {
  document.body.classList.remove("has-bar");
  $("bar").hidden = true;
}

function showBar() {
  const bar = $("bar");
  const wasHidden = bar.hidden;
  document.body.classList.add("has-bar");
  bar.hidden = false;
  if (wasHidden && document.activeElement instanceof HTMLElement) {
    document.activeElement.scrollIntoView({ block: "nearest" });
  }
}

function prompt(text) {
  const node = document.createElement("p");
  node.className = "prompt";
  node.textContent = text;
  return node;
}

function billLine(name, value, key, share = false) {
  const row = document.createElement("p");
  row.className = share ? "share" : "bill-line";
  const label = document.createElement("span");
  label.textContent = name;
  const amount = document.createElement("span");
  amount.className = "money";
  amount.id = key;
  amount.textContent = value;
  row.append(label, amount);
  return row;
}

function serviceLine() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "service-line");
  svg.setAttribute("viewBox", "0 0 240 16");
  svg.setAttribute("aria-hidden", "true");
  for (const [x1, y1, x2, y2] of [[0, 8, 240, 8], [120, 1, 120, 15]]) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(x1));
    line.setAttribute("y1", String(y1));
    line.setAttribute("x2", String(x2));
    line.setAttribute("y2", String(y2));
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "3");
    svg.append(line);
  }
  return svg;
}

function markFields(result) {
  document.querySelectorAll("input").forEach((input) => input.removeAttribute("aria-invalid"));
  if (!started || result.ok) return;
  for (const error of result.errors) {
    const input = inputFor(error.field);
    if (input) input.setAttribute("aria-invalid", "true");
  }
}

function inputFor(field) {
  if (field.startsWith("hourlyFees.")) return document.getElementById(`hourly-${field.split(".")[1]}`);
  return document.getElementById(field);
}

let fallbackStore;

function safeStorage() {
  try {
    return localStorage;
  } catch {
    if (!fallbackStore) fallbackStore = memoryStorage();
    return fallbackStore;
  }
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}
