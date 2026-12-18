// Сквозной сценарий без сети: подменяем вызовы Telegram API и подаём апдейты боту напрямую.
process.env.TZ = "Europe/Moscow";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const { readConfig } = await import("../src/config.js");
const { Store } = await import("../src/store.js");
const { createBot } = await import("../src/bot.js");

const ADMIN = -100500;
const USER = { id: 42, is_bot: false, first_name: "Ирина", username: "irina_demo" };

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "carwash-"));
  const config = readConfig({ BOT_TOKEN: "123:TEST", ADMIN_CHAT_ID: String(ADMIN), DATA_FILE: path.join(dir, "b.json") });
  return { config, dir };
}

async function makeBot(config, store, now) {
  const bot = createBot(config, store, { now: () => now });
  bot.botInfo = { id: 1, is_bot: true, first_name: "Test", username: "test_bot", can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false };
  const calls = [];
  let msgId = 100;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    const result = method.startsWith("send") ? { message_id: ++msgId, date: 0, chat: { id: payload.chat_id, type: "private" } } : true;
    return { ok: true, result };
  });
  let updateId = 1;
  const chat = { id: USER.id, type: "private", first_name: USER.first_name };
  const send = (text, extra = {}) =>
    bot.handleUpdate({ update_id: updateId++, message: { message_id: updateId, date: 0, chat, from: USER, text, ...extra } });
  const press = (data, from = USER, chatOverride = chat) =>
    bot.handleUpdate({
      update_id: updateId++,
      callback_query: { id: String(updateId), from, chat_instance: "x", data, message: { message_id: 7, date: 0, chat: chatOverride, text: "…" } },
    });
  return { bot, calls, send, press };
}

const lastKeyboard = (calls) => {
  const c = [...calls].reverse().find((c) => c.payload.reply_markup?.inline_keyboard);
  return c.payload.reply_markup.inline_keyboard.flat();
};

test("клиент записывается, админ получает уведомление и подтверждает", async () => {
  const { config, dir } = setup();
  const store = await new Store(config.dataFile).load();
  const now = new Date(2026, 11, 20, 7, 0);
  const { calls, send, press } = await makeBot(config, store, now);

  await send("/start svc_complex", { entities: [{ type: "bot_command", offset: 0, length: 6 }] });
  const days = lastKeyboard(calls);
  assert.equal(days[0].text, "Сегодня");

  await press(days[0].callback_data);
  const slots = lastKeyboard(calls);
  assert.equal(slots[0].text, "08:00");
  await press(slots.find((b) => b.text === "11:30").callback_data);

  await send("Kia Rio, белая");
  await send("+7 900 000-00-00");
  const confirm = lastKeyboard(calls);
  assert.equal(confirm[0].callback_data, "b:ok");
  await press("b:ok");

  const [booking] = store.all();
  assert.equal(booking.serviceId, "complex");
  assert.equal(booking.date, "2026-12-20");
  assert.equal(booking.start, 11 * 60 + 30);
  assert.equal(booking.car, "Kia Rio, белая");
  assert.equal(booking.status, "new");

  const adminMsg = calls.find((c) => c.method === "sendMessage" && c.payload.chat_id === ADMIN);
  assert.match(adminMsg.payload.text, /Новая запись/);
  assert.match(adminMsg.payload.text, /11:30/);

  // админ подтверждает из своего чата
  const adminUser = { id: 7, is_bot: false, first_name: "Админ" };
  await press(`adm:ok:${booking.id}`, adminUser, { id: ADMIN, type: "supergroup", title: "Админы" });
  assert.equal(store.get(booking.id).status, "confirmed");
  const toClient = calls.filter((c) => c.method === "sendMessage" && c.payload.chat_id === USER.id).at(-1);
  assert.match(toClient.payload.text, /Запись подтверждена/);

  // чужой не может подтверждать
  await press(`adm:no:${booking.id}`, USER);
  assert.equal(store.get(booking.id).status, "confirmed");

  // клиент отменяет сам
  await press(`my:x:${booking.id}`);
  assert.equal(store.get(booking.id).status, "cancelled_by_client");

  await store.flush();
  const saved = JSON.parse(fs.readFileSync(config.dataFile, "utf8"));
  assert.equal(saved.bookings.length, 1);
  fs.rmSync(dir, { recursive: true });
});

test("занятое время повторно не бронируется", async () => {
  const { config, dir } = setup();
  const store = await new Store(config.dataFile).load();
  const now = new Date(2026, 11, 20, 7, 0);
  const a = await makeBot(config, store, now);
  // два бокса заняты на 10:00
  for (let i = 0; i < 2; i++) {
    await store.transaction((d) => d.bookings.push({ id: `x${i}`, date: "2026-12-20", start: 600, duration: 60, status: "confirmed", startsAt: 0 }));
  }
  await a.press("b:t:express:20261220:1000");
  const alert = a.calls.find((c) => c.method === "answerCallbackQuery" && c.payload.show_alert);
  assert.match(alert.payload.text, /заняли/);
  fs.rmSync(dir, { recursive: true });
});

test("ошибки в настройках понятны", () => {
  assert.throws(() => readConfig({}), /BOT_TOKEN/);
  assert.throws(() => readConfig({ BOT_TOKEN: "1:a", WORK_START: "23:00", WORK_END: "08:00" }), /раньше/);
  assert.throws(() => readConfig({ BOT_TOKEN: "1:a", WEBHOOK_URL: "https://x.test/hook", WEBHOOK_SECRET: "short" }), /WEBHOOK_SECRET/);
});
