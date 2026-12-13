/**
 * ============================================================================
 * BLOOM ROOM (АЛМАТЫ) — ОСНОВНОЙ МОДУЛЬ ПРИЛОЖЕНИЯ + 3D + CRM
 * ============================================================================
 */

import { CONFIG } from './config.js';
import { getTranslation } from './i18n.js';
import {
  dbState,
  getSyncMode,
  initDataLayer,
  createBookingRecord,
  updateBookingStatus,
  toggleBlockedSlotRecord,
  saveFloristRecord,
  deleteFloristCascade,
  saveServiceAssignments,
  saveSingleFloristService,
  saveAdminCredentials,
  saveSystemSettings,
} from './firebase-service.js';
import {
  initFlowerScene,
  setFlowerSize,
  setFlowerPalette,
  setFlowerTheme,
} from './scene-3d.js';

const SESSION_KEY = 'bloom_room_session_v1';
const THEME_KEY = 'bloom_room_theme_v3';
const LANG_KEY = 'bloom_room_lang_v1';

// ============================================================================
// ЧАСОВОЙ ПОЯС ASIA/ALMATY (UTC+5) И СКОЛЬЗЯЩЕЕ ОКНО
// ============================================================================
function getAlmatyNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    dateStr: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
  };
}

function addDaysUtc(baseIso, days) {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getBookingDateBounds() {
  const almaty = getAlmatyNow();
  const daysAhead = Number(dbState.settings?.bookingDaysAhead) || CONFIG.BOOKING_DAYS_AHEAD;
  return {
    minDate: almaty.dateStr,
    maxDate: addDaysUtc(almaty.dateStr, Math.max(0, daysAhead - 1)),
    daysAhead,
  };
}

function getAllSlots() {
  const slots = [];
  for (let h = CONFIG.BOOKING_HOURS.START; h <= CONFIG.BOOKING_HOURS.END; h++) {
    slots.push(`${String(h).padStart(2, '0')}:00`);
  }
  return slots;
}

// ============================================================================
// СОСТОЯНИЕ ПРИЛОЖЕНИЯ
// ============================================================================
const initialNow = getAlmatyNow();

const state = {
  lang: localStorage.getItem(LANG_KEY) === 'kz' ? 'kz' : 'ru',
  theme: localStorage.getItem(THEME_KEY) === 'tropic' ? 'tropic' : 'bloom',
  lastAlmatyDate: initialNow.dateStr,
  filters: {
    occasion: 'all',
    palette: 'all',
    budget: 'all',
  },
  builder: {
    size: 'M',
    palette: 'powdery',
    pkg: 'matte',
    cardText: '',
  },
  customBouquet: null,
  selectedFloristId: CONFIG.FLORISTS[0]?.id || '',
  selectedServiceId: CONFIG.SERVICES[0]?.id || '',
  orderType: 'delivery',
  selectedDate: initialNow.dateStr,
  selectedTime: '',
  calYear: initialNow.year,
  calMonth: initialNow.month,
  lastBooking: null,
  crmRoleTab: 'admin',
  crmAdminSection: 'orders',
  session: loadSession(),
};

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(sess) {
  state.session = sess;
  if (sess) sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
  else sessionStorage.removeItem(SESSION_KEY);
}

// ============================================================================
// ХЕЛПЕРЫ ФОРМАТИРОВАНИЯ, ЛОКАЛИЗАЦИИ И SVG-FALLBACK
// ============================================================================
function t(key) {
  return getTranslation(state.lang, key);
}

function formatPrice(num) {
  return `${Number(num || 0).toLocaleString('ru-RU')} ₸`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createFloralFallbackSvg(title = 'Bloom Room') {
  const safe = String(title).slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FFE5D8"/>
        <stop offset="55%" stop-color="#FFF9F5"/>
        <stop offset="100%" stop-color="#D7F7EA"/>
      </linearGradient>
    </defs>
    <rect width="640" height="480" fill="url(#bg)"/>
    <circle cx="320" cy="210" r="88" fill="#FF3D68" opacity="0.16"/>
    <path d="M320 340V195M320 225c-44-6-72-38-68-74 36-8 66 20 68 74ZM320 225c44-6 72-38 68-74-36-8-66 20-68 74ZM320 205c-24-40-16-86 0-98 16 12 24 58 0 98Z" fill="none" stroke="#0E9F6E" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="320" y="395" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#112A22">${safe}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function attachImgFallback(imgEl, label) {
  if (!imgEl) return;
  imgEl.onerror = () => {
    imgEl.onerror = null;
    imgEl.src = createFloralFallbackSvg(label);
  };
}

function formatPhoneMask(rawValue) {
  const digits = String(rawValue || '').replace(/\D/g, '');
  let clean = digits;
  if (clean.startsWith('8')) clean = '7' + clean.slice(1);
  if (!clean.startsWith('7')) clean = '7' + clean;
  clean = clean.slice(0, 11);

  let out = '+7';
  if (clean.length > 1) out += ` (${clean.slice(1, 4)}`;
  if (clean.length >= 4) out += ')';
  if (clean.length > 4) out += ` ${clean.slice(4, 7)}`;
  if (clean.length > 7) out += `-${clean.slice(7, 9)}`;
  if (clean.length > 9) out += `-${clean.slice(9, 11)}`;
  return out;
}

// ============================================================================
// БИЗНЕС-ЛОГИКА СЛОТОВ, ФЛОРИСТОВ И УСЛУГ
// ============================================================================
function getActiveFlorists() {
  return dbState.florists.filter((f) => f.isActive !== false);
}

function getFloristServices(floristId, includeInactive = false) {
  return dbState.floristServices.filter(
    (s) => s.floristId === floristId && (includeInactive || s.isActive !== false)
  );
}

function getCatalogItems() {
  const map = new Map();
  const activeIds = new Set(getActiveFlorists().map((f) => f.id));

  for (const srv of dbState.floristServices) {
    if (srv.isActive === false || !activeIds.has(srv.floristId)) continue;
    const prev = map.get(srv.serviceId);
    const selectedMatch = srv.floristId === state.selectedFloristId ? srv.price : null;

    if (!prev) {
      map.set(srv.serviceId, {
        ...srv,
        minPrice: srv.price,
        displayPrice: selectedMatch ?? srv.price,
      });
    } else {
      prev.minPrice = Math.min(prev.minPrice, srv.price);
      if (selectedMatch !== null) prev.displayPrice = selectedMatch;
      else if (srv.floristId !== state.selectedFloristId && prev.displayPrice === undefined) {
        prev.displayPrice = prev.minPrice;
      }
    }
  }
  return Array.from(map.values());
}

function isSlotPastInAlmaty(dateStr, timeStr) {
  const almaty = getAlmatyNow();
  if (dateStr < almaty.dateStr) return true;
  if (dateStr > almaty.dateStr) return false;
  const [hh] = timeStr.split(':').map(Number);
  return hh <= almaty.hour;
}

function isSlotUnavailable(floristId, dateStr, timeStr) {
  if (isSlotPastInAlmaty(dateStr, timeStr)) return true;
  const slotKey = `${floristId}_${dateStr}_${timeStr}`;
  const booked = dbState.bookings.some((b) => b.id === slotKey && b.status !== 'cancelled');
  const blocked = dbState.blockedSlots.some((s) => s.id === slotKey);
  return booked || blocked;
}

function dayHasFreeSlots(floristId, dateStr) {
  return getAllSlots().some((timeStr) => !isSlotUnavailable(floristId, dateStr, timeStr));
}

function ensureValidSelections() {
  const florists = getActiveFlorists();
  if (!florists.some((f) => f.id === state.selectedFloristId)) {
    state.selectedFloristId = florists[0]?.id || '';
  }

  const services = getFloristServices(state.selectedFloristId);
  if (state.selectedServiceId !== '__custom__' && !services.some((s) => s.serviceId === state.selectedServiceId)) {
    state.selectedServiceId = services[0]?.serviceId || '__custom__';
  }

  const { minDate, maxDate } = getBookingDateBounds();
  if (state.selectedDate < minDate || state.selectedDate > maxDate) {
    state.selectedDate = minDate;
  }

  if (state.selectedTime && isSlotUnavailable(state.selectedFloristId, state.selectedDate, state.selectedTime)) {
    state.selectedTime = '';
  }
}

// ============================================================================
// TELEGRAM BOT API (ТОЛЬКО sendMessage) & .ICS КАЛЕНДАРЬ
// ============================================================================
async function postTelegramMessage(chatIds, text) {
  const token = String(CONFIG.TELEGRAM.BOT_TOKEN || '').trim();
  if (!token) return;
  const uniqueIds = [...new Set(chatIds.map((id) => String(id || '').trim()).filter(Boolean))];
  if (!uniqueIds.length) return;

  await Promise.allSettled(
    uniqueIds.map((chatId) =>
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      })
    )
  );
}

