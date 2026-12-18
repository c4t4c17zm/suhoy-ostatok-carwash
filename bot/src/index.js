// Точка входа: настройки, хранилище, бот, напоминания, webhook или long polling.
import http from "node:http";
import { webhookCallback } from "grammy";
import { loadEnvFile, readConfig } from "./config.js";

loadEnvFile();
const checkOnly = process.argv.includes("--check");

let config;
try {
  config = readConfig(process.env, { requireToken: !checkOnly });
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

// Часовой пояс задаём до любых расчётов с датами: слоты считаются по времени мойки
process.env.TZ = config.tz;

const { Store } = await import("./store.js");
const { createBot, COMMANDS } = await import("./bot.js");
const { startReminders } = await import("./reminders.js");

if (checkOnly) {
  console.log("Настройки в порядке:", {
    tz: config.tz,
    admin: config.adminChatId ?? "не задан",
    mode: config.webhookUrl ? "webhook" : "long polling",
    dataFile: config.dataFile,
  });
  process.exit(0);
}

const store = await new Store(config.dataFile).load();
const bot = createBot(config, store);
await bot.init();
await bot.api.setMyCommands(COMMANDS);
if (config.adminChatId === null) console.warn("ADMIN_CHAT_ID не задан: уведомления о записях никуда не придут");

const reminders = startReminders({ api: bot.api, store, config });
let server = null;

if (config.webhookUrl) {
  const handle = webhookCallback(bot, "http", { secretToken: config.webhookSecret });
  const webhookPath = new URL(config.webhookUrl).pathname;
  server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" }).end("ok");
      return;
    }
    if (req.method === "POST" && req.url === webhookPath) {
      handle(req, res).catch((e) => {
        console.error("[webhook]", e.message);
        if (!res.headersSent) res.writeHead(500).end();
      });
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(config.port, config.host, async () => {
    await bot.api.setWebhook(config.webhookUrl, {
      secret_token: config.webhookSecret,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
    });
    console.log(`@${bot.botInfo.username}: webhook ${config.webhookUrl}, слушаю ${config.host}:${config.port}`);
  });
} else {
  await bot.api.deleteWebhook();
  // 409 Conflict: с этим токеном ещё опрашивает другой процесс (часто — старый экземпляр
  // при перезапуске, его запрос живёт до 30 с). Ждём и пробуем снова, а не падаем.
  const startPolling = async (attempt = 1) => {
    try {
      await bot.start({
        allowed_updates: ["message", "callback_query"],
        onStart: (me) => console.log(`@${me.username}: запущен (long polling)`),
      });
    } catch (e) {
      if (e?.error_code === 409 && attempt <= 10) {
        console.warn(`409 Conflict: работает другой экземпляр бота с этим токеном. Повтор через 10 с (${attempt}/10)`);
        await new Promise((r) => setTimeout(r, 10_000));
        return startPolling(attempt + 1);
      }
      console.error("Не удалось запустить бота:", e?.description || e);
      process.exit(1);
    }
  };
  startPolling();
}

async function shutdown(signal) {
  console.log(`${signal}: останавливаюсь`);
  reminders.stop();
  if (server) server.close();
  else await bot.stop();
  await store.flush();
  process.exit(0);
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
