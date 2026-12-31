const {
  isValidDateString,
  parseUtcDate,
  formatDateOnly,
  getTodayUtcString,
} = require('../utils/dateUtils');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const FRENCH_MONTHS = Object.freeze({
  janvier: 1,
  janv: 1,
  jan: 1,
  fevrier: 2,
  fevr: 2,
  fev: 2,
  mars: 3,
  mar: 3,
  avril: 4,
  avr: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  juil: 7,
  aout: 8,
  septembre: 9,
  sept: 9,
  sep: 9,
  octobre: 10,
  oct: 10,
  novembre: 11,
  nov: 11,
  decembre: 12,
  dec: 12,
});

function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function addDaysUtc(dateStr, days) {
  const base = parseUtcDate(dateStr);
  if (!base || !Number.isInteger(days)) return null;
  const next = new Date(base.getTime() + days * MS_PER_DAY);
  return formatDateOnly(next);
}

function buildValidDate(year, month, day) {
  const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
  return isValidDateString(candidate) ? candidate : null;
}

function inferYearForMonthDay(month, day, todayStr) {
  const [todayYear] = todayStr.split('-').map(Number);
  const currentYearDate = buildValidDate(todayYear, month, day);
  if (currentYearDate && currentYearDate >= todayStr) {
    return currentYearDate;
  }
  const nextYearDate = buildValidDate(todayYear + 1, month, day);
  return nextYearDate || currentYearDate;
}

function resolveDateToken(rawToken, todayStr = getTodayUtcString()) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const token = normalizeText(rawToken).replace(/^le\s+/, '').trim();

  if (isValidDateString(token)) {
    return token;
  }

  if (token === "aujourd'hui" || token === 'aujourdhui') {
    return todayStr;
  }
  if (token === 'demain') {
    return addDaysUtc(todayStr, 1);
  }
  if (token === 'apres-demain' || token === 'apres demain') {
    return addDaysUtc(todayStr, 2);
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM
  const slashMatch = token.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    if (slashMatch[3]) {
      return buildValidDate(Number(slashMatch[3]), month, day);
    }
    return inferYearForMonthDay(month, day, todayStr);
  }

  // "15 janvier", "1er mars 2027", "5 janv"
  const frMonthMatch = token.match(/^(\d{1,2})(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?$/);
  if (frMonthMatch) {
    const day = Number(frMonthMatch[1]);
    const monthNum = FRENCH_MONTHS[frMonthMatch[2]];
    if (!monthNum) return null;
    if (frMonthMatch[3]) {
      return buildValidDate(Number(frMonthMatch[3]), monthNum, day);
    }
    return inferYearForMonthDay(monthNum, day, todayStr);
  }

  return null;
}

function resolveWeekendRange(todayStr, nextWeekend = false) {
  const today = parseUtcDate(todayStr);
  if (!today) return { startDate: null, endDate: null };
  // UTC day: 0 = Sun, 1 = Mon, ..., 6 = Sat
  const dow = today.getUTCDay();
  let daysUntilSaturday = (6 - dow + 7) % 7;
  if (daysUntilSaturday === 0 && nextWeekend) {
    daysUntilSaturday = 7;
  } else if (nextWeekend && daysUntilSaturday < 7) {
    daysUntilSaturday += 7;
  }
  const startDate = addDaysUtc(todayStr, daysUntilSaturday);
  const endDate = addDaysUtc(startDate, 2); // Samedi -> Lundi (2 jours)
  return { startDate, endDate };
}

function extractDurationDays(normalizedPrompt) {
  const match = normalizedPrompt.match(
    /(?:pour|pendant|duree(?:\s+de)?)\s+(\d{1,2})\s+jours?/
  );
  if (match) {
    const days = Number(match[1]);
    return days >= 1 ? days : null;
  }
  return null;
}

