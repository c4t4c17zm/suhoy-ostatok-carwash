// Форматирование дат и текстов сообщений.
import { minutesToHHMM, parseDateKey } from "./slots.js";
import { durationLabel, priceLabel, findService } from "./catalog.js";

export const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const dayFmt = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "long" });
const dayShortFmt = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "short" });

/** «пт, 25 декабря» */
export function dayLabel(key) {
  return dayFmt.format(parseDateKey(key));
}

/** Подпись кнопки дня: «Сегодня», «Завтра» или «пн, 28 дек.» */
export function dayButton(key, todayKey, tomorrowKey) {
  if (key === todayKey) return "Сегодня";
  if (key === tomorrowKey) return "Завтра";
  return dayShortFmt.format(parseDateKey(key));
}

export function bookingSummary(b) {
  const s = findService(b.serviceId);
  const lines = [
    `<b>${esc(b.serviceTitle)}</b>`,
    `${dayLabel(b.date)}, ${minutesToHHMM(b.start)} · ≈ ${durationLabel(b.duration)}`,
    `Стоимость: ${s ? priceLabel(s) : `${b.price} ₽`}`,
  ];
  if (b.car) lines.push(`Машина: ${esc(b.car)}`);
  if (b.phone) lines.push(`Телефон: ${esc(b.phone)}`);
  return lines.join("\n");
}

export const STATUS = {
  new: "ждёт подтверждения",
  confirmed: "подтверждена",
  cancelled: "отменена",
  cancelled_by_client: "отменена клиентом",
};

export function clientLabel(b) {
  const name = esc(b.name || "Клиент");
  return b.username ? `${name} (@${esc(b.username)})` : name;
}
