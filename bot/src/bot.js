// Логика бота: запись на услугу и время, уведомления администратору, отмена.
import { Bot, InlineKeyboard, Keyboard, GrammyError, HttpError } from "grammy";
import { SERVICES, BUSINESS, findService, priceLabel, durationLabel } from "./catalog.js";
import {
  upcomingDays, freeSlots, minutesToHHMM, hhmmToMinutes, startsAt, isActive,
} from "./slots.js";
import { esc, dayLabel, dayButton, bookingSummary, STATUS, clientLabel } from "./format.js";
import { Store } from "./store.js";

const BTN_BOOK = "Записаться";
const BTN_MY = "Мои записи";
const BTN_PRICES = "Цены";
const BTN_CONTACTS = "Контакты";
const BTN_SKIP = "Пропустить";

const mainMenu = new Keyboard().text(BTN_BOOK).text(BTN_MY).row().text(BTN_PRICES).text(BTN_CONTACTS).resized();

const compact = (key) => key.replaceAll("-", ""); // 2026-12-25 -> 20261225 (короче callback_data)
const expand = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

/**
 * @param {ReturnType<import("./config.js").readConfig>} config
 * @param {Store} store
 * @param {{ now?: () => Date }} [opts]
 */
export function createBot(config, store, { now = () => new Date() } = {}) {
  const bot = new Bot(config.token);
  /** Черновики записей: userId -> { serviceId, date, start, step, car, phone } */
  const drafts = new Map();
  const settings = config;

  const isAdminChat = (ctx) => config.adminChatId !== null && ctx.chat?.id === config.adminChatId;

  async function notifyAdmin(text, keyboard) {
    if (config.adminChatId === null) {
      console.warn("[admin] ADMIN_CHAT_ID не задан, уведомление не отправлено");
      return null;
    }
    try {
      return await bot.api.sendMessage(config.adminChatId, text, { parse_mode: "HTML", reply_markup: keyboard });
    } catch (e) {
      console.error("[admin] не удалось отправить уведомление:", e.description || e.message);
      return null;
    }
  }

  function slotsFor(service, date) {
    return freeSlots({ date, duration: service.duration, bookings: store.all(), now: now(), settings });
  }

  /* ---------- Шаги записи ---------- */

  function servicesKeyboard() {
    const kb = new InlineKeyboard();
    for (const s of SERVICES) kb.text(`${s.title} · ${priceLabel(s)}`, `b:s:${s.id}`).row();
    return kb;
  }

  async function askService(ctx, edit = false) {
    const text = "Какая услуга нужна?";
    const opts = { reply_markup: servicesKeyboard() };
    return edit ? ctx.editMessageText(text, opts) : ctx.reply(text, opts);
  }

  async function askDay(ctx, service, edit = false) {
    const days = upcomingDays(now(), config.daysAhead);
    const kb = new InlineKeyboard();
    let shown = 0;
    days.forEach((d) => {
      if (slotsFor(service, d).length === 0) return;
      kb.text(dayButton(d, days[0], days[1]), `b:d:${service.id}:${compact(d)}`);
      if (++shown % 3 === 0) kb.row();
    });
    kb.row().text("← Другая услуга", "b:back");
    const text = shown
      ? `<b>${esc(service.title)}</b> · ${priceLabel(service)} · ≈ ${durationLabel(service.duration)}\n\nВыберите день:`
      : `<b>${esc(service.title)}</b>\n\nНа ближайшие ${config.daysAhead} дн. свободного времени нет. Позвоните нам: ${esc(BUSINESS.phone)}`;
    const opts = { parse_mode: "HTML", reply_markup: kb };
    return edit ? ctx.editMessageText(text, opts) : ctx.reply(text, opts);
  }

  async function askTime(ctx, service, date) {
    const slots = slotsFor(service, date);
    if (slots.length === 0) {
      await ctx.answerCallbackQuery({ text: "На этот день времени уже нет", show_alert: true });
      return askDay(ctx, service, true);
    }
    const kb = new InlineKeyboard();
    slots.forEach((m, i) => {
      kb.text(minutesToHHMM(m), `b:t:${service.id}:${compact(date)}:${minutesToHHMM(m).replace(":", "")}`);
      if ((i + 1) % 4 === 0) kb.row();
    });
    kb.row().text("← Другой день", `b:s:${service.id}`);
    return ctx.editMessageText(`<b>${esc(service.title)}</b>\n${dayLabel(date)}. Свободное время:`, {
      parse_mode: "HTML",
      reply_markup: kb,
    });
  }

  async function askCar(ctx) {
    return ctx.reply("Напишите марку и цвет машины, например «Kia Rio, белая». Так мойщики узнают её на въезде", {
      reply_markup: new Keyboard().text(BTN_SKIP).resized().oneTime(),
    });
  }

  async function askPhone(ctx) {
    return ctx.reply("Оставьте номер телефона — позвоним, если что-то изменится", {
      reply_markup: new Keyboard().requestContact("Отправить мой номер").row().text(BTN_SKIP).resized().oneTime(),
    });
  }

  async function askConfirm(ctx, draft) {
    const s = findService(draft.serviceId);
    const preview = { ...draft, serviceTitle: s.title, duration: s.duration, price: s.price };
    draft.step = "confirm";
    await ctx.reply("Проверьте запись:", { reply_markup: { remove_keyboard: true } });
    return ctx.reply(bookingSummary(preview), {
      parse_mode: "HTML",
      reply_markup: new InlineKeyboard()
        .text("Подтвердить", "b:ok").row()
        .text("Другое время", `b:s:${s.id}`).text("Отмена", "b:x"),
    });
  }

  /* ---------- Команды и меню ---------- */

  bot.command("start", async (ctx) => {
    drafts.delete(ctx.from.id);
    const payload = ctx.match?.trim() || "";
    await ctx.reply(
      `Здравствуйте. Это бот записи на мойку «${esc(BUSINESS.name)}».\n\n` +
        "Выберите услугу, день и свободное время — администратор подтвердит запись, " +
        `а за ${durationLabel(config.reminderMin)} до визита я напомню.`,
      { parse_mode: "HTML", reply_markup: mainMenu },
    );
    const service = payload.startsWith("svc_") ? findService(payload.slice(4)) : null;
    if (service) return askDay(ctx, service);
    return askService(ctx);
  });

  bot.command("book", (ctx) => askService(ctx));
  bot.hears(BTN_BOOK, (ctx) => {
    drafts.delete(ctx.from.id);
    return askService(ctx);
  });

  bot.command("help", (ctx) =>
    ctx.reply(
      "/book — записаться\n/my — мои записи\n/prices — цены\n/contacts — контакты\n/id — id этого чата" +
        (isAdminChat(ctx) ? "\n\nДля администратора:\n/today — записи на сегодня\n/tomorrow — на завтра\n/week — на 7 дней" : ""),
    ),
  );

  bot.command("id", (ctx) => ctx.reply(`id этого чата: <code>${ctx.chat.id}</code>`, { parse_mode: "HTML" }));

  const prices = (ctx) =>
    ctx.reply(
      SERVICES.map((s) => `${esc(s.title)} — ${priceLabel(s)}, ≈ ${durationLabel(s.duration)}`).join("\n") +
        "\n\nКроссоверы и минивэны — плюс 20%.",
      { parse_mode: "HTML" },
    );
  bot.command("prices", prices);
  bot.hears(BTN_PRICES, prices);

  const contacts = (ctx) =>
    ctx.reply(
      `${esc(BUSINESS.address)}\nЕжедневно ${minutesToHHMM(config.workStart)}–${minutesToHHMM(config.workEnd)}\n${esc(BUSINESS.phone)}`,
      { parse_mode: "HTML" },
    );
  bot.command("contacts", contacts);
  bot.hears(BTN_CONTACTS, contacts);

  const myBookings = async (ctx) => {
    const list = store
      .all()
      .filter((b) => b.userId === ctx.from.id && isActive(b) && b.startsAt > now().getTime())
      .sort((a, b) => a.startsAt - b.startsAt);
    if (list.length === 0) {
      return ctx.reply("Активных записей нет.", { reply_markup: new InlineKeyboard().text("Записаться", "b:back") });
    }
    for (const b of list) {
      await ctx.reply(`${bookingSummary(b)}\nСтатус: ${STATUS[b.status]}`, {
        parse_mode: "HTML",
        reply_markup: new InlineKeyboard().text("Отменить запись", `my:x:${b.id}`),
      });
    }
  };
  bot.command("my", myBookings);
  bot.hears(BTN_MY, myBookings);

  /* ---------- Кнопки записи ---------- */

  bot.callbackQuery("b:back", async (ctx) => {
    await ctx.answerCallbackQuery();
    return askService(ctx, true);
  });

  bot.callbackQuery(/^b:s:([\w-]+)$/, async (ctx) => {
    const service = findService(ctx.match[1]);
    await ctx.answerCallbackQuery();
    if (!service) return askService(ctx, true);
    return askDay(ctx, service, true);
  });

  bot.callbackQuery(/^b:d:([\w-]+):(\d{8})$/, async (ctx) => {
    const service = findService(ctx.match[1]);
    if (!service) return ctx.answerCallbackQuery();
    await askTime(ctx, service, expand(ctx.match[2]));
    return ctx.answerCallbackQuery().catch(() => {});
  });

  bot.callbackQuery(/^b:t:([\w-]+):(\d{8}):(\d{4})$/, async (ctx) => {
    const service = findService(ctx.match[1]);
    const date = expand(ctx.match[2]);
    const start = hhmmToMinutes(ctx.match[3]);
    if (!service || start === null) return ctx.answerCallbackQuery();
    if (!slotsFor(service, date).includes(start)) {
      await ctx.answerCallbackQuery({ text: "Это время только что заняли, выберите другое", show_alert: true });
      return askTime(ctx, service, date);
    }
    await ctx.answerCallbackQuery();
    drafts.set(ctx.from.id, { serviceId: service.id, date, start, step: "car", car: "", phone: "" });
    await ctx.editMessageText(`<b>${esc(service.title)}</b>\n${dayLabel(date)}, ${minutesToHHMM(start)}`, {
      parse_mode: "HTML",
    });
    return askCar(ctx);
  });

  bot.callbackQuery("b:x", async (ctx) => {
    drafts.delete(ctx.from.id);
    await ctx.answerCallbackQuery();
    await ctx.editMessageText("Запись отменена. Можно начать заново в любой момент.");
    return ctx.reply("Главное меню", { reply_markup: mainMenu });
  });

  bot.callbackQuery("b:ok", async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || draft.step !== "confirm") {
      await ctx.answerCallbackQuery({ text: "Запись устарела, начните заново" });
      return askService(ctx);
    }
    const service = findService(draft.serviceId);

    const booking = await store.transaction((data) => {
      const free = freeSlots({ date: draft.date, duration: service.duration, bookings: data.bookings, now: now(), settings });
      if (!free.includes(draft.start)) return null;
      const at = startsAt(draft.date, draft.start);
      const b = {
        id: Store.newId(),
        userId: ctx.from.id,
        chatId: ctx.chat.id,
        name: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" "),
        username: ctx.from.username || "",
        serviceId: service.id,
        serviceTitle: service.title,
        price: service.price,
        duration: service.duration,
        date: draft.date,
        start: draft.start,
        startsAt: at,
        car: draft.car,
        phone: draft.phone,
        status: "new",
        createdAt: now().toISOString(),
        // если до визита меньше, чем время напоминания, — отдельное напоминание не нужно
        remindedAt: at - now().getTime() <= config.reminderMin * 60_000 ? "skipped" : null,
        adminMessageId: null,
      };
      data.bookings.push(b);
      return b;
    });

    if (!booking) {
      await ctx.answerCallbackQuery({ text: "Это время только что заняли", show_alert: true });
      drafts.delete(ctx.from.id);
      return askDay(ctx, service);
    }

    drafts.delete(ctx.from.id);
    await ctx.answerCallbackQuery({ text: "Записали" });
    await ctx.editMessageText(
      `Записали\n\n${bookingSummary(booking)}\n\nАдминистратор подтвердит запись. ` +
        `Напомню за ${durationLabel(config.reminderMin)} до визита.`,
      { parse_mode: "HTML" },
    );
    await ctx.reply("Отменить запись можно в разделе «Мои записи».", { reply_markup: mainMenu });

    const msg = await notifyAdmin(
      `Новая запись\n\n${bookingSummary(booking)}\nКлиент: ${clientLabel(booking)}`,
      new InlineKeyboard().text("Подтвердить", `adm:ok:${booking.id}`).text("Отменить", `adm:no:${booking.id}`),
    );
    if (msg) {
      await store.transaction(() => {
        const b = store.get(booking.id);
        if (b) b.adminMessageId = msg.message_id;
      });
    }
  });

  /* ---------- Отмена клиентом ---------- */

  bot.callbackQuery(/^my:x:([a-f0-9]+)$/, async (ctx) => {
    const id = ctx.match[1];
    const b = await store.transaction(() => {
      const found = store.get(id);
      if (!found || found.userId !== ctx.from.id || !isActive(found)) return null;
      found.status = "cancelled_by_client";
      found.cancelledAt = now().toISOString();
      return found;
    });
    if (!b) return ctx.answerCallbackQuery({ text: "Запись не найдена или уже отменена" });
    await ctx.answerCallbackQuery({ text: "Запись отменена" });
    await ctx.editMessageText(`${bookingSummary(b)}\nСтатус: ${STATUS[b.status]}`, { parse_mode: "HTML" });
    await notifyAdmin(`Клиент отменил запись\n\n${bookingSummary(b)}\nКлиент: ${clientLabel(b)}`);
  });

  /* ---------- Действия администратора ---------- */

  bot.callbackQuery(/^adm:(ok|no):([a-f0-9]+)$/, async (ctx) => {
    if (!isAdminChat(ctx)) return ctx.answerCallbackQuery({ text: "Только для администратора" });
    const [, action, id] = ctx.match;
    const b = await store.transaction(() => {
      const found = store.get(id);
      if (!found || !isActive(found)) return null;
      found.status = action === "ok" ? "confirmed" : "cancelled";
      found.handledBy = ctx.from.id;
      return found;
    });
    if (!b) return ctx.answerCallbackQuery({ text: "Запись уже обработана или отменена" });

    await ctx.answerCallbackQuery({ text: action === "ok" ? "Подтверждено" : "Отменено" });
    await ctx.editMessageText(
      `${bookingSummary(b)}\nКлиент: ${clientLabel(b)}\n\nСтатус: ${STATUS[b.status]} (${esc(ctx.from.first_name)})`,
      { parse_mode: "HTML" },
    );

    const text =
      action === "ok"
        ? `Запись подтверждена\n\n${bookingSummary(b)}\n\nЖдём вас: ${esc(BUSINESS.address)}`
        : `К сожалению, мы не сможем принять вас в это время\n\n${bookingSummary(b)}\n\nВыберите другое время или позвоните: ${esc(BUSINESS.phone)}`;
    await bot.api
      .sendMessage(b.chatId, text, {
        parse_mode: "HTML",
        reply_markup: action === "ok" ? undefined : new InlineKeyboard().text("Выбрать другое время", `b:s:${b.serviceId}`),
      })
      .catch((e) => console.error("[client] не удалось уведомить клиента:", e.description || e.message));
  });

  function listForDays(offsetFrom, count) {
    const days = upcomingDays(now(), offsetFrom + count).slice(offsetFrom);
    const items = store
      .all()
      .filter((b) => days.includes(b.date) && isActive(b))
      .sort((a, b) => a.startsAt - b.startsAt);
    if (items.length === 0) return "Записей нет.";
    let out = "";
    let current = "";
    for (const b of items) {
      if (b.date !== current) {
        current = b.date;
        out += `\n<b>${dayLabel(b.date)}</b>\n`;
      }
      out +=
        `${minutesToHHMM(b.start)} · ${esc(b.serviceTitle)} · ${clientLabel(b)}` +
        `${b.phone ? ` · ${esc(b.phone)}` : ""}${b.car ? ` · ${esc(b.car)}` : ""}` +
        `${b.status === "new" ? " · <i>не подтверждена</i>" : ""}\n`;
    }
    return out.trim();
  }

  for (const [cmd, from, count] of [["today", 0, 1], ["tomorrow", 1, 1], ["week", 0, 7]]) {
    bot.command(cmd, (ctx) => {
      if (!isAdminChat(ctx)) return ctx.reply("Команда доступна только в чате администратора.");
      return ctx.reply(listForDays(from, count), { parse_mode: "HTML" });
    });
  }

  /* ---------- Ответы на шагах «машина» и «телефон» ---------- */

  bot.on("message:contact", async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || draft.step !== "phone") return ctx.reply("Спасибо. Чтобы записаться, нажмите «Записаться».", { reply_markup: mainMenu });
    if (ctx.message.contact.user_id && ctx.message.contact.user_id !== ctx.from.id) {
      return ctx.reply("Пожалуйста, отправьте свой номер кнопкой ниже или напишите его.");
    }
    draft.phone = ctx.message.contact.phone_number;
    return askConfirm(ctx, draft);
  });

  bot.on("message:text", async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    const text = ctx.message.text.trim();

    if (draft?.step === "car") {
      draft.car = text === BTN_SKIP ? "" : text.slice(0, 80);
      draft.step = "phone";
      return askPhone(ctx);
    }
    if (draft?.step === "phone") {
      if (text !== BTN_SKIP) {
        const digits = text.replace(/\D/g, "");
        if (digits.length < 10 || digits.length > 15) {
          return ctx.reply("Не похоже на номер. Напишите его в формате +7 900 000-00-00 или нажмите «Пропустить».");
        }
        draft.phone = text.slice(0, 24);
      }
      return askConfirm(ctx, draft);
    }
    return ctx.reply("Чтобы записаться, нажмите «Записаться» внизу.", { reply_markup: mainMenu });
  });

  bot.catch((err) => {
    const e = err.error;
    if (e instanceof GrammyError) {
      // «message is not modified» — безобидно: пользователь нажал ту же кнопку дважды
      if (/message is not modified/.test(e.description)) return;
      console.error(`[bot] ошибка Telegram в апдейте ${err.ctx.update.update_id}:`, e.description);
    } else if (e instanceof HttpError) {
      console.error("[bot] сеть недоступна:", e.message);
    } else {
      console.error("[bot] ошибка:", e);
    }
  });

  return bot;
}

export const COMMANDS = [
  { command: "book", description: "Записаться" },
  { command: "my", description: "Мои записи" },
  { command: "prices", description: "Цены" },
  { command: "contacts", description: "Контакты" },
  { command: "help", description: "Помощь" },
];
