// The browsable archive: its URLs, the time range each page covers and the
// page's title and description. Plain JavaScript with no dependencies, shared
// by the app (src/pages/Arhiva.jsx) and the edge function
// (netlify/edge-functions/page-meta.ts), so crawlers and visitors get the
// same page. Tests: src/archiveDates.test.mjs (`yarn test:edge`).
//
//   /arhiva              every year, with links to its months
//   /arhiva/2024/01      every article of January 2024, grouped by day
//   /arhiva/2024/01/02   the articles of 2 January 2024
//
// Days are days in Romania (Europe/Bucharest), whatever the visitor's time zone.

export const SITE = 'https://www.stiridesibiu.ro';
export const TIME_ZONE = 'Europe/Bucharest';
export const FIRST_YEAR = 2014; // the oldest article is from January 2014

export const MONTHS = [
  'ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie',
  'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie',
];

const pad = (n) => String(n).padStart(2, '0');

// ---- Time zone ------------------------------------------------------------

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

// The calendar date and time in Romania at a moment
const local = (date) => {
  const p = Object.fromEntries(parts.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute, s: p.second };
};

// Minutes Romania is ahead of UTC at a moment (120 in winter, 180 in summer)
const offsetAt = (date) => {
  const l = local(date);
  const asUtc = Date.UTC(l.y, l.m - 1, l.d, l.h, l.min, l.s);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
};

// The moment a day starts in Romania. (Clocks change at 03:00/04:00 there, so
// midnight always exists and is never ambiguous.)
export const startOfDay = (y, m, d) => {
  const guess = Date.UTC(y, m - 1, d);
  const t = guess - offsetAt(new Date(guess)) * 60000;
  return new Date(guess - offsetAt(new Date(t)) * 60000);
};

// The Romanian date of a moment (Date or ISO string): { y, m, d }
export const dayOf = (date) => {
  const { y, m, d } = local(new Date(date));
  return { y, m, d };
};

export const today = (now = new Date()) => dayOf(now);

// Calendar arithmetic on dates (no time zone involved)
export const addDays = ({ y, m, d }, n) => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
export const addMonths = ({ y, m }, n) => {
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1 };
};

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const compare = (a, b) => (a.y - b.y) || (a.m - b.m) || ((a.d ?? 1) - (b.d ?? 1));

// ---- URLs -----------------------------------------------------------------

export const ARCHIVE_PATH = '/arhiva';
export const monthPath = ({ y, m }) => `/arhiva/${y}/${pad(m)}`;
export const dayPath = ({ y, m, d }) => `/arhiva/${y}/${pad(m)}/${pad(d)}`;
export const dayPathOf = (date) => dayPath(dayOf(date));

// "/arhiva", "/arhiva/2024/01", "/arhiva/2024/01/02" (a trailing slash is fine)
// -> { kind: 'index' } | { kind: 'month', y, m } | { kind: 'day', y, m, d }.
// null for anything else, including dates before the archive starts or in the
// future, and unpadded forms like /arhiva/2024/1 (one URL per page).
export const parseArchivePath = (pathname, now = new Date()) => {
  if (/^\/arhiva\/?$/.test(pathname)) return { kind: 'index' };
  const r = /^\/arhiva\/(\d{4})\/(\d{2})(?:\/(\d{2}))?\/?$/.exec(pathname);
  if (!r) return null;
  const y = Number(r[1]);
  const m = Number(r[2]);
  if (y < FIRST_YEAR || m < 1 || m > 12) return null;
  const t = today(now);
  if (r[3] === undefined) {
    return compare({ y, m }, { y: t.y, m: t.m }) > 0 ? null : { kind: 'month', y, m };
  }
  const d = Number(r[3]);
  if (d < 1 || d > daysInMonth(y, m) || compare({ y, m, d }, t) > 0) return null;
  return { kind: 'day', y, m, d };
};

// [start, end) of a month or day page, as Dates
export const rangeOf = (page) => {
  if (page.kind === 'day') {
    const next = addDays(page, 1);
    return { start: startOfDay(page.y, page.m, page.d), end: startOfDay(next.y, next.m, next.d) };
  }
  const next = addMonths(page, 1);
  return { start: startOfDay(page.y, page.m, 1), end: startOfDay(next.y, next.m, 1) };
};

// Neighbouring pages that exist: the day/month before (not before the archive
// starts) and after (not in the future). null where there is none.
export const neighbours = (page, now = new Date()) => {
  if (page.kind === 'index') return { prev: null, next: null };
  const t = today(now);
  const first = { y: FIRST_YEAR, m: 1, d: 1 };
  const [prev, next] = page.kind === 'day' ? [addDays(page, -1), addDays(page, 1)] : [addMonths(page, -1), addMonths(page, 1)];
  const last = page.kind === 'day' ? t : { y: t.y, m: t.m };
  return {
    prev: compare(prev, first) >= 0 ? { kind: page.kind, ...prev } : null,
    next: compare(next, last) <= 0 ? { kind: page.kind, ...next } : null,
  };
};

export const pathOf = (page) => (page.kind === 'index' ? ARCHIVE_PATH : page.kind === 'month' ? monthPath(page) : dayPath(page));

// Months of each year, newest first, up to the current month:
// [{ y, months: [{ y, m }, ...] }, ...]
export const archiveYears = (now = new Date()) => {
  const t = today(now);
  const years = [];
  for (let y = t.y; y >= FIRST_YEAR; y--) {
    const months = [];
    for (let m = 1; m <= (y === t.y ? t.m : 12); m++) months.push({ y, m });
    years.push({ y, months });
  }
  return years;
};

// ---- Words ----------------------------------------------------------------

export const formatDay = ({ y, m, d }) => `${d} ${MONTHS[m - 1]} ${y}`;
export const formatMonth = ({ y, m }) => `${MONTHS[m - 1]} ${y}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// <title>, description, canonical and the visible heading of an archive page
export const archivePageMeta = (page) => {
  if (page.kind === 'index') {
    return {
      title: 'Arhiva Știri de Sibiu, pe ani și luni',
      heading: 'Arhiva Știri de Sibiu',
      description: `Toate articolele publicate de Știri de Sibiu din ${FIRST_YEAR} până azi, pe ani, luni și zile.`,
      canonical: SITE + ARCHIVE_PATH,
    };
  }
  if (page.kind === 'month') {
    const when = formatMonth(page);
    return {
      title: `Știri din ${when} – Arhiva Știri de Sibiu`,
      heading: `Știri din ${when}`,
      description: `${capital(when)}: toate știrile publicate de Știri de Sibiu în această lună, zi cu zi.`,
      canonical: SITE + monthPath(page),
    };
  }
  const when = formatDay(page);
  return {
    title: `Știri din ${when} – Arhiva Știri de Sibiu`,
    heading: `Știri din ${when}`,
    description: `Știrile publicate de Știri de Sibiu pe ${when}.`,
    canonical: SITE + dayPath(page),
  };
};

// Articles of a month grouped by day, newest day first:
// [{ day: { y, m, d }, articles: [...] }, ...]. Articles keep their order.
export const groupByDay = (articles) => {
  const groups = new Map();
  for (const a of articles) {
    if (!a.publishedAt) continue;
    const day = dayOf(a.publishedAt);
    const key = dayPath(day);
    if (!groups.has(key)) groups.set(key, { day, articles: [] });
    groups.get(key).articles.push(a);
  }
  return [...groups.values()].sort((a, b) => compare(b.day, a.day));
};
