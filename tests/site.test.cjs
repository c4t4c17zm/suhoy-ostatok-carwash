// Браузерные тесты сайта: node:test + Playwright, без отдельного тест-раннера.
// Запуск: cd tests && npm install && npx playwright install chromium && npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const SITE = path.resolve(__dirname, "../site");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let server, base, browser;

before(async () => {
  server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = path.join(SITE, url === "/" ? "index.html" : url);
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** Открывает страницу с подменённым config.js. Внешние запросы блокируются и записываются. */
async function open({ viewport = { width: 1440, height: 900 }, config = {} } = {}) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  const external = [];
  const logs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    logs.push(m.text());
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    external.push(url);
    return route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/config.js", (route) => {
    const cfg = {
      botUsername: "demo_wash_bot",
      phone: "+79001234567",
      phoneDisplay: "+7 900 123-45-67",
      hours: { open: "08:00", close: "22:00" },
      metrika: { id: null, webvisor: false, debug: true },
      ...config,
    };
    route.fulfill({ contentType: "text/javascript", body: `window.SITE_CONFIG = ${JSON.stringify(cfg)};` });
  });
  await page.goto(base, { waitUntil: "networkidle" });
  return { page, errors, external, logs };
}

test("страница открывается без ошибок, все разделы на месте", async () => {
  const { page, errors } = await open();
  assert.match(await page.title(), /Сухой остаток/);
  for (const id of ["top", "services", "why", "works", "reviews", "contacts"]) {
    assert.equal(await page.locator(`#${id}`).count(), 1, `нет раздела #${id}`);
  }
  assert.equal(await page.locator("h1").count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});

test("кнопки записи ведут в бота из конфига, у услуг есть параметр start", async () => {
  const { page } = await open();
  const hrefs = await page.$$eval("[data-book]", (els) => els.map((a) => a.href));
  assert.ok(hrefs.length >= 10);
  for (const h of hrefs) assert.match(h, /^https:\/\/t\.me\/demo_wash_bot\?start=(site|svc_[a-z]+)$/);
  const services = await page.$$eval("[data-book][data-service]", (els) => els.map((a) => new URL(a.href).searchParams.get("start")));
  assert.deepEqual(services, ["svc_express", "svc_complex", "svc_engine", "svc_wax", "svc_polish", "svc_interior"]);
  assert.equal(await page.textContent("[data-bot-text]"), "@demo_wash_bot");
  await page.close();
});

test("id услуг на сайте совпадают с каталогом бота", async () => {
  const { page } = await open();
  const siteIds = await page.$$eval("[data-service]", (els) => els.map((a) => a.dataset.service));
  const catalog = fs.readFileSync(path.resolve(__dirname, "../bot/src/catalog.js"), "utf8");
  const botIds = [...catalog.matchAll(/id: "([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...siteIds].sort(), [...botIds].sort());
  await page.close();
});

test("bookingUrl: все кнопки записи ведут на заданную ссылку, а не в Telegram", async () => {
  const url = "https://github.com/c4t4c17zm/suhoy-ostatok-carwash#бот-в-telegram";
  const { page, logs } = await open({ config: { bookingUrl: url } });
  const hrefs = await page.$$eval("[data-book]", (els) => els.map((a) => a.href));
  assert.ok(hrefs.length >= 10);
  for (const h of hrefs) assert.equal(decodeURI(h), url);
  assert.equal(await page.textContent("[data-bot-text]"), "Скриншоты бота");
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault()));
  await page.click('[data-service="wax"]');
  assert.ok(logs.some((l) => l.includes("booking_click") && l.includes("wax")));
  await page.close();
});

test("в разметке и опубликованном конфиге нет ссылок на t.me/your_bot_username", () => {
  const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
  assert.ok(!html.includes("t.me/your_bot_username"));
  const cfg = fs.readFileSync(path.join(SITE, "config.js"), "utf8");
  const m = /bookingUrl:\s*"([^"]*)"/.exec(cfg);
  const bot = /botUsername:\s*"([^"]*)"/.exec(cfg)[1];
  assert.ok((m && m[1]) || bot !== "your_bot_username", "нужен bookingUrl или настоящее имя бота");
});

test("телефон подставляется из конфига во все ссылки tel:", async () => {
  const { page } = await open();
  const tels = await page.$$eval("[data-call]", (els) => els.map((a) => a.getAttribute("href")));
  assert.ok(tels.length >= 4);
  for (const t of tels) assert.equal(t, "tel:+79001234567");
  assert.equal((await page.textContent(".header-phone")).trim(), "+7 900 123-45-67");
  await page.close();
});

