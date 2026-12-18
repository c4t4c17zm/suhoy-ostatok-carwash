/*
 * Сухой остаток — скрипт сайта. Без зависимостей.
 * 1. Подставляет имя бота и телефон из config.js во все ссылки.
 * 2. Подключает Яндекс Метрику, если в конфиге указан номер счётчика.
 * 3. Отправляет цели: booking_click (кнопки записи) и phone_click (звонок).
 * 4. Меню, нижняя панель на телефоне, галерея, статус «открыто».
 */
(function () {
  "use strict";

  var DEFAULTS = {
    botUsername: "your_bot_username",
    phone: "+79000000000",
    phoneDisplay: "+7 900 000-00-00",
    hours: { open: "08:00", close: "22:00" },
    metrika: { id: null, webvisor: true, debug: false },
  };
  var cfg = Object.assign({}, DEFAULTS, window.SITE_CONFIG || {});
  cfg.metrika = Object.assign({}, DEFAULTS.metrika, cfg.metrika || {});
  cfg.hours = Object.assign({}, DEFAULTS.hours, cfg.hours || {});

  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  /* ---------- Ссылки на бота и телефон ---------- */

  var bot = String(cfg.botUsername || "").replace(/^@/, "").trim();
  var bookingUrl = String(cfg.bookingUrl || "").trim();
  if (!bookingUrl && (!bot || bot === DEFAULTS.botUsername)) {
    console.warn("[config] botUsername не задан: укажите имя бота в config.js");
  }

  // Параметр start передаётся боту: svc_<id> сразу открывает выбор дня для услуги
  function botLink(service) {
    if (bookingUrl) return bookingUrl;
    var url = "https://t.me/" + encodeURIComponent(bot);
    return service ? url + "?start=svc_" + encodeURIComponent(service) : url + "?start=site";
  }

  $$("[data-book]").forEach(function (a) {
    a.href = botLink(a.getAttribute("data-service"));
  });
  $$("[data-bot-text]").forEach(function (el) {
    el.textContent = bookingUrl ? "Скриншоты бота" : "@" + bot;
  });

  var tel = "tel:" + String(cfg.phone).replace(/[^\d+]/g, "");
  $$("[data-call]").forEach(function (a) {
    a.href = tel;
  });
  $$("[data-phone-text]").forEach(function (el) {
    el.textContent = cfg.phoneDisplay;
  });

  /* ---------- Яндекс Метрика ---------- */

  var counterId = Number(cfg.metrika.id) || null;

  function loadMetrika(id) {
    // Официальный код счётчика (tag.js), вызывается только при заданном id
    (function (m, e, t, r, i, k, a) {
      m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
      m[i].l = 1 * new Date();
      for (var j = 0; j < document.scripts.length; j++) {
        if (document.scripts[j].src === r) return;
      }
      k = e.createElement(t); a = e.getElementsByTagName(t)[0];
      k.async = 1; k.src = r; a.parentNode.insertBefore(k, a);
    })(window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");

    window.ym(id, "init", {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: Boolean(cfg.metrika.webvisor),
    });
  }

  if (counterId) loadMetrika(counterId);

  function reachGoal(goal, params) {
    if (cfg.metrika.debug) console.info("[metrika] цель", goal, params || {});
    if (counterId && typeof window.ym === "function") {
      window.ym(counterId, "reachGoal", goal, params || {});
    }
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest ? e.target.closest("[data-book], [data-call]") : null;
    if (!link) return;
    var place = link.getAttribute("data-place") || "unknown";
    if (link.hasAttribute("data-book")) {
      var params = { place: place };
      var service = link.getAttribute("data-service");
      if (service) params.service = service;
      reachGoal("booking_click", params);
    } else {
      reachGoal("phone_click", { place: place });
    }
  });

  /* ---------- Шапка и меню ---------- */

  var header = document.querySelector("[data-header]");
  var nav = document.querySelector("[data-nav]");
  var toggle = document.querySelector("[data-menu-toggle]");

  function setMenu(open) {
    if (!nav || !toggle) return;
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector("use").setAttribute("href", open ? "#i-x" : "#i-menu");
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      setMenu(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open")) {
        setMenu(false);
        toggle.focus();
      }
    });
    window.matchMedia("(min-width: 900px)").addEventListener("change", function (mq) {
      if (mq.matches) setMenu(false);
    });
  }

  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 4);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Нижняя панель на телефоне ---------- */

  var bar = document.querySelector("[data-mobile-cta]");
  var heroActions = document.querySelector(".hero-actions");
  var contacts = document.getElementById("contacts");

  if (bar && heroActions && "IntersectionObserver" in window) {
    var heroVisible = true;
    var contactsVisible = false;
    var update = function () {
      var show = !heroVisible && !contactsVisible;
      bar.classList.toggle("is-visible", show);
      bar.setAttribute("aria-hidden", String(!show));
      $$("a", bar).forEach(function (a) { a.tabIndex = show ? 0 : -1; });
    };
    document.body.classList.add("has-mobile-cta");
    new IntersectionObserver(function (entries) {
      heroVisible = entries[0].isIntersecting;
      update();
    }).observe(heroActions);
    if (contacts) {
      new IntersectionObserver(function (entries) {
        contactsVisible = entries[0].isIntersecting;
        update();
      }, { threshold: 0.25 }).observe(contacts);
    }
  }

  /* ---------- Галерея ---------- */

  var box = document.querySelector("[data-lightbox]");
  if (box && typeof box.showModal === "function") {
    var img = box.querySelector("[data-lightbox-img]");
    var caption = box.querySelector("[data-lightbox-caption]");
    var opener = null;

    $$("[data-gallery] .g-open").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var thumb = btn.querySelector("img");
        var fig = btn.closest("figure");
        opener = btn;
        img.src = btn.getAttribute("data-full");
        img.alt = thumb ? thumb.alt : "";
        caption.textContent = fig && fig.querySelector("figcaption") ? fig.querySelector("figcaption").textContent : "";
        box.showModal();
      });
    });
    box.querySelector("[data-lightbox-close]").addEventListener("click", function () { box.close(); });
    box.addEventListener("click", function (e) { if (e.target === box) box.close(); });
    box.addEventListener("close", function () { if (opener) opener.focus(); });
  } else {
    // Без <dialog>: просто открываем картинку
    $$("[data-gallery] .g-open").forEach(function (btn) {
      btn.addEventListener("click", function () { window.open(btn.getAttribute("data-full"), "_blank"); });
    });
  }

  /* ---------- Часы работы ---------- */

  function toMinutes(hhmm) {
    var p = String(hhmm).split(":");
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }

  $$("[data-hours]").forEach(function (el) {
    el.textContent = cfg.hours.open + "–" + cfg.hours.close;
  });

  var status = document.querySelector("[data-open-status]");
  if (status) {
    // Время считается по часам посетителя: для демо этого достаточно
    var now = new Date();
    var m = now.getHours() * 60 + now.getMinutes();
    var open = toMinutes(cfg.hours.open);
    var close = toMinutes(cfg.hours.close);
    var isOpen = m >= open && m < close;
    status.textContent = isOpen ? "Сейчас открыто, до " + cfg.hours.close : "Сейчас закрыто, откроемся в " + cfg.hours.open;
    status.classList.toggle("is-open", isOpen);
    status.hidden = false;
  }

  var year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());
})();
