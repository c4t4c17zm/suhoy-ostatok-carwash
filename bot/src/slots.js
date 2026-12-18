// Расчёт свободного времени. Чистые функции без обращения к Telegram и диску.
// Даты — строки YYYY-MM-DD в часовом поясе мойки (process.env.TZ), время — минуты от полуночи.

const pad = (n) => String(n).padStart(2, "0");

export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dateKey(d) === key ? d : null;
}

export function minutesToHHMM(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

export function hhmmToMinutes(s) {
  const m = /^(\d{2}):?(\d{2})$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Момент начала визита (мс) для даты и минут в локальном поясе. */
export function startsAt(key, minutes) {
  const d = parseDateKey(key);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minutes / 60), minutes % 60).getTime();
}

/** Ближайшие дни для записи, начиная с сегодняшнего. */
export function upcomingDays(now, count) {
  const days = [];
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < count; i++) {
    days.push(dateKey(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)));
  }
  return days;
}

/** Записи, которые занимают бокс (не отменённые). */
export function isActive(b) {
  return b.status === "new" || b.status === "confirmed";
}

/**
 * Свободные начала визита на дату.
 * Слот свободен, если на всём интервале [start, start + duration) занято меньше боксов, чем есть,
 * визит заканчивается до закрытия и начинается не раньше, чем через minLead минут от now.
 *
 * @param {object} p
 * @param {string} p.date YYYY-MM-DD
 * @param {number} p.duration длительность услуги, мин
 * @param {Array<{date:string,start:number,duration:number,status:string}>} p.bookings
 * @param {Date} p.now
 * @param {{workStart:number, workEnd:number, slotStep:number, boxes:number, minLead:number}} p.settings
 * @returns {number[]} минуты от полуночи
 */
export function freeSlots({ date, duration, bookings, now, settings }) {
  const { workStart, workEnd, slotStep, boxes, minLead } = settings;
  const sameDay = bookings.filter((b) => b.date === date && isActive(b));
  const earliest = now.getTime() + minLead * 60_000;
  const result = [];

  for (let start = workStart; start + duration <= workEnd; start += slotStep) {
    if (startsAt(date, start) < earliest) continue;
    if (maxOverlap(sameDay, start, start + duration) < boxes) result.push(start);
  }
  return result;
}

/** Максимальное число одновременных записей внутри интервала [from, to). */
export function maxOverlap(bookings, from, to) {
  const inside = bookings.filter((b) => b.start < to && b.start + b.duration > from);
  if (inside.length === 0) return 0;
  // Пиковая загрузка достигается в момент начала какой-то записи или в начале интервала
  const points = [from, ...inside.map((b) => b.start).filter((t) => t > from && t < to)];
  let peak = 0;
  for (const t of points) {
    const n = inside.filter((b) => b.start <= t && b.start + b.duration > t).length;
    if (n > peak) peak = n;
  }
  return peak;
}

export function isSlotFree(params, start) {
  return freeSlots(params).includes(start);
}
