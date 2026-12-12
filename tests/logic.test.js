import assert from "node:assert/strict";
import test from "node:test";
import {
  assess, courtCost, DEFAULT_SHARE_TEMPLATE, formatHkd, renderShareMessage, roundUpToOneDecimal,
} from "../website/js/logic.js";
import { loadMemory, saveMemory } from "../website/js/store.js";

function base(overrides = {}) {
  return {
    shuttlecocks: "0",
    pricePerTube: "0",
    perTube: "12",
    courts: "1",
    hours: "1",
    sameEveryHour: true,
    hourlyFee: "0",
    hourlyFees: [],
    totalFeePerCourt: "0",
    participants: "1",
    ...overrides,
  };
}

test("rounds up to 1 decimal place only when the share is not already exact", () => {
  assert.equal(roundUpToOneDecimal(12.31), 12.4);
  assert.equal(roundUpToOneDecimal(12.3), 12.3);
  assert.equal(roundUpToOneDecimal(12.3), 12.3);
  assert.equal(roundUpToOneDecimal(12.01), 12.1);
  assert.equal(roundUpToOneDecimal(12.1), 12.1);
  assert.equal(roundUpToOneDecimal(55), 55);
  assert.equal(roundUpToOneDecimal(0), 0);
  assert.equal(roundUpToOneDecimal(83.33333333333333), 83.4);
});

test("integer hours with one hourly fee on every hour", () => {
  const result = assess(base({
    shuttlecocks: "6",
    pricePerTube: "120",
    perTube: "12",
    courts: "1",
    hours: "2",
    sameEveryHour: true,
    hourlyFee: "80",
    participants: "4",
  }));
  assert.equal(result.ok, true);
  assert.equal(result.shuttlecockCost, 60);
  assert.equal(result.courtCost, 160);
  assert.equal(result.total, 220);
  assert.equal(result.perPerson, 55);
  assert.equal(result.roundedUp, false);
  assert.equal(formatHkd(result.perPerson, 1), "HK$55.0");
});

test("integer hours above 1 with a different fee each hour and more than one court", () => {
  const result = assess(base({
    shuttlecocks: "12",
    pricePerTube: "90",
    perTube: "12",
    courts: "2",
    hours: "3",
    sameEveryHour: false,
    hourlyFees: ["70", "80", "100"],
    participants: "4",
  }));
  assert.equal(result.ok, true);
  assert.equal(result.shuttlecockCost, 90);
  assert.equal(result.courtCost, 500);
  assert.equal(result.total, 590);
  assert.equal(result.perPerson, 147.5);
  assert.equal(result.roundedUp, false);
});

test("a ticked same-fee box ignores leftover per-hour amounts", () => {
  const result = assess(base({
    shuttlecocks: "0",
    pricePerTube: "",
    courts: "2",
    hours: "2",
    sameEveryHour: true,
    hourlyFee: "80",
    hourlyFees: ["1", "2"],
    participants: "1",
  }));
  assert.equal(result.courtCost, 320);
});

test("one integer hour has no per-hour split and still multiplies by courts", () => {
  const result = assess(base({
    shuttlecocks: "0",
    pricePerTube: "",
    courts: "2",
    hours: "1",
    hourlyFee: "50",
    participants: "1",
  }));
  assert.equal(result.courtCost, 100);
});

test("non-integer hours charge the entered total per court, then multiply by courts", () => {
  const result = assess(base({
    shuttlecocks: "6",
    pricePerTube: "120",
    perTube: "12",
    courts: "3",
    hours: "1.5",
    hourlyFee: "999",
    totalFeePerCourt: "180",
    participants: "5",
  }));
  assert.equal(result.ok, true);
  assert.equal(result.shuttlecockCost, 60);
  assert.equal(result.courtCost, 540);
  assert.equal(result.total, 600);
  assert.equal(result.perPerson, 120);
  assert.equal(courtCost({
    hours: 1.5,
    courts: 2,
    totalFeePerCourt: 100,
    hourlyFee: 100,
    sameEveryHour: true,
    hourlyFees: [],
  }), 200);
  assert.notEqual(courtCost({
    hours: 1.5,
    courts: 2,
    totalFeePerCourt: 100,
    hourlyFee: 100,
    sameEveryHour: true,
    hourlyFees: [],
  }), 300);
});

test("non-integer hours with more than one court can round the share up", () => {
  const result = assess(base({
    shuttlecocks: "5",
    pricePerTube: "120",
    perTube: "12",
    courts: "2",
    hours: "2.5",
    totalFeePerCourt: "100",
    participants: "3",
  }));
  assert.equal(result.ok, true);
  assert.equal(result.shuttlecockCost, 50);
  assert.equal(result.courtCost, 200);
  assert.equal(result.total, 250);
  assert.equal(result.exactShare, 250 / 3);
  assert.equal(result.perPerson, 83.4);
  assert.equal(result.roundedUp, true);
});

test("a share of 12.01 rounds up to 12.1 inside a full session", () => {
  const result = assess(base({
    shuttlecocks: "1",
    pricePerTube: "201",
    perTube: "10",
    courts: "1",
    hours: "1",
    hourlyFee: "100",
    participants: "10",
  }));
  assert.equal(result.shuttlecockCost, 20.1);
  assert.equal(result.courtCost, 100);
  assert.equal(result.total, 120.1);
  assert.equal(result.exactShare, 12.01);
  assert.equal(result.perPerson, 12.1);
});

