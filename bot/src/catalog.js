// Каталог услуг. id совпадают с атрибутами data-service на сайте:
// кнопка «Записаться» у услуги открывает бота с параметром start=svc_<id>.
// Цены и длительность (в минутах) — вымышленные, правьте под себя.

export const SERVICES = [
  { id: "express", title: "Экспресс снаружи", price: 700, duration: 30 },
  { id: "complex", title: "Комплекс", price: 1600, duration: 60 },
  { id: "engine", title: "Мойка двигателя", price: 1200, duration: 45 },
  { id: "wax", title: "Защитный воск", price: 900, duration: 30 },
  { id: "polish", title: "Полировка кузова", price: 6500, duration: 180, from: true },
  { id: "interior", title: "Химчистка салона", price: 7900, duration: 240, from: true },
];

export const BUSINESS = {
  name: "Сухой остаток",
  address: "Заречинск, Проточная улица, 12 (адрес вымышлен)",
  phone: "+7 900 000-00-00",
};

export function findService(id) {
  return SERVICES.find((s) => s.id === id) || null;
}

const rub = new Intl.NumberFormat("ru-RU");

export function priceLabel(s) {
  return `${s.from ? "от " : ""}${rub.format(s.price)} ₽`;
}

export function durationLabel(min) {
  if (min < 60) return `${min} мин`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}
