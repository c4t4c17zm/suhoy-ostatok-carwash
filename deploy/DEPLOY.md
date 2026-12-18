# Деплой бота на VPS

Инструкция для Ubuntu 22.04/24.04 или Debian 12. Нужны: VPS с публичным IP, домен (или поддомен) для webhook, токен бота от @BotFather.

Есть два режима работы:

- **long polling** — бот сам опрашивает Telegram. Не нужны домен, nginx и сертификат. Подходит, чтобы быстро запустить.
- **webhook** — Telegram присылает обновления на ваш домен через nginx. Рекомендуется для постоянной работы.

Шаги 1–4 общие, шаг 5 только для webhook.

## 1. Подготовка сервера

```bash
sudo apt update && sudo apt install -y git curl
# Node.js 22 LTS из репозитория NodeSource
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # нужен 20.12 или новее

# Отдельный пользователь без shell для бота
sudo useradd --system --create-home --home-dir /opt/suhoy-ostatok --shell /usr/sbin/nologin carwash
```

## 2. Код и зависимости

```bash
sudo -u carwash git clone https://github.com/c4t4c17zm/suhoy-ostatok-carwash.git /opt/suhoy-ostatok
# если домашняя папка уже создана и не пуста, клонируйте во временную папку и перенесите содержимое
cd /opt/suhoy-ostatok/bot
sudo -u carwash npm ci --omit=dev
```

## 3. Настройки (.env)

```bash
sudo -u carwash cp .env.example .env
sudo -u carwash chmod 600 .env
sudo -u carwash nano .env
```

Заполните минимум:

- `BOT_TOKEN` — токен от @BotFather;
- `ADMIN_CHAT_ID` — id чата администратора. Как узнать: запустите бота (шаг 4), напишите ему `/id` в личке или добавьте бота в группу администраторов и отправьте `/id` там. Для группы id начинается с `-100`;
- `TZ`, `WORK_START`, `WORK_END` — часовой пояс и часы работы мойки (те же, что в `site/config.js`).

Проверка настроек без запуска:

```bash
sudo -u carwash npm run check
```

`.env` не попадает в git (см. `.gitignore`). Не коммитьте токен и не присылайте его в чаты. Если токен утёк — перевыпустите его в @BotFather командой `/revoke`.

## 4. Запуск как сервиса

Выберите **один** вариант.

### Вариант А: systemd

```bash
sudo cp /opt/suhoy-ostatok/deploy/systemd/carwash-bot.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now carwash-bot
sudo systemctl status carwash-bot
journalctl -u carwash-bot -f      # логи
```

Если положили проект в другую папку, поправьте `WorkingDirectory` и `ReadWritePaths` в юните.

### Вариант Б: pm2

```bash
sudo npm i -g pm2
sudo -u carwash -H bash -c 'cd /opt/suhoy-ostatok && pm2 start deploy/pm2/ecosystem.config.cjs && pm2 save'
# автозапуск после перезагрузки: pm2 напечатает команду — выполните её
sudo env PATH=$PATH pm2 startup systemd -u carwash --hp /opt/suhoy-ostatok
sudo -u carwash -H pm2 logs carwash-bot
```

На этом шаге бот уже работает в режиме long polling. Напишите ему `/start`.

## 5. Webhook через nginx (по желанию)

1. Направьте DNS-запись `A` поддомена (например, `bot.example.com`) на IP сервера.
2. Установите nginx и certbot, выпустите сертификат:

   ```bash
   sudo apt install -y nginx certbot python3-certbot-nginx
   sudo certbot certonly --nginx -d bot.example.com
   ```

3. Подключите конфиг, заменив `bot.example.com` на свой домен:

   ```bash
   sudo cp /opt/suhoy-ostatok/deploy/nginx/carwash-bot.conf /etc/nginx/sites-available/carwash-bot
   sudo sed -i 's/bot.example.com/ВАШ_ДОМЕН/g' /etc/nginx/sites-available/carwash-bot
   sudo ln -s /etc/nginx/sites-available/carwash-bot /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. Включите webhook в `.env`:

   ```ini
   WEBHOOK_URL=https://ВАШ_ДОМЕН/telegram/webhook
   WEBHOOK_SECRET=   # сгенерируйте: openssl rand -hex 32
   PORT=3000
   HOST=127.0.0.1
   ```

5. Перезапустите бота (`sudo systemctl restart carwash-bot` или `pm2 restart carwash-bot`). При старте бот сам зарегистрирует webhook в Telegram.

Проверка:

```bash
curl -s http://127.0.0.1:3000/healthz        # ok
curl -s "https://api.telegram.org/bot<ТОКЕН>/getWebhookInfo"   # url, pending_update_count, last_error_message
```

Бот проверяет заголовок `X-Telegram-Bot-Api-Secret-Token`, а nginx принимает запросы только из сетей Telegram. Порт 3000 наружу не открывайте: сервис слушает только `127.0.0.1`.

Вернуться на long polling: очистите `WEBHOOK_URL` и перезапустите бота — он сам удалит webhook.

## Обновление

```bash
cd /opt/suhoy-ostatok
sudo -u carwash git pull
cd bot && sudo -u carwash npm ci --omit=dev
sudo systemctl restart carwash-bot   # или pm2 restart carwash-bot
```

## Резервная копия записей

Все записи лежат в `bot/data/bookings.json`. Достаточно копировать этот файл, например раз в сутки через cron:

```bash
sudo crontab -e
# 0 3 * * * cp /opt/suhoy-ostatok/bot/data/bookings.json /var/backups/bookings-$(date +\%F).json
```

## Частые проблемы

| Симптом | Что проверить |
| --- | --- |
| `Ошибки в настройках` при старте | Сообщение называет переменную. Исправьте `.env`, запустите `npm run check` |
| Бот молчит в режиме webhook | `getWebhookInfo` → `last_error_message`; `nginx -t`; совпадает ли путь в `WEBHOOK_URL` и `location` |
| `409 Conflict: terminated by other getUpdates` | Запущено два экземпляра бота с одним токеном. Оставьте один (systemd или pm2) |
| Админу не приходят уведомления | Верный ли `ADMIN_CHAT_ID`. Для лички: администратор должен сначала сам написать боту `/start`. Для группы: бот должен быть её участником |
| Время слотов сдвинуто | `TZ` в `.env` — часовой пояс мойки, например `Europe/Moscow` |
