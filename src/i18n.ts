import { CARD_DEFS, HERO_DEFS } from "./cards";
import type { CardId, GameConfig, HeroId } from "./types";

export type Lang = "tr" | "en";

const STORAGE_KEY = "koala-lang";

let currentLang: Lang =
  (typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "en")
    ? "en"
    : "tr";

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang) {
  currentLang = lang;
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, lang);
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
  }
}

interface CardTranslation {
  name: string;
  desc?: string;
  open?: string;
  hidden?: string;
}

const EN_CARDS: Record<CardId, CardTranslation> = {
  hasar: { name: "Strike", desc: "Deals 2 damage to another player." },
  cifte_hasar: { name: "Double Strike", desc: "Deals 3 damage to another player." },
  toplu_hasar: { name: "Mass Strike", desc: "Everyone including you takes 1 damage." },
  sifa: { name: "Heal", desc: "Gives +1 HP to target player." },
  kart_cek: { name: "Draw Cards", desc: "Draw 2 cards from the deck." },
  yerine_cek: {
    name: "Draw Instead",
    desc: "Reaction: Cancels damage; target draws 2 cards instead.",
  },
  ac: { name: "Reveal", desc: "Reveals a hidden status card (stays in weak effect)." },
  yok_et: { name: "Destroy", desc: "Discards a status card on the table." },
  takas: { name: "Swap", desc: "Swaps two players' status cards." },
  bak: { name: "Peek", desc: "Secretly look at a hidden status card." },
  hirsiz: { name: "Thief", desc: "Steal 1 random card from an opponent's hand." },
  kaydir: { name: "Shift", desc: "All status cards shift 1 seat clockwise." },
  sustur: { name: "Silence", desc: "Disables a status card for 1 full round." },
  kaotik_donusum: {
    name: "Chaotic Shift",
    desc: "Discards a status card; places the top status card from deck face-down in its slot.",
  },
  kopyala: {
    name: "Copycat",
    desc: "Copies the effect of the last played Action card in the discard pile.",
  },
  fedai: {
    name: "Bodyguard",
    open: "If target would die, you die instead regardless of your HP (you win!).",
    hidden: "If target would die, you take their final hit; you die only if dropped to 0 HP.",
  },
  kefil: {
    name: "Guarantor",
    open: "Take target's next damage with +1 extra damage (one-time).",
    hidden: "Take target's next damage as-is (one-time).",
  },
  saatli_bomba: {
    name: "Time Bomb",
    open: "Explodes in 2 turns, instantly killing its owner.",
    hidden: "Explodes in 2 turns, dealing 3 damage to its owner.",
  },
  paratoner: {
    name: "Lightning Rod",
    open: "Redirects the next single-target hit to you with +1 extra damage (one-time).",
    hidden: "Redirects the next single-target hit to you as-is (one-time).",
  },
  tuzak: {
    name: "Trap",
    open: "Reflects single-target damage to attacker and heals owner +1 HP (one-time).",
    hidden: "Reflects single-target damage back to attacker (one-time).",
  },
  kalkan_duvari: {
    name: "Shield Wall",
    open: "Blocks the next 2 separate damage events.",
    hidden: "Blocks the next 1 damage event.",
  },
  sahte: {
    name: "Decoy",
    hidden: "No effect; used to bluff and occupy a status slot.",
  },
  vadeli_cekim: {
    name: "Delayed Draw",
    open: "Triggers next turn and draws 3 cards.",
    hidden: "Triggers next turn and draws 2 cards.",
  },
};

interface HeroTranslation {
  name: string;
  title: string;
  limitText: string;
  desc: string;
}

const EN_HEROES: Record<HeroId, HeroTranslation> = {
  koruyucu: {
    name: "Guardian",
    title: "Shield Master",
    limitText: "1/Round",
    desc: "Places a hidden shield barrier on a chosen player that blocks their next damage (does not use status slot).",
  },
  illuzyonist: {
    name: "Illusionist",
    title: "Bluff Magician",
    limitText: "2/Round",
    desc: "See 2 random possibilities from the 6 targetless status cards; place the hidden card (1 of the 2 is real!) onto any empty slot for free.",
  },
  dilekci: {
    name: "Wisher",
    title: "Fate Seeker",
    limitText: "1/Round",
    desc: "Shuffles 1 card from your hand into the deck; look at the top 3 cards and pick 1 to keep.",
  },
  istifci: {
    name: "Hoarder",
    title: "Card Collector",
    limitText: "Passive",
    desc: "Your hand limit increases from 5 to 6. If you leave at least one play right (Status or Action) unused, draw +1 extra card at end of turn.",
  },
  doktor: {
    name: "Doctor",
    title: "Reverse Healer",
    limitText: "1/Round",
    desc: "Heal yourself for +1 HP to gain +1 extra Action card play this turn.",
  },
};

