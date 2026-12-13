/**
 * ============================================================================
 * СЛОЙ ДАННЫХ BLOOM ROOM (Firestore v10+ onSnapshot + LocalStorage Fallback)
 * ============================================================================
 * Коллекции: admins, florists, florist_services, bookings, blockedSlots, settings
 * Везде используется унифицированное поле floristId и ключ слота:
 *   ${floristId}_${date}_${time}
 */

import { CONFIG } from './config.js';

const LS_KEYS = {
  admins: 'bloom_room_admins_v1',
  florists: 'bloom_room_florists_v1',
  floristServices: 'bloom_room_florist_services_v1',
  bookings: 'bloom_room_bookings_v1',
  blocked: 'bloom_room_blocked_v1',
  settings: 'bloom_room_settings_v1',
};

const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bloom_room_sync_v1') : null;

let fb = null;
let syncMode = 'local';
let onChangeCallback = null;

export const dbState = {
  admins: [],
  florists: [],
  floristServices: [],
  bookings: [],
  blockedSlots: [],
  settings: { id: 'system', bookingDaysAhead: CONFIG.BOOKING_DAYS_AHEAD },
};

export function getSyncMode() {
  return syncMode;
}

function hasFirebaseConfig() {
  const c = CONFIG.FIREBASE_CONFIG;
  return Boolean(c && c.apiKey && c.projectId && !String(c.apiKey).includes('YOUR_'));
}

function getAlmatyTodayIso() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

