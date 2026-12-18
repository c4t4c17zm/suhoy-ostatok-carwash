process.env.TZ = "Europe/Moscow";
import { test } from "node:test";
import assert from "node:assert/strict";
const { freeSlots, maxOverlap, upcomingDays, startsAt, minutesToHHMM } = await import("../src/slots.js");
const { dueReminders } = await import("../src/reminders.js");

const settings = { workStart: 8 * 60, workEnd: 22 * 60, slotStep: 30, boxes: 2, minLead: 60 };
const morning = new Date(2026, 11, 20, 7, 0); // 20 декабря, 07:00
const b = (start, duration, status = "new") => ({ date: "2026-12-20", start, duration, status });

test("пустой день: слоты с открытия до закрытия с учётом длительности", () => {
  const s = freeSlots({ date: "2026-12-20", duration: 60, bookings: [], now: morning, settings });
  assert.equal(minutesToHHMM(s[0]), "08:00");
  assert.equal(minutesToHHMM(s.at(-1)), "21:00");
  assert.equal(s.length, 27);
});

test("слоты раньше чем через minLead от текущего времени скрыты", () => {
  const now = new Date(2026, 11, 20, 12, 10);
  const s = freeSlots({ date: "2026-12-20", duration: 30, bookings: [], now, settings });
  assert.equal(minutesToHHMM(s[0]), "13:30");
});

test("два бокса: слот занят, только когда пересекаются две записи", () => {
  const bookings = [b(600, 60), b(630, 60)]; // 10:00–11:00 и 10:30–11:30
  const s = freeSlots({ date: "2026-12-20", duration: 30, bookings, now: morning, settings }).map(minutesToHHMM);
  assert.ok(s.includes("10:00"));
  assert.ok(!s.includes("10:30"));
  assert.ok(s.includes("11:00"));
});

test("отменённые записи не занимают бокс", () => {
  const bookings = [b(600, 60, "cancelled"), b(600, 60, "cancelled_by_client")];
  const s = freeSlots({ date: "2026-12-20", duration: 60, bookings, now: morning, settings });
  assert.ok(s.includes(600));
});

test("длинная услуга не влезает перед занятым интервалом", () => {
  const bookings = [b(720, 60), b(720, 60)]; // 12:00–13:00 занят полностью
  const s = freeSlots({ date: "2026-12-20", duration: 240, bookings, now: morning, settings }).map(minutesToHHMM);
  assert.ok(s.includes("08:00"));
  assert.ok(!s.includes("09:00"));
  assert.ok(s.includes("13:00"));
});

test("maxOverlap считает пик, а не сумму", () => {
  assert.equal(maxOverlap([b(600, 30), b(660, 30)], 600, 720), 1);
  assert.equal(maxOverlap([b(600, 90), b(660, 30)], 600, 720), 2);
});

test("ближайшие дни начинаются с сегодняшнего и переходят через год", () => {
  assert.deepEqual(upcomingDays(new Date(2026, 11, 30, 23, 0), 3), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});

test("напоминания: только активные записи внутри окна и без отметки", () => {
  const now = startsAt("2026-12-20", 600);
  const list = [
    { id: "a", status: "new", startsAt: now + 60 * 60_000, remindedAt: null },
    { id: "b", status: "confirmed", startsAt: now + 3 * 60 * 60_000, remindedAt: null },
    { id: "c", status: "cancelled", startsAt: now + 30 * 60_000, remindedAt: null },
    { id: "d", status: "confirmed", startsAt: now + 30 * 60_000, remindedAt: "2026-12-20T06:00:00Z" },
    { id: "e", status: "confirmed", startsAt: now - 60_000, remindedAt: null },
  ];
  assert.deepEqual(dueReminders(list, now, 120).map((x) => x.id), ["a"]);
});
