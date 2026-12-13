/**
 * ============================================================================
 * КОНФИГУРАЦИЯ ЦВЕТОЧНОЙ МАСТЕРСКОЙ «BLOOM ROOM» (АЛМАТЫ)
 * ============================================================================
 * Все ключи и стартовые настройки вынесены в этот файл.
 * Уведомления работают исключительно через Telegram Bot API.
 */

export const CONFIG = {
  BRAND_NAME: 'BLOOM ROOM',
  SUB_BRAND: 'FLORAL ATELIER • ALMATY',
  CITY_RU: 'Алматы',
  CITY_KZ: 'Алматы',
  ADDRESS_RU: 'ул. Курмангазы, 48А, ЖК «Ботанический»',
  ADDRESS_KZ: 'Құрманғазы көш., 48А, «Ботанический» ТК',
  WORK_HOURS: '09:00 – 21:00',
  BOOKING_HOURS: {
    START: 9,  // Первый слот: 09:00
    END: 20,   // Последний слот: 20:00
  },
  TIMEZONE: 'Asia/Almaty', // Строго время Алматы (UTC+5)
  BOOKING_DAYS_AHEAD: 60,

  // Контакты мастерской
  SHOP_PHONE_DISPLAY: '+7 (727) 310-48-90',
  SHOP_PHONE_RAW: '+77273104890',
  SHOP_TELEGRAM_URL: 'https://t.me/bloom_room_almaty',
  TWOGIS_URL: 'https://2gis.kz/almaty',
  INSTAGRAM_URL: 'https://instagram.com',

  // Стартовые учётные данные администратора
  DEFAULT_ADMIN: {
    id: 'owner',
    login: 'admin',
    password: 'admin123',
  },

  /**
   * Firebase Firestore v10+ (Real-Time через onSnapshot).
   * Если apiKey пустой или проект не настроен, автоматически включается
   * локальный демо-режим через localStorage + BroadcastChannel.
   */
  FIREBASE_CONFIG: {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: '',
  },

  /**
   * Telegram Bot API (исключительно sendMessage).
   * - BOT_TOKEN: токен от @BotFather
   * - DEFAULT_TG_CHAT_ID: общий чат мастерской (если у флориста пустой tgChatId)
   * - ADMIN_TG_CHAT_ID: опциональный chat_id владельца для дублирования всех заказов
   */
  TELEGRAM: {
    BOT_TOKEN: '',
    DEFAULT_TG_CHAT_ID: '',
    ADMIN_TG_CHAT_ID: '',
  },

  // Hero-изображение
  HERO_IMAGE: 'https://images.unsplash.com/photo-1563241527-3004b7be0ffd?auto=format&fit=crop&w=1100&q=85',

  // Стартовые флористы (коллекция `florists`)
  FLORISTS: [
    {
      id: 'aruzhan',
      nameRu: 'Аружан Серикова',
      nameKz: 'Аружан Серікова',
      roleRu: 'Арт-флорист',
      roleKz: 'Арт-флорист',
      expYears: 6,
      specRu: 'Авторские букеты, пионы, свадебная флористика',
      specKz: 'Авторлық гүл шоқтары, пиондар, үйлену флористикасы',
      login: 'aruzhan',
      password: '123',
      tgChatId: '',
      commission: 20,
      isActive: true,
      photo: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=640&q=80',
    },
    {
      id: 'dana',
      nameRu: 'Дана Нурланова',
      nameKz: 'Дана Нұрланова',
      roleRu: 'Старший флорист',
      roleKz: 'Аға флорист',
      expYears: 5,
      specRu: 'Монобукеты, кустовые розы, шляпные коробки',
      specKz: 'Моно-шоқтар, бұталы раушандар, қораптағы композиция',
      login: 'dana',
      password: '123',
      tgChatId: '',
      commission: 18,
      isActive: true,
      photo: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=640&q=80',
    },
    {
      id: 'malika',
      nameRu: 'Малика Токтарова',
      nameKz: 'Малика Тоқтарова',
      roleRu: 'Флорист-декоратор',
      roleKz: 'Флорист-декоратор',
      expYears: 4,
      specRu: 'Сухоцветы, сезонные сеты, интерьерные композиции',
      specKz: 'Кептірілген гүлдер, маусымдық сеттер, интерьер гүлдері',
      login: 'malika',
      password: '123',
      tgChatId: '',
      commission: 20,
      isActive: true,
      photo: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=640&q=80',
    },
  ],

  // Каталог авторских букетов (для автоинициализации `florist_services`)
  SERVICES: [
    {
      id: 'morning-peony',
      nameRu: 'Утренний пион',
      nameKz: 'Таңғы пион',
      descRu: 'Нежные пионы и садовая роза в матовой кальке с лёгким ароматом утра.',
      descKz: 'Нәзік пиондар мен бақша раушаны күңгірт калькада.',
      occasion: 'birthday',
      palette: 'powdery',
      price: 18500,
      priceByFlorist: { aruzhan: 18500, dana: 19000, malika: 18500 },
      durationMin: 60,
      photo: 'https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'spray-roses-mono',
      nameRu: 'Моно из кустовых роз',
      nameKz: 'Бұталы раушан моно',
      descRu: 'Пышный монобукет из 15 веток пионовидной кустовой розы.',
      descKz: 'Пион тәрізді бұталы раушанның 15 бұтағынан жасалған моно-шоқ.',
      occasion: 'date',
      palette: 'terracotta',
      price: 24000,
      priceByFlorist: { aruzhan: 24500, dana: 24000, malika: 24000 },
      durationMin: 60,
      photo: 'https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'silk-eucalyptus',
      nameRu: 'Шёлк и эвкалипт',
      nameKz: 'Жібек және эвкалипт',
      descRu: 'Белоснежные ранункулюсы, гортензия и свежий эвкалипт с шёлковой лентой.',
      descKz: 'Ақ ранункулюстар, гортензия және жібек таспалы балғын эвкалипт.',
      occasion: 'no-occasion',
      palette: 'white',
      price: 29500,
      priceByFlorist: { aruzhan: 29500, dana: 30000, malika: 29500 },
      durationMin: 60,
      photo: 'https://images.unsplash.com/photo-1591886960571-74d43a9d4166?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'bloom-signature-basket',
      nameRu: 'Корзина Bloom Signature',
      nameKz: 'Bloom Signature себеті',
      descRu: 'Премиальная композиция в плетёной корзине или шляпной коробке на флористической губке.',
      descKz: 'Өрілген себеттегі немесе қалпақ қораптағы премиум композиция.',
      occasion: 'box',
      palette: 'powdery',
      price: 42000,
      priceByFlorist: { aruzhan: 42000, dana: 43000, malika: 42000 },
      durationMin: 90,
      photo: 'https://images.unsplash.com/photo-1567696153798-9111f9cd3d0d?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'dried-minimal',
      nameRu: 'Сухоцветы минимал',
      nameKz: 'Кептірілген гүлдер минимал',
      descRu: 'Стойкий интерьерный букет из лагуруса, пампасной травы и лунарии.',
      descKz: 'Лагурус, пампа шөбі және лунариядан жасалған төзімді интерьер шоғы.',
      occasion: 'no-occasion',
      palette: 'terracotta',
      price: 15000,
      priceByFlorist: { aruzhan: 15500, dana: 15000, malika: 15000 },
      durationMin: 60,
      photo: 'https://images.unsplash.com/photo-1606041008023-472dfb5e530f?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'seasonal-set-s',
      nameRu: 'Сезонный сет S',
      nameKz: 'Маусымдық сет S',
      descRu: 'Компактный комплимент из сезонных цветов дня в крафт-льне.',
      descKz: 'Күннің маусымдық гүлдерінен крафт-зығырдағы ықшам комплимент.',
      occasion: 'date',
      palette: 'white',
      price: 12500,
      priceByFlorist: { aruzhan: 13000, dana: 12500, malika: 12500 },
      durationMin: 45,
      photo: 'https://images.unsplash.com/photo-1508610048659-a06b669e3321?auto=format&fit=crop&w=800&q=80',
    },
  ],

  // Параметры интерактивного мини-конструктора
  BUILDER: {
    sizes: [
      { id: 'S', labelRu: 'S • Компактный', labelKz: 'S • Ықшам', price: 12500, stems: '9–11' },
      { id: 'M', labelRu: 'M • Классический', labelKz: 'M • Классикалық', price: 19500, stems: '17–21' },
      { id: 'L', labelRu: 'L • Вау-объём', labelKz: 'L • Үлкен көлем', price: 29500, stems: '29–35' },
    ],
    palettes: [
      { id: 'powdery', labelRu: 'Молочно-пудровая', labelKz: 'Сүтті-ұнтақты', swatch: '#E8CFC8', delta: 0 },
      { id: 'terracotta', labelRu: 'Тёплая терракота', labelKz: 'Жылы терракота', swatch: '#C97B5A', delta: 1500 },
      { id: 'white', labelRu: 'Монохромная белая', labelKz: 'Монохромды ақ', swatch: '#F2EFE9', delta: 2000 },
    ],
    packages: [
      { id: 'matte', labelRu: 'Матовая калька', labelKz: 'Күңгірт калька', delta: 0 },
      { id: 'craft', labelRu: 'Крафт-лён', labelKz: 'Крафт-зығыр', delta: 1000 },
      { id: 'hatbox', labelRu: 'Шляпная коробка', labelKz: 'Қалпақ қорап', delta: 4500 },
    ],
  },
};
