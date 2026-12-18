// pm2: альтернатива systemd. Используйте что-то одно.
// Запуск:      pm2 start deploy/pm2/ecosystem.config.cjs
// Автозапуск:  pm2 save && pm2 startup   (выполните команду, которую напечатает pm2)
// Логи:        pm2 logs carwash-bot
const path = require("node:path");

module.exports = {
  apps: [
    {
      name: "carwash-bot",
      cwd: path.resolve(__dirname, "../../bot"),
      script: "src/index.js",
      // Токен берётся из bot/.env — сюда его не пишем
      env: { NODE_ENV: "production" },
      instances: 1, // не больше одного: long polling и JSON-хранилище рассчитаны на один процесс
      exec_mode: "fork",
      autorestart: true,
      restart_delay: 5000,
      max_memory_restart: "200M",
      kill_timeout: 5000,
      time: true,
    },
  ],
};