test("an exact one-decimal share stays put", () => {
  const result = assess(base({
    shuttlecocks: "0",
    pricePerTube: "",
    courts: "1",
    hours: "1",
    hourlyFee: "123",
    participants: "10",
  }));
  assert.equal(result.exactShare, 12.3);
  assert.equal(result.perPerson, 12.3);
  assert.equal(result.roundedUp, false);
});

test("rejects zero, negative, and fractional participants", () => {
  assert.deepEqual(assess(base({ participants: "0" })).errors.map((error) => error.message), [
    "人數唔可以係零或者負數。",
  ]);
  assert.deepEqual(assess(base({ participants: "-2" })).errors.map((error) => error.message), [
    "人數唔可以係零或者負數。",
  ]);
  assert.deepEqual(assess(base({ participants: "2.5" })).errors.map((error) => error.message), [
    "人數要填正整數。",
  ]);
  assert.equal(assess(base({ participants: "" })).ok, false);
});

test("rejects shuttlecock counts that are not whole birds", () => {
  const fractional = assess(base({ shuttlecocks: "1.5", pricePerTube: "100", participants: "2", hourlyFee: "10" }));
  assert.equal(fractional.ok, false);
  assert.match(fractional.errors[0].message, /一隻一隻計/);
  const negative = assess(base({ shuttlecocks: "-1", pricePerTube: "100", participants: "2", hourlyFee: "10" }));
  assert.match(negative.errors[0].message, /負數/);
});

test("rejects a zero step, a negative hour, and a fee below zero", () => {
  assert.match(assess(base({ hours: "0" })).errors.find((error) => error.field === "hours").message, /0\.5/);
  assert.match(assess(base({ hours: "1.2" })).errors.find((error) => error.field === "hours").message, /0\.5/);
  const fee = assess(base({ hourlyFee: "-5", participants: "2" }));
  assert.match(fee.errors.find((error) => error.field === "hourlyFee").message, /負數/);
  const total = assess(base({ hours: "0.5", totalFeePerCourt: "-1", participants: "2" }));
  assert.match(total.errors.find((error) => error.field === "totalFeePerCourt").message, /負數/);
});

test("asks for each hour when the same-fee box is off", () => {
  const result = assess(base({
    hours: "2",
    sameEveryHour: false,
    hourlyFees: ["40", ""],
    participants: "2",
  }));
  assert.equal(result.ok, false);
  assert.match(result.errors[0].message, /第 2 個鐘/);
});

test("accepts fullwidth digits and an HK$ prefix", () => {
  const result = assess(base({
    shuttlecocks: "６",
    pricePerTube: "HK$120",
    hours: "2",
    hourlyFee: "80",
    participants: "４",
  }));
  assert.equal(result.ok, true);
  assert.equal(result.total, 220);
});

test("remembers tube price and court fees on the supplied storage only", () => {
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
  saveMemory({
    pricePerTube: "120",
    hourlyFee: "80",
    hourlyFees: ["70", "90"],
    totalFeePerCourt: "180",
    sameEveryHour: false,
    participants: "4",
    shuttlecocks: "6",
  }, storage);
  const saved = JSON.parse(map.values().next().value);
  assert.equal(saved.participants, undefined);
  assert.equal(saved.shuttlecocks, undefined);
  assert.equal(saved.shareTemplate, DEFAULT_SHARE_TEMPLATE);
  assert.deepEqual(loadMemory(storage), {
    pricePerTube: "120",
    hourlyFee: "80",
    hourlyFees: ["70", "90"],
    totalFeePerCourt: "180",
    sameEveryHour: false,
    shareTemplate: DEFAULT_SHARE_TEMPLATE,
  });
});

test("replaces every xx.x in the share template with the one-decimal share", () => {
  assert.equal(DEFAULT_SHARE_TEMPLATE, "今日打波每人$xx.x");
  assert.equal(renderShareMessage(DEFAULT_SHARE_TEMPLATE, 83.4), "今日打波每人$83.4");
  assert.equal(renderShareMessage(DEFAULT_SHARE_TEMPLATE, 55), "今日打波每人$55.0");
  assert.equal(renderShareMessage(DEFAULT_SHARE_TEMPLATE, 12.1), "今日打波每人$12.1");
  assert.equal(renderShareMessage("今日打波每人$XX.X", 83.4), "今日打波每人$83.4");
  assert.equal(renderShareMessage("每人$xx.x，找$XX.X", 83.4), "每人$83.4，找$83.4");
  assert.equal(renderShareMessage("今日打波", 83.4), "今日打波");
  assert.equal(renderShareMessage("", 83.4), "");
});

test("remembers a custom share template and nothing else new", () => {
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
  saveMemory({
    pricePerTube: "120",
    hourlyFee: "80",
    hourlyFees: [],
    totalFeePerCourt: "",
    sameEveryHour: true,
    shareTemplate: "今晚波每人$xx.x，快啲俾",
    participants: "4",
  }, storage);
  const saved = JSON.parse(map.values().next().value);
  assert.equal(saved.participants, undefined);
  assert.equal(loadMemory(storage).shareTemplate, "今晚波每人$xx.x，快啲俾");
  assert.equal(loadMemory(storage).pricePerTube, "120");
});