function addDaysUtc(baseIso, days) {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function buildStarterFloristServices() {
  const list = [];
  for (const srv of CONFIG.SERVICES) {
    for (const florist of CONFIG.FLORISTS) {
      const price = srv.priceByFlorist?.[florist.id] ?? srv.price;
      list.push({
        id: `${florist.id}__${srv.id}`,
        floristId: florist.id,
        serviceId: srv.id,
        nameRu: srv.nameRu,
        nameKz: srv.nameKz,
        descRu: srv.descRu,
        descKz: srv.descKz,
        occasion: srv.occasion,
        palette: srv.palette,
        photo: srv.photo,
        price,
        durationMin: srv.durationMin,
        isActive: true,
      });
    }
  }
  return list;
}

function buildStarterBookings() {
  const today = getAlmatyTodayIso();
  const tomorrow = addDaysUtc(today, 1);
  return [
    {
      id: `aruzhan_${tomorrow}_11:00`,
      floristId: 'aruzhan',
      serviceId: 'morning-peony',
      serviceNameRu: 'Утренний пион',
      serviceNameKz: 'Таңғы пион',
      orderType: 'delivery',
      price: 18500,
      date: tomorrow,
      time: '11:00',
      clientName: 'Мадина',
      clientPhone: '+7 (701) 555-12-34',
      clientTelegram: '@madina_ala',
      comment: 'пр. Аль-Фараби, 77',
      status: 'pending',
      createdAt: Date.now() - 3600000,
    },
    {
      id: `dana_${today}_14:00`,
      floristId: 'dana',
      serviceId: 'spray-roses-mono',
      serviceNameRu: 'Моно из кустовых роз',
      serviceNameKz: 'Бұталы раушан моно',
      orderType: 'pickup',
      price: 24000,
      date: today,
      time: '14:00',
      clientName: 'Ерлан',
      clientPhone: '+7 (777) 333-45-67',
      clientTelegram: '',
      comment: 'Самовывоз из студии',
      status: 'done',
      createdAt: Date.now() - 7200000,
    },
  ];
}

function seedLocalIfEmpty() {
  if (!localStorage.getItem(LS_KEYS.admins)) {
    localStorage.setItem(LS_KEYS.admins, JSON.stringify([{ ...CONFIG.DEFAULT_ADMIN }]));
  }
  if (!localStorage.getItem(LS_KEYS.florists)) {
    localStorage.setItem(LS_KEYS.florists, JSON.stringify(CONFIG.FLORISTS));
  }
  if (!localStorage.getItem(LS_KEYS.floristServices)) {
    localStorage.setItem(LS_KEYS.floristServices, JSON.stringify(buildStarterFloristServices()));
  }
  if (!localStorage.getItem(LS_KEYS.bookings)) {
    localStorage.setItem(LS_KEYS.bookings, JSON.stringify(buildStarterBookings()));
  }
  if (!localStorage.getItem(LS_KEYS.blocked)) {
    localStorage.setItem(LS_KEYS.blocked, JSON.stringify([]));
  }
  if (!localStorage.getItem(LS_KEYS.settings)) {
    localStorage.setItem(
      LS_KEYS.settings,
      JSON.stringify({ id: 'system', bookingDaysAhead: CONFIG.BOOKING_DAYS_AHEAD })
    );
  }
}

export function loadLocalData() {
  seedLocalIfEmpty();
  dbState.admins = JSON.parse(localStorage.getItem(LS_KEYS.admins) || '[]');
  dbState.florists = JSON.parse(localStorage.getItem(LS_KEYS.florists) || '[]');
  dbState.floristServices = JSON.parse(localStorage.getItem(LS_KEYS.floristServices) || '[]');
  dbState.bookings = JSON.parse(localStorage.getItem(LS_KEYS.bookings) || '[]');
  dbState.blockedSlots = JSON.parse(localStorage.getItem(LS_KEYS.blocked) || '[]');
  dbState.settings = JSON.parse(
    localStorage.getItem(LS_KEYS.settings) ||
      JSON.stringify({ id: 'system', bookingDaysAhead: CONFIG.BOOKING_DAYS_AHEAD })
  );
}

function saveLocalCollection(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
  if (bc) bc.postMessage('sync');
  if (onChangeCallback) onChangeCallback();
}

async function seedFirestoreIfEmpty() {
  const [adminsSnap, floristsSnap, srvSnap, settingsSnap] = await Promise.all([
    fb.getDocs(fb.collection(fb.db, 'admins')),
    fb.getDocs(fb.collection(fb.db, 'florists')),
    fb.getDocs(fb.collection(fb.db, 'florist_services')),
    fb.getDocs(fb.collection(fb.db, 'settings')),
  ]);

  const batch = fb.writeBatch(fb.db);
  let hasWrites = false;

  if (adminsSnap.empty) {
    batch.set(fb.doc(fb.db, 'admins', CONFIG.DEFAULT_ADMIN.id), CONFIG.DEFAULT_ADMIN);
    hasWrites = true;
  }
  if (floristsSnap.empty) {
    for (const f of CONFIG.FLORISTS) {
      batch.set(fb.doc(fb.db, 'florists', f.id), f);
    }
    hasWrites = true;
  }
  if (srvSnap.empty) {
    for (const fs of buildStarterFloristServices()) {
      batch.set(fb.doc(fb.db, 'florist_services', fs.id), fs);
    }
    hasWrites = true;
  }
  if (settingsSnap.empty) {
    batch.set(fb.doc(fb.db, 'settings', 'system'), {
      id: 'system',
      bookingDaysAhead: CONFIG.BOOKING_DAYS_AHEAD,
    });
    hasWrites = true;
  }

  if (hasWrites) await batch.commit();
}

export async function initDataLayer(onUpdate) {
  onChangeCallback = onUpdate;

  if (hasFirebaseConfig()) {
    try {
      const [{ initializeApp }, firestore] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js'),
      ]);

      const app = initializeApp(CONFIG.FIREBASE_CONFIG);
      const db = firestore.getFirestore(app);
      fb = { db, ...firestore };

      await seedFirestoreIfEmpty();
      syncMode = 'firebase';

      const emit = () => {
        if (onChangeCallback) onChangeCallback();
      };

      fb.onSnapshot(fb.collection(fb.db, 'admins'), (snap) => {
        dbState.admins = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      });
      fb.onSnapshot(fb.collection(fb.db, 'florists'), (snap) => {
        dbState.florists = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      });
      fb.onSnapshot(fb.collection(fb.db, 'florist_services'), (snap) => {
        dbState.floristServices = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      });
      fb.onSnapshot(fb.collection(fb.db, 'bookings'), (snap) => {
        dbState.bookings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      });
      fb.onSnapshot(fb.collection(fb.db, 'blockedSlots'), (snap) => {
        dbState.blockedSlots = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      });
      fb.onSnapshot(fb.collection(fb.db, 'settings'), (snap) => {
        const sys = snap.docs.find((d) => d.id === 'system');
        if (sys) dbState.settings = { id: sys.id, ...sys.data() };
        emit();
      });

      return syncMode;
    } catch (err) {
      console.warn('Firestore unavailable, switching to local demo mode:', err);
    }
  }

  syncMode = 'local';
  loadLocalData();

  if (bc) {
    bc.onmessage = () => {
      loadLocalData();
      if (onChangeCallback) onChangeCallback();
    };
  }

  window.addEventListener('storage', (e) => {
    if (Object.values(LS_KEYS).includes(e.key)) {
      loadLocalData();
      if (onChangeCallback) onChangeCallback();
    }
  });

  if (onChangeCallback) onChangeCallback();
  return syncMode;
}