function resolveFloristChatRecipients(floristId) {
  const florist = dbState.florists.find((f) => f.id === floristId);
  const primary = florist?.tgChatId?.trim() || CONFIG.TELEGRAM.DEFAULT_TG_CHAT_ID;
  const adminCopy = CONFIG.TELEGRAM.ADMIN_TG_CHAT_ID;
  return [primary, adminCopy];
}

async function sendTelegramBookingNotification(booking) {
  const florist = dbState.florists.find((f) => f.id === booking.floristId);
  const text = [
    `Новый заказ BLOOM ROOM`,
    `Позиция: ${booking.serviceNameRu} (${formatPrice(booking.price)})`,
    `Флорист: ${florist?.nameRu || booking.floristId}`,
    `Дата и время: ${booking.date} в ${booking.time} (Алматы)`,
    `Формат: ${booking.orderType}`,
    `Клиент: ${booking.clientName}, ${booking.clientPhone}`,
    booking.clientTelegram ? `Telegram: ${booking.clientTelegram}` : '',
    booking.comment ? `Комментарий: ${booking.comment}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  await postTelegramMessage(resolveFloristChatRecipients(booking.floristId), text);
}

async function sendTelegramCancellationNotification(booking) {
  const florist = dbState.florists.find((f) => f.id === booking.floristId);
  const text = [
    `Отмена заказа BLOOM ROOM`,
    `Позиция: ${booking.serviceNameRu}`,
    `Флорист: ${florist?.nameRu || booking.floristId}`,
    `Слот: ${booking.date} ${booking.time}`,
    `Клиент: ${booking.clientName} (${booking.clientPhone})`,
  ].join('\n');

  await postTelegramMessage(resolveFloristChatRecipients(booking.floristId), text);
}

function downloadICS(booking) {
  const [y, m, d] = booking.date.split('-').map(Number);
  const [hh, mm] = booking.time.split(':').map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d, hh - 5, mm));
  const endUtc = new Date(startUtc.getTime() + 60 * 60 * 1000);

  const fmt = (dt) => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bloom Room Almaty//Booking//RU',
    'BEGIN:VEVENT',
    `UID:${booking.id}@bloomroom.kz`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(startUtc)}`,
    `DTEND:${fmt(endUtc)}`,
    `SUMMARY:Bloom Room — ${booking.serviceNameRu}`,
    `DESCRIPTION:Флорист: ${booking.floristId}. Сумма: ${booking.price} KZT`,
    `LOCATION:${CONFIG.ADDRESS_RU}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bloom-room-${booking.date}-${booking.time.replace(':', '')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// РЕЖИМЫ ОФОРМЛЕНИЯ, ЯЗЫК, ИНДИКАТОРЫ И INTERSECTION OBSERVER
// ============================================================================
function applyTheme(theme) {
  state.theme = theme === 'tropic' ? 'tropic' : 'bloom';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem(THEME_KEY, state.theme);
  setFlowerTheme(state.theme);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', state.theme === 'tropic' ? '#0D3B32' : '#FFF9F5');
  }
  const label = document.getElementById('themeToggleLabel');
  if (label) {
    label.textContent = state.theme === 'tropic' ? t('themeToBloom') : t('themeToTropic');
  }
}

function applyTranslations() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === state.lang);
  });

  const addrEl = document.getElementById('contactAddress');
  if (addrEl) addrEl.textContent = state.lang === 'kz' ? CONFIG.ADDRESS_KZ : CONFIG.ADDRESS_RU;

  const cardInput = document.getElementById('builderCardInput');
  if (cardInput) cardInput.placeholder = t('builderCardPlaceholder');

  const nameInput = document.getElementById('clientName');
  if (nameInput) nameInput.placeholder = t('clientNamePlaceholder');

  const tgInput = document.getElementById('clientTelegram');
  if (tgInput) tgInput.placeholder = t('clientTgPlaceholder');

  const commInput = document.getElementById('clientComment');
  if (commInput) commInput.placeholder = t('clientCommentPlaceholder');

  const themeLabel = document.getElementById('themeToggleLabel');
  if (themeLabel) {
    themeLabel.textContent = state.theme === 'tropic' ? t('themeToBloom') : t('themeToTropic');
  }

  const syncLabel = document.getElementById('syncModeLabel');
  if (syncLabel) {
    syncLabel.textContent = getSyncMode() === 'firebase' ? t('syncModeFirebase') : t('syncModeLocal');
  }
}

function updateTabIndicators() {
  document.querySelectorAll('.tab-track').forEach((track) => {
    const indicator = track.querySelector('.tab-indicator');
    const active = track.querySelector('.active');
    if (!indicator || !active || !active.offsetWidth) {
      if (indicator) indicator.style.opacity = '0';
      return;
    }
    indicator.style.opacity = '1';
    indicator.style.width = `${active.offsetWidth}px`;
    indicator.style.transform = `translateX(${active.offsetLeft}px)`;
  });
}

let revealObserver = null;
function refreshScrollReveals() {
  const els = document.querySelectorAll('.reveal');
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
  }
  els.forEach((el, idx) => {
    if (!el.classList.contains('is-visible')) {
      el.style.setProperty('--reveal-delay', `${(idx % 6) * 45}ms`);
      revealObserver.observe(el);
    }
  });
}

// ============================================================================
// РЕНДЕР HERO (СТАТУС, 3D S/M/L, 3 ХИТА И МИНИ-КАЛЕНДАРЬ)
// ============================================================================
function renderHeroStageAndStatus() {
  const almaty = getAlmatyNow();
  const isOpen = almaty.hour >= CONFIG.BOOKING_HOURS.START && almaty.hour <= CONFIG.BOOKING_HOURS.END;
  const statusEl = document.getElementById('heroStatusText');
  if (statusEl) {
    statusEl.textContent = isOpen ? t('heroStatusOpen') : t('heroStatusClosed');
  }

  document.querySelectorAll('[data-hero-size]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.heroSize === state.builder.size);
  });

  const sum = computeBuilderSummary();
  const sumEl = document.getElementById('heroLiveSummary');
  if (sumEl) {
    sumEl.textContent = `${sum.sizeLabel} · ${sum.palLabel} · ${formatPrice(sum.total)}`;
  }
}

function renderHeroHitsAndMiniCal() {
  const florist = dbState.florists.find((f) => f.id === state.selectedFloristId);
  const tagEl = document.getElementById('heroFloristTag');
  if (tagEl && florist) {
    tagEl.textContent = state.lang === 'kz' ? florist.nameKz || florist.nameRu : florist.nameRu;
  }

  const hitsEl = document.getElementById('heroHitsGrid');
  if (hitsEl) {
    const hits = getCatalogItems().slice(0, 3);
    hitsEl.innerHTML = hits
      .map((item) => {
        const name = state.lang === 'kz' ? item.nameKz || item.nameRu : item.nameRu;
        const photo = item.photo || createFloralFallbackSvg(name);
        return `
          <button type="button" class="hit-mini-card" data-choose-service="${escapeHtml(item.serviceId)}">
            <img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" loading="lazy" data-fallback="${escapeHtml(name)}" />
            <div>
              <strong>${escapeHtml(name)}</strong>
              <span>${formatPrice(item.displayPrice)}</span>
            </div>
          </button>
        `;
      })
      .join('');
    hitsEl.querySelectorAll('img[data-fallback]').forEach((img) => attachImgFallback(img, img.dataset.fallback));
  }

  const miniCalEl = document.getElementById('heroMiniCal');
  if (miniCalEl) {
    const todayIso = getAlmatyNow().dateStr;
    const weekdays = t('weekdaysShort');
    const days = [];
    for (let offset = 0; offset < 4; offset++) {
      const iso = addDaysUtc(todayIso, offset);
      const [y, m, d] = iso.split('-').map(Number);
      const wdIdx = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
      const hasFree = dayHasFreeSlots(state.selectedFloristId, iso);
      const active = iso === state.selectedDate;
      days.push(`
        <button type="button" class="mini-day-btn ${active ? 'active' : ''}" data-mini-cal-date="${iso}">
          <small>${escapeHtml(weekdays[wdIdx])}</small>
          <strong>${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}</strong>
          <span class="cal-dot ${hasFree ? '' : 'dot-busy'}"></span>
        </button>
      `);
    }
    miniCalEl.innerHTML = days.join('');
  }
}

// ============================================================================
// КАТАЛОГ И ФИЛЬТРЫ
// ============================================================================
function renderCatalogFilters() {
  const occEl = document.getElementById('filterOccasion');
  const palEl = document.getElementById('filterPalette');
  const budEl = document.getElementById('filterBudget');
  if (!occEl || !palEl || !budEl) return;

  const occasions = [
    ['all', t('occAll')],
    ['birthday', t('occBirthday')],
    ['date', t('occDate')],
    ['no-occasion', t('occNoOccasion')],
    ['box', t('occBox')],
  ];
  const palettes = [
    ['all', t('palAll')],
    ['powdery', t('palPowdery')],
    ['terracotta', t('palTerracotta')],
    ['white', t('palWhite')],
  ];
  const budgets = [
    ['all', t('budAll')],
    ['under15', t('budUnder15')],
    ['15to30', t('bud15to30')],
    ['over30', t('budOver30')],
  ];

  const makePills = (list, attr, activeVal) =>
    `<span class="tab-indicator" aria-hidden="true"></span>` +
    list
      .map(
        ([val, label]) =>
          `<button type="button" class="filter-pill ${activeVal === val ? 'active' : ''}" ${attr}="${val}">${escapeHtml(label)}</button>`
      )
      .join('');

  occEl.innerHTML = makePills(occasions, 'data-filter-occ', state.filters.occasion);
  palEl.innerHTML = makePills(palettes, 'data-filter-pal', state.filters.palette);
  budEl.innerHTML = makePills(budgets, 'data-filter-bud', state.filters.budget);
}

function renderCatalog() {
  renderCatalogFilters();
  const grid = document.getElementById('catalogGrid');
  if (!grid) return;

  const items = getCatalogItems().filter((item) => {
    if (state.filters.occasion !== 'all' && item.occasion !== state.filters.occasion) return false;
    if (state.filters.palette !== 'all' && item.palette !== state.filters.palette) return false;
    const p = item.displayPrice;
    if (state.filters.budget === 'under15' && p > 15000) return false;
    if (state.filters.budget === '15to30' && (p < 15000 || p > 30000)) return false;
    if (state.filters.budget === 'over30' && p < 30000) return false;
    return true;
  });

  if (!items.length) {
    grid.innerHTML = `<p class="section-subtitle">${escapeHtml(t('catalogEmpty'))}</p>`;
    updateTabIndicators();
    return;
  }

  const occMap = {
    birthday: t('occBirthday'),
    date: t('occDate'),
    'no-occasion': t('occNoOccasion'),
    box: t('occBox'),
  };
  const palMap = {
    powdery: t('palPowdery'),
    terracotta: t('palTerracotta'),
    white: t('palWhite'),
  };

  grid.innerHTML = items
    .map((item) => {
      const name = state.lang === 'kz' ? item.nameKz || item.nameRu : item.nameRu;
      const desc = state.lang === 'kz' ? item.descKz || item.descRu : item.descRu;
      const photo = item.photo || createFloralFallbackSvg(name);
      return `
        <article class="bouquet-card hover-lift reveal">
          <div class="bouquet-media">
            <img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" loading="lazy" data-fallback="${escapeHtml(name)}" />
          </div>
          <div class="bouquet-body">
            <div class="bouquet-meta">
              <span class="meta-tag">${escapeHtml(occMap[item.occasion] || '')}</span>
              <span class="meta-tag">${escapeHtml(palMap[item.palette] || '')}</span>
            </div>
            <h3 class="bouquet-title">${escapeHtml(name)}</h3>
            <p class="bouquet-desc">${escapeHtml(desc)}</p>
            <div class="bouquet-footer">
              <div class="bouquet-price">${formatPrice(item.displayPrice)}</div>
              <button type="button" class="btn btn-primary btn-sm" data-choose-service="${escapeHtml(item.serviceId)}">
                ${escapeHtml(t('chooseBouquet'))}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('img[data-fallback]').forEach((img) => attachImgFallback(img, img.dataset.fallback));
  refreshScrollReveals();
  updateTabIndicators();
}

// ============================================================================
// КОНСТРУКТОР БУКЕТА
// ============================================================================
function computeBuilderSummary() {
  const sizeObj = CONFIG.BUILDER.sizes.find((s) => s.id === state.builder.size) || CONFIG.BUILDER.sizes[1];
  const palObj = CONFIG.BUILDER.palettes.find((p) => p.id === state.builder.palette) || CONFIG.BUILDER.palettes[0];
  const pkgObj = CONFIG.BUILDER.packages.find((p) => p.id === state.builder.pkg) || CONFIG.BUILDER.packages[0];
  const total = sizeObj.price + palObj.delta + pkgObj.delta;

  return {
    sizeObj,
    palObj,
    pkgObj,
    total,
    sizeLabel: state.lang === 'kz' ? sizeObj.labelKz : sizeObj.labelRu,
    palLabel: state.lang === 'kz' ? palObj.labelKz : palObj.labelRu,
    pkgLabel: state.lang === 'kz' ? pkgObj.labelKz : pkgObj.labelRu,
  };
}

function renderBuilder() {
  const sizesEl = document.getElementById('builderSizes');
  const palettesEl = document.getElementById('builderPalettes');
  const packagesEl = document.getElementById('builderPackages');
  const previewEl = document.getElementById('builderCardPreview');
  const summaryEl = document.getElementById('builderSummaryList');
  const totalEl = document.getElementById('builderTotalPrice');
  if (!sizesEl || !palettesEl || !packagesEl) return;

  sizesEl.innerHTML = CONFIG.BUILDER.sizes
    .map((s) => {
      const lbl = state.lang === 'kz' ? s.labelKz : s.labelRu;
      return `<button type="button" class="option-btn ${state.builder.size === s.id ? 'active' : ''}" data-builder-size="${s.id}">
        <span>${escapeHtml(lbl)}</span>
        <strong>${formatPrice(s.price)}</strong>
      </button>`;
    })
    .join('');

  palettesEl.innerHTML = CONFIG.BUILDER.palettes
    .map((p) => {
      const lbl = state.lang === 'kz' ? p.labelKz : p.labelRu;
      return `<button type="button" class="option-btn ${state.builder.palette === p.id ? 'active' : ''}" data-builder-palette="${p.id}">
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class="swatch-dot" style="background:${p.swatch}"></span>
          ${escapeHtml(lbl)}
        </span>
        <strong>${p.delta ? `+${formatPrice(p.delta)}` : '0 ₸'}</strong>
      </button>`;
    })
    .join('');

  packagesEl.innerHTML = CONFIG.BUILDER.packages
    .map((p) => {
      const lbl = state.lang === 'kz' ? p.labelKz : p.labelRu;
      return `<button type="button" class="option-btn ${state.builder.pkg === p.id ? 'active' : ''}" data-builder-pkg="${p.id}">
        <span>${escapeHtml(lbl)}</span>
        <strong>${p.delta ? `+${formatPrice(p.delta)}` : '0 ₸'}</strong>
      </button>`;
    })
    .join('');

  const sum = computeBuilderSummary();
  if (previewEl) previewEl.textContent = state.builder.cardText.trim() || t('builderCardDefaultText');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="builder-summary-row"><span>${escapeHtml(sum.sizeLabel)} (${sum.sizeObj.stems} ${escapeHtml(t('builderStems'))})</span><strong>${formatPrice(sum.sizeObj.price)}</strong></div>
      <div class="builder-summary-row"><span>${escapeHtml(sum.palLabel)}</span><strong>${sum.palObj.delta ? `+${formatPrice(sum.palObj.delta)}` : '0 ₸'}</strong></div>
      <div class="builder-summary-row"><span>${escapeHtml(sum.pkgLabel)}</span><strong>${sum.pkgObj.delta ? `+${formatPrice(sum.pkgObj.delta)}` : '0 ₸'}</strong></div>
    `;
  }
  if (totalEl) totalEl.textContent = formatPrice(sum.total);
}

// ============================================================================
// ФЛОРИСТЫ И ОФОРМЛЕНИЕ ЗАКАЗА + СКОЛЬЗЯЩИЙ КАЛЕНДАРЬ
// ============================================================================
function renderFlorists() {
  const grid = document.getElementById('floristsGrid');
  if (!grid) return;

  const florists = getActiveFlorists();
  grid.innerHTML = florists
    .map((f) => {
      const name = state.lang === 'kz' ? f.nameKz || f.nameRu : f.nameRu;
      const role = state.lang === 'kz' ? f.roleKz || f.roleRu : f.roleRu;
      const spec = state.lang === 'kz' ? f.specKz || f.specRu : f.specRu;
      const isSelected = state.selectedFloristId === f.id;
      return `
        <article class="florist-card hover-lift reveal ${isSelected ? 'selected' : ''}">
          <div class="florist-top">
            <img class="florist-avatar" src="${escapeHtml(f.photo || createFloralFallbackSvg(name))}" alt="${escapeHtml(name)}" data-fallback="${escapeHtml(name)}" />
            <div>
              <h3 class="florist-name">${escapeHtml(name)}</h3>
              <span class="florist-role">${escapeHtml(role)} • ${f.expYears || 3} ${escapeHtml(t('floristExpYears'))}</span>
            </div>
          </div>
          <p class="florist-spec">${escapeHtml(spec)}</p>
          <button type="button" class="btn ${isSelected ? 'btn-primary' : 'btn-ghost'} btn-sm" data-select-florist="${escapeHtml(f.id)}">
            ${escapeHtml(isSelected ? t('floristSelectedBadge') : t('floristSelectBtn'))}
          </button>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('img[data-fallback]').forEach((img) => attachImgFallback(img, img.dataset.fallback));
  refreshScrollReveals();
}

function renderBookingFormControls() {
  ensureValidSelections();

  const floristSelect = document.getElementById('bookingFloristSelect');
  const serviceSelect = document.getElementById('bookingServiceSelect');
  const orderTypeRow = document.getElementById('orderTypeRow');
  if (!floristSelect || !serviceSelect || !orderTypeRow) return;

  const florists = getActiveFlorists();
  floristSelect.innerHTML = florists
    .map((f) => {
      const name = state.lang === 'kz' ? f.nameKz || f.nameRu : f.nameRu;
      return `<option value="${escapeHtml(f.id)}" ${f.id === state.selectedFloristId ? 'selected' : ''}>${escapeHtml(name)}</option>`;
    })
    .join('');

  const services = getFloristServices(state.selectedFloristId);
  const optionsHtml = services
    .map((s) => {
      const name = state.lang === 'kz' ? s.nameKz || s.nameRu : s.nameRu;
      return `<option value="${escapeHtml(s.serviceId)}" ${s.serviceId === state.selectedServiceId ? 'selected' : ''}>${escapeHtml(name)} — ${formatPrice(s.price)}</option>`;
    })
    .join('');

  const customPrice = state.customBouquet ? state.customBouquet.price : computeBuilderSummary().total;
  const customOpt = `<option value="__custom__" ${state.selectedServiceId === '__custom__' ? 'selected' : ''}>${escapeHtml(t('customAssemblyOption'))} — ${formatPrice(customPrice)}</option>`;
  serviceSelect.innerHTML = optionsHtml + customOpt;

  const types = [
    ['delivery', t('orderTypeDelivery')],
    ['pickup', t('orderTypePickup')],
    ['custom', t('orderTypeCustom')],
  ];
  orderTypeRow.innerHTML = types
    .map(
      ([val, label]) =>
        `<button type="button" class="seg-btn ${state.orderType === val ? 'active' : ''}" data-order-type="${val}">${escapeHtml(label)}</button>`
    )
    .join('');
}

function renderCalendarAndSlots() {
  const weekdaysEl = document.getElementById('calWeekdays');
  const daysEl = document.getElementById('calDays');
  const titleEl = document.getElementById('calMonthTitle');
  const slotsEl = document.getElementById('slotsGrid');
  if (!weekdaysEl || !daysEl || !titleEl || !slotsEl) return;

  const months = t('monthsFull');
  const weekdays = t('weekdaysShort');
  const { minDate, maxDate } = getBookingDateBounds();

  titleEl.textContent = `${months[state.calMonth - 1]} ${state.calYear}`;
  weekdaysEl.innerHTML = weekdays.map((w) => `<span>${escapeHtml(w)}</span>`).join('');

  const firstDayUtc = new Date(Date.UTC(state.calYear, state.calMonth - 1, 1));
  const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(state.calYear, state.calMonth, 0)).getUTCDate();

  let html = '';
  for (let i = 0; i < startOffset; i++) html += `<div></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(state.calMonth).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    const iso = `${state.calYear}-${mm}-${dd}`;
    const inRange = iso >= minDate && iso <= maxDate;
    const hasFree = inRange && dayHasFreeSlots(state.selectedFloristId, iso);
    const isSel = iso === state.selectedDate;
    html += `
      <button type="button" class="cal-day ${isSel ? 'selected' : ''} ${inRange && !hasFree ? 'full' : ''}" data-cal-date="${iso}" ${inRange ? '' : 'disabled'}>
        <span>${d}</span>
        ${inRange ? '<span class="cal-dot"></span>' : ''}
      </button>
    `;
  }
  daysEl.innerHTML = html;

  const allSlots = getAllSlots();
  const availableSlots = allSlots.filter((tm) => !isSlotUnavailable(state.selectedFloristId, state.selectedDate, tm));
  if (!availableSlots.length) {
    slotsEl.innerHTML = `<p style="grid-column:1/-1; color:var(--text-muted); margin:6px 0;">${escapeHtml(t('noSlotsDay'))}</p>`;
  } else {
    slotsEl.innerHTML = allSlots
      .map((tm) => {
        const disabled = isSlotUnavailable(state.selectedFloristId, state.selectedDate, tm);
        const active = state.selectedTime === tm && !disabled;
        return `<button type="button" class="slot-btn ${active ? 'active' : ''}" data-slot-time="${tm}" ${disabled ? 'disabled' : ''}>${tm}</button>`;
      })
      .join('');
  }
}

function getSelectedOrderDetails() {
  const florist = dbState.florists.find((f) => f.id === state.selectedFloristId);
  const floristName = florist ? (state.lang === 'kz' ? florist.nameKz || florist.nameRu : florist.nameRu) : '';

  let serviceNameRu = '';
  let serviceNameKz = '';
  let price = 0;

  if (state.selectedServiceId === '__custom__') {
    const built = state.customBouquet || (() => {
      const s = computeBuilderSummary();
      return {
        nameRu: `Сборка ${s.sizeObj.id}: ${s.palObj.labelRu}, ${s.pkgObj.labelRu}`,
        nameKz: `Жинау ${s.sizeObj.id}: ${s.palObj.labelKz}, ${s.pkgObj.labelKz}`,
        price: s.total,
        cardText: state.builder.cardText.trim(),
      };
    })();
    serviceNameRu = built.nameRu;
    serviceNameKz = built.nameKz;
    price = built.price;
  } else {
    const srv = getFloristServices(state.selectedFloristId).find((s) => s.serviceId === state.selectedServiceId);
    serviceNameRu = srv?.nameRu || '';
    serviceNameKz = srv?.nameKz || serviceNameRu;
    price = srv?.price || 0;
  }

  const orderTypeMap = {
    delivery: t('orderTypeDelivery'),
    pickup: t('orderTypePickup'),
    custom: t('orderTypeCustom'),
  };

  return {
    floristName,
    serviceNameRu,
    serviceNameKz,
    serviceDisplay: state.lang === 'kz' ? serviceNameKz : serviceNameRu,
    orderTypeLabel: orderTypeMap[state.orderType] || t('orderTypeDelivery'),
    price,
  };
}

function renderBookingSummary() {
  const el = document.getElementById('bookingSummaryList');
  if (!el) return;
  const details = getSelectedOrderDetails();
  el.innerHTML = `
    <div class="builder-summary-row"><span>${escapeHtml(t('summaryFlorist'))}</span><strong>${escapeHtml(details.floristName)}</strong></div>
    <div class="builder-summary-row"><span>${escapeHtml(t('summaryFormat'))}</span><strong>${escapeHtml(details.orderTypeLabel)}</strong></div>
    <div class="builder-summary-row"><span>${escapeHtml(t('summaryBouquet'))}</span><strong>${escapeHtml(details.serviceDisplay)}</strong></div>
    <div class="builder-summary-row"><span>${escapeHtml(t('summaryDateTime'))}</span><strong>${escapeHtml(state.selectedDate)} ${escapeHtml(state.selectedTime || '—')}</strong></div>
    <div class="builder-total-row" style="margin-top:10px;"><span>${escapeHtml(t('summaryTotal'))}</span><strong class="builder-total-price">${formatPrice(details.price)}</strong></div>
  `;
}

// ============================================================================
// ДВУХРОЛЕВАЯ CRM (АДМИН / ФЛОРИСТ)
// ============================================================================
function formatStatusLabel(status) {
  if (status === 'done') return t('statusDone');
  if (status === 'cancelled') return t('statusCancelled');
  return t('statusPending');
}

function renderCrmModal() {
  const body = document.getElementById('crmBody');
  if (!body) return;

  if (!state.session) {
    body.innerHTML = `
      <div class="crm-tabs">
        <button type="button" class="seg-btn ${state.crmRoleTab === 'admin' ? 'active' : ''}" data-crm-role="admin">${escapeHtml(t('crmTabAdmin'))}</button>
        <button type="button" class="seg-btn ${state.crmRoleTab === 'florist' ? 'active' : ''}" data-crm-role="florist">${escapeHtml(t('crmTabFlorist'))}</button>
      </div>
      <form id="crmLoginForm" class="crm-panel-section">
        <div class="form-grid">
          <div class="field-group">
            <label for="crmLoginInput">${escapeHtml(t('crmLoginLabel'))}</label>
            <input id="crmLoginInput" class="input-control" required autocomplete="username" />
          </div>
          <div class="field-group">
            <label for="crmPassInput">${escapeHtml(t('crmPassLabel'))}</label>
            <input id="crmPassInput" type="password" class="input-control" required autocomplete="current-password" />
          </div>
        </div>
        <p class="error-text" id="crmLoginError" hidden>${escapeHtml(t('crmAuthError'))}</p>
        <button type="submit" class="btn btn-primary" style="margin-top:12px;">${escapeHtml(t('crmLoginBtn'))}</button>
      </form>
    `;
    return;
  }

  if (state.session.role === 'admin') renderAdminCabinet(body);
  else renderFloristCabinet(body);
}

function renderAdminCabinet(body) {
  const sec = state.crmAdminSection;
  const tabs = [
    ['orders', t('crmSecOrders')],
    ['florists', t('crmSecFlorists')],
    ['services', t('crmSecServices')],
    ['finance', t('crmSecFinance')],
    ['settings', t('crmSecSettings')],
  ];

  let contentHtml = '';
  if (sec === 'orders') {
    const sorted = [...dbState.bookings].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    contentHtml = `
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmAllOrders'))} (${sorted.length})</h4>
        <div class="crm-list">
          ${sorted
            .map((b) => {
              const fl = dbState.florists.find((f) => f.id === b.floristId);
              const flName = fl ? (state.lang === 'kz' ? fl.nameKz || fl.nameRu : fl.nameRu) : b.floristId;
              const srvName = state.lang === 'kz' ? b.serviceNameKz || b.serviceNameRu : b.serviceNameRu;
              return `
                <div class="crm-item">
                  <div class="crm-item-head">
                    <strong>${escapeHtml(srvName)} — ${formatPrice(b.price)}</strong>
                    <span class="status-pill ${b.status}">${escapeHtml(formatStatusLabel(b.status))}</span>
                  </div>
                  <div style="font-size:0.86rem; color:var(--text-muted);">
                    ${escapeHtml(b.date)} ${escapeHtml(b.time)} • ${escapeHtml(t('summaryFlorist'))}: ${escapeHtml(flName)} • ${escapeHtml(b.clientName)} (${escapeHtml(b.clientPhone)})
                  </div>
                  <div style="display:flex; flex-wrap:wrap; gap:6px;">
                    <button type="button" class="btn btn-ghost btn-sm" data-set-status="${b.id}" data-status="pending">${escapeHtml(t('statusPending'))}</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-set-status="${b.id}" data-status="done">${escapeHtml(t('statusDone'))}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-set-status="${b.id}" data-status="cancelled">${escapeHtml(t('statusCancelled'))}</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmBlockSlotTitle'))}</h4>
        <form id="adminBlockSlotForm" class="form-grid">
          <div class="field-group">
            <label>${escapeHtml(t('summaryFlorist'))}</label>
            <select id="adminBlockFlorist" class="input-control">
              ${dbState.florists.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(state.lang === 'kz' ? f.nameKz || f.nameRu : f.nameRu)}</option>`).join('')}
            </select>
          </div>
          <div class="field-group">
            <label>YYYY-MM-DD</label>
            <input type="date" id="adminBlockDate" class="input-control" value="${state.selectedDate}" />
          </div>
          <div class="field-group">
            <label>Slot</label>
            <select id="adminBlockTime" class="input-control">
              ${getAllSlots().map((tm) => `<option value="${tm}">${tm}</option>`).join('')}
            </select>
          </div>
          <div class="field-group" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t('crmBlockSlotBtn'))}</button>
          </div>
        </form>
      </div>
    `;
  } else if (sec === 'florists') {
    contentHtml = `
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmAddFloristTitle'))}</h4>
        <form id="adminAddFloristForm" class="form-grid">
          <div class="field-group"><label>RU</label><input id="flNameRu" class="input-control" required /></div>
          <div class="field-group"><label>KZ</label><input id="flNameKz" class="input-control" /></div>
          <div class="field-group"><label>${escapeHtml(t('crmLoginLabel'))}</label><input id="flLogin" class="input-control" required /></div>
          <div class="field-group"><label>${escapeHtml(t('crmPassLabel'))}</label><input id="flPass" class="input-control" value="123" required /></div>
          <div class="field-group"><label>Telegram Chat ID</label><input id="flTgId" class="input-control" placeholder="826677371" /></div>
          <div class="field-group"><label>${escapeHtml(t('crmCommission'))} (%)</label><input id="flComm" type="number" min="1" max="90" class="input-control" value="20" required /></div>
          <div class="field-group"><button type="submit" class="btn btn-primary">${escapeHtml(t('crmSaveFloristBtn'))}</button></div>
        </form>
      </div>
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmFloristsListTitle'))} (${dbState.florists.length})</h4>
        <div class="crm-list">
          ${dbState.florists
            .map(
              (f) => `
              <div class="crm-item">
                <div class="crm-item-head">
                  <strong>${escapeHtml(state.lang === 'kz' ? f.nameKz || f.nameRu : f.nameRu)} (${escapeHtml(f.login)}, ${f.commission}%)</strong>
                  <span style="font-family:var(--font-mono); font-size:0.78rem;">tgChatId: ${escapeHtml(f.tgChatId || 'default')}</span>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                  <button type="button" class="btn btn-ghost btn-sm" data-reset-florist-pass="${escapeHtml(f.id)}">${escapeHtml(t('crmResetPass'))}</button>
                  <button type="button" class="btn btn-danger btn-sm" data-delete-florist="${escapeHtml(f.id)}">${escapeHtml(t('crmCascadeDelete'))}</button>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (sec === 'services') {
    contentHtml = `
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmBulkTitle'))}</h4>
        <form id="adminBulkServiceForm">
          <div class="form-grid" style="margin-bottom:12px;">
            <div class="field-group"><label>ID (slug)</label><input id="bulkSrvId" class="input-control" placeholder="spring-tulips" required /></div>
            <div class="field-group"><label>RU</label><input id="bulkSrvRu" class="input-control" placeholder="Весенние тюльпаны" required /></div>
            <div class="field-group"><label>KZ</label><input id="bulkSrvKz" class="input-control" placeholder="Көктемгі қызғалдақтар" /></div>
            <div class="field-group"><label>${escapeHtml(t('filterOccasionLabel'))}</label>
              <select id="bulkSrvOcc" class="input-control">
                <option value="birthday">${escapeHtml(t('occBirthday'))}</option>
                <option value="date">${escapeHtml(t('occDate'))}</option>
                <option value="no-occasion">${escapeHtml(t('occNoOccasion'))}</option>
                <option value="box">${escapeHtml(t('occBox'))}</option>
              </select>
            </div>
          </div>
          <div class="crm-list" style="margin-bottom:12px;">
            ${dbState.florists
              .map(
                (f) => `
                <div class="assign-row">
                  <label class="assign-check">
                    <input type="checkbox" class="bulk-fl-check" data-florist-id="${escapeHtml(f.id)}" checked />
                    <span>${escapeHtml(state.lang === 'kz' ? f.nameKz || f.nameRu : f.nameRu)}</span>
                  </label>
                  <input type="number" class="input-control bulk-fl-price" data-florist-id="${escapeHtml(f.id)}" value="18000" min="1000" step="500" />
                </div>
              `
              )
              .join('')}
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(t('crmBulkSaveBtn'))}</button>
        </form>
      </div>
    `;
  } else if (sec === 'finance') {
    const doneBookings = dbState.bookings.filter((b) => b.status === 'done');
    const totalRev = doneBookings.reduce((acc, b) => acc + Number(b.price || 0), 0);
    const byFlorist = dbState.florists.map((f) => {
      const fOrders = doneBookings.filter((b) => b.floristId === f.id);
      const rev = fOrders.reduce((acc, b) => acc + Number(b.price || 0), 0);
      const payout = Math.round((rev * (Number(f.commission) || 0)) / 100);
      return { f, count: fOrders.length, rev, payout };
    });

    contentHtml = `
      <div class="crm-panel-section">
        <div class="crm-item-head" style="margin-bottom:12px;">
          <h4 style="margin:0;">${escapeHtml(t('crmCompletedOrders'))}: ${doneBookings.length} • ${escapeHtml(t('crmRevenue'))}: ${formatPrice(totalRev)}</h4>
          <button type="button" class="btn btn-primary btn-sm" id="exportCsvBtn">${escapeHtml(t('crmExportCsv'))}</button>
        </div>
        <div class="crm-list">
          ${byFlorist
            .map(
              (row) => `
              <div class="crm-item">
                <div class="crm-item-head">
                  <strong>${escapeHtml(state.lang === 'kz' ? row.f.nameKz || row.f.nameRu : row.f.nameRu)} (${row.f.commission}%)</strong>
                  <span>${row.count} • ${escapeHtml(t('crmRevenue'))}: ${formatPrice(row.rev)} • ${escapeHtml(t('crmCommission'))}: ${formatPrice(row.payout)}</span>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (sec === 'settings') {
    const curDays = Number(dbState.settings?.bookingDaysAhead) || 60;
    const curAdmin = dbState.admins[0] || CONFIG.DEFAULT_ADMIN;
    contentHtml = `
      <div class="crm-panel-section">
        <h4>${escapeHtml(t('crmSettingsTitle'))}</h4>
        <form id="adminSettingsForm" class="form-grid">
          <div class="field-group">
            <label>${escapeHtml(t('crmDaysAheadLabel'))}</label>
            <select id="adminDaysAhead" class="input-control">
              ${[14, 30, 60, 90].map((d) => `<option value="${d}" ${curDays === d ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </div>
          <div class="field-group">
            <label>${escapeHtml(t('crmAdminLoginLabel'))}</label>
            <input id="adminNewLogin" class="input-control" value="${escapeHtml(curAdmin.login)}" required />
          </div>
          <div class="field-group">
            <label>${escapeHtml(t('crmAdminPassLabel'))}</label>
            <input id="adminNewPass" class="input-control" value="${escapeHtml(curAdmin.password)}" required />
          </div>
          <div class="field-group" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">${escapeHtml(t('crmSaveSettings'))}</button>
          </div>
        </form>
      </div>
    `;
  }

  body.innerHTML = `
    <div class="crm-item-head" style="margin-bottom:14px;">
      <strong>${escapeHtml(t('crmAdminRole'))} (${escapeHtml(state.session.login)})</strong>
      <button type="button" class="btn btn-ghost btn-sm" id="crmLogoutBtn">${escapeHtml(t('crmLogoutBtn'))}</button>
    </div>
    <div class="crm-tabs">
      ${tabs.map(([id, lbl]) => `<button type="button" class="seg-btn ${sec === id ? 'active' : ''}" data-admin-sec="${id}">${escapeHtml(lbl)}</button>`).join('')}
    </div>
    ${contentHtml}
  `;
}

function renderFloristCabinet(body) {
  const me = dbState.florists.find((f) => f.id === state.session.id);
  if (!me) {
    saveSession(null);
    renderCrmModal();
    return;
  }

  const myBookings = dbState.bookings
    .filter((b) => b.floristId === me.id)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const doneRev = myBookings
    .filter((b) => b.status === 'done')
    .reduce((acc, b) => acc + Number(b.price || 0), 0);
  const myEarnings = Math.round((doneRev * (Number(me.commission) || 0)) / 100);
  const myServices = getFloristServices(me.id, true);

  body.innerHTML = `
    <div class="crm-item-head" style="margin-bottom:14px;">
      <div>
        <strong>${escapeHtml(state.lang === 'kz' ? me.nameKz || me.nameRu : me.nameRu)}</strong>
        <div style="font-size:0.84rem; color:var(--text-muted);">${escapeHtml(t('crmMyEarnings'))} (${me.commission}%): <strong>${formatPrice(myEarnings)}</strong></div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" id="crmLogoutBtn">${escapeHtml(t('crmLogoutBtn'))}</button>
    </div>

    <div class="crm-panel-section">
      <h4>${escapeHtml(t('crmMyOrders'))} (${myBookings.length})</h4>
      <div class="crm-list">
        ${myBookings
          .map(
            (b) => `
          <div class="crm-item">
            <div class="crm-item-head">
              <strong>${escapeHtml(state.lang === 'kz' ? b.serviceNameKz || b.serviceNameRu : b.serviceNameRu)} — ${formatPrice(b.price)}</strong>
              <span class="status-pill ${b.status}">${escapeHtml(formatStatusLabel(b.status))}</span>
            </div>
            <div style="font-size:0.85rem; color:var(--text-muted);">
              ${escapeHtml(b.date)} ${escapeHtml(b.time)} • ${escapeHtml(b.clientName)} (${escapeHtml(b.clientPhone)})
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="btn btn-ghost btn-sm" data-set-status="${b.id}" data-status="pending">${escapeHtml(t('statusPending'))}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-set-status="${b.id}" data-status="done">${escapeHtml(t('statusDone'))}</button>
              <button type="button" class="btn btn-danger btn-sm" data-set-status="${b.id}" data-status="cancelled">${escapeHtml(t('statusCancelled'))}</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>

    <div class="crm-panel-section">
      <h4>${escapeHtml(t('crmMyServices'))}</h4>
      <div class="crm-list">
        ${myServices
          .map(
            (s) => `
          <div class="assign-row">
            <span>${escapeHtml(state.lang === 'kz' ? s.nameKz || s.nameRu : s.nameRu)}</span>
            <div style="display:flex; gap:6px;">
              <input type="number" class="input-control" id="flSrvPrice_${escapeHtml(s.id)}" value="${s.price}" min="1000" step="500" style="width:110px;" />
              <button type="button" class="btn btn-primary btn-sm" data-save-fl-srv="${escapeHtml(s.id)}">OK</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>

    <div class="crm-panel-section">
      <h4>${escapeHtml(t('crmPersonalBlockTitle'))}</h4>
      <div class="form-grid">
        <form id="flBlockSlotForm" style="display:flex; flex-direction:column; gap:8px;">
          <input type="date" id="flBlockDate" class="input-control" value="${state.selectedDate}" />
          <select id="flBlockTime" class="input-control">
            ${getAllSlots().map((tm) => `<option value="${tm}">${tm}</option>`).join('')}
          </select>
          <button type="submit" class="btn btn-ghost btn-sm">${escapeHtml(t('crmTogglePersonalSlot'))}</button>
        </form>

        <form id="flChangePassForm" style="display:flex; flex-direction:column; gap:8px;">
          <input type="password" id="flNewPasswordInput" class="input-control" placeholder="${escapeHtml(t('crmNewPassPlaceholder'))}" required />
          <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t('crmChangeMyPass'))}</button>
        </form>
      </div>
    </div>
  `;
}

function exportFinanceCsv() {
  const rows = [['ID', 'Дата', 'Время', 'Флорист', 'Услуга', 'Формат', 'Статус', 'Сумма KZT', 'Комиссия %', 'Выплата KZT']];
  for (const b of dbState.bookings) {
    const fl = dbState.florists.find((f) => f.id === b.floristId);
    const comm = Number(fl?.commission || 0);
    const payout = b.status === 'done' ? Math.round((Number(b.price || 0) * comm) / 100) : 0;
    rows.push([
      b.id,
      b.date,
      b.time,
      fl?.nameRu || b.floristId,
      b.serviceNameRu,
      b.orderType,
      b.status,
      b.price,
      comm,
      payout,
    ]);
  }
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bloom-room-finance-${getAlmatyNow().dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// ГЛОБАЛЬНЫЙ ПЕРЕРЕНДЕР И ОБРАБОТЧИКИ
// ============================================================================
function renderAll() {
  applyTranslations();
  renderHeroStageAndStatus();
  renderHeroHitsAndMiniCal();
  renderCatalog();
  renderBuilder();
  renderFlorists();
  renderBookingFormControls();
  renderCalendarAndSlots();
  renderBookingSummary();

  const modal = document.getElementById('crmModal');
  if (modal && !modal.hidden) renderCrmModal();

  requestAnimationFrame(updateTabIndicators);
}

function bindEvents() {
  window.addEventListener('resize', updateTabIndicators, { passive: true });

  document.querySelectorAll('.main-nav .nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.main-nav .nav-link').forEach((l) => l.classList.remove('active'));
      link.classList.add('active');
      updateTabIndicators();
    });
  });

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang === 'kz' ? 'kz' : 'ru';
      localStorage.setItem(LANG_KEY, state.lang);
      renderAll();
    });
  });

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    applyTheme(state.theme === 'bloom' ? 'tropic' : 'bloom');
  });

  document.addEventListener('click', async (e) => {
    const heroSizeBtn = e.target.closest('[data-hero-size]');
    if (heroSizeBtn) {
      state.builder.size = heroSizeBtn.dataset.heroSize;
      setFlowerSize(state.builder.size);
      renderHeroStageAndStatus();
      renderBuilder();
      return;
    }

    const miniCalBtn = e.target.closest('[data-mini-cal-date]');
    if (miniCalBtn) {
      const iso = miniCalBtn.dataset.miniCalDate;
      const [y, m] = iso.split('-').map(Number);
      state.selectedDate = iso;
      state.calYear = y;
      state.calMonth = m;
      state.selectedTime = '';
      renderHeroHitsAndMiniCal();
      renderCalendarAndSlots();
      renderBookingSummary();
      document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const occBtn = e.target.closest('[data-filter-occ]');
    if (occBtn) {
      state.filters.occasion = occBtn.dataset.filterOcc;
      renderCatalog();
      return;
    }
    const palBtn = e.target.closest('[data-filter-pal]');
    if (palBtn) {
      state.filters.palette = palBtn.dataset.filterPal;
      renderCatalog();
      return;
    }
    const budBtn = e.target.closest('[data-filter-bud]');
    if (budBtn) {
      state.filters.budget = budBtn.dataset.filterBud;
      renderCatalog();
      return;
    }

    const chooseSrv = e.target.closest('[data-choose-service]');
    if (chooseSrv) {
      state.selectedServiceId = chooseSrv.dataset.chooseService;
      renderBookingFormControls();
      renderBookingSummary();
      document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const bSize = e.target.closest('[data-builder-size]');
    if (bSize) {
      state.builder.size = bSize.dataset.builderSize;
      setFlowerSize(state.builder.size);
      renderHeroStageAndStatus();
      renderBuilder();
      return;
    }
    const bPal = e.target.closest('[data-builder-palette]');
    if (bPal) {
      state.builder.palette = bPal.dataset.builderPalette;
      setFlowerPalette(state.builder.palette);
      renderHeroStageAndStatus();
      renderBuilder();
      return;
    }
    const bPkg = e.target.closest('[data-builder-pkg]');
    if (bPkg) {
      state.builder.pkg = bPkg.dataset.builderPkg;
      renderBuilder();
      return;
    }

    const selFl = e.target.closest('[data-select-florist]');
    if (selFl) {
      state.selectedFloristId = selFl.dataset.selectFlorist;
      state.selectedTime = '';
      renderAll();
      document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const otBtn = e.target.closest('[data-order-type]');
    if (otBtn) {
      state.orderType = otBtn.dataset.orderType;
      renderBookingFormControls();
      renderBookingSummary();
      return;
    }

    const calBtn = e.target.closest('[data-cal-date]');
    if (calBtn && !calBtn.disabled) {
      state.selectedDate = calBtn.dataset.calDate;
      state.selectedTime = '';
      renderHeroHitsAndMiniCal();
      renderCalendarAndSlots();
      renderBookingSummary();
      return;
    }

    const slotBtn = e.target.closest('[data-slot-time]');
    if (slotBtn && !slotBtn.disabled) {
      state.selectedTime = slotBtn.dataset.slotTime;
      renderCalendarAndSlots();
      renderBookingSummary();
      return;
    }

    const roleTab = e.target.closest('[data-crm-role]');
    if (roleTab) {
      state.crmRoleTab = roleTab.dataset.crmRole;
      renderCrmModal();
      return;
    }
    const adminSec = e.target.closest('[data-admin-sec]');
    if (adminSec) {
      state.crmAdminSection = adminSec.dataset.adminSec;
      renderCrmModal();
      return;
    }
    if (e.target.id === 'crmLogoutBtn') {
      saveSession(null);
      renderCrmModal();
      return;
    }
    const statusBtn = e.target.closest('[data-set-status]');
    if (statusBtn) {
      const bookingId = statusBtn.dataset.setStatus;
      const newStatus = statusBtn.dataset.status;
      const existing = dbState.bookings.find((b) => b.id === bookingId);
      await updateBookingStatus(bookingId, newStatus);
      if (newStatus === 'cancelled' && existing) {
        await sendTelegramCancellationNotification(existing);
      }
      renderAll();
      return;
    }
    const resetBtn = e.target.closest('[data-reset-florist-pass]');
    if (resetBtn) {
      const fl = dbState.florists.find((f) => f.id === resetBtn.dataset.resetFloristPass);
      if (fl) {
        await saveFloristRecord({ ...fl, password: '123' });
        renderCrmModal();
      }
      return;
    }
    const delFlBtn = e.target.closest('[data-delete-florist]');
    if (delFlBtn) {
      await deleteFloristCascade(delFlBtn.dataset.deleteFlorist);
      renderAll();
      return;
    }
    const saveFlSrv = e.target.closest('[data-save-fl-srv]');
    if (saveFlSrv) {
      const id = saveFlSrv.dataset.saveFlSrv;
      const srv = dbState.floristServices.find((s) => s.id === id);
      const input = document.getElementById(`flSrvPrice_${id}`);
      if (srv && input) {
        await saveSingleFloristService({ ...srv, price: Number(input.value) || srv.price });
        renderAll();
      }
      return;
    }
    if (e.target.id === 'exportCsvBtn') {
      exportFinanceCsv();
    }
  });

  document.getElementById('builderCardInput')?.addEventListener('input', (e) => {
    state.builder.cardText = e.target.value;
    renderBuilder();
  });

  document.getElementById('builderApplyBtn')?.addEventListener('click', () => {
    const s = computeBuilderSummary();
    state.customBouquet = {
      nameRu: `Сборка ${s.sizeObj.id}: ${s.palObj.labelRu}, ${s.pkgObj.labelRu}`,
      nameKz: `Жинау ${s.sizeObj.id}: ${s.palObj.labelKz}, ${s.pkgObj.labelKz}`,
      price: s.total,
      cardText: state.builder.cardText.trim(),
    };
    state.selectedServiceId = '__custom__';
    state.orderType = 'custom';
    renderBookingFormControls();
    renderBookingSummary();
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('bookingFloristSelect')?.addEventListener('change', (e) => {
    state.selectedFloristId = e.target.value;
    state.selectedTime = '';
    renderAll();
  });
  document.getElementById('bookingServiceSelect')?.addEventListener('change', (e) => {
    state.selectedServiceId = e.target.value;
    renderBookingSummary();
  });

  document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    const now = getAlmatyNow();
    state.selectedDate = now.dateStr;
    state.calYear = now.year;
    state.calMonth = now.month;
    state.selectedTime = '';
    renderHeroHitsAndMiniCal();
    renderCalendarAndSlots();
    renderBookingSummary();
  });
  document.getElementById('calTomorrowBtn')?.addEventListener('click', () => {
    const now = getAlmatyNow();
    const tom = addDaysUtc(now.dateStr, 1);
    const [y, m] = tom.split('-').map(Number);
    state.selectedDate = tom;
    state.calYear = y;
    state.calMonth = m;
    state.selectedTime = '';
    renderHeroHitsAndMiniCal();
    renderCalendarAndSlots();
    renderBookingSummary();
  });
  document.getElementById('calPrevMonth')?.addEventListener('click', () => {
    state.calMonth -= 1;
    if (state.calMonth < 1) {
      state.calMonth = 12;
      state.calYear -= 1;
    }
    renderCalendarAndSlots();
  });
  document.getElementById('calNextMonth')?.addEventListener('click', () => {
    state.calMonth += 1;
    if (state.calMonth > 12) {
      state.calMonth = 1;
      state.calYear += 1;
    }
    renderCalendarAndSlots();
  });

  document.getElementById('clientPhone')?.addEventListener('input', (e) => {
    e.target.value = formatPhoneMask(e.target.value);
  });

  document.getElementById('bookingForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('bookingError');
    const successEl = document.getElementById('bookingSuccessBox');
    errEl.hidden = true;

    const name = document.getElementById('clientName').value.trim();
    const phone = document.getElementById('clientPhone').value.trim();
    const tg = document.getElementById('clientTelegram').value.trim();
    const comment = document.getElementById('clientComment').value.trim();

    if (!state.selectedTime) {
      errEl.textContent = state.lang === 'kz' ? 'Бос уақытты таңдаңыз' : 'Выберите свободное время слота';
      errEl.hidden = false;
      return;
    }
    if (!name || phone.replace(/\D/g, '').length < 11) {
      errEl.textContent = state.lang === 'kz' ? 'Есіміңізді және толық телефон нөмірін енгізіңіз' : 'Укажите имя и корректный номер телефона';
      errEl.hidden = false;
      return;
    }

    const details = getSelectedOrderDetails();
    const fullComment = state.customBouquet?.cardText
      ? `${comment ? comment + ' | ' : ''}Открытка: ${state.customBouquet.cardText}`
      : comment;

    try {
      const record = await createBookingRecord({
        floristId: state.selectedFloristId,
        serviceId: state.selectedServiceId,
        serviceNameRu: details.serviceNameRu,
        serviceNameKz: details.serviceNameKz,
        orderType: state.orderType,
        price: details.price,
        date: state.selectedDate,
        time: state.selectedTime,
        clientName: name,
        clientPhone: phone,
        clientTelegram: tg,
        comment: fullComment,
      });

      state.lastBooking = record;
      await sendTelegramBookingNotification(record);
      successEl.hidden = false;
      state.selectedTime = '';
      renderAll();
    } catch (err) {
      errEl.textContent =
        err.message === 'SLOT_TAKEN'
          ? 'Этот слот уже занят, выберите другое время'
          : 'Ошибка сохранения заказа';
      errEl.hidden = false;
    }
  });

  document.getElementById('downloadIcsBtn')?.addEventListener('click', () => {
    if (state.lastBooking) downloadICS(state.lastBooking);
  });
  document.getElementById('newBookingBtn')?.addEventListener('click', () => {
    document.getElementById('bookingSuccessBox').hidden = true;
    document.getElementById('bookingForm').reset();
    renderBookingSummary();
  });

  const modal = document.getElementById('crmModal');
  const openModal = () => {
    modal.hidden = false;
    renderCrmModal();
  };
  document.getElementById('openCrmBtn')?.addEventListener('click', openModal);
  document.getElementById('mobOpenCrmBtn')?.addEventListener('click', openModal);
  document.getElementById('closeCrmBtn')?.addEventListener('click', () => {
    modal.hidden = true;
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'crmLoginForm') {
      e.preventDefault();
      const login = document.getElementById('crmLoginInput').value.trim();
      const pass = document.getElementById('crmPassInput').value;
      const errEl = document.getElementById('crmLoginError');

      if (state.crmRoleTab === 'admin') {
        const match = dbState.admins.find((a) => a.login === login && a.password === pass);
        if (match) {
          saveSession({ role: 'admin', id: match.id, login: match.login });
          renderCrmModal();
        } else {
          errEl.hidden = false;
        }
      } else {
        const fl = dbState.florists.find((f) => f.login === login && f.password === pass);
        if (fl) {
          saveSession({ role: 'florist', id: fl.id, login: fl.login });
          renderCrmModal();
        } else {
          errEl.hidden = false;
        }
      }
      return;
    }

    if (e.target.id === 'adminBlockSlotForm') {
      e.preventDefault();
      const fId = document.getElementById('adminBlockFlorist').value;
      const dt = document.getElementById('adminBlockDate').value;
      const tm = document.getElementById('adminBlockTime').value;
      await toggleBlockedSlotRecord(fId, dt, tm);
      renderAll();
      return;
    }

    if (e.target.id === 'adminAddFloristForm') {
      e.preventDefault();
      const nameRu = document.getElementById('flNameRu').value.trim();
      const nameKz = document.getElementById('flNameKz').value.trim() || nameRu;
      const login = document.getElementById('flLogin').value.trim();
      const password = document.getElementById('flPass').value;
      const tgChatId = document.getElementById('flTgId').value.trim();
      const commission = Number(document.getElementById('flComm').value) || 20;
      const id = login.toLowerCase().replace(/[^a-z0-9_-]/g, '') || `fl_${Date.now()}`;

      await saveFloristRecord({
        id,
        nameRu,
        nameKz,
        roleRu: 'Флорист',
        roleKz: 'Флорист',
        expYears: 3,
        specRu: 'Авторские букеты',
        specKz: 'Авторлық гүл шоқтары',
        login,
        password,
        tgChatId,
        commission,
        isActive: true,
        photo: '',
      });
      renderAll();
      return;
    }

    if (e.target.id === 'adminBulkServiceForm') {
      e.preventDefault();
      const serviceId = document.getElementById('bulkSrvId').value.trim();
      const nameRu = document.getElementById('bulkSrvRu').value.trim();
      const nameKz = document.getElementById('bulkSrvKz').value.trim() || nameRu;
      const occasion = document.getElementById('bulkSrvOcc').value;
      const assignments = Array.from(document.querySelectorAll('.bulk-fl-check')).map((chk) => {
        const fId = chk.dataset.floristId;
        const priceEl = document.querySelector(`.bulk-fl-price[data-florist-id="${fId}"]`);
        return {
          floristId: fId,
          checked: chk.checked,
          price: Number(priceEl?.value) || 15000,
        };
      });
      await saveServiceAssignments(
        { serviceId, nameRu, nameKz, occasion, palette: 'powdery', durationMin: 60 },
        assignments
      );
      renderAll();
      return;
    }

    if (e.target.id === 'adminSettingsForm') {
      e.preventDefault();
      const days = document.getElementById('adminDaysAhead').value;
      const login = document.getElementById('adminNewLogin').value.trim();
      const pass = document.getElementById('adminNewPass').value;
      await saveSystemSettings(days);
      await saveAdminCredentials(login, pass);
      renderAll();
      return;
    }

    if (e.target.id === 'flBlockSlotForm' && state.session?.role === 'florist') {
      e.preventDefault();
      const dt = document.getElementById('flBlockDate').value;
      const tm = document.getElementById('flBlockTime').value;
      await toggleBlockedSlotRecord(state.session.id, dt, tm);
      renderAll();
      return;
    }

    if (e.target.id === 'flChangePassForm' && state.session?.role === 'florist') {
      e.preventDefault();
      const newPass = document.getElementById('flNewPasswordInput').value;
      const me = dbState.florists.find((f) => f.id === state.session.id);
      if (me && newPass) {
        await saveFloristRecord({ ...me, password: newPass });
        renderCrmModal();
      }
    }
  });
}

// ============================================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================================
async function bootstrap() {
  applyTheme(state.theme);

  initFlowerScene({
    container: document.getElementById('flower3dStage'),
    fallbackEl: document.getElementById('flower3dFallback'),
  });
  setFlowerSize(state.builder.size);
  setFlowerPalette(state.builder.palette);

  bindEvents();
  await initDataLayer(renderAll);
  refreshScrollReveals();

  setInterval(() => {
    const currentDate = getAlmatyNow().dateStr;
    if (currentDate !== state.lastAlmatyDate) {
      state.lastAlmatyDate = currentDate;
      renderAll();
    }
  }, 30000);
}

bootstrap();
