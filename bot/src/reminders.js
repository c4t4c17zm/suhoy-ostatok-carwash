// Напоминания клиентам. Раз в минуту ищем записи, до которых осталось не больше REMINDER_MIN минут.
// Отметка remindedAt хранится в файле, поэтому после перезапуска напоминание не уйдёт повторно.
import { isActive, minutesToHHMM } from "./slots.js";
import { esc, dayLabel } from "./format.js";
import { BUSINESS } from "./catalog.js";

export function dueReminders(bookings, nowMs, reminderMin) {
  const windowMs = reminderMin * 60_000;
  return bookings.filter(
    (b) => isActive(b) && !b.remindedAt && b.startsAt > nowMs && b.startsAt - nowMs <= windowMs,
  );
}

export function startReminders({ api, store, config, now = () => new Date(), intervalMs = 60_000 }) {
  let running = false;

  async function tick() {
    if (running || config.reminderMin === 0) return;
    running = true;
    try {
      const due = dueReminders(store.all(), now().getTime(), config.reminderMin);
      for (const b of due) {
        const text =
          `Напоминание: ждём вас ${dayLabel(b.date)} в <b>${minutesToHHMM(b.start)}</b> — «${esc(b.serviceTitle)}».\n` +
          `${esc(BUSINESS.address)}\n\n` +
          "Если планы изменились, отмените запись в разделе «Мои записи».";
        try {
          await api.sendMessage(b.chatId, text, { parse_mode: "HTML" });
          await store.transaction(() => {
            b.remindedAt = now().toISOString();
          });
        } catch (e) {
          // 403 — клиент заблокировал бота: больше не пытаемся
          if (e.error_code === 403) {
            await store.transaction(() => {
              b.remindedAt = "blocked";
            });
          }
          console.error(`[reminder] запись ${b.id}:`, e.description || e.message);
        }
      }
    } finally {
      running = false;
    }
  }

  const timer = setInterval(tick, intervalMs);
  tick();
  return { stop: () => clearInterval(timer), tick };
}
