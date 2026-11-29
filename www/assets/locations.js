const LOCATIONS = {
  // === 1. АКАДЕМИЯ НОРД ===
  ACADEMY_YARD: {
    name: "ДВОР АКАДЕМИИ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: true,
    neighbors: {
      ACADEMY_CLASSROOMS: 5,
      ACADEMY_TRAINING: 5,
      ACADEMY_STAFF: 7,
      ACADEMY_CANTEEN: 6
    }
  },
  ACADEMY_CLASSROOMS: {
    name: "УЧЕБНЫЕ КЛАССЫ И АУДИТОРИИ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_YARD: 5, ACADEMY_LIBRARY: 6, ACADEMY_STAFF: 4 }
  },
  ACADEMY_TRAINING: {
    name: "ТРЕНИРОВОЧНЫЕ ЗАЛЫ И ПОЛИГОН (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_YARD: 5, ACADEMY_INFIRMARY: 6 }
  },
  ACADEMY_STAFF: {
    name: "КАБИНЕТЫ НАСТАВНИКОВ И АДМИНИСТРАЦИЯ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_YARD: 7, ACADEMY_CLASSROOMS: 4 }
  },
  ACADEMY_CANTEEN: {
    name: "СТОЛОВАЯ И ВНУТРЕННИЙ ПЕРЕХОД (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      ACADEMY_YARD: 6,
      ACADEMY_DORMS: 5,
      ACADEMY_LIBRARY: 6,
      ACADEMY_BACKYARD: 7
    }
  },
  ACADEMY_DORMS: {
    name: "ОБЩЕЖИТИЯ КЛАССОВ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_CANTEEN: 5, ACADEMY_BACKYARD: 6 }
  },
  ACADEMY_LIBRARY: {
    name: "БИБЛИОТЕКА И АРХИВ АКАДЕМИИ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_CANTEEN: 6, ACADEMY_CLASSROOMS: 6, ACADEMY_OBSERVATORY: 5 }
  },
  ACADEMY_BACKYARD: {
    name: "ЗАДНИЙ ДВОР АКАДЕМИИ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_CANTEEN: 7, ACADEMY_DORMS: 6, ACADEMY_GARDEN: 5 }
  },
  ACADEMY_GARDEN: {
    name: "ВНУТРЕННИЙ САД И ТЕПЛИЦЫ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_BACKYARD: 5 }
  },
  ACADEMY_INFIRMARY: {
    name: "ЛАЗАРЕТ И ТРАВНАЯ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { ACADEMY_TRAINING: 6 }
  },
  ACADEMY_OBSERVATORY: {
    name: "БАШНЯ ОБСЕРВАТОРИИ (АКАДЕМИЯ НОРД)",
    zone: "АКАДЕМИЯ НОРД",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: true,
    visited: false,
    neighbors: { ACADEMY_LIBRARY: 5 }
  },

  // === 2. ПОМЕСТЬЕ КВЭЛИС ===
  KVAELIS_GATE: {
    name: "ВОРОТА И ВЪЕЗДНОЙ ДВОР ПОМЕСТЬЯ (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "outdoor",
    seasonal: true,
    bg: "img/kvaelis/kvaelis_gate.jpg",
    hidden: false,
    visited: false,
    neighbors: {
      KVAELIS_HALL: 6,
      KVAELIS_STABLES: 5,
      KVAELIS_DARK_WOODS: 12,
      OUTER_ROADS: 20
    }
  },
  KVAELIS_HALL: {
    name: "ГЛАВНЫЙ ЗАЛ И ГОСТИНАЯ (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "window",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_hall.jpg",
    hidden: false,
    visited: false,
    neighbors: {
      KVAELIS_GATE: 6,
      KVAELIS_ROOMS: 5,
      KVAELIS_STUDY: 6,
      KVAELIS_HEALING: 6
    }
  },
  KVAELIS_ROOMS: {
    name: "ЖИЛЫЕ КОМНАТЫ ДОМА (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "window",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_rooms.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_HALL: 5, KVAELIS_CHAMBERS: 4 }
  },
  KVAELIS_CHAMBERS: {
    name: "ПОКОИ КВЭЛИСА (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "indoor",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_chambers.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_ROOMS: 4 }
  },
  KVAELIS_STUDY: {
    name: "КОНТРАРЬ / КАБИНЕТ УПРАВЛЯЮЩЕГО И АРХИВ (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "window",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_study.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_HALL: 6, KVAELIS_FORBIDDEN_LIB: 7 }
  },
  KVAELIS_HEALING: {
    name: "ЛЕЧЕБНИЦА И ТРАВНАЯ (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "window",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_healing.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_HALL: 6 }
  },
  KVAELIS_STABLES: {
    name: "КОНЮШНИ И ТРЕНИРОВОЧНЫЙ УГОЛОК (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "outdoor",
    seasonal: true,
    bg: "img/kvaelis/kvaelis_stables.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_GATE: 5 }
  },
  KVAELIS_DARK_WOODS: {
    name: "ТЁМНЫЙ ЛЕС (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "outdoor",
    seasonal: true,
    bg: "img/kvaelis/kvaelis_dark_woods.jpg",
    hidden: false,
    visited: false,
    neighbors: { KVAELIS_GATE: 12, KVAELIS_CRYPT: 15 }
  },
  KVAELIS_FORBIDDEN_LIB: {
    name: "ЗАПРЕТНАЯ БИБЛИОТЕКА (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "indoor",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_forbidden_lib.jpg",
    hidden: true,
    visited: false,
    neighbors: { KVAELIS_STUDY: 7, KVAELIS_SECRET_CELLAR: 8 }
  },
  KVAELIS_SECRET_CELLAR: {
    name: "ПОТАЙНОЙ ПОДВАЛ / ЗАПРЕТНЫЙ СКЛЕП (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "indoor",
    seasonal: false,
    bg: "img/kvaelis/kvaelis_secret_cellar.jpg",
    hidden: true,
    visited: false,
    neighbors: { KVAELIS_FORBIDDEN_LIB: 8 }
  },
  KVAELIS_CRYPT: {
    name: "СЕМЕЙНАЯ УСЫПАЛЬНИЦА В ЛЕСУ (ПОМЕСТЬЕ КВЭЛИС)",
    zone: "ПОМЕСТЬЕ КВЭЛИС",
    environment: "outdoor",
    seasonal: true,
    bg: "img/kvaelis/kvaelis_crypt.jpg",
    hidden: true,
    visited: false,
    neighbors: { KVAELIS_DARK_WOODS: 15 }
  },

  // === 3. ЗАМОК ===
  CASTLE_ENTRANCE: {
    name: "ПАРАДНЫЙ ВХОД И ГАЛЕРЕЯ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CASTLE_THRONE: 6,
      CASTLE_NOBLES: 7,
      CASTLE_SERVICE: 5,
      CASTLE_YARD_PLAZA: 5,
      CASTLE_CHAPEL: 5
    }
  },
  CASTLE_THRONE: {
    name: "ТРОННЫЙ ЗАЛ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_ENTRANCE: 6 }
  },
  CASTLE_NOBLES: {
    name: "ПОКОИ И КАБИНЕТЫ ЗНАТИ / СОВЕТНИКОВ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_ENTRANCE: 7, CASTLE_OLD_WING: 6, CASTLE_ARCHIVE: 6 }
  },
  CASTLE_SERVICE: {
    name: "СЛУЖЕБНЫЕ КОРИДОРЫ И ЧЁРНЫЕ ЛЕСТНИЦЫ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CASTLE_ENTRANCE: 5,
      CASTLE_OLD_WING: 6,
      CASTLE_DUNGEONS: 8
    }
  },
  CASTLE_OLD_WING: {
    name: "СТАРОЕ КРЫЛО И ТАЙНЫЕ ХОДЫ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_SERVICE: 6, CASTLE_NOBLES: 6, CASTLE_ARCHIVE: 5 }
  },
  CASTLE_DUNGEONS: {
    name: "ПОДВАЛЫ И КАЗЕМАТЫ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_SERVICE: 8 }
  },
  CASTLE_CHAPEL: {
    name: "ЗАМКОВАЯ ЧАСОВНЯ И СКРИПТОРИЙ (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_ENTRANCE: 5 }
  },
  CASTLE_ARCHIVE: {
    name: "КАНЦЕЛЯРИЯ И АРХИВ СОВЕТА (ЗАМОК)",
    zone: "ЗАМОК",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: true,
    visited: false,
    neighbors: { CASTLE_NOBLES: 6, CASTLE_OLD_WING: 5 }
  },

  // === 4. ДВОР ЗАМКА ===
  CASTLE_YARD_GATE: {
    name: "ГЛАВНЫЕ ВОРОТА И ПОСТ ОХРАНЫ (ДВОР ЗАМКА)",
    zone: "ДВОР ЗАМКА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CASTLE_YARD_PLAZA: 5,
      CASTLE_YARD_WALLS: 7,
      CITY_GATE: 15
    }
  },
  CASTLE_YARD_PLAZA: {
    name: "ПАРАДНЫЙ ПЛАЦ (ДВОР ЗАМКА)",
    zone: "ДВОР ЗАМКА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CASTLE_YARD_GATE: 5,
      CASTLE_YARD_STABLES: 6,
      CASTLE_YARD_WALLS: 6,
      CASTLE_ENTRANCE: 5
    }
  },
  CASTLE_YARD_STABLES: {
    name: "КОНЮШНИ И ХОЗЯЙСТВЕННЫЙ ДВОР (ДВОР ЗАМКА)",
    zone: "ДВОР ЗАМКА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_YARD_PLAZA: 6 }
  },
  CASTLE_YARD_WALLS: {
    name: "СТЕНЫ И ПЕРИМЕТР ДВОРА (ДВОР ЗАМКА)",
    zone: "ДВОР ЗАМКА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CASTLE_YARD_GATE: 7, CASTLE_YARD_PLAZA: 6 }
  },

  // === 5. ГОРОД И ВНЕШНИЕ МЕСТА ===
  CITY_GATE: {
    name: "ГОРОДСКИЕ ВОРОТА / ВЪЕЗД В ГОРОД (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CITY_MARKET: 8,
      OUTER_ROADS: 15,
      CASTLE_YARD_GATE: 15
    }
  },
  CITY_MARKET: {
    name: "ТОРГОВАЯ ПЛОЩАДЬ И РЯДЫ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CITY_GATE: 8,
      CITY_SHOPS: 6,
      CITY_TAVERNS: 6,
      CITY_SLUMS: 8,
      CITY_PORT: 9,
      CITY_CATHEDRAL: 7
    }
  },
  CITY_SHOPS: {
    name: "КВАРТАЛ ЛАВОК И РЕМЁСЕЛ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CITY_MARKET: 6,
      CITY_ALCHEMIST: 4,
      CITY_BOOKSHOP: 4,
      CITY_PAWNSHOP: 5
    }
  },
  CITY_TAVERNS: {
    name: "ТАВЕРНЫ И ПОСТОЯЛЫЕ ДВОРЫ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_MARKET: 6 }
  },
  CITY_SLUMS: {
    name: "ГЛУХИЕ УЛИЦЫ И ОКРАИНЫ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_MARKET: 8, CITY_PAWNSHOP: 6, CITY_BLACK_MARKET: 6 }
  },
  CITY_ALCHEMIST: {
    name: "АПТЕКА И ЛАВКА ЗЕЛИЙ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_SHOPS: 4 }
  },
  CITY_BOOKSHOP: {
    name: "КНИЖНАЯ ЛАВКА И ДРЕВНОСТИ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_SHOPS: 4 }
  },
  CITY_PAWNSHOP: {
    name: "ЛОМБАРД И СКУПКА КРАДЕНОГО (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_SHOPS: 5, CITY_SLUMS: 6 }
  },
  CITY_BLACK_MARKET: {
    name: "ЧЁРНЫЙ РЫНОК И ПОДПОЛЬНЫЕ ЛАВКИ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "indoor",
    seasonal: false,
    bg: "",
    hidden: true,
    visited: false,
    neighbors: { CITY_SLUMS: 6, CITY_PORT: 7 }
  },
  CITY_PORT: {
    name: "РЕЧНЫЕ ПРИЧАЛЫ И СКЛАДЫ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_MARKET: 9, CITY_BLACK_MARKET: 7 }
  },
  CITY_CATHEDRAL: {
    name: "СТАРЫЙ СОБОР И КОЛОКОЛЬНЯ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "window",
    seasonal: false,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_MARKET: 7, CITY_CEMETERY: 10 }
  },
  CITY_CEMETERY: {
    name: "ГОРОДСКОЕ КЛАДБИЩЕ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: { CITY_CATHEDRAL: 10, OUTER_ROADS: 12 }
  },
  OUTER_ROADS: {
    name: "ТРАКТЫ И ДИКИЕ ЗЕМЛИ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: false,
    visited: false,
    neighbors: {
      CITY_GATE: 15,
      KVAELIS_GATE: 20,
      OUTER_RUINS: 18,
      CITY_CEMETERY: 12
    }
  },
  OUTER_RUINS: {
    name: "ЗАБРОШЕННЫЙ ХРАМ НА ТРАКТЕ (ГОРОД И ВНЕШНИЕ МЕСТА)",
    zone: "ГОРОД И ВНЕШНИЕ МЕСТА",
    environment: "outdoor",
    seasonal: true,
    bg: "",
    hidden: true,
    visited: false,
    neighbors: { OUTER_ROADS: 18 }
  }
};

