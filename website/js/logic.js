const DECIMAL = /^-?\d+(\.\d+)?$/;

export function normalizeNumeric(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, ".")
    .replace(/[，,\s]/g, "")
    .replace(/^HK\$/i, "")
    .replace(/^\$/, "");
}

export function parseDecimal(raw) {
  if (raw == null || String(raw).trim() === "") return { ok: false, reason: "empty" };
  const text = normalizeNumeric(raw);
  if (text === "") return { ok: false, reason: "empty" };
  if (!DECIMAL.test(text)) return { ok: false, reason: "invalid" };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, reason: "invalid" };
  return { ok: true, value };
}

/** Positive multiples of 0.5 hour, counted in half-hours. Null when the step is wrong. */
export function halfHoursOf(hours) {
  const doubled = hours * 2;
  const rounded = Math.round(doubled);
  if (Math.abs(doubled - rounded) > 1e-6 || rounded <= 0) return null;
  return rounded;
}

export function roundUpToOneDecimal(amount) {
  const scaled = amount * 10;
  const nearest = Math.round(scaled);
  if (Math.abs(scaled - nearest) < 1e-6) return nearest / 10;
  return Math.ceil(scaled - 1e-6) / 10;
}

export function formatHkd(amount, fractionDigits) {
  if (fractionDigits != null) return `HK$${amount.toFixed(fractionDigits)}`;
  const cents = amount * 100;
  if (Math.abs(cents - Math.round(cents)) < 1e-6) {
    const rounded = Math.round(cents);
    const whole = Math.trunc(rounded / 100);
    const frac = Math.abs(rounded % 100);
    if (frac === 0) return `HK$${whole}`;
    if (frac % 10 === 0) return `HK$${whole}.${frac / 10}`;
    return `HK$${whole}.${String(frac).padStart(2, "0")}`;
  }
  return `HK$${amount.toFixed(4).replace(/0+$/, "")}`;
}

export const DEFAULT_SHARE_TEMPLATE = "今日打波每人$xx.x";

/** One decimal place, same digits as the per-person result, without a currency prefix. */
export function formatShareAmount(amount) {
  return amount.toFixed(1);
}

/** Replace every xx.x / XX.X. A template with no placeholder is returned unchanged. */
export function renderShareMessage(template, amount) {
  const text = typeof template === "string" ? template : DEFAULT_SHARE_TEMPLATE;
  if (!/xx\.x/i.test(text)) return text;
  const amountText = formatShareAmount(amount);
  return text.replace(/xx\.x/gi, () => amountText);
}

export function formatExactHkd(amount) {
  const text = amount.toFixed(6).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return `HK$${text}`;
}

/**
 * Non-integer hours: totalFeePerCourt is the fee for one court for the whole
 * session. Court cost is that amount times the number of courts.
 * Integer hours: each hour's fee is for one court, then times the number of courts.
 */
export function courtCost(session) {
  const halves = halfHoursOf(session.hours);
  if (halves == null) throw new Error("時數唔正確");
  if (halves % 2 !== 0) return session.totalFeePerCourt * session.courts;
  const hourCount = halves / 2;
  if (hourCount > 1 && session.sameEveryHour === false) {
    return session.hourlyFees.reduce((sum, fee) => sum + fee * session.courts, 0);
  }
  return session.hourlyFee * hourCount * session.courts;
}

function addError(errors, field, message) {
  errors.push({ field, message });
}

function readFee(raw, errors, field, emptyMessage) {
  const parsed = parseDecimal(raw);
  if (!parsed.ok && parsed.reason === "empty") {
    addError(errors, field, emptyMessage);
    return null;
  }
  if (!parsed.ok) {
    addError(errors, field, "場租要填數字。");
    return null;
  }
  if (parsed.value < 0) {
    addError(errors, field, "場租唔可以係負數。");
    return null;
  }
  return parsed.value;
}

