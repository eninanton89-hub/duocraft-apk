const ITEM_CATALOG = {
  ACADEMY_PASS: {
    id: "ACADEMY_PASS",
    name: "Пропуск Академии Норд",
    category: "документ",
    description: "Металлический жетон ученика с гравировкой герба Норда."
  },
  OLD_KEY: {
    id: "OLD_KEY",
    name: "Потускневший ключ",
    category: "ключ",
    description: "Старый ключ с затёртой меткой от закрытой двери."
  },
  LANTERN: {
    id: "LANTERN",
    name: "Масляный фонарь",
    category: "снаряжение",
    description: "Закрытый фонарь для тёмных коридоров и ночного леса."
  },
  SILVER_DAGGER: {
    id: "SILVER_DAGGER",
    name: "Узкий стилет",
    category: "оружие",
    description: "Лёгкий клинок с тёмной рукоятью, который легко спрятать под плащом."
  },
  SEALED_LETTER: {
    id: "SEALED_LETTER",
    name: "Запечатанное письмо",
    category: "документ",
    description: "Плотный пергамент, скреплённый сургучом без герба."
  },
  HEALING_SALVE: {
    id: "HEALING_SALVE",
    name: "Травяная мазь",
    category: "зелье",
    description: "Густая мазь из лазарета, снимает боль и останавливает кровь."
  },
  NIGHT_ROOT_VIAL: {
    id: "NIGHT_ROOT_VIAL",
    name: "Настойка ночного корня",
    category: "зелье",
    description: "Тёмный отвар, обостряющий слух и зрение в темноте, но оставляющий горечь и дрожь."
  },
  ASH_POWDER: {
    id: "ASH_POWDER",
    name: "Склянка пепельной пыли",
    category: "зелье",
    description: "Серый порошок, способный на пару секунд ослепить или сбить магический след."
  },
  OBSIDIAN_SHARD: {
    id: "OBSIDIAN_SHARD",
    name: "Треснувший обсидиановый амулет",
    category: "артефакт",
    description: "Холодный камень на шнурке. Слабо теплеет, когда рядом скрыта магия или ложь."
  },
  WHISPER_RING: {
    id: "WHISPER_RING",
    name: "Шепчущий перстень",
    category: "артефакт",
    description: "Потемневшее серебряное кольцо; в тишине от него тянет едва уловимым гулом."
  },
  MEMORY_CRYSTAL: {
    id: "MEMORY_CRYSTAL",
    name: "Мутный кристалл памяти",
    category: "артефакт",
    description: "Осколок кварца, хранящий обрывки чужих воспоминаний или последних слов."
  },
  NORD_SEAL: {
    id: "NORD_SEAL",
    name: "Рунная печать Норда",
    category: "артефакт",
    description: "Медальон с вырезанной руной, отпирающий старые магические замки Академии."
  },
  SHADOW_CANDLE: {
    id: "SHADOW_CANDLE",
    name: "Чёрная восковая свеча",
    category: "артефакт",
    description: "Горит ровным бледным пламенем даже на сквозняке и не отбрасывает теней."
  }
};

const FORBIDDEN_AI_WORDS = [
  "телефон", "смартфон", "пистолет", "автомат", "винтовка", "граната", "лазер",
  "компьютер", "ноутбук", "пластик", "рация", "машина", "мотоцикл", "ракета",
  "бессмерт", "всемогущ", "божественн", "убить всех", "бесконечн", "абсолютн"
];

const ALLOWED_AI_CATEGORIES = [
  "документ", "ключ", "снаряжение", "оружие", "зелье", "артефакт", "вещь", "книга"
];

function ensureInventoryState(state) {
  if (!state) return false;
  if (!Array.isArray(state.inventory)) state.inventory = [];
  if (!Number.isFinite(state.coins)) state.coins = 0;
  return true;
}

function addCoins(state, amount) {
  if (!ensureInventoryState(state) || !Number.isFinite(amount) || amount <= 0) return state?.coins || 0;
  state.coins = Math.floor(state.coins + amount);
  return state.coins;
}

function spendCoins(state, amount) {
  if (!ensureInventoryState(state) || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, message: "Некорректная сумма." };
  }
  const cost = Math.floor(amount);
  if (state.coins < cost) {
    return { ok: false, message: `Не хватает монет (нужно ${cost}, есть ${state.coins}).` };
  }
  state.coins -= cost;
  return { ok: true, coins: state.coins };
}