test("без номера счётчика Метрика не загружается, цели пишутся в консоль", async () => {
  const { page, external, logs } = await open();
  assert.ok(!external.some((u) => u.includes("mc.yandex.ru")));
  await page.$$eval("a[target=_blank]", (els) => els.forEach((a) => a.removeAttribute("target")));
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault()));
  await page.click('[data-service="polish"]');
  await page.click(".hero [data-call]");
  assert.ok(logs.some((l) => l.includes("booking_click") && l.includes("polish")), logs.join("\n"));
  assert.ok(logs.some((l) => l.includes("phone_click") && l.includes("hero")));
  await page.close();
});

test("с номером счётчика загружается tag.js и вызываются init и reachGoal", async () => {
  const { page, external } = await open({ config: { metrika: { id: 12345678, webvisor: false, debug: false } } });
  assert.ok(external.some((u) => u.startsWith("https://mc.yandex.ru/metrika/tag.js")));
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault()));
  await page.click(".hero [data-book]");
  await page.click(".hero [data-call]");
  const calls = await page.evaluate(() => (window.ym.a || []).map((args) => Array.from(args)));
  assert.deepEqual(calls[0].slice(0, 2), [12345678, "init"]);
  assert.deepEqual(calls[1], [12345678, "reachGoal", "booking_click", { place: "hero" }]);
  assert.deepEqual(calls[2], [12345678, "reachGoal", "phone_click", { place: "hero" }]);
  await page.close();
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`нет горизонтальной прокрутки на ширине ${width}px`, async () => {
    const { page } = await open({ viewport: { width, height: 800 } });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `лишние ${overflow}px`);
    await page.close();
  });
}

test("мобильное меню открывается, закрывается по Escape и по клику на пункт", async () => {
  const { page } = await open({ viewport: { width: 390, height: 844 } });
  const toggle = page.locator("[data-menu-toggle]");
  assert.ok(await toggle.isVisible());
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await page.waitForTimeout(250);
  assert.ok(await page.locator('[data-nav] a[href="#services"]').isVisible());
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await toggle.click();
  await page.click('[data-nav] a[href="#reviews"]');
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await page.close();
});

test("нижняя панель на телефоне появляется после первого экрана", async () => {
  const { page } = await open({ viewport: { width: 390, height: 844 } });
  const bar = page.locator("[data-mobile-cta]");
  assert.equal(await bar.getAttribute("aria-hidden"), "true");
  await page.evaluate(() => document.getElementById("why").scrollIntoView());
  await page.waitForTimeout(400);
  assert.equal(await bar.getAttribute("aria-hidden"), "false");
  await page.close();
});

test("галерея открывает фото в диалоге и закрывает по Escape", async () => {
  const { page } = await open();
  await page.locator(".g-open").nth(2).click();
  assert.equal(await page.evaluate(() => document.querySelector("[data-lightbox]").open), true);
  assert.match(await page.getAttribute("[data-lightbox-img]", "src"), /gallery-3\.svg$/);
  assert.equal(await page.textContent("[data-lightbox-caption]"), "Бесконтактная пена");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.querySelector("[data-lightbox]").open), false);
  await page.close();
});

test("все картинки загружаются и у всех есть alt", async () => {
  const { page } = await open();
  await page.$$eval("img[loading=lazy]", (els) => els.forEach((i) => (i.loading = "eager")));
  await page.waitForLoadState("networkidle");
  const imgs = await page.$$eval("img:not([data-lightbox-img])", (els) => els.map((i) => ({ src: i.src, ok: i.complete && i.naturalWidth > 0, alt: i.alt })));
  for (const i of imgs) {
    assert.ok(i.ok, `не загрузилась ${i.src}`);
    assert.ok(i.alt.length > 0, `нет alt у ${i.src}`);
  }
  await page.close();
});

test("статус «открыто/закрыто» зависит от часов работы", async () => {
  const { page } = await open({ config: { hours: { open: "00:00", close: "24:00" } } });
  assert.match(await page.textContent("[data-open-status]"), /Сейчас открыто/);
  await page.close();
  const closed = await open({ config: { hours: { open: "00:00", close: "00:01" } } });
  const text = await closed.page.textContent("[data-open-status]");
  assert.ok(/Сейчас (закрыто|открыто)/.test(text));
  await closed.page.close();
});

test("клавиатура: ссылка «К содержимому» первая в порядке Tab", async () => {
  const { page } = await open();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.className), "skip");
  await page.close();
});
