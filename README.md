# Сухой остаток — сайт автомойки с записью через Telegram-бота

Портфолио-проект: сайт-визитка вымышленной ручной автомойки «Сухой остаток» из вымышленного города Заречинска и Telegram-бот для записи. Компания, адрес, телефон, цены и отзывы придуманы.

**Демо:** https://c4t4c17zm.github.io/suhoy-ostatok-carwash/

- **Сайт** — чистый HTML, CSS и JavaScript без фреймворков и сборки. Публикуется на GitHub Pages.
- **Бот** — Node.js и [grammY]: запись на услугу и время, уведомление администратору, напоминание клиенту.
- **Деплой** — конфиги nginx, systemd и pm2 и пошаговая инструкция для VPS.
- **Аналитика** — Яндекс Метрика: номер счётчика задаётся в конфиге, цели срабатывают на кнопках записи и звонка.

![Первый экран сайта на компьютере](docs/screenshots/site-desktop.png)

<table>
  <tr>
    <td width="30%"><img src="docs/screenshots/site-mobile.png" alt="Первый экран на телефоне"></td>
    <td width="70%"><img src="docs/screenshots/site-prices.png" alt="Услуги и цены"></td>
  </tr>
</table>

### Бот в Telegram

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/bot-1-services.png" alt="Бот: выбор услуги"></td>
    <td width="50%"><img src="docs/screenshots/bot-2-days.png" alt="Бот: выбор дня"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/bot-3-time.png" alt="Бот: свободное время"></td>
    <td><img src="docs/screenshots/bot-4-confirm.png" alt="Бот: подтверждение записи"></td>
  </tr>
</table>

Администратор получает заявку с кнопками, клиент — ответ:

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/bot-5-admin-new.png" alt="Бот: уведомление администратору о новой записи"></td>
    <td width="33%"><img src="docs/screenshots/bot-6-admin-confirmed.png" alt="Бот: администратор подтвердил запись"></td>
    <td width="34%"><img src="docs/screenshots/bot-7-client-confirmed.png" alt="Бот: клиент получил подтверждение"></td>
  </tr>
</table>

## Что умеет

### Сайт (`site/`)

- Первый экран с оффером, кнопками «Записаться» и «Позвонить» и превью диалога с ботом.
- Услуги и цены: у каждой услуги своя кнопка записи. Бот открывается сразу на выборе дня для этой услуги.
- Преимущества, галерея с просмотром фото во весь экран, отзывы, контакты со статусом «Сейчас открыто» и схемой проезда.
- Мобильная адаптация: меню-шторка, нижняя панель «Записаться / Позвонить», упрощённое превью чата на узких экранах.
- Доступность: клавиатурная навигация, видимый фокус, ссылка «К содержимому», `prefers-reduced-motion`.
- Шрифты Onest и JetBrains Mono лежат в репозитории, сторонние CDN не нужны.
- Картинки в галерее и карта — заглушки (SVG), их легко заменить.

### Бот (`bot/`)

- `/start` → услуга → день (ближайшие 7) → свободное время → марка машины → телефон → подтверждение.
- Свободное время считается по часам работы, длительности услуги и числу боксов. Одно время не продадут дважды: при подтверждении слот проверяется ещё раз.
- Администратор получает уведомление о новой записи с кнопками «Подтвердить» / «Отменить», а клиент — ответ.
- Напоминание клиенту за `REMINDER_MIN` минут до визита (по умолчанию за 2 часа). После перезапуска бот не отправит его повторно.
- «Мои записи»: клиент видит будущие записи и может отменить их, администратор получает об этом сообщение.
- Команды администратора: `/today`, `/tomorrow`, `/week`. `/id` показывает id чата, его удобно вписывать в `ADMIN_CHAT_ID`.
- Ссылки с сайта вида `t.me/<бот>?start=svc_complex` сразу выбирают услугу.
- Записи хранятся в JSON-файле: атомарная запись, без базы данных и нативных зависимостей.
- Работает через long polling (для простого запуска) или webhook (через nginx).
- Тесты на `node:test`: расчёт слотов, напоминания, сквозной сценарий записи без обращений к сети.

