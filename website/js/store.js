import { DEFAULT_SHARE_TEMPLATE } from "./logic.js";

const KEY = "dabogeidochin.v1";

export function emptyMemory() {
  return {
    pricePerTube: "",
    hourlyFee: "",
    hourlyFees: [],
    totalFeePerCourt: "",
    sameEveryHour: true,
    shareTemplate: DEFAULT_SHARE_TEMPLATE,
  };
}

function text(value) {
  return typeof value === "string" ? value : "";
}

export function loadMemory(storage) {
  const blank = emptyMemory();
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return blank;
    const data = JSON.parse(raw);
    return {
      pricePerTube: text(data.pricePerTube),
      hourlyFee: text(data.hourlyFee),
      hourlyFees: Array.isArray(data.hourlyFees) ? data.hourlyFees.map(text) : [],
      totalFeePerCourt: text(data.totalFeePerCourt),
      sameEveryHour: data.sameEveryHour !== false,
      shareTemplate: typeof data.shareTemplate === "string" ? data.shareTemplate : DEFAULT_SHARE_TEMPLATE,
    };
  } catch {
    return blank;
  }
}

export function saveMemory(memory, storage) {
  const payload = {
    pricePerTube: text(memory.pricePerTube),
    hourlyFee: text(memory.hourlyFee),
    hourlyFees: Array.isArray(memory.hourlyFees) ? memory.hourlyFees.map(text) : [],
    totalFeePerCourt: text(memory.totalFeePerCourt),
    sameEveryHour: memory.sameEveryHour !== false,
    shareTemplate: typeof memory.shareTemplate === "string" ? memory.shareTemplate : DEFAULT_SHARE_TEMPLATE,
  };
  storage.setItem(KEY, JSON.stringify(payload));
}