function getLocationLabel(locId) {
  const loc = LOCATIONS[locId];
  if (!loc) return "???";
  return loc.visited ? loc.name : "???";
}

function getNearbyLocations(currentId) {
  const current = LOCATIONS[currentId];
  if (!current || !current.neighbors) return [];
  return Object.entries(current.neighbors)
    .filter(([nextId]) => LOCATIONS[nextId] && !LOCATIONS[nextId].hidden)
    .map(([nextId, minutes]) => ({
      id: nextId,
      label: getLocationLabel(nextId),
      minutes
    }));
}

function getLocationVisualState(state, locId) {
  const safeState = state || {};
  const targetId = locId || safeState.location || "KVAELIS_GATE";
  const loc = LOCATIONS[targetId];
  const phase = typeof getTimePhase === "function" ? getTimePhase(safeState.timeMinutes) : "день";
  const weather = safeState.weather || "clear";
  const env = loc?.environment || "outdoor";

  const effectiveWeather = env === "indoor" ? "clear" : weather;

  const phaseFilters = {
    outdoor: {
      утро: "brightness(0.88) contrast(1.04) saturate(0.9) hue-rotate(-8deg)",
      день: "brightness(1) contrast(1) saturate(1)",
      вечер: "brightness(0.76) contrast(1.1) saturate(0.88) sepia(0.18)",
      ночь: "brightness(0.45) contrast(1.22) saturate(0.65) hue-rotate(190deg)"
    },
    window: {
      утро: "brightness(0.92) contrast(1.03)",
      день: "brightness(1) contrast(1)",
      вечер: "brightness(0.84) contrast(1.06) sepia(0.12)",
      ночь: "brightness(0.62) contrast(1.14) saturate(0.8)"
    },
    indoor: {
      утро: "brightness(0.96) contrast(1.02)",
      день: "brightness(1) contrast(1)",
      вечер: "brightness(0.92) contrast(1.04)",
      ночь: "brightness(0.78) contrast(1.08)"
    }
  };

  return {
    bg: loc?.bg || "",
    environment: env,
    seasonal: Boolean(loc?.seasonal),
    phase,
    weather: effectiveWeather,
    cssFilter: phaseFilters[env]?.[phase] || phaseFilters.outdoor.день
  };
}

function moveToLocation(state, targetId) {
  if (!state) return { ok: false, message: "Состояние не инициализировано." };
  const current = LOCATIONS[state.location];
  const next = LOCATIONS[targetId];
  const minutes = current?.neighbors?.[targetId];

  if (!current || !next || typeof minutes !== "number") {
    return { ok: false, message: "Туда нельзя пройти напрямую." };
  }
  if (next.hidden) {
    return { ok: false, message: "Проход пока скрыт." };
  }

  advanceTime(state, minutes);
  const firstTime = !next.visited;
  next.visited = true;
  state.location = targetId;

  const destinationTitle = next.name;
  const popupText = firstTime
    ? `Переход (${minutes} мин)... Открыто: ${destinationTitle}`
    : `Переход в «${destinationTitle}» (${minutes} мин)...`;

  return {
    ok: true,
    firstTime,
    minutes,
    phase: getTimePhase(state.timeMinutes),
    dateTimeText: formatFullDateTime(state),
    visual: getLocationVisualState(state, targetId),
    popupText
  };
}
