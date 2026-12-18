// Хранилище записей в JSON-файле. Для небольшой мойки этого хватает:
// запись атомарная (через временный файл), операции выполняются по очереди.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export class Store {
  constructor(file) {
    this.file = file;
    this.data = { bookings: [] };
    this.queue = Promise.resolve();
  }

  async load() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw);
      this.data = { bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [] };
    } catch (e) {
      if (e.code !== "ENOENT") throw new Error(`Не удалось прочитать ${this.file}: ${e.message}`);
      await this.#save();
    }
    return this;
  }

  async #save() {
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.data, null, 2));
    await fs.rename(tmp, this.file);
  }

  /** Выполняет изменение данных строго по очереди и сохраняет результат. */
  transaction(fn) {
    const run = this.queue.then(async () => {
      const result = await fn(this.data);
      await this.#save();
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  all() {
    return this.data.bookings;
  }

  get(id) {
    return this.data.bookings.find((b) => b.id === id) || null;
  }

  static newId() {
    return crypto.randomBytes(4).toString("hex");
  }

  async flush() {
    await this.queue;
  }
}