## Структура

```
site/                 сайт для GitHub Pages
  index.html
  config.js           ← имя бота, телефон, часы, Метрика
  assets/css, js, fonts, img
bot/                  Telegram-бот
  src/                index.js, bot.js, slots.js, store.js, reminders.js, catalog.js, config.js
  test/
  .env.example        ← образец настроек; сам .env не коммитится
deploy/
  nginx/carwash-bot.conf
  systemd/carwash-bot.service
  pm2/ecosystem.config.cjs
  DEPLOY.md           ← инструкция по деплою на VPS
.github/workflows/pages.yml   публикация site/ на GitHub Pages
```

## Быстрый старт

### Сайт локально

Сборка не нужна. Достаточно любого статического сервера:

```bash
cd site
python3 -m http.server 8080
# откройте http://localhost:8080
```

### Бот локально

Нужен Node.js 20.12 или новее.

```bash
cd bot
npm install
cp .env.example .env     # впишите BOT_TOKEN и ADMIN_CHAT_ID
npm run check            # проверить настройки
npm start                # запуск в режиме long polling
npm test                 # тесты, токен не нужен
```

### Тесты сайта

Браузерные тесты на Playwright: ссылки на бота, телефон, цели Метрики, отсутствие горизонтальной прокрутки на ширине от 320 до 1440 px, меню, галерея, картинки и клавиатура.

```bash
cd tests
npm install
npx playwright install chromium
npm test
```

Оба набора тестов запускаются в GitHub Actions при каждом пуше (`.github/workflows/tests.yml`).

## Подключение бота