export function assess(raw) {
  const errors = [];

  const shuttle = parseDecimal(raw.shuttlecocks);
  let shuttlecocks = null;
  if (!shuttle.ok && shuttle.reason === "empty") {
    addError(errors, "shuttlecocks", "請填用咗幾多隻羽毛球。");
  } else if (!shuttle.ok) {
    addError(errors, "shuttlecocks", "用咗幾多隻要填數字，一隻一隻計，唔係幾多筒。");
  } else if (shuttle.value < 0) {
    addError(errors, "shuttlecocks", "用咗幾多隻唔可以係負數。");
  } else if (!Number.isInteger(shuttle.value)) {
    addError(errors, "shuttlecocks", "用咗幾多隻要填整數，一隻一隻計，唔係幾多筒。");
  } else {
    shuttlecocks = shuttle.value;
  }

  const price = parseDecimal(raw.pricePerTube);
  let pricePerTube = 0;
  const priceBlank = !price.ok && price.reason === "empty";
  if (shuttlecocks === 0 && priceBlank) {
    pricePerTube = 0;
  } else if (priceBlank) {
    addError(errors, "pricePerTube", "請填每筒幾多錢。");
  } else if (!price.ok) {
    addError(errors, "pricePerTube", "每筒價錢要填數字。");
  } else if (price.value < 0) {
    addError(errors, "pricePerTube", "每筒價錢唔可以係負數。");
  } else {
    pricePerTube = price.value;
  }

  const per = parseDecimal(raw.perTube);
  let perTube = 12;
  if (shuttlecocks !== 0) {
    if (!per.ok && per.reason === "empty") {
      addError(errors, "perTube", "請填每筒幾多隻，預設係 12。");
    } else if (!per.ok || per.value <= 0 || !Number.isInteger(per.value)) {
      addError(errors, "perTube", "每筒幾多隻要填正整數，例如 12。");
    } else {
      perTube = per.value;
    }
  } else if (per.ok && Number.isInteger(per.value) && per.value > 0) {
    perTube = per.value;
  }

  const courtsParsed = parseDecimal(raw.courts);
  let courts = null;
  if (!courtsParsed.ok && courtsParsed.reason === "empty") {
    addError(errors, "courts", "請填幾多個場。");
  } else if (!courtsParsed.ok || courtsParsed.value < 1 || !Number.isInteger(courtsParsed.value)) {
    addError(errors, "courts", "場地數目要填 1 或者以上嘅整數。");
  } else {
    courts = courtsParsed.value;
  }

  const hoursParsed = parseDecimal(raw.hours);
  let hours = null;
  let halves = null;
  if (!hoursParsed.ok && hoursParsed.reason === "empty") {
    addError(errors, "hours", "請填打幾耐。");
  } else if (!hoursParsed.ok || !(halves = halfHoursOf(hoursParsed.value))) {
    addError(errors, "hours", "時數要大過 0，而且係 0.5 個鐘一格，例如 0.5、1、1.5、2。");
  } else {
    hours = hoursParsed.value;
  }

  let hourlyFee = 0;
  const hourlyFees = [];
  let totalFeePerCourt = 0;
  if (halves != null) {
    if (halves % 2 !== 0) {
      const fee = readFee(raw.totalFeePerCourt, errors, "totalFeePerCourt", "請填一個場成個時段嘅總場租。");
      if (fee != null) totalFeePerCourt = fee;
    } else {
      const hourCount = halves / 2;
      const split = hourCount > 1 && raw.sameEveryHour === false;
      if (!split) {
        const fee = readFee(raw.hourlyFee, errors, "hourlyFee", "請填每個鐘一個場嘅場租。");
        if (fee != null) hourlyFee = fee;
      } else {
        const list = Array.isArray(raw.hourlyFees) ? raw.hourlyFees : [];
        for (let index = 0; index < hourCount; index += 1) {
          const fee = readFee(
            list[index],
            errors,
            `hourlyFees.${index}`,
            `請填第 ${index + 1} 個鐘一個場嘅場租。`,
          );
          hourlyFees.push(fee ?? 0);
        }
      }
    }
  }

  const people = parseDecimal(raw.participants);
  let participants = null;
  if (!people.ok && people.reason === "empty") {
    addError(errors, "participants", "請填人數。");
  } else if (!people.ok) {
    addError(errors, "participants", "人數要填數字。");
  } else if (people.value <= 0) {
    addError(errors, "participants", "人數唔可以係零或者負數。");
  } else if (!Number.isInteger(people.value)) {
    addError(errors, "participants", "人數要填正整數。");
  } else {
    participants = people.value;
  }

  if (errors.length || shuttlecocks == null || courts == null || hours == null || participants == null) {
    return { ok: false, errors };
  }

  const session = {
    shuttlecocks,
    pricePerTube,
    perTube,
    courts,
    hours,
    sameEveryHour: raw.sameEveryHour !== false,
    hourlyFee,
    hourlyFees,
    totalFeePerCourt,
    participants,
  };
  const shuttlecockCost = shuttlecocks === 0 ? 0 : (shuttlecocks * pricePerTube) / perTube;
  const court = courtCost(session);
  const total = shuttlecockCost + court;
  const exactShare = total / participants;
  const perPerson = roundUpToOneDecimal(exactShare);
  return {
    ok: true,
    errors: [],
    ...session,
    shuttlecockCost,
    courtCost: court,
    total,
    exactShare,
    perPerson,
    roundedUp: Math.abs(perPerson - exactShare) > 1e-6,
  };
}