// ============================================================================
// CRUD ОПЕРАЦИИ
// ============================================================================

export async function createBookingRecord(payload) {
  const slotKey = `${payload.floristId}_${payload.date}_${payload.time}`;

  if (syncMode === 'firebase' && fb) {
    const bookingRef = fb.doc(fb.db, 'bookings', slotKey);
    const blockedRef = fb.doc(fb.db, 'blockedSlots', slotKey);

    await fb.runTransaction(fb.db, async (tx) => {
      const [existingBooking, existingBlock] = await Promise.all([
        tx.get(bookingRef),
        tx.get(blockedRef),
      ]);
      if (
        (existingBooking.exists() && existingBooking.data().status !== 'cancelled') ||
        existingBlock.exists()
      ) {
        throw new Error('SLOT_TAKEN');
      }
      tx.set(bookingRef, {
        ...payload,
        id: slotKey,
        status: 'pending',
        createdAt: Date.now(),
      });
    });

    return { ...payload, id: slotKey, status: 'pending' };
  }

  loadLocalData();
  const isTaken =
    dbState.bookings.some((b) => b.id === slotKey && b.status !== 'cancelled') ||
    dbState.blockedSlots.some((s) => s.id === slotKey);
  if (isTaken) throw new Error('SLOT_TAKEN');

  const record = { ...payload, id: slotKey, status: 'pending', createdAt: Date.now() };
  dbState.bookings = dbState.bookings.filter((b) => b.id !== slotKey);
  dbState.bookings.push(record);
  saveLocalCollection(LS_KEYS.bookings, dbState.bookings);
  return record;
}

export async function updateBookingStatus(bookingId, status) {
  if (syncMode === 'firebase' && fb) {
    await fb.setDoc(fb.doc(fb.db, 'bookings', bookingId), { status }, { merge: true });
    return;
  }
  loadLocalData();
  dbState.bookings = dbState.bookings.map((b) => (b.id === bookingId ? { ...b, status } : b));
  saveLocalCollection(LS_KEYS.bookings, dbState.bookings);
}

export async function toggleBlockedSlotRecord(floristId, date, time) {
  const slotKey = `${floristId}_${date}_${time}`;
  const isBlocked = dbState.blockedSlots.some((s) => s.id === slotKey);

  if (syncMode === 'firebase' && fb) {
    const ref = fb.doc(fb.db, 'blockedSlots', slotKey);
    if (isBlocked) await fb.deleteDoc(ref);
    else await fb.setDoc(ref, { id: slotKey, floristId, date, time });
    return;
  }

  loadLocalData();
  if (isBlocked) {
    dbState.blockedSlots = dbState.blockedSlots.filter((s) => s.id !== slotKey);
  } else {
    dbState.blockedSlots.push({ id: slotKey, floristId, date, time });
  }
  saveLocalCollection(LS_KEYS.blocked, dbState.blockedSlots);
}

export async function saveFloristRecord(floristObj) {
  if (syncMode === 'firebase' && fb) {
    await fb.setDoc(fb.doc(fb.db, 'florists', floristObj.id), floristObj, { merge: true });
    return;
  }
  loadLocalData();
  const idx = dbState.florists.findIndex((f) => f.id === floristObj.id);
  if (idx >= 0) dbState.florists[idx] = { ...dbState.florists[idx], ...floristObj };
  else dbState.florists.push(floristObj);
  saveLocalCollection(LS_KEYS.florists, dbState.florists);
}