function extractDateRangeFromPrompt(prompt, todayStr = getTodayUtcString()) {
  const text = normalizeText(prompt);
  const durationDays = extractDurationDays(text);

  // 1. "du <d1> au <d2>" avec mois partagé optionnel (ex: "du 10 au 13 janvier 2027")
  const sharedMonthRange = text.match(
    /\bdu\s+(\d{1,2})(?:er)?\s+au\s+(\d{1,2})(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?\b/
  );
  if (sharedMonthRange) {
    const day1 = Number(sharedMonthRange[1]);
    const day2 = Number(sharedMonthRange[2]);
    const monthName = sharedMonthRange[3];
    const yearSuffix = sharedMonthRange[4] ? ` ${sharedMonthRange[4]}` : '';
    if (FRENCH_MONTHS[monthName]) {
      const startDate = resolveDateToken(`${day1} ${monthName}${yearSuffix}`, todayStr);
      const endDate = resolveDateToken(`${day2} ${monthName}${yearSuffix}`, todayStr);
      if (startDate && endDate) {
        return { startDate, endDate, singleDate: null, durationDays };
      }
    }
  }

  // 2. "du <d1> au <d2>" / "entre le <d1> et le <d2>" / "de <d1> a <d2>"
  const dateTokenPattern =
    "(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{4})?|\\d{1,2}(?:er)?\\s+(?:janvier|janv|jan|fevrier|fevr|fev|mars|mar|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|sep|octobre|oct|novembre|nov|decembre|dec)(?:\\s+\\d{4})?|apres[- ]demain|demain|aujourd'?hui)";

  const explicitRangeRegex = new RegExp(
    `(?:\\bdu|\\bentre\\s+le|\\bde)\\s+(${dateTokenPattern})\\s+(?:au|et\\s+le|a)\\s+(${dateTokenPattern})\\b`
  );
  const explicitMatch = text.match(explicitRangeRegex);
  if (explicitMatch) {
    const startDate = resolveDateToken(explicitMatch[1], todayStr);
    const endDate = resolveDateToken(explicitMatch[2], todayStr);
    if (startDate && endDate) {
      return { startDate, endDate, singleDate: null, durationDays };
    }
  }

  // 3. "week-end prochain" / "ce week-end"
  if (/\bweek[- ]?end\s+prochain\b/.test(text)) {
    const { startDate, endDate } = resolveWeekendRange(todayStr, true);
    return { startDate, endDate, singleDate: null, durationDays: 2 };
  }
  if (/\bce\s+week[- ]?end\b/.test(text)) {
    const { startDate, endDate } = resolveWeekendRange(todayStr, false);
    return { startDate, endDate, singleDate: null, durationDays: 2 };
  }

  // 4. Recherche de toutes les dates isolées dans la phrase
  const tokenGlobalRegex = new RegExp(`\\b(${dateTokenPattern})\\b`, 'g');
  const foundDates = [];
  let m;
  while ((m = tokenGlobalRegex.exec(text)) !== null) {
    const resolved = resolveDateToken(m[1], todayStr);
    if (resolved) {
      foundDates.push(resolved);
    }
  }

  if (foundDates.length >= 2) {
    return {
      startDate: foundDates[0],
      endDate: foundDates[1],
      singleDate: null,
      durationDays,
    };
  }

  if (foundDates.length === 1) {
    const singleDate = foundDates[0];
    if (durationDays) {
      return {
        startDate: singleDate,
        endDate: addDaysUtc(singleDate, durationDays),
        singleDate,
        durationDays,
      };
    }
    return {
      startDate: null,
      endDate: null,
      singleDate,
      durationDays: null,
    };
  }

  // 5. "pour N jours" sans date de départ explicite -> à partir de demain
  if (durationDays) {
    const startDate = addDaysUtc(todayStr, 1);
    return {
      startDate,
      endDate: addDaysUtc(startDate, durationDays),
      singleDate: null,
      durationDays,
    };
  }

  return {
    startDate: null,
    endDate: null,
    singleDate: null,
    durationDays: null,
  };
}

module.exports = {
  normalizeText,
  addDaysUtc,
  resolveDateToken,
  extractDateRangeFromPrompt,
};