export function getCardText(cid: CardId, cfg?: GameConfig) {
  const base = CARD_DEFS[cid];
  if (currentLang === "tr") {
    let desc = base.desc || "";
    if (cid === "toplu_hasar" && cfg) {
      desc = `Oynayan dahil herkes ${cfg.dmgToplu} hasar alır.`;
    } else if (cid === "sifa" && cfg) {
      desc = `Seçtiğin oyuncuya +1 can verir (en fazla ${cfg.maxHp}).`;
    }
    return {
      name: base.name,
      desc,
      open: base.open || "",
      hidden: base.hidden || "",
      ribbon: base.group === "status" ? "DURUM" : "HAMLE",
      typeLabel: base.group === "status" ? "Durum Kartı" : "Hamle Kartı",
    };
  }
  const en = EN_CARDS[cid];
  let desc = en.desc || "";
  if (cid === "toplu_hasar" && cfg) {
    desc = `Everyone including you takes ${cfg.dmgToplu} damage.`;
  } else if (cid === "sifa" && cfg) {
    desc = `Gives +1 HP to target player (max ${cfg.maxHp}).`;
  }
  return {
    name: en.name,
    desc,
    open: en.open || "",
    hidden: en.hidden || "",
    ribbon: base.group === "status" ? "STATUS" : "ACTION",
    typeLabel: base.group === "status" ? "Status Card" : "Action Card",
  };
}

export function getHeroText(hid: HeroId) {
  const base = HERO_DEFS[hid];
  if (currentLang === "tr") {
    return {
      name: base.name,
      title: base.title,
      limitText: base.limitText,
      desc: base.desc,
    };
  }
  return EN_HEROES[hid];
}