export async function deleteFloristCascade(floristId) {
  if (syncMode === 'firebase' && fb) {
    const batch = fb.writeBatch(fb.db);
    batch.delete(fb.doc(fb.db, 'florists', floristId));
    dbState.floristServices
      .filter((s) => s.floristId === floristId)
      .forEach((s) => batch.delete(fb.doc(fb.db, 'florist_services', s.id)));
    dbState.blockedSlots
      .filter((sl) => sl.floristId === floristId)
      .forEach((sl) => batch.delete(fb.doc(fb.db, 'blockedSlots', sl.id)));
    await batch.commit();
    return;
  }

  loadLocalData();
  dbState.florists = dbState.florists.filter((f) => f.id !== floristId);
  dbState.floristServices = dbState.floristServices.filter((s) => s.floristId !== floristId);
  dbState.blockedSlots = dbState.blockedSlots.filter((sl) => sl.floristId !== floristId);
  localStorage.setItem(LS_KEYS.florists, JSON.stringify(dbState.florists));
  localStorage.setItem(LS_KEYS.floristServices, JSON.stringify(dbState.floristServices));
  localStorage.setItem(LS_KEYS.blocked, JSON.stringify(dbState.blockedSlots));
  if (bc) bc.postMessage('sync');
  if (onChangeCallback) onChangeCallback();
}

export async function saveServiceAssignments(serviceMeta, assignments) {
  if (syncMode === 'firebase' && fb) {
    const batch = fb.writeBatch(fb.db);
    for (const item of assignments) {
      const docId = `${item.floristId}__${serviceMeta.serviceId}`;
      const ref = fb.doc(fb.db, 'florist_services', docId);
      if (item.checked) {
        batch.set(ref, {
          id: docId,
          floristId: item.floristId,
          serviceId: serviceMeta.serviceId,
          nameRu: serviceMeta.nameRu,
          nameKz: serviceMeta.nameKz || serviceMeta.nameRu,
          descRu: serviceMeta.descRu || '',
          descKz: serviceMeta.descKz || '',
          occasion: serviceMeta.occasion || 'no-occasion',
          palette: serviceMeta.palette || 'powdery',
          photo: serviceMeta.photo || '',
          price: Number(item.price) || 0,
          durationMin: Number(serviceMeta.durationMin) || 60,
          isActive: true,
        });
      } else {
        batch.delete(ref);
      }
    }
    await batch.commit();
    return;
  }

  loadLocalData();
  for (const item of assignments) {
    const docId = `${item.floristId}__${serviceMeta.serviceId}`;
    dbState.floristServices = dbState.floristServices.filter((s) => s.id !== docId);
    if (item.checked) {
      dbState.floristServices.push({
        id: docId,
        floristId: item.floristId,
        serviceId: serviceMeta.serviceId,
        nameRu: serviceMeta.nameRu,
        nameKz: serviceMeta.nameKz || serviceMeta.nameRu,
        descRu: serviceMeta.descRu || '',
        descKz: serviceMeta.descKz || '',
        occasion: serviceMeta.occasion || 'no-occasion',
        palette: serviceMeta.palette || 'powdery',
        photo: serviceMeta.photo || '',
        price: Number(item.price) || 0,
        durationMin: Number(serviceMeta.durationMin) || 60,
        isActive: true,
      });
    }
  }
  saveLocalCollection(LS_KEYS.floristServices, dbState.floristServices);
}

export async function saveSingleFloristService(srvObj) {
  if (syncMode === 'firebase' && fb) {
    await fb.setDoc(fb.doc(fb.db, 'florist_services', srvObj.id), srvObj, { merge: true });
    return;
  }
  loadLocalData();
  const idx = dbState.floristServices.findIndex((s) => s.id === srvObj.id);
  if (idx >= 0) dbState.floristServices[idx] = { ...dbState.floristServices[idx], ...srvObj };
  else dbState.floristServices.push(srvObj);
  saveLocalCollection(LS_KEYS.floristServices, dbState.floristServices);
}

export async function saveAdminCredentials(login, password) {
  const adminObj = { id: 'owner', login, password };
  if (syncMode === 'firebase' && fb) {
    await fb.setDoc(fb.doc(fb.db, 'admins', 'owner'), adminObj, { merge: true });
    return;
  }
  loadLocalData();
  dbState.admins = [adminObj];
  saveLocalCollection(LS_KEYS.admins, dbState.admins);
}

export async function saveSystemSettings(bookingDaysAhead) {
  const payload = { id: 'system', bookingDaysAhead: Number(bookingDaysAhead) || 60 };
  if (syncMode === 'firebase' && fb) {
    await fb.setDoc(fb.doc(fb.db, 'settings', 'system'), payload, { merge: true });
    return;
  }
  loadLocalData();
  dbState.settings = payload;
  saveLocalCollection(LS_KEYS.settings, dbState.settings);
}