1. Откройте [@BotFather](https://t.me/BotFather) → `/newbot`, задайте имя и username (должен заканчиваться на `bot`). Скопируйте токен.
2. Впишите токен в `bot/.env` → `BOT_TOKEN=...`. Токен хранится только в `.env`: файл перечислен в `.gitignore` и в репозиторий не попадает.
3. Запустите бота (`npm start`), напишите ему `/id` из чата, куда должны приходить заявки (в личку или в группу, куда добавлен бот). Впишите число в `ADMIN_CHAT_ID` и перезапустите.
4. Впишите username бота (без `@`) в `site/config.js`:

   ```js
   botUsername: "your_bot_username",
   ```

   После этого все кнопки «Записаться» на сайте ведут на `https://t.me/<имя_бота>`, а кнопки у услуг — на `?start=svc_<услуга>`.

   Пока бот не работает постоянно, в `bookingUrl` стоит ссылка на раздел README со скриншотами бота, и кнопки ведут туда. Когда бот будет на сервере, поставьте `bookingUrl: ""`, и кнопки поведут в Telegram.
5. Услуги, цены и длительность живут в двух местах: в разметке `site/index.html` и в `bot/src/catalog.js`. Атрибут `data-service` на сайте должен совпадать с `id` услуги в боте.
6. Часы работы задаются в `bot/.env` (`WORK_START`, `WORK_END`) и в `site/config.js` (`hours`). Держите их одинаковыми.

Деплой на сервер — в [deploy/DEPLOY.md](deploy/DEPLOY.md).

## Подключение Яндекс Метрики

1. Создайте счётчик на [metrika.yandex.ru](https://metrika.yandex.ru). Адрес сайта — адрес на GitHub Pages.
2. Впишите номер счётчика в `site/config.js`:

   ```js
   metrika: { id: 12345678, webvisor: true, debug: false },
   ```

   Пока `id: null`, код Метрики не загружается вообще.
3. В Метрике: «Цели» → «Добавить цель» → тип «JavaScript-событие». Создайте две цели:

   | Цель | Идентификатор | Когда срабатывает |
   | --- | --- | --- |
   | Клик «Записаться» | `booking_click` | любая кнопка записи в Telegram |
   | Клик «Позвонить» | `phone_click` | любая ссылка `tel:` |

   С целями передаются параметры: `place` — где кликнули (`header`, `hero`, `price`, `contacts`, `mobile-bar`, `menu`), и `service` — какую услугу выбрали в прайсе. Их видно в отчёте «Параметры визитов».
4. Проверка: поставьте `debug: true`, откройте сайт и консоль браузера. При клике появится строка `[metrika] цель booking_click {...}`. В самой Метрике цели видны в режиме отладки: добавьте к адресу `?_ym_debug=1`.

Тег `<noscript>` для Метрики не добавлен, потому что номер счётчика берётся из JavaScript-конфига. Если он нужен, впишите номер прямо в `index.html` перед `</body>`:

```html
<noscript><div><img src="https://mc.yandex.ru/watch/12345678" style="position:absolute;left:-9999px" alt=""></div></noscript>
```

## Публикация на GitHub Pages

1. Создайте репозиторий на GitHub и отправьте проект:

   ```bash
   git init
   git add .
   git commit -m "Сайт и бот автомойки"
   git branch -M main
   git remote add origin https://github.com/<логин>/<репозиторий>.git
   git push -u origin main
   ```

2. В репозитории: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Готовый workflow `.github/workflows/pages.yml` публикует папку `site/` при каждом пуше в `main`. Ход публикации — на вкладке **Actions**. Адрес сайта: `https://<логин>.github.io/<репозиторий>/`.

Пути в сайте относительные, поэтому он работает и в подпапке репозитория, и на своём домене. Для своего домена положите файл `site/CNAME` с доменом и настройте DNS по [документации GitHub](https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site).

Без Actions: переименуйте `site/` в `docs/` и выберите **Source: Deploy from a branch → main → /docs**.

## Замена заглушек

- **Фото.** Положите снимки в `site/assets/img/` и замените пути в блоке «Работы» (`src` у `<img>` и `data-full` у кнопки). Лучше в формате WebP или JPEG, около 1600 px по длинной стороне, с осмысленным `alt`.
- **Карта.** В [конструкторе Яндекс Карт](https://yandex.ru/map-constructor/) отметьте точку, нажмите «Получить код» → iframe. Замените блок `<figure class="map">…</figure>` в `index.html`:

  ```html
  <figure class="map">
    <iframe src="https://yandex.ru/map-widget/v1/?um=constructor%3A...&source=constructor"
            title="Схема проезда" loading="lazy"></iframe>
  </figure>
  ```

- **Тексты, телефон, адрес** — в `index.html`. Телефон в ссылках подставляется из `site/config.js`.

## Оформление

Направление: «спокойно, точно, немного прохладно». Мир — мокрый бокс и капли на краске. Нейтральная шкала с холодным оттенком, один кобальтовый акцент, сетка 4 px. Фирменная деталь — моноширинные плашки времени (`11:30`, `≈ 60 мин`), которые повторяются в превью бота, прайсе и часах работы. Единственное «богатое» место — превью диалога с ботом на первом экране. Остальной интерфейс намеренно тихий.

Иконки — [Lucide](https://lucide.dev) (ISC), шрифты — [Onest](https://fonts.google.com/specimen/Onest) и [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (SIL OFL).

## Безопасность

- Токен бота хранится только в `bot/.env` на сервере. В репозитории — `.env.example` с пустыми значениями.
- В webhook-режиме бот проверяет секретный заголовок Telegram, а nginx принимает запросы только из сетей Telegram.
- Сервис systemd запускается от отдельного пользователя и может писать только в `bot/data`.
- Номер счётчика Метрики не секрет: он всё равно виден в коде страницы.

## Лицензия

Код проекта — [MIT](LICENSE). Шрифты и иконки распространяются по своим лицензиям, список — в [THIRD_PARTY.md](THIRD_PARTY.md).

[grammY]: https://grammy.dev