const STRINGS = {
  tr: {
    menu: "Menü",
    roundWord: "Tur",
    logBtn: "📜 Günlük",
    gameMode: "Oyun Modu",
    soloMode: "🤖 Tek Oyunculu",
    onlineMode: "🌐 Online Oda",
    playerCount: "Oyuncu Sayısı",
    homeBtn: "🏠 Ana Menü",
    newRoundBtn: "🔄 Yeni El",
    inviteLinkBtn: "🔗 Davet Linki",
    rulesBtn: "⚙️ Ayarlar",
    galleryBtn: "📖 Kurallar",
    darkTheme: "🌙 Koyu Tema",
    lightTheme: "☀️ Açık Tema",
    langBtn: "🌐 English",
    homeBadge: "v0.6 • 3–6 KİŞİLİK KART OYUNU",
    homeTitle: "🐨 KOALA BLÖF",
    homeSub:
      "Ters kural masa oyunu: <b>4 canını ilk kaybeden kazanır!</b> Blöf yap, tuzak kur, rakiplerini şaşırt.",
    homeSoloTitle: "Botlarla Oyna",
    homeSoloDesc: "Akıllı koala botlara karşı hemen 3D masaya otur.",
    tableLabel: "Masa:",
    roundsLabel: "Tur:",
    heroesLabel: "Kahramanlar:",
    botDiffLabel: "Bot:",
    setBotDiff: "🤖 Bot Zorluğu",
    diffEasy: "Kolay",
    diffNormal: "Normal",
    on: "Açık",
    off: "Kapalı",
    startSoloBtn: "▶ Botlarla Başla",
    homeMultiTitle: "Multiplayer",
    homeMultiDesc: "Oda kur, davet linkini arkadaşlarına at ve birlikte oyna.",
    homeMultiInfo: "3–6 arkadaş + isteğe bağlı bot",
    enterOnlineBtn: "🚪 Online Odaya Gir",
    onlineTitle: "🐨 Arkadaşlarınla Online Oyna",
    backBtn: "← Geri",
    onlineDesc:
      "3–6 kişilik ters kural koala blöf oyunu: <b>ilk ölen kazanır!</b> Oda oluşturup linki arkadaşlarına atabilir, eksik koltukları botla doldurabilirsin.",
    namePlaceholder: "Takma adın (ör. Burak)",
    createRoomBtn: "✨ Yeni Oda Oluştur",
    orJoin: "— veya mevcut odaya katıl —",
    codePlaceholder: "Oda Kodu (ör. K7M2)",
    joinBtn: "🚪 Katıl",
    roomCodeLabel: "ODA KODU",
    copyLinkBtn: "🔗 Linki Kopyala",
    playersLabel: "Oyuncular",
    addBotBtn: "+ 🤖 Bot Ekle",
    remBotBtn: "- 🤖 Bot Çıkar",
    waitHostMsg: "⏳ Oda kurucusunun oyunu başlatması bekleniyor...",
    roundCountLabel: "Tur Sayısı",
    statusLimitChip: "1 Durum Hakkı",
    actionLimitChip: "1 Hamle Hakkı",
    nextRoundBtn: "🔄 Sonraki El",
    newSeriesBtn: "🏆 Yeni Seri Başlat",
    endTurnBtn: "Turu Bitir ▶",
    cancelBtn: "İptal",
    drawerTitle: "📜 Masa Bilgisi",
    lobbyScoreTitle: "🏆 Lobi Skoru",
    resetBtn: "Sıfırla",
    chatTitle: "💬 Blöf Sohbeti",
    chatPlaceholder: "Mesaj yaz...",
    sendBtn: "Gönder",
    matchLogTitle: "📜 Maç Günlüğü",
    gotItBtn: "Anladım",
    settingsTitle: "⚙️ Kural & Denge Ayarları",
    settingsNote: "Değişiklikler <b>Yeni El</b> başlatıldığında geçerli olur.",
    setHp: "Başlangıç / Maks. Can",
    setCap: "Tek Olay Hasar Tavanı",
    setToplu: "Toplu Hasar Gücü",
    setArming: "Hazırlık Kuralı (1 tur)",
    setTiebreak: "Aynı Anda Ölüm Önceliği",
    setWinnerK1: "Önceki Kazanan K1 Başlasın",
    setSelfClear: "Kendi Slotunu Kaldırma",
    setTotalRounds: "Lobi Tur Sayısı",
    setHeroes: "Kahramanlar",
    closeBtn: "Kapat",
    saveApplyBtn: "Kaydet & Uygula",
    heroPickTitle: "🦸 Kahramanını Seç",
    heroPickSub: "Rastgele gelen 2 kahramandan 1'ini seçerek bu elde onun yeteneğiyle oyna.",
    discoverTitle: "✨ Dilekçi — Kart Seç",
    discoverSub: "Desteden gelen 3 karttan 1'ini eline al (diğerleri desteye karışır).",
    newCardTag: "YENİ KART",
    hiddenCard: "Gizli Kart",
    hiddenBarrier: "🛡️ Gizli Kalkan",
    clearSlotBtn: "🗑️ Slotunu Kaldır",
    pausedPrompt: "⏸ Oyun duraklatıldı (Menü açık)",
    waitingHeroPick: "⏳ Diğer oyuncular kahraman seçiyor...",
    chooseHeroPrompt: "🦸 Kahramanını seç...",
    discoverPrompt: "✨ Dilekçi: 3 karttan 1'ini seç!",
    yourTurnPrompt: "Senin sıran! En fazla 1 Durum + 1 Hamle oynayıp turu bitirebilirsin.",
    reactPromptMe: "🎩 TEPKİ: Yerine Çek oynayabilirsin!",
    reactWindowWaiting: "⏳ Tepki penceresi...",
    reactModalTitle: "🎩 Tepki: Yerine Çek!",
    reactMultiTitle: "🎩 Toplu Hasar — Kimi Koruyacaksın?",
    reactMultiSub: "Elindeki Yerine Çek sayısı kadar oyuncu seçebilirsin (en fazla {max}):",
    reactConfirmBtn: "🎩 Seçilenleri Koru",
    reactProtectNoneBtn: "Kimseyi Koruma (Pas)",
    reactPlaySingleBtn: "🎩 Yerine Çek Oyna",
    reactLethalTag: "⚠️ ÖLECEK!",
    passiveSkill: "Pasif Yetenek",
    passiveTag: "Pasif",
    chargesLeft: "Kalan Hak",
    noCharges: "Hak Tükendi",
    playedVerb: "oynadı",
    placedOpenVerb: "açık koydu",
    placedHiddenVerb: "gizli koydu",
    discardedVerb: "attı",
    clearedVerb: "kaldırdı",
    revealedPop: "Açıldı",
    destroyedPop: "Yok Edildi!",
    connected: "● Bağlı",
    disconnected: "○ Koptu",
    youTag: "(Sen)",
    personSuffix: "Kişi",
    roundSuffix: "Tur",
    hpUnit: "Can",
    deckCountLabel: "Destede",
    openStrong: "☀️ Açık (Güçlü):",
    hiddenWeak: "🌑 Gizli (Zayıf / Blöf):",
    currentStatus: "📌 Şu Anki Durum:",
    effectLabel: "📜 Etki:",
    selfOnlyPlace: "📍 Sadece kendi önüne konur",
    anySlotPlace: "📍 Kendi önüne veya rakibin boş slotuna konur",
    reactionPlace: "⚡ Sıran olmasa bile hasar anında oynanabilir.",
    actionPlace: "🎯 Turunda en fazla 1 Hamle Kartı oynayabilirsin.",
    howToPlayTitle: "Nasıl Oynansın?",
    howToPlayDesc:
      "Açık oynarsan herkes görür ama güçlendirilmiş etkisi çalışır; gizli oynarsan rakipler göremez.",
    playOpenOpt: "☀️ Açık Oyna (Güçlü)",
    playHiddenOpt: "🌑 Gizli Oyna (Zayıf / Blöf)",
    passOpt: "Pas Geç",
    passSub: "Hasar gerçekleşsin.",
    illusionBannerTitle: "🎩 İllüzyon — 2 Olasılıktan 1'i Gerçek!",
    illusionBannerSub: "Bu gizli kartı masadaki boş bir slota (kendin veya rakip) tıkla:",
    illusionOr: "veya",
    illusionWaiting: "⏳ İllüzyonist gizli kartını yerleştiriyor...",
    illusionHintTitle: "🎩 İllüzyonist'in Gizli Kartı",
    illusionHintDesc:
      "Bu kapalı kart şu iki durum kartından biri (hangisinin gerçek olduğunu sen bile kesin bilmiyorsun!):",
  },
  en: {
    menu: "Menu",
    roundWord: "Round",
    logBtn: "📜 Log",
    gameMode: "Game Mode",
    soloMode: "🤖 Solo vs Bots",
    onlineMode: "🌐 Online Room",
    playerCount: "Players",
    homeBtn: "🏠 Home",
    newRoundBtn: "🔄 New Round",
    inviteLinkBtn: "🔗 Invite Link",
    rulesBtn: "⚙️ Settings",
    galleryBtn: "📖 Rules",
    darkTheme: "🌙 Dark Theme",
    lightTheme: "☀️ Light Theme",
    langBtn: "🌐 Türkçe",
    homeBadge: "v0.6 • 3–6 PLAYER CARD GAME",
    homeTitle: "🐨 KOALA BLUFF",
    homeSub:
      "Reverse-rule tabletop game: <b>first to lose all 4 HP wins!</b> Bluff, set traps, and outsmart your friends.",
    homeSoloTitle: "Play vs Bots",
    homeSoloDesc: "Jump straight onto the 3D table against smart koala bots.",
    tableLabel: "Table:",
    roundsLabel: "Rounds:",
    heroesLabel: "Heroes:",
    botDiffLabel: "Bots:",
    setBotDiff: "🤖 Bot Difficulty",
    diffEasy: "Easy",
    diffNormal: "Normal",
    on: "On",
    off: "Off",
    startSoloBtn: "▶ Play Solo",
    homeMultiTitle: "Multiplayer",
    homeMultiDesc: "Create a room, share the invite link, and play with friends.",
    homeMultiInfo: "3–6 friends + optional bots",
    enterOnlineBtn: "🚪 Online Room",
    onlineTitle: "🐨 Play Online with Friends",
    backBtn: "← Back",
    onlineDesc:
      "3–6 player reverse-rule Koala Bluff: <b>first to 0 HP wins!</b> Create a room, share the link, or fill empty seats with bots.",
    namePlaceholder: "Your nickname (e.g. Alex)",
    createRoomBtn: "✨ Create New Room",
    orJoin: "— or join an existing room —",
    codePlaceholder: "Room Code (e.g. K7M2)",
    joinBtn: "🚪 Join",
    roomCodeLabel: "ROOM CODE",
    copyLinkBtn: "🔗 Copy Link",
    playersLabel: "Players",
    addBotBtn: "+ 🤖 Add Bot",
    remBotBtn: "- 🤖 Remove Bot",
    waitHostMsg: "⏳ Waiting for host to start the game...",
    roundCountLabel: "Total Rounds",
    statusLimitChip: "1 Status Play",
    actionLimitChip: "1 Action Play",
    nextRoundBtn: "🔄 Next Round",
    newSeriesBtn: "🏆 Start New Series",
    endTurnBtn: "End Turn ▶",
    cancelBtn: "Cancel",
    drawerTitle: "📜 Table Info",
    lobbyScoreTitle: "🏆 Lobby Score",
    resetBtn: "Reset",
    chatTitle: "💬 Bluff Chat",
    chatPlaceholder: "Type a message...",
    sendBtn: "Send",
    matchLogTitle: "📜 Match Log",
    gotItBtn: "Got it",
    settingsTitle: "⚙️ Rules & Balance Settings",
    settingsNote: "Changes take effect when a <b>New Round</b> starts.",
    setHp: "Starting / Max HP",
    setCap: "Single-Hit Damage Cap",
    setToplu: "Mass Strike Damage",
    setArming: "Arming Rule (1 turn)",
    setTiebreak: "Simultaneous Death Tiebreak",
    setWinnerK1: "Previous Winner Starts K1",
    setSelfClear: "Self-Clear Own Slot",
    setTotalRounds: "Lobby Total Rounds",
    setHeroes: "Heroes",
    closeBtn: "Close",
    saveApplyBtn: "Save & Apply",
    heroPickTitle: "🦸 Choose Your Hero",
    heroPickSub: "Pick 1 of 2 random heroes to use their special skill this round.",
    discoverTitle: "✨ Wisher — Discover a Card",
    discoverSub: "Choose 1 of these 3 cards to add to your hand (others shuffle back).",
    newCardTag: "NEW CARD",
    hiddenCard: "Hidden Card",
    hiddenBarrier: "🛡️ Hidden Shield",
    clearSlotBtn: "🗑️ Clear Slot",
    pausedPrompt: "⏸ Game paused (Menu open)",
    waitingHeroPick: "⏳ Other players are choosing heroes...",
    chooseHeroPrompt: "🦸 Choose your hero...",
    discoverPrompt: "✨ Wisher: Pick 1 of 3 cards!",
    yourTurnPrompt: "Your turn! Play up to 1 Status + 1 Action card, then end your turn.",
    reactPromptMe: "🎩 REACTION: You can play Draw Instead!",
    reactWindowWaiting: "⏳ Reaction window...",
    reactModalTitle: "🎩 Reaction: Draw Instead!",
    reactMultiTitle: "🎩 Mass Strike — Who to Protect?",
    reactMultiSub: "Select players to protect up to your Draw Instead count (max {max}):",
    reactConfirmBtn: "🎩 Protect Selected",
    reactProtectNoneBtn: "Protect Nobody (Pass)",
    reactPlaySingleBtn: "🎩 Play Draw Instead",
    reactLethalTag: "⚠️ LETHAL!",
    passiveSkill: "Passive Skill",
    passiveTag: "Passive",
    chargesLeft: "Charges",
    noCharges: "Out of Charges",
    playedVerb: "played",
    placedOpenVerb: "placed open",
    placedHiddenVerb: "placed hidden",
    discardedVerb: "discarded",
    clearedVerb: "removed",
    revealedPop: "Revealed",
    destroyedPop: "Destroyed!",
    connected: "● Online",
    disconnected: "○ Offline",
    youTag: "(You)",
    personSuffix: "Players",
    roundSuffix: "Rounds",
    hpUnit: "HP",
    deckCountLabel: "In Deck",
    openStrong: "☀️ Open (Strong):",
    hiddenWeak: "🌑 Hidden (Weak / Bluff):",
    currentStatus: "📌 Current State:",
    effectLabel: "📜 Effect:",
    selfOnlyPlace: "📍 Placed on your own slot only",
    anySlotPlace: "📍 Placed on your own or any empty opponent slot",
    reactionPlace: "⚡ Can be played out of turn when damage occurs.",
    actionPlace: "🎯 You may play up to 1 Action card per turn.",
    howToPlayTitle: "How to Play?",
    howToPlayDesc:
      "Play Open for its stronger effect (everyone sees it), or Hidden to bluff (weaker effect).",
    playOpenOpt: "☀️ Play Open (Strong)",
    playHiddenOpt: "🌑 Play Hidden (Weak / Bluff)",
    passOpt: "Pass",
    passSub: "Let the damage happen.",
    illusionBannerTitle: "🎩 Illusion — 1 of These 2 Is Real!",
    illusionBannerSub: "Click any empty slot on the table (yours or an opponent's) to place it:",
    illusionOr: "or",
    illusionWaiting: "⏳ Illusionist is placing a mystery card...",
    illusionHintTitle: "🎩 Illusionist's Mystery Card",
    illusionHintDesc:
      "This hidden card is one of these two status cards (even you don't know for sure which one is real!):",
  },
} as const;

export type I18nKey = keyof (typeof STRINGS)["tr"];

export function t(key: I18nKey): string {
  return STRINGS[currentLang][key];
}