function addItem(state, itemId, count = 1) {
  if (!ensureInventoryState(state)) return false;
  const proto = ITEM_CATALOG[itemId];
  const qty = Math.floor(count);
  if (!proto || !Number.isFinite(qty) || qty <= 0) return false;
  const existing = state.inventory.find((i) => i.id === itemId);
  if (existing) {
    existing.count += qty;
  } else {
    state.inventory.push({
      id: proto.id,
      name: proto.name,
      category: proto.category,
      description: proto.description,
      isCustom: Boolean(proto.isCustom),
      count: qty
    });
  }
  return true;
}

function removeItem(state, itemId, count = 1) {
  if (!ensureInventoryState(state)) return false;
  const qty = Math.floor(count);
  if (!Number.isFinite(qty) || qty <= 0) return false;
  const idx = state.inventory.findIndex((i) => i.id === itemId);
  if (idx === -1) return false;
  if (state.inventory[idx].count < qty) return false;
  state.inventory[idx].count -= qty;
  if (state.inventory[idx].count <= 0) {
    state.inventory.splice(idx, 1);
  }
  return true;
}

function hasItem(state, itemId, count = 1) {
  if (!ensureInventoryState(state)) return false;
  const qty = Math.floor(count);
  const found = state.inventory.find((i) => i.id === itemId);
  return Boolean(found && found.count >= (Number.isFinite(qty) && qty > 0 ? qty : 1));
}

function registerAiItem(state, rawItem, sceneLimit = 2) {
  if (!ensureInventoryState(state)) {
    return { ok: false, reason: "Состояние не инициализировано." };
  }
  if (!rawItem || typeof rawItem.name !== "string") {
    return { ok: false, reason: "Пустое описание предмета." };
  }

  const cleanName = rawItem.name.trim();
  const cleanDesc = (rawItem.description || "Необычная вещь, найденная в ходе событий.").trim();
  const rawCategory = typeof rawItem.category === "string" ? rawItem.category.trim().toLowerCase() : "вещь";
  const category = ALLOWED_AI_CATEGORIES.includes(rawCategory) ? rawCategory : "вещь";

  if (cleanName.length < 2 || cleanName.length > 50) {
    return { ok: false, reason: "Некорректная длина названия предмета." };
  }

  const checkText = `${cleanName} ${cleanDesc}`.toLowerCase();
  const hasForbidden = FORBIDDEN_AI_WORDS.some((word) => checkText.includes(word));
  if (hasForbidden) {
    return { ok: false, reason: "Предмет не подходит под мир или слишком сильный — проигнорировано." };
  }

  state.aiItemsThisScene = Number.isFinite(state.aiItemsThisScene) ? state.aiItemsThisScene : 0;
  if (state.aiItemsThisScene >= sceneLimit) {
    return { ok: false, reason: "Слишком много новых находок за одну сцену." };
  }

  const existingInBackpack = state.inventory.find(
    (i) => i.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (existingInBackpack) {
    existingInBackpack.count += 1;
    state.aiItemsThisScene += 1;
    return { ok: true, item: existingInBackpack, stacked: true };
  }

  const customId = "AI_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
  const newProto = {
    id: customId,
    name: cleanName,
    category,
    description: cleanDesc,
    isCustom: true
  };

  ITEM_CATALOG[customId] = newProto;
  addItem(state, customId, 1);
  state.aiItemsThisScene += 1;

  return { ok: true, item: newProto, stacked: false };
}

function resetSceneItemCounter(state) {
  if (!state) return;
  state.aiItemsThisScene = 0;
}

function checkItemUseAllowed(state, itemIdOrName) {
  if (!ensureInventoryState(state) || !itemIdOrName) {
    return { allowed: false, reason: "Предмет недоступен." };
  }
  const needle = String(itemIdOrName).toLowerCase();
  const found = state.inventory.find(
    (i) => i.id.toLowerCase() === needle || i.name.toLowerCase() === needle
  );
  if (found && found.count >= 1) {
    return { allowed: true, item: found };
  }
  const itemName = ITEM_CATALOG[itemIdOrName]?.name || itemIdOrName;
  return {
    allowed: false,
    reason: `У тебя нет предмета «${itemName}» в рюкзаке.`
  };
}
