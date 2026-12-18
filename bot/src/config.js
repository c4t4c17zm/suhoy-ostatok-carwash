// Чтение и проверка настроек из окружения (.env).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Подгружает .env из папки бота, если он есть. Переменные окружения важнее файла. */
export function loadEnvFile(file = path.join(root, ".env")) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

function time(name, value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
  if (!m || Number(m[1]) > 24 || Number(m[2]) > 59) {
    throw new Error(`${name}: ожидается время в формате ЧЧ:ММ, получено «${value}»`);
  }
  return Number(m[1]) * 60 + Number(m[2]);
}

function int(name, value, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name}: ожидается целое число от ${min} до ${max}, получено «${value}»`);
  }
  return n;
}

/**
 * @param {Record<string,string|undefined>} env
 * @param {{ requireToken?: boolean }} opts
 */
export function readConfig(env = process.env, { requireToken = true } = {}) {
  const errors = [];
  const get = (key, fallback) => (env[key] === undefined || env[key] === "" ? fallback : env[key]);
  const safe = (fn) => {
    try {
      return fn();
    } catch (e) {
      errors.push(e.message);
      return undefined;
    }
  };

  const token = get("BOT_TOKEN", "");
  if (requireToken && !token) errors.push("BOT_TOKEN не задан: возьмите токен у @BotFather и впишите в .env");

  const adminRaw = get("ADMIN_CHAT_ID", "");
  if (adminRaw && !/^-?\d+$/.test(adminRaw)) errors.push("ADMIN_CHAT_ID должен быть числом (id чата)");

  const config = {
    token,
    adminChatId: adminRaw ? Number(adminRaw) : null,
    tz: get("TZ", "Europe/Moscow"),
    workStart: safe(() => time("WORK_START", get("WORK_START", "08:00"))),
    workEnd: safe(() => time("WORK_END", get("WORK_END", "22:00"))),
    slotStep: safe(() => int("SLOT_STEP_MIN", get("SLOT_STEP_MIN", "30"), 5, 240)),
    boxes: safe(() => int("BOXES", get("BOXES", "2"), 1, 50)),
    daysAhead: safe(() => int("DAYS_AHEAD", get("DAYS_AHEAD", "7"), 1, 60)),
    minLead: safe(() => int("MIN_LEAD_MIN", get("MIN_LEAD_MIN", "60"), 0, 24 * 60)),
    reminderMin: safe(() => int("REMINDER_MIN", get("REMINDER_MIN", "120"), 0, 7 * 24 * 60)),
    dataFile: path.resolve(root, get("DATA_FILE", "./data/bookings.json")),
    webhookUrl: get("WEBHOOK_URL", ""),
    webhookSecret: get("WEBHOOK_SECRET", ""),
    port: safe(() => int("PORT", get("PORT", "3000"), 1, 65535)),
    host: get("HOST", "127.0.0.1"),
  };

  if (config.workStart !== undefined && config.workEnd !== undefined && config.workStart >= config.workEnd) {
    errors.push("WORK_START должен быть раньше WORK_END");
  }
  if (config.webhookUrl) {
    if (!/^https:\/\//.test(config.webhookUrl)) errors.push("WEBHOOK_URL должен начинаться с https://");
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(config.webhookSecret)) {
      errors.push("WEBHOOK_SECRET: нужна случайная строка 16–256 символов (A–Z, a–z, 0–9, _ и -)");
    }
  }

  if (errors.length) {
    const err = new Error("Ошибки в настройках:\n- " + errors.join("\n- "));
    err.code = "CONFIG";
    throw err;
  }
  return config;
}
