"use strict";
/**
 * Koala Blöf — Çevrimiçi Çok Oyunculu Sunucu (v0.5)
 * Sıfır harici bağımlılık (HTTP + SSE + JSON API).
 * Çalıştır: node server/index.js  (varsayılan port: 3000)
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = parseInt(process.env.PORT || "3000", 10);
const ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.resolve(ROOT, "dist");
const ASSETS_CARDS_DIR = path.resolve(ROOT, "assets", "cards");
const FEEDBACK_HTML = path.resolve(ROOT, "preview", "feedback.html");
const RULES_HTML = path.resolve(ROOT, "preview", "kart-galerisi.html");

class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "UserError";
    this.status = status;
  }
}

function stripControlChars(str, keepNewlines = false) {
  const s = String(str || "");
  if (keepNewlines) {
    return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  }
  return s.replace(/[\u0000-\u001F\u007F]/g, "");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const CARD_DEFS = {
  hasar:        { id: "hasar",        name: "Hasar",        group: "action", count: 4 },
  cifte_hasar:  { id: "cifte_hasar",  name: "Çifte Hasar",  group: "action", count: 2 },
  toplu_hasar:  { id: "toplu_hasar",  name: "Toplu Hasar",  group: "action", count: 3 },
  sifa:         { id: "sifa",         name: "Şifa",         group: "action", count: 3 },
  kart_cek:     { id: "kart_cek",     name: "Kart Çek",     group: "action", count: 5 },
  yerine_cek:   { id: "yerine_cek",   name: "Yerine Çek",   group: "action", count: 3, isReaction: true },
  ac:           { id: "ac",           name: "Aç",           group: "action", count: 3 },
  yok_et:       { id: "yok_et",       name: "Yok Et",       group: "action", count: 4 },
  takas:        { id: "takas",        name: "Takas",        group: "action", count: 5 },
  bak:          { id: "bak",          name: "Bak",          group: "action", count: 2 },
  hirsiz:       { id: "hirsiz",       name: "Hırsız",       group: "action", count: 2 },
  kaydir:       { id: "kaydir",       name: "Kaydır",       group: "action", count: 2 },
  sustur:       { id: "sustur",       name: "Sustur",       group: "action", count: 3 },
  kaotik_donusum:{ id: "kaotik_donusum",name: "Kaotik Dönüşüm",group: "action", count: 2 },
  kopyala:      { id: "kopyala",      name: "Kopyala",      group: "action", count: 2 },
  sorgu:        { id: "sorgu",        name: "Sorgu",        group: "action", count: 2 },
  kiskirt:      { id: "kiskirt",      name: "Kışkırt",      group: "action", count: 2 },

  fedai:        { id: "fedai",        name: "Fedai",        group: "status", count: 3, selfOnly: true,  needsTarget: true },
  kefil:        { id: "kefil",        name: "Kefil",        group: "status", count: 3, selfOnly: true,  needsTarget: true },
  saatli_bomba: { id: "saatli_bomba", name: "Saatli Bomba", group: "status", count: 3, selfOnly: true },
  paratoner:    { id: "paratoner",    name: "Paratoner",    group: "status", count: 3, selfOnly: true },
  tuzak:        { id: "tuzak",        name: "Tuzak",        group: "status", count: 3, selfOnly: false },
  kalkan_duvari:{ id: "kalkan_duvari",name: "Kalkan Duvarı",group: "status", count: 3, selfOnly: false },
  sahte:        { id: "sahte",        name: "Sahte",        group: "status", count: 4, selfOnly: false, hiddenOnly: true },
  vadeli_cekim: { id: "vadeli_cekim", name: "Vadeli Çekim", group: "status", count: 2, selfOnly: true },
  ikiz:         { id: "ikiz",         name: "İkiz",         group: "status", count: 2, selfOnly: true,  needsTarget: true },
  bumerang:     { id: "bumerang",     name: "Bumerang",     group: "status", count: 2, selfOnly: true },
};

const STATUS_IDS = new Set(
  Object.values(CARD_DEFS).filter(d => d.group === "status").map(d => d.id)
);

const HERO_POOL = ["koruyucu", "illuzyonist", "dilekci", "istifci", "doktor", "copcu", "diplomat"];
const HERO_INITIAL_CHARGES = {
  koruyucu: 1,
  illuzyonist: 2,
  dilekci: 1,
  istifci: 2,
  doktor: 1,
  copcu: 1,
  diplomat: 1,
};
const HERO_NAMES = {
  koruyucu: "Koruyucu",
  illuzyonist: "İllüzyonist",
  dilekci: "Dilekçi",
  istifci: "İstifçi",
  doktor: "Doktor",
  copcu: "Çöpçü",
  diplomat: "Diplomat",
};
const ILLUSION_POOL = ["saatli_bomba", "paratoner", "vadeli_cekim", "kalkan_duvari", "tuzak", "sahte", "bumerang"];

const BOT_NAMES = ["Bambu (Bot)", "Okaliptüs (Bot)", "Pofuduk (Bot)", "Miskin (Bot)", "Uykucu (Bot)"];
const DISCARD_ORDER = [
  "sahte", "bak", "ac", "sorgu", "hirsiz", "kaydir", "kaotik_donusum",
  "sifa", "sustur", "vadeli_cekim", "kart_cek", "tuzak", "kalkan_duvari",
  "kefil", "ikiz", "bumerang", "kiskirt", "paratoner", "fedai",
  "toplu_hasar", "hasar", "cifte_hasar", "kopyala", "takas", "yok_et",
  "yerine_cek", "saatli_bomba"
];
const HAND_LIMIT = 5;
const REACT_TIMEOUT_MS = 5000;
const REACT_MIN_DELAY_MS = 1200;
const PROVOKE_TIMEOUT_MS = 15000;

const rooms = new Map();

function genCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? genCode() : code;
}

function genToken() {
  return crypto.randomBytes(12).toString("hex");
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function rollIllusionPair() {
  const pool = shuffle([...ILLUSION_POOL]);
  return [pool[0], pool[1]];
}

function makeStatusCard(cid, strong, placer, target, cfg) {
  return {
    id: cid,
    strong: !!strong,
    visible: !!strong,
    placer,
    known: new Set(),
    spent: false,
    armed: !cfg.arming,
    target: target ?? null,
    counter: 0,
    charges: cid === "kalkan_duvari" ? (strong ? 2 : 1) : 0,
    mutedBy: null,
    illusionOwner: null,
    illusionPair: null,
  };
}

function seenBy(c, p) {
  return c && (c.visible || c.placer === p || c.known.has(p));
}

function isActive(c, cfg) {
  return c && !c.spent && c.mutedBy === null && (c.armed || !cfg.arming);
}

// === ROOM CLASS ===
class Room {
  constructor(code, hostName) {
    this.code = code;
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.cfg = { maxHp: 4, cap: 3, dmgToplu: 1, arming: true, tiebreak: "cur", winnerStartsK1: true, selfClear: true, totalRounds: 10, heroesEnabled: true, botDifficulty: "normal" };
    this.matchRound = 0;
    this.members = []; // { id, token, name, isBot, connected, wins }
    this.hostId = null;
    this.nextStarterId = null;
    this.clients = new Map(); // token -> Set<res>
    this.chat = [];
    this.G = null;
    this.reactSeq = 0;
    this.pendingReact = null;
    this.provokeSeq = 0;
    this.provokeTimer = null;
    this.provokeWaiter = null;
    this.botTimer = null;

    const host = this.addMember(hostName, false);
    this.hostId = host.id;
  }

  touch() { this.lastActivity = Date.now(); }

  addMember(name, isBot) {
    const clean = stripControlChars(name, false).trim().slice(0, 18) || "Koala";
    const m = {
      id: "p_" + crypto.randomBytes(4).toString("hex"),
      token: isBot ? null : genToken(),
      name: clean,
      isBot: !!isBot,
      connected: !!isBot,
      wins: 0,
    };
    this.members.push(m);
    this.touch();
    return m;
  }

  findByToken(token) {
    return this.members.find(m => m.token && m.token === token) || null;
  }

  addLog(msg, cls = "") {
    if (!this.G) return;
    this.G.logs.unshift({ msg, cls });
    if (this.G.logs.length > 80) this.G.logs.pop();
  }

  addChat(sender, text) {
    const clean = stripControlChars(text, false).trim().slice(0, 140);
    if (!clean) return;
    this.chat.unshift({ sender, text: clean, ts: Date.now() });
    if (this.chat.length > 50) this.chat.pop();
    this.touch();
    this.broadcast();
  }

  getHandLimit(seat) {
    return this.G && this.G.heroId[seat] === "istifci" ? 6 : HAND_LIMIT;
  }

  clearPendingReact() {
    if (this.pendingReact) {
      const pr = this.pendingReact;
      this.pendingReact = null;
      if (!pr.resolved) {
        pr.resolved = true;
        if (pr.timeoutTimer) { clearTimeout(pr.timeoutTimer); pr.timeoutTimer = null; }
        if (pr.minDelayTimer) { clearTimeout(pr.minDelayTimer); pr.minDelayTimer = null; }
        pr.resolve(new Map());
      }
    }
  }

  clearPendingProvoke() {
    if (this.provokeTimer) {
      clearTimeout(this.provokeTimer);
      this.provokeTimer = null;
    }
    if (this.G) {
      this.G.pendingProvoke = null;
    }
    if (this.provokeWaiter) {
      const w = this.provokeWaiter;
      this.provokeWaiter = null;
      w.resolve();
    }
  }

  destroy() {
    clearTimeout(this.botTimer);
    this.botTimer = null;
    this.clearPendingProvoke();
    this.G = null;
    this.clearPendingReact();
  }

  serializePendingReact(viewerSeat) {
    const pr = this.pendingReact;
    if (!pr) return null;
    if (viewerSeat >= 0 && pr.eligibleSeats.has(viewerSeat) && !pr.responses.has(viewerSeat)) {
      return {
        id: pr.id,
        isMulti: pr.isMulti,
        forMe: true,
        maxPicks: pr.maxPicksBySeat.get(viewerSeat) || 0,
        targets: pr.targets.map(t => ({ ...t })),
        expiresAt: pr.expiresAt,
      };
    }
    return {
      id: pr.id,
      isMulti: pr.isMulti,
      forMe: false,
      maxPicks: 0,
      targets: [],
      expiresAt: pr.expiresAt,
    };
  }

  serializeFor(member) {
    const myId = member ? member.id : null;
    const base = {
      code: this.code,
      hostId: this.hostId,
      myId,
      cfg: this.cfg,
      matchRound: this.matchRound,
      members: this.members.map(m => ({ id: m.id, name: m.name, isBot: m.isBot, connected: m.connected, wins: m.wins })),
      chat: this.chat,
      phase: this.G ? (this.G.winner !== null ? "ended" : "playing") : "lobby",
      game: null,
    };
    if (!this.G) return base;

    const G = this.G;
    const mySeat = G.seats.findIndex(s => s.id === myId);
    base.game = {
      n: G.n,
      mySeat,
      cur: G.cur,
      turns: G.turns,
      round: Math.max(1, Math.floor((G.turns - 1) / G.n) + 1),
      matchRound: this.matchRound,
      totalRounds: this.cfg.totalRounds,
      seriesFinished: G.winner !== null && this.matchRound >= this.cfg.totalRounds,
      deckCount: G.deck.length,
      discardCount: G.discard.length,
      topDiscard: G.discard.length ? G.discard[G.discard.length - 1] : null,
      lastActionDiscard: G.lastActionDiscard,
      usedStatus: G.usedStatus,
      usedAction: G.usedAction,
      awaitingDiscard: G.awaitingDiscard,
      busy: G.busy,
      winner: G.winner,
      winnerName: G.winner !== null ? G.seats[G.winner].name : null,
      cause: G.cause,
      logs: G.logs,
      myHand: mySeat >= 0 ? [...G.hand[mySeat]] : [],
      myHandLimit: mySeat >= 0 ? this.getHandLimit(mySeat) : HAND_LIMIT,
      heroPickPhase: G.heroPickPhase,
      myHeroChoices: mySeat >= 0 && G.heroChoices[mySeat] ? [...G.heroChoices[mySeat]] : [],
      pendingDiscover: G.pendingDiscover && G.pendingDiscover.seat === mySeat
        ? { seat: G.pendingDiscover.seat, options: [...G.pendingDiscover.options] }
        : null,
      pendingIllusion: G.pendingIllusion
        ? {
            seat: G.pendingIllusion.seat,
            options: G.pendingIllusion.seat === mySeat ? [...G.pendingIllusion.options] : [],
          }
        : null,
      pendingScavenge: G.pendingScavenge && G.pendingScavenge.seat === mySeat
        ? { seat: G.pendingScavenge.seat, options: [...G.pendingScavenge.options] }
        : null,
      pendingProvoke: G.pendingProvoke
        ? {
            id: G.pendingProvoke.id,
            caster: G.pendingProvoke.caster,
            casterName: G.pendingProvoke.casterName,
            target: G.pendingProvoke.target,
            targetName: G.pendingProvoke.targetName,
            forMe: G.pendingProvoke.target === mySeat,
            canDiscard: G.pendingProvoke.canDiscard,
            expiresAt: G.pendingProvoke.expiresAt,
          }
        : null,
      pendingReact: this.serializePendingReact(mySeat),
      seats: G.seats.map((s, i) => {
        const c = G.slot[i];
        let slotView = null;
        if (c && !c.spent) {
          const vis = mySeat >= 0 && seenBy(c, mySeat);
          const illusionHints =
            !vis && mySeat >= 0 && c.illusionOwner === mySeat && c.illusionPair && c.illusionPair.length === 2
              ? [...c.illusionPair]
              : null;
          slotView = {
            known: vis,
            visible: c.visible,
            strong: c.visible ? c.strong : (vis ? c.strong : null),
            id: vis ? c.id : null,
            armed: c.armed,
            muted: c.mutedBy !== null,
            counter: vis ? c.counter : null,
            charges: vis ? c.charges : null,
            target: vis ? c.target : null,
            targetName: (vis && c.target !== null) ? G.seats[c.target].name : null,
            illusionHints,
          };
        }
        return {
          seat: i,
          id: s.id,
          name: s.name,
          isBot: s.isBot,
          hp: G.hp[i],
          handCount: G.hand[i].length,
          slot: slotView,
          heroId: G.heroId[i],
          heroCharges: G.heroCharges[i],
          heroUsedThisTurn: G.heroUsedThisTurn[i],
          hasHiddenBarrier: Boolean(mySeat >= 0 && G.heroBarrier[i] && G.heroBarrier[i].placer === mySeat),
        };
      }),
    };
    return base;
  }

  broadcast() {
    for (const [token, resSet] of this.clients.entries()) {
      const m = this.findByToken(token);
      if (!m) continue;
      const payload = `data: ${JSON.stringify(this.serializeFor(m))}\n\n`;
      for (const res of resSet) {
        try { res.write(payload); } catch (_) {}
      }
    }
  }

  // === GAME ENGINE ===
  startGame() {
    if (this.members.length < 3 || this.members.length > 6) {
      throw new UserError("Oyunu başlatmak için 3–6 oyuncu (veya bot) gerekir.");
    }
    clearTimeout(this.botTimer);
    this.botTimer = null;
    this.clearPendingReact();
    this.clearPendingProvoke();

    if (this.matchRound >= this.cfg.totalRounds || this.matchRound === 0) {
      this.matchRound = 1;
      for (const m of this.members) m.wins = 0;
      this.nextStarterId = null;
    } else {
      this.matchRound += 1;
    }

    const n = this.members.length;
    let startIdx = 0;
    if (this.cfg.winnerStartsK1 && this.nextStarterId) {
      const idx = this.members.findIndex(m => m.id === this.nextStarterId);
      if (idx >= 0) startIdx = idx;
    }
    const seats = this.members.map((_, i) => this.members[(startIdx + i) % n]);

    const deck = [];
    for (const def of Object.values(CARD_DEFS)) {
      for (let i = 0; i < def.count; i++) deck.push(def.id);
    }
    shuffle(deck);

    const heroChoices = Array.from({ length: n }, () => []);
    const heroId = Array(n).fill(null);
    const heroCharges = Array(n).fill(0);
    let heroPickPhase = false;

    if (this.cfg.heroesEnabled) {
      for (let i = 0; i < n; i++) {
        const pool = shuffle([...HERO_POOL]);
        heroChoices[i] = [pool[0], pool[1]];
        if (seats[i].isBot) {
          const chosen = heroChoices[i][0];
          heroId[i] = chosen;
          heroCharges[i] = HERO_INITIAL_CHARGES[chosen];
        }
      }
      heroPickPhase = heroId.some(h => h === null);
    }

    this.G = {
      n,
      seats,
      deck,
      discard: [],
      lastActionDiscard: null,
      hp: Array(n).fill(this.cfg.maxHp),
      hand: Array.from({ length: n }, () => [deck.pop(), deck.pop(), deck.pop(), deck.pop()]),
      slot: Array(n).fill(null),
      cur: 0,
      turns: 0,
      usedStatus: false,
      usedAction: false,
      extraActions: 0,
      playedAnyCardThisTurn: false,
      istifciBonusChecked: false,
      awaitingDiscard: false,
      pendingArm: [],
      winner: null,
      cause: null,
      lastCause: {},
      logs: [],
      busy: false,
      heroPickPhase,
      heroChoices,
      heroId,
      heroCharges,
      heroUsedThisTurn: Array(n).fill(false),
      heroBarrier: Array(n).fill(null),
      pendingDiscover: null,
      pendingIllusion: null,
      pendingScavenge: null,
      pendingProvoke: null,
    };

    this.addLog(`Yeni el başladı (${n} kişi). K1: ${seats[0].name}`, "turn");
    this.broadcast();
    if (!heroPickPhase) {
      this.beginTurn();
    }
  }

  pickHero(me, heroId) {
    const G = this.G;
    if (!G || !G.heroPickPhase || G.winner !== null) throw new UserError("Kahraman seçim aşamasında değilsin.");
    if (me < 0 || me >= G.n) throw new UserError("Geçersiz koltuk.");
    if (G.heroId[me] !== null) throw new UserError("Kahramanını zaten seçtin.");
    if (!G.heroChoices[me].includes(heroId)) throw new UserError("Geçersiz kahraman seçimi.");
    this.touch();

    G.heroId[me] = heroId;
    G.heroCharges[me] = HERO_INITIAL_CHARGES[heroId];
    this.addLog(`🦸 ${G.seats[me].name} kahramanını seçti: ${HERO_NAMES[heroId] || heroId}.`, "turn");

    if (G.heroId.every(h => h !== null)) {
      G.heroPickPhase = false;
      this.broadcast();
      this.beginTurn();
    } else {
      this.broadcast();
    }
  }

  placeIllusionCard(me, targetSeat, options, realCid) {
    const G = this.G;
    const card = makeStatusCard(realCid, false, -1, null, this.cfg);
    card.illusionOwner = me;
    card.illusionPair = [...options];
    G.slot[targetSeat] = card;
    if (this.cfg.arming) G.pendingArm.push(card);
    G.playedAnyCardThisTurn = true;
    const where = targetSeat === me ? "kendi önüne" : `${G.seats[targetSeat].name} önüne`;
    this.addLog(`🎩 ${G.seats[me].name} (İllüzyonist), ${where} gizli bir illüzyon kartı koydu!`);
    this.broadcast();
  }

  useHeroSkill(me, arg) {
    const G = this.G;
    if (
      !G ||
      G.winner !== null ||
      G.busy ||
      G.heroPickPhase ||
      G.pendingDiscover ||
      G.pendingIllusion ||
      G.pendingScavenge ||
      G.pendingProvoke ||
      this.pendingReact ||
      G.awaitingDiscard ||
      G.cur !== me
    ) {
      throw new UserError("Şu an kahraman yeteneği kullanamazsın.");
    }
    const hid = G.heroId[me];
    if (!hid) throw new UserError("Aktif kahramanın yok.");
    if (G.heroUsedThisTurn[me]) throw new UserError("Bu tur kahraman yeteneğini zaten kullandın.");
    this.touch();

    if (hid === "koruyucu") {
      if (G.heroCharges[me] <= 0) throw new UserError("Koruyucu hakkın kalmadı.");
      const targetSeat = Number(arg);
      if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= G.n) {
        throw new UserError("Geçersiz hedef koltuk.");
      }
      G.heroBarrier[targetSeat] = { placer: me };
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.addLog(`🛡️ ${G.seats[me].name} (Koruyucu) gizli bir kalkan yerleştirdi.`);
      this.broadcast();
      return true;
    }

    if (hid === "illuzyonist") {
      if (G.heroCharges[me] <= 0) throw new UserError("İllüzyonist hakkın kalmadı.");
      if (G.pendingIllusion) throw new UserError("Zaten bekleyen bir illüzyon seçimin var.");
      if (!G.slot.some(s => s === null)) throw new UserError("Masada boş slot yok.");
      const options = rollIllusionPair();
      const realCid = options[Math.random() < 0.5 ? 0 : 1];
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      if (!G.seats[me].isBot) {
        G.pendingIllusion = { seat: me, options, realCid };
        this.addLog(`🎩 ${G.seats[me].name} (İllüzyonist) 2 gizli olasılık çekti...`);
        this.broadcast();
        return true;
      }
      const emptySlots = Array.from({ length: G.n }, (_, i) => i).filter(i => G.slot[i] === null);
      const targetSeat =
        Number.isInteger(Number(arg)) && emptySlots.includes(Number(arg))
          ? Number(arg)
          : emptySlots[Math.floor(Math.random() * emptySlots.length)];
      this.placeIllusionCard(me, targetSeat, options, realCid);
      return true;
    }

    if (hid === "dilekci") {
      if (G.heroCharges[me] <= 0) throw new UserError("Dilekçi hakkın kalmadı.");
      const handIdx = Number(arg);
      if (!Number.isInteger(handIdx) || handIdx < 0 || handIdx >= G.hand[me].length) {
        throw new UserError("Elinden geçerli bir kart seç.");
      }
      const [returned] = G.hand[me].splice(handIdx, 1);
      G.deck.push(returned);
      shuffle(G.deck);

      const options = [];
      for (let k = 0; k < 3 && G.deck.length > 0; k++) {
        options.push(G.deck.pop());
      }
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;

      if (options.length === 0) {
        this.broadcast();
        return true;
      }

      if (!G.seats[me].isBot) {
        G.pendingDiscover = { seat: me, options };
        this.addLog(`✨ ${G.seats[me].name} (Dilekçi) desteden 3 kart arasından seçim yapıyor...`);
        this.broadcast();
      } else {
        G.hand[me].push(options[0]);
        for (let k = 1; k < options.length; k++) G.deck.push(options[k]);
        shuffle(G.deck);
        this.addLog(`✨ ${G.seats[me].name} (Dilekçi) desteden yeni bir kart diledi.`);
        this.broadcast();
      }
      return true;
    }

    if (hid === "doktor") {
      if (G.heroCharges[me] <= 0) throw new UserError("Doktor hakkın kalmadı.");
      if (G.hp[me] >= this.cfg.maxHp) throw new UserError("Canın zaten dolu.");
      const before = G.hp[me];
      G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
      if (G.usedAction) {
        G.usedAction = false;
      } else {
        G.extraActions += 1;
      }
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.addLog(`🩺 ${G.seats[me].name} (Doktor) kendine +1 can verdi (${before} → ${G.hp[me]}) ve +1 ek hamle hakkı kazandı!`);
      this.broadcast();
      return true;
    }

    if (hid === "copcu") {
      if (G.heroCharges[me] <= 0) throw new UserError("Çöpçü hakkın kalmadı.");
      if (G.discard.length === 0) throw new UserError("Çöp yığınında kart yok.");
      const options = G.discard.slice(-3).reverse();
      if (!G.seats[me].isBot) {
        G.pendingScavenge = { seat: me, options };
        this.addLog(`♻️ ${G.seats[me].name} (Çöpçü) çöpteki son kartları inceliyor...`);
        this.broadcast();
        return true;
      }
      const rawIdx = Number(arg);
      const choiceIdx = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
      const chosen = options[choiceIdx];
      const startIdx = Math.max(0, G.discard.length - 3);
      for (let i = G.discard.length - 1; i >= startIdx; i--) {
        if (G.discard[i] === chosen) {
          G.discard.splice(i, 1);
          break;
        }
      }
      G.hand[me].push(chosen);
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.addLog(`♻️ ${G.seats[me].name} (Çöpçü) çöpten ${CARD_DEFS[chosen].name} kartını geri aldı!`);
      this.broadcast();
      return true;
    }

    if (hid === "diplomat") {
      if (G.heroCharges[me] <= 0) throw new UserError("Diplomat hakkın kalmadı.");
      if (!Array.isArray(arg) || arg.length !== 2) throw new UserError("İki farklı koltuk seçmelisin.");
      const seatA = Number(arg[0]);
      const seatB = Number(arg[1]);
      if (
        !Number.isInteger(seatA) ||
        !Number.isInteger(seatB) ||
        seatA < 0 ||
        seatA >= G.n ||
        seatB < 0 ||
        seatB >= G.n ||
        seatA === seatB ||
        (G.slot[seatA] === null && G.slot[seatB] === null)
      ) {
        throw new UserError("En az biri dolu iki farklı koltuk seçmelisin.");
      }
      [G.slot[seatA], G.slot[seatB]] = [G.slot[seatB], G.slot[seatA]];
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.addLog(`🤝 ${G.seats[me].name} (Diplomat), ${G.seats[seatA].name} ↔ ${G.seats[seatB].name} slotlarını takas etti!`);
      this.broadcast();
      return true;
    }

    throw new UserError("Bu kahramanın aktif yeteneği yok.");
  }

  resolveDiscover(me, choiceIdx) {
    const G = this.G;
    if (!G || !G.pendingDiscover || G.pendingDiscover.seat !== me) {
      throw new UserError("Bekleyen Dilekçi seçimin yok.");
    }
    if (G.winner !== null || G.busy || G.pendingProvoke || this.pendingReact) {
      throw new UserError("Şu an seçim yapamazsın.");
    }
    const { options } = G.pendingDiscover;
    if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= options.length) {
      throw new UserError("Geçersiz seçim.");
    }
    this.touch();
    const chosen = options[choiceIdx];
    G.hand[me].push(chosen);
    for (let i = 0; i < options.length; i++) {
      if (i !== choiceIdx) G.deck.push(options[i]);
    }
    shuffle(G.deck);
    G.pendingDiscover = null;
    this.addLog(`✨ ${G.seats[me].name} (Dilekçi) dileğini seçti!`);
    this.broadcast();
  }

  resolveIllusion(me, targetSeat) {
    const G = this.G;
    if (!G || !G.pendingIllusion || G.pendingIllusion.seat !== me) {
      throw new UserError("Bekleyen İllüzyonist seçimin yok.");
    }
    if (G.winner !== null || G.busy || G.pendingProvoke || this.pendingReact) {
      throw new UserError("Şu an illüzyon yerleştiremezsin.");
    }
    if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= G.n || G.slot[targetSeat] !== null) {
      throw new UserError("Boş bir slot seçmelisin.");
    }
    this.touch();
    const { options, realCid } = G.pendingIllusion;
    G.pendingIllusion = null;
    this.placeIllusionCard(me, targetSeat, options, realCid);
  }

  resolveScavenge(me, choiceIdx) {
    const G = this.G;
    if (!G || !G.pendingScavenge || G.pendingScavenge.seat !== me) {
      throw new UserError("Bekleyen Çöpçü seçimin yok.");
    }
    if (G.winner !== null || G.busy || G.pendingProvoke || this.pendingReact) {
      throw new UserError("Şu an çöpten kart alamazsın.");
    }
    const { options } = G.pendingScavenge;
    if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= options.length) {
      throw new UserError("Geçersiz seçim.");
    }
    this.touch();
    const chosen = options[choiceIdx];
    const startIdx = Math.max(0, G.discard.length - 3);
    for (let i = G.discard.length - 1; i >= startIdx; i--) {
      if (G.discard[i] === chosen) {
        G.discard.splice(i, 1);
        break;
      }
    }
    G.hand[me].push(chosen);
    G.heroCharges[me] -= 1;
    G.heroUsedThisTurn[me] = true;
    G.pendingScavenge = null;
    this.addLog(`♻️ ${G.seats[me].name} (Çöpçü) çöpten ${CARD_DEFS[chosen].name} kartını geri aldı!`);
    this.broadcast();
  }

  drawCards(p, k) {
    const G = this.G;
    for (let i = 0; i < k; i++) {
      if (G.deck.length === 0) {
        if (G.discard.length === 0) return;
        G.deck = shuffle([...G.discard]);
        G.discard = [];
        this.addLog("🔄 Deste bitti! Çöp karıştırıldı, herkes 1 can kaybetti.", "hit");
        for (let q = 0; q < G.n; q++) {
          G.hp[q] -= 1;
          G.lastCause[q] = "deste_bitti";
        }
      }
      G.hand[p].push(G.deck.pop());
    }
  }

  cleanupSlots() {
    const G = this.G;
    for (let p = 0; p < G.n; p++) {
      if (G.slot[p] && G.slot[p].spent) {
        G.discard.push(G.slot[p].id);
        G.slot[p] = null;
      }
    }
  }

  checkEnd() {
    const G = this.G;
    if (!G || G.winner !== null) return true;
    const order = this.cfg.tiebreak === "seat"
      ? Array.from({ length: G.n }, (_, i) => i)
      : Array.from({ length: G.n }, (_, off) => (G.cur + off) % G.n);
    for (const p of order) {
      if (G.hp[p] <= 0) {
        G.winner = p;
        G.cause = G.lastCause[p] || "hasar";
        G.busy = false;
        this.clearPendingProvoke();
        const winMember = G.seats[p];
        winMember.wins += 1;
        this.nextStarterId = winMember.id;
        this.addLog(`🏆 ${winMember.name} 0 cana düşerek oyunu KAZANDI! (${G.cause})`, "win");
        this.broadcast();
        return true;
      }
    }
    return false;
  }

  async beginTurn() {
    const G = this.G;
    if (!G || G.winner !== null) return;
    const me = G.cur;
    G.turns += 1;
    G.usedStatus = false;
    G.usedAction = false;
    G.extraActions = 0;
    G.playedAnyCardThisTurn = false;
    G.istifciBonusChecked = false;
    G.awaitingDiscard = false;
    G.pendingDiscover = null;
    G.pendingIllusion = null;
    G.pendingScavenge = null;
    this.clearPendingProvoke();
    G.heroUsedThisTurn[me] = false;
    G.busy = true;

    const rnd = Math.floor((G.turns - 1) / G.n) + 1;
    if (me === 0) this.addLog(`━━ TUR ${rnd} ━━`, "turn");

    for (let i = 0; i < G.n; i++) {
      if (G.slot[i] && G.slot[i].mutedBy === me) G.slot[i].mutedBy = null;
    }

    const sc = G.slot[me];
    if (sc && sc.id === "saatli_bomba" && isActive(sc, this.cfg)) {
      sc.counter += 1;
      this.addLog(`⏱️ ${G.seats[me].name} önündeki Saatli Bomba: ${sc.counter}/2`, "hit");
      if (sc.counter >= 2) {
        sc.visible = true;
        sc.spent = true;
        const bdmg = sc.strong ? this.cfg.maxHp : 3;
        this.addLog(`💣 ${G.seats[me].name} önündeki Saatli Bomba patladı! (${bdmg} hasar)`, "hit");
        await this.applyHit(me, bdmg, null, false, "bomba", sc.strong);
        if (!this.G || this.G !== G) return;
        this.cleanupSlots();
      }
    }
    if (this.checkEnd()) return;

    const vc = G.slot[me];
    if (vc && vc.id === "vadeli_cekim" && isActive(vc, this.cfg)) {
      vc.counter += 1;
      if (vc.counter >= 1) {
        vc.visible = true;
        vc.spent = true;
        const cnt = vc.strong ? 3 : 2;
        this.addLog(`⏳ ${G.seats[me].name} önündeki Vadeli Çekim açıldı! (+${cnt} kart)`, "turn");
        this.drawCards(me, cnt);
        this.cleanupSlots();
      }
    }
    if (this.checkEnd()) return;

    this.drawCards(me, 1);
    if (this.checkEnd()) return;

    G.busy = false;
    this.broadcast();

    if (G.seats[me].isBot) {
      this.botTimer = setTimeout(() => this.runBotTurn(me), 650);
    }
  }

  openReactionWindow(G, pendingHits, isMulti) {
    const targets = pendingHits.map(h => ({
      hitIdx: h.hitIdx,
      victim: h.victim,
      victimName: G.seats[h.victim].name,
      victimHp: G.hp[h.victim],
      amt: h.amt,
    }));

    const eligibleSeats = new Set();
    const maxPicksBySeat = new Map();
    for (let s = 0; s < G.n; s++) {
      if (G.seats[s].isBot) continue;
      const count = G.hand[s].filter(c => c === "yerine_cek").length;
      if (count > 0) {
        eligibleSeats.add(s);
        maxPicksBySeat.set(s, Math.min(count, pendingHits.length));
      }
    }

    const id = `react_${Date.now()}_${++this.reactSeq}`;
    const hasEligibleHuman = eligibleSeats.size > 0;
    const durationMs = hasEligibleHuman
      ? REACT_TIMEOUT_MS
      : (REACT_MIN_DELAY_MS + Math.floor(Math.random() * 500));

    return new Promise(resolve => {
      const startedAt = Date.now();
      const expiresAt = startedAt + durationMs;
      const pr = {
        id,
        isMulti,
        targets,
        eligibleSeats,
        maxPicksBySeat,
        responses: new Map(),
        startedAt,
        expiresAt,
        minDelayMs: REACT_MIN_DELAY_MS,
        timeoutTimer: null,
        minDelayTimer: null,
        resolved: false,
        finish: null,
        resolve,
      };
      pr.finish = () => {
        if (pr.resolved) return;
        pr.resolved = true;
        if (pr.timeoutTimer) { clearTimeout(pr.timeoutTimer); pr.timeoutTimer = null; }
        if (pr.minDelayTimer) { clearTimeout(pr.minDelayTimer); pr.minDelayTimer = null; }
        if (this.pendingReact === pr) {
          this.pendingReact = null;
        }
        resolve(pr.responses);
      };
      pr.timeoutTimer = setTimeout(() => pr.finish(), durationMs);
      this.pendingReact = pr;
      this.broadcast();
    });
  }

  submitReact(member, rawTargets) {
    if (!this.pendingReact || !this.G) throw new UserError("Bekleyen tepki yok.");
    const pr = this.pendingReact;
    const seat = this.G.seats.findIndex(s => s.id === member.id);
    if (seat < 0 || !pr.eligibleSeats.has(seat)) throw new UserError("Bu tepki sana ait değil.");
    if (pr.responses.has(seat)) throw new UserError("Tepkini zaten gönderdin.");
    this.touch();

    const maxPicks = pr.maxPicksBySeat.get(seat) || 0;
    const maxHitIdx = pr.targets.length - 1;
    const sanitized = [];
    const seen = new Set();
    if (Array.isArray(rawTargets)) {
      for (const raw of rawTargets) {
        const idx = Number(raw);
        if (!Number.isInteger(idx) || idx < 0 || idx > maxHitIdx) continue;
        if (seen.has(idx)) continue;
        seen.add(idx);
        sanitized.push(idx);
        if (sanitized.length >= maxPicks) break;
      }
    }

    pr.responses.set(seat, sanitized);
    this.broadcast();

    let allResponded = true;
    for (const s of pr.eligibleSeats) {
      if (!pr.responses.has(s)) {
        allResponded = false;
        break;
      }
    }
    if (allResponded) {
      if (pr.timeoutTimer) { clearTimeout(pr.timeoutTimer); pr.timeoutTimer = null; }
      const elapsed = Date.now() - pr.startedAt;
      const remainingMin = pr.minDelayMs - elapsed;
      if (remainingMin <= 0) {
        pr.finish();
      } else if (!pr.minDelayTimer) {
        pr.minDelayTimer = setTimeout(() => pr.finish(), remainingMin);
      }
    }
  }

  async resolveHitsBatch(rawHits, isMulti) {
    const G = this.G;
    if (!G || G.winner !== null) return;
    const n = G.n;

    // Stage A — Pre-Reaction Resolution
    const pendingHits = [];
    for (const raw of rawHits) {
      let v = raw.v;
      let amt = raw.amt;
      let cause = raw.cause;
      const { att, single, nocap = false } = raw;

      if (single) {
        for (let off = 0; off < n; off++) {
          const p = (G.cur + off) % n;
          const c = G.slot[p];
          if (c && c.id === "paratoner" && isActive(c, this.cfg)) {
            c.spent = true; c.visible = true;
            if (c.strong) amt += 1;
            this.addLog(`⚡ ${G.seats[p].name} Paratoner ile hasarı üzerine çekti!`, "hit");
            v = p; cause = "paratoner";
            break;
          }
        }
        const tc = G.slot[v];
        if (tc && tc.id === "tuzak" && isActive(tc, this.cfg) && att !== null && att !== v) {
          tc.spent = true; tc.visible = true;
          if (tc.strong) G.hp[v] = Math.min(this.cfg.maxHp, G.hp[v] + 1);
          this.addLog(`🪤 ${G.seats[v].name} Tuzağı hasarı ${G.seats[att].name} üzerine geri yansıttı!`, "hit");
          v = att; cause = "tuzak";
        }
      }

      const kc = G.slot[v];
      if (kc && kc.id === "kalkan_duvari" && isActive(kc, this.cfg) && kc.charges > 0) {
        kc.charges -= 1; kc.visible = true;
        if (kc.charges === 0) kc.spent = true;
        this.addLog(`🛡️ ${G.seats[v].name} Kalkan Duvarı hasarı engelledi!`, "hit");
        continue;
      }

      if (G.heroBarrier[v]) {
        G.heroBarrier[v] = null;
        this.addLog(`🛡️ Koruyucu'nun gizli kalkanı ${G.seats[v].name} oyuncusuna gelen hasarı engelledi!`, "hit");
        continue;
      }

      for (let off = 1; off < n; off++) {
        const k = (v + off) % n;
        const c = G.slot[k];
        if (c && c.id === "kefil" && isActive(c, this.cfg) && c.target === v) {
          c.spent = true; c.visible = true;
          if (c.strong) amt += 1;
          this.addLog(`📜 ${G.seats[k].name} Kefil olarak ${G.seats[v].name} yerine hasarı üstlendi!`, "hit");
          v = k; cause = "kefil";
          break;
        }
      }

      if (this.cfg.cap > 0 && !nocap) amt = Math.min(amt, this.cfg.cap);

      if (G.hp[v] - amt <= 0) {
        for (let off = 1; off < n; off++) {
          const f = (v + off) % n;
          const c = G.slot[f];
          if (c && c.id === "fedai" && isActive(c, this.cfg) && c.target === v) {
            c.visible = true; c.spent = true;
            if (c.strong) amt = G.hp[f];
            this.addLog(`🕶️ ${G.seats[f].name} Fedai olarak ${G.seats[v].name} yerine atladı!`, "hit");
            v = f; cause = "fedai";
            break;
          }
        }
      }

      pendingHits.push({
        hitIdx: pendingHits.length,
        victim: v,
        amt,
        cause,
      });
    }

    if (pendingHits.length === 0) return;

    // Stage B — Simultaneous Anonymous Reaction Window + Anti-Leak Suspense Delay
    const responses = await this.openReactionWindow(G, pendingHits, isMulti);
    if (!this.G || this.G !== G || G.winner !== null) return;

    const cancelledHitIndices = new Set();
    for (let off = 0; off < n; off++) {
      const h = (G.cur + off) % n;
      if (!G.seats[h].isBot) {
        const rawChosen = responses.get(h);
        if (!rawChosen || rawChosen.length === 0) continue;
        const maxPicks = G.hand[h].filter(c => c === "yerine_cek").length;
        const seen = new Set();
        const chosen = [];
        for (const rawIdx of rawChosen) {
          const idx = Number(rawIdx);
          if (!Number.isInteger(idx) || idx < 0 || idx >= pendingHits.length) continue;
          if (seen.has(idx)) continue;
          seen.add(idx);
          chosen.push(idx);
          if (chosen.length >= maxPicks) break;
        }
        for (const hitIdx of chosen) {
          if (cancelledHitIndices.has(hitIdx)) continue;
          const cardPos = G.hand[h].indexOf("yerine_cek");
          if (cardPos === -1) break;
          const hit = pendingHits[hitIdx];
          G.hand[h].splice(cardPos, 1);
          G.discard.push("yerine_cek");
          cancelledHitIndices.add(hitIdx);
          this.addLog(`🎩 ${G.seats[h].name} Yerine Çek oynadı! ${G.seats[hit.victim].name} hasar yerine 2 kart çekti.`, "hit");
          this.drawCards(hit.victim, 2);
        }
      } else {
        if (!G.hand[h].includes("yerine_cek")) continue;
        for (const hit of pendingHits) {
          if (cancelledHitIndices.has(hit.hitIdx)) continue;
          const cardPos = G.hand[h].indexOf("yerine_cek");
          if (cardPos === -1) break;
          if (h === hit.victim) continue;
          const isLethal = G.hp[hit.victim] - hit.amt <= 0;
          const victimIsHuman = !G.seats[hit.victim].isBot;
          const shouldReact = this.cfg.botDifficulty === "easy"
            ? (isLethal
                ? Math.random() < (victimIsHuman ? 0.35 : 0.45)
                : Math.random() < (victimIsHuman ? 0.15 : 0.2))
            : isLethal;
          if (shouldReact) {
            G.hand[h].splice(cardPos, 1);
            G.discard.push("yerine_cek");
            cancelledHitIndices.add(hit.hitIdx);
            this.addLog(
              isLethal
                ? `🎩 ${G.seats[h].name} Yerine Çek ile ${G.seats[hit.victim].name}'nin kazanmasını engelledi!`
                : `🎩 ${G.seats[h].name} Yerine Çek oynadı! ${G.seats[hit.victim].name} hasar yerine 2 kart çekti.`,
              "hit"
            );
            this.drawCards(hit.victim, 2);
          }
        }
      }
    }

    // Stage C — Apply Remaining Damage
    const ikizHits = [];
    for (const hit of pendingHits) {
      if (cancelledHitIndices.has(hit.hitIdx)) continue;
      const before = G.hp[hit.victim];
      G.hp[hit.victim] -= hit.amt;
      G.lastCause[hit.victim] = hit.cause;
      this.addLog(`💥 ${G.seats[hit.victim].name} ${hit.amt} hasar aldı (${before} → ${Math.max(0, G.hp[hit.victim])} can).`, "hit");
      if (hit.amt > 0) {
        for (let off = 1; off < n; off++) {
          const k = (hit.victim + off) % n;
          const c = G.slot[k];
          if (c && c.id === "ikiz" && isActive(c, this.cfg) && c.target === hit.victim) {
            c.visible = true;
            c.spent = true;
            const dmgIkiz = c.strong ? hit.amt : 1;
            this.addLog(`🔗 ${G.seats[k].name} önündeki İkiz tetiklendi! (${G.seats[hit.victim].name} hasar aldı → ${G.seats[k].name} ${dmgIkiz} hasar)`, "hit");
            ikizHits.push({
              v: k,
              amt: dmgIkiz,
              att: null,
              single: false,
              cause: "ikiz",
              nocap: false,
            });
          }
        }
      }
    }
    if (ikizHits.length > 0) {
      await this.resolveHitsBatch(ikizHits, ikizHits.length > 1);
    }
  }

  async applyHit(v, amt, att, single, cause, nocap = false) {
    await this.resolveHitsBatch([{ v, amt, att, single, cause, nocap }], false);
  }

  validateActionArg(me, effCid, arg) {
    const G = this.G;
    if (effCid === "hasar" || effCid === "cifte_hasar") {
      if (typeof arg !== "number" || arg < 0 || arg >= G.n || arg === me) throw new UserError("Başka bir oyuncu seç.");
    } else if (effCid === "sifa") {
      if (typeof arg !== "number" || arg < 0 || arg >= G.n || G.hp[arg] >= this.cfg.maxHp) throw new UserError("Canı eksik bir oyuncu seç.");
    } else if (effCid === "ac") {
      if (typeof arg !== "number" || !G.slot[arg] || G.slot[arg].visible) throw new UserError("Gizli bir kart seç.");
    } else if (effCid === "bak") {
      if (typeof arg !== "number" || !G.slot[arg] || seenBy(G.slot[arg], me)) throw new UserError("Bilmediğin gizli bir kart seç.");
    } else if (effCid === "yok_et" || effCid === "kaotik_donusum") {
      if (typeof arg !== "number" || arg < 0 || arg >= G.n || !G.slot[arg]) throw new UserError("Dolu bir slot seç.");
    } else if (effCid === "sustur") {
      if (typeof arg !== "number" || !G.slot[arg] || G.slot[arg].mutedBy !== null) throw new UserError("Susturulmamış bir kart seç.");
    } else if (effCid === "takas") {
      if (!Array.isArray(arg) || arg.length !== 2 || arg[0] === arg[1] || arg[0] < 0 || arg[0] >= G.n || arg[1] < 0 || arg[1] >= G.n || (!G.slot[arg[0]] && !G.slot[arg[1]])) {
        throw new UserError("En az biri dolu iki farklı oyuncu seç.");
      }
    } else if (effCid === "kaydir") {
      if (!G.slot.some(Boolean)) throw new UserError("Masada kaydırılacak kart yok.");
    } else if (effCid === "hirsiz") {
      if (typeof arg !== "number" || arg < 0 || arg >= G.n || arg === me || !G.hand[arg]?.length) throw new UserError("Elinde kart olan bir rakip seç.");
    } else if (effCid === "sorgu") {
      if (
        !arg ||
        typeof arg !== "object" ||
        !Number.isInteger(arg.target) ||
        arg.target < 0 ||
        arg.target >= G.n ||
        !G.slot[arg.target] ||
        G.slot[arg.target].visible ||
        typeof arg.guess !== "string" ||
        !STATUS_IDS.has(arg.guess)
      ) {
        throw new UserError("Gizli bir durum kartı ve geçerli bir tahmin seç.");
      }
    } else if (effCid === "kiskirt") {
      if (!Number.isInteger(arg) || arg < 0 || arg >= G.n || arg === me) {
        throw new UserError("Başka bir oyuncu seç.");
      }
    }
  }

  pickTwoWorstCardIndices(hand) {
    const ranked = hand.map((cid, idx) => {
      const r = DISCARD_ORDER.indexOf(cid);
      return { idx, rank: r >= 0 ? r : 999 };
    });
    ranked.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
    return [ranked[0].idx, ranked[1].idx];
  }

  botShouldProvokeDamage(targetSeat, caster) {
    const vBase = this.makeView(targetSeat);
    const vDmg = this.makeView(targetSeat);
    this.dryHit(vDmg, caster, 1, targetSeat, true);
    return this.evalView(vDmg, targetSeat) >= this.evalView(vBase, targetSeat) - 0.075;
  }

  applyProvokeDiscard(targetSeat, caster, indices) {
    const G = this.G;
    const sorted = [...indices].sort((a, b) => b - a);
    const discardedNames = [];
    for (const idx of sorted) {
      const [cid] = G.hand[targetSeat].splice(idx, 1);
      G.discard.push(cid);
      discardedNames.push(CARD_DEFS[cid].name);
    }
    this.addLog(`🃏 ${G.seats[targetSeat].name}, ${G.seats[caster].name}'nin Kışkırt'ına karşılık 2 kart attı (${discardedNames.join(", ")}).`);
  }

  consumeBumerangAttack(me) {
    const G = this.G;
    const bc = G.slot[me];
    if (bc && bc.id === "bumerang" && isActive(bc, this.cfg)) {
      bc.visible = true;
      bc.spent = true;
      const dmg = bc.strong ? 2 : 1;
      this.addLog(`🪃 ${G.seats[me].name} önündeki Bumerang geri tepti! (${dmg} hasar)`, "hit");
      return { v: me, amt: dmg, att: null, single: false, cause: "bumerang", nocap: false };
    }
    return null;
  }

  async resolveProvoke(me, choice, cardIndices) {
    const G = this.G;
    if (!G || !G.pendingProvoke || G.winner !== null || G.busy || this.pendingReact) {
      throw new UserError("Bekleyen kışkırtma seçimi yok.");
    }
    if (G.pendingProvoke.target !== me) {
      throw new UserError("Bu kışkırtma seçimi sana ait değil.");
    }
    if (choice !== "damage" && choice !== "discard") {
      throw new UserError("Geçersiz kışkırtma seçimi.");
    }
    this.touch();

    const { caster, target } = G.pendingProvoke;

    if (choice === "discard") {
      if (G.hand[target].length < 2) {
        throw new UserError("Elinde atacak 2 kart yok.");
      }
      let picked;
      if (cardIndices !== undefined && cardIndices !== null) {
        if (!Array.isArray(cardIndices) || cardIndices.length !== 2) {
          throw new UserError("2 farklı kart seçmelisin.");
        }
        const i0 = Number(cardIndices[0]);
        const i1 = Number(cardIndices[1]);
        if (
          !Number.isInteger(i0) ||
          !Number.isInteger(i1) ||
          i0 === i1 ||
          i0 < 0 ||
          i0 >= G.hand[target].length ||
          i1 < 0 ||
          i1 >= G.hand[target].length
        ) {
          throw new UserError("Geçersiz kart seçimi.");
        }
        picked = [i0, i1];
      } else {
        picked = this.pickTwoWorstCardIndices(G.hand[target]);
      }
      if (this.provokeTimer) { clearTimeout(this.provokeTimer); this.provokeTimer = null; }
      G.pendingProvoke = null;
      this.applyProvokeDiscard(target, caster, picked);
      this.broadcast();
      if (this.provokeWaiter) {
        const w = this.provokeWaiter;
        this.provokeWaiter = null;
        w.resolve();
      }
      return;
    }

    if (this.provokeTimer) { clearTimeout(this.provokeTimer); this.provokeTimer = null; }
    G.pendingProvoke = null;
    G.busy = true;
    this.addLog(`😤 ${G.seats[target].name} kışkırtıldı ve ${G.seats[caster].name}'ye 1 hasar vurdu!`, "hit");
    await this.applyHit(caster, 1, target, true, "kiskirt");
    if (!this.G || this.G !== G) return;
    this.cleanupSlots();
    G.busy = false;
    if (!this.checkEnd()) this.broadcast();
    if (this.provokeWaiter) {
      const w = this.provokeWaiter;
      this.provokeWaiter = null;
      w.resolve();
    }
  }

  async autoResolveProvoke(provokeId) {
    const G = this.G;
    if (!G || !G.pendingProvoke || G.pendingProvoke.id !== provokeId || G.winner !== null) return;
    if (this.provokeTimer) { clearTimeout(this.provokeTimer); this.provokeTimer = null; }
    const { caster, target } = G.pendingProvoke;
    if (G.hand[target].length < 2 || this.botShouldProvokeDamage(target, caster)) {
      G.pendingProvoke = null;
      G.busy = true;
      this.addLog(`⏱️ ${G.seats[target].name} süre dolduğu için otomatik olarak ${G.seats[caster].name}'ye 1 hasar vurdu!`, "hit");
      await this.applyHit(caster, 1, target, true, "kiskirt");
      if (!this.G || this.G !== G) return;
      this.cleanupSlots();
      G.busy = false;
      if (!this.checkEnd()) this.broadcast();
    } else {
      G.pendingProvoke = null;
      const picked = this.pickTwoWorstCardIndices(G.hand[target]);
      this.applyProvokeDiscard(target, caster, picked);
      this.broadcast();
    }
    if (this.provokeWaiter) {
      const w = this.provokeWaiter;
      this.provokeWaiter = null;
      w.resolve();
    }
  }

  async executePlay(me, cid, arg) {
    const G = this.G;
    if (
      !G ||
      G.winner !== null ||
      G.busy ||
      G.heroPickPhase ||
      G.pendingDiscover ||
      G.pendingIllusion ||
      G.pendingScavenge ||
      G.pendingProvoke ||
      this.pendingReact ||
      G.cur !== me ||
      G.awaitingDiscard
    ) {
      throw new UserError("Şu an hamle yapamazsın.");
    }
    this.touch();

    if (cid === "_clear_slot") {
      if (!this.cfg.selfClear || G.usedStatus || !G.slot[me]) throw new UserError("Slotunu şu an kaldıramazsın.");
      const removed = G.slot[me];
      G.discard.push(removed.id);
      G.slot[me] = null;
      G.usedStatus = true;
      G.playedAnyCardThisTurn = true;
      this.addLog(`🗑️ ${G.seats[me].name}, durum hakkıyla önündeki kartı kaldırdı (${CARD_DEFS[removed.id].name}).`);
      this.broadcast();
      return;
    }

    const def = CARD_DEFS[cid];
    if (!def || def.isReaction) throw new UserError("Geçersiz kart.");
    const cardIdx = G.hand[me].indexOf(cid);
    if (cardIdx === -1) throw new UserError("Bu kart elinde yok.");

    if (def.group === "status") {
      if (G.usedStatus) throw new UserError("Bu tur durum kartı hakkını kullandın.");
      const owner = Number(arg?.owner);
      const strong = def.hiddenOnly ? false : !!arg?.strong;
      const target = def.needsTarget ? Number(arg?.target) : null;
      if (owner < 0 || owner >= G.n || G.slot[owner] !== null) throw new UserError("Hedef slot dolu.");
      if (def.selfOnly && owner !== me) throw new UserError("Bu kart sadece kendi önüne konur.");
      if (def.needsTarget && (target < 0 || target >= G.n || target === me)) throw new UserError("Geçersiz hedef.");

      const c = makeStatusCard(cid, strong, me, target, this.cfg);
      G.slot[owner] = c;
      if (this.cfg.arming) G.pendingArm.push(c);
      G.hand[me].splice(cardIdx, 1);
      G.usedStatus = true;
      G.playedAnyCardThisTurn = true;
      const where = owner === me ? "kendi önüne" : `${G.seats[owner].name} önüne`;
      const mode = strong ? `AÇIK ${def.name}` : "GİZLİ bir kart";
      const tgt = (strong && target !== null) ? ` (hedef: ${G.seats[target].name})` : "";
      this.addLog(`🃏 ${G.seats[me].name}, ${where} ${mode}${tgt} koydu.`);
      this.broadcast();
      return;
    }

    if (G.usedAction) throw new UserError("Bu tur hamle kartı hakkını kullandın.");

    const effectiveCid = cid === "kopyala" ? G.lastActionDiscard : cid;
    if (!effectiveCid || effectiveCid === "kopyala" || effectiveCid === "yerine_cek") {
      throw new UserError("Kopyalanacak son hamle kartı yok.");
    }

    // Validate action targets before consuming card
    this.validateActionArg(me, effectiveCid, arg);

    G.busy = true;
    G.hand[me].splice(cardIdx, 1);
    G.discard.push(cid);
    if (cid !== "kopyala" && cid !== "yerine_cek") {
      G.lastActionDiscard = cid;
    }
    if (G.extraActions > 0) {
      G.extraActions -= 1;
    } else {
      G.usedAction = true;
    }
    G.playedAnyCardThisTurn = true;

    if (cid === "kopyala") {
      this.addLog(`🪞 ${G.seats[me].name} Kopyala ile ${CARD_DEFS[effectiveCid].name} kartını kopyaladı!`);
    }

    if (effectiveCid === "hasar") {
      this.addLog(`⚔️ ${G.seats[me].name} → ${G.seats[arg].name} (Hasar: 2)`);
      const rawHits = [{ v: arg, amt: 2, att: me, single: true, cause: "hasar", nocap: false }];
      const bumHit = this.consumeBumerangAttack(me);
      if (bumHit) rawHits.push(bumHit);
      await this.resolveHitsBatch(rawHits, rawHits.length > 1);
      if (!this.G || this.G !== G) return;
    } else if (effectiveCid === "cifte_hasar") {
      this.addLog(`⚔️ ${G.seats[me].name} → ${G.seats[arg].name} (Çifte Hasar: 3)`);
      const rawHits = [{ v: arg, amt: 3, att: me, single: true, cause: "cifte_hasar", nocap: false }];
      const bumHit = this.consumeBumerangAttack(me);
      if (bumHit) rawHits.push(bumHit);
      await this.resolveHitsBatch(rawHits, rawHits.length > 1);
      if (!this.G || this.G !== G) return;
    } else if (effectiveCid === "toplu_hasar") {
      this.addLog(`🌩️ ${G.seats[me].name} Toplu Hasar (${this.cfg.dmgToplu}) oynadı!`);
      const rawHits = [];
      for (let off = 0; off < G.n; off++) {
        rawHits.push({
          v: (me + off) % G.n,
          amt: this.cfg.dmgToplu,
          att: me,
          single: false,
          cause: "toplu_hasar",
          nocap: false,
        });
      }
      const bumHit = this.consumeBumerangAttack(me);
      if (bumHit) rawHits.push(bumHit);
      await this.resolveHitsBatch(rawHits, true);
      if (!this.G || this.G !== G) return;
    } else if (effectiveCid === "sifa") {
      const before = G.hp[arg];
      G.hp[arg] = Math.min(this.cfg.maxHp, G.hp[arg] + 1);
      this.addLog(`💚 ${G.seats[me].name}, ${G.seats[arg].name}'ye Şifa attı (${before} → ${G.hp[arg]}).`);
      const bc = G.slot[me];
      if (bc && bc.id === "bumerang" && isActive(bc, this.cfg) && bc.strong) {
        bc.visible = true;
        bc.spent = true;
        const bBefore = G.hp[me];
        G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
        this.addLog(`🪃 ${G.seats[me].name} önündeki Açık Bumerang Şifa'yı geri yansıttı! (${bBefore} → ${G.hp[me]} can)`);
      }
    } else if (effectiveCid === "kart_cek") {
      this.drawCards(me, 2);
      this.addLog(`📚 ${G.seats[me].name} 2 kart çekti.`);
    } else if (effectiveCid === "yok_et") {
      this.addLog(`🔨 ${G.seats[me].name}, ${G.seats[arg].name} önündeki kartı yok etti.`);
      G.slot[arg].spent = true;
    } else if (effectiveCid === "kaotik_donusum") {
      const oldSlot = G.slot[arg];
      if (oldSlot) {
        G.discard.push(oldSlot.id);
        G.slot[arg] = null;
      }
      let foundIdx = -1;
      for (let i = G.deck.length - 1; i >= 0; i--) {
        if (CARD_DEFS[G.deck[i]].group === "status") {
          foundIdx = i;
          break;
        }
      }
      if (foundIdx !== -1) {
        const [foundId] = G.deck.splice(foundIdx, 1);
        const foundDef = CARD_DEFS[foundId];
        let foundTarget = null;
        if (foundDef.needsTarget) {
          const others = Array.from({ length: G.n }, (_, i) => i).filter(i => i !== arg);
          foundTarget = others[Math.floor(Math.random() * others.length)];
        }
        const newCard = makeStatusCard(foundId, false, -1, foundTarget, this.cfg);
        G.slot[arg] = newCard;
        if (this.cfg.arming) G.pendingArm.push(newCard);
        this.addLog(`🌀 ${G.seats[me].name}, ${G.seats[arg].name} önündeki kartı Kaotik Dönüşüm ile gizli bir durum kartına dönüştürdü!`);
      } else {
        this.addLog(`🌀 ${G.seats[me].name}, ${G.seats[arg].name} önündeki kartı Kaotik Dönüşüm ile yok etti (destede durum kartı kalmadı).`);
      }
    } else if (effectiveCid === "takas") {
      const [i, j] = arg;
      [G.slot[i], G.slot[j]] = [G.slot[j], G.slot[i]];
      this.addLog(`🔀 ${G.seats[me].name}, ${G.seats[i].name} ↔ ${G.seats[j].name} kartlarını takas etti.`);
    } else if (effectiveCid === "kaydir") {
      const old = [...G.slot];
      G.slot = old.map((_, i) => old[(i - 1 + G.n) % G.n]);
      this.addLog(`➡️ ${G.seats[me].name} Kaydır oynadı! Tüm slotlar saat yönünde kaydı.`);
    } else if (effectiveCid === "sustur") {
      G.slot[arg].mutedBy = me;
      this.addLog(`🤫 ${G.seats[me].name}, ${G.seats[arg].name} önündeki kartı 1 tur susturdu.`);
    } else if (effectiveCid === "bak") {
      G.slot[arg].known.add(me);
      this.addLog(`🔭 ${G.seats[me].name}, ${G.seats[arg].name} önündeki gizli karta baktı.`);
    } else if (effectiveCid === "ac") {
      G.slot[arg].visible = true;
      this.addLog(`🔦 ${G.seats[me].name}, ${G.seats[arg].name} önündeki gizli kartı açtı: ${CARD_DEFS[G.slot[arg].id].name}!`);
    } else if (effectiveCid === "hirsiz") {
      const idx = Math.floor(Math.random() * G.hand[arg].length);
      const stolen = G.hand[arg].splice(idx, 1)[0];
      G.hand[me].push(stolen);
      this.addLog(`🦝 ${G.seats[me].name}, ${G.seats[arg].name} elinden 1 kart çaldı.`);
    } else if (effectiveCid === "sorgu") {
      const { target, guess } = arg;
      const sc = G.slot[target];
      if (sc && sc.id === guess) {
        sc.visible = true;
        sc.spent = true;
        const before = G.hp[target];
        G.hp[target] = Math.min(this.cfg.maxHp, G.hp[target] + 1);
        this.addLog(`🕵️ ${G.seats[me].name} Sorgu ile ${G.seats[target].name} önündeki kartı BİLDİ (${CARD_DEFS[sc.id].name})! Kart yok edildi ve ${G.seats[target].name} +1 can aldı (${before} → ${G.hp[target]}).`);
      } else {
        const before = G.hp[me];
        G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
        this.addLog(`🕵️ ${G.seats[me].name} Sorgu ile ${G.seats[target].name} için "${CARD_DEFS[guess].name}" tahmin etti ama YANILDI! ${G.seats[me].name} +1 can aldı (${before} → ${G.hp[me]}).`);
      }
    } else if (effectiveCid === "kiskirt") {
      const target = arg;
      if (G.hand[target].length < 2) {
        this.addLog(`😤 ${G.seats[me].name}, ${G.seats[target].name}'yi Kışkırttı! Yeterli kartı yok, zorunlu 1 hasar vurdu.`, "hit");
        await this.applyHit(me, 1, target, true, "kiskirt");
        if (!this.G || this.G !== G) return;
      } else if (G.seats[target].isBot) {
        if (this.botShouldProvokeDamage(target, me)) {
          this.addLog(`😤 ${G.seats[me].name}, ${G.seats[target].name}'yi Kışkırttı! ${G.seats[target].name} 1 hasar vurmayı seçti.`, "hit");
          await this.applyHit(me, 1, target, true, "kiskirt");
          if (!this.G || this.G !== G) return;
        } else {
          const picked = this.pickTwoWorstCardIndices(G.hand[target]);
          this.applyProvokeDiscard(target, me, picked);
        }
      } else {
        const provokeId = `provoke_${Date.now()}_${++this.provokeSeq}`;
        G.pendingProvoke = {
          id: provokeId,
          caster: me,
          casterName: G.seats[me].name,
          target,
          targetName: G.seats[target].name,
          canDiscard: true,
          expiresAt: Date.now() + PROVOKE_TIMEOUT_MS,
        };
        let resolveWaiter;
        const promise = new Promise(res => { resolveWaiter = res; });
        this.provokeWaiter = { promise, resolve: resolveWaiter };
        this.provokeTimer = setTimeout(() => { void this.autoResolveProvoke(provokeId); }, PROVOKE_TIMEOUT_MS);
        this.addLog(`😤 ${G.seats[me].name}, ${G.seats[target].name}'yi Kışkırttı! Seçim bekleniyor...`);
      }
    }

    this.cleanupSlots();
    G.busy = false;
    if (!this.checkEnd()) this.broadcast();
  }

  endTurn(me) {
    const G = this.G;
    if (
      !G ||
      G.winner !== null ||
      G.busy ||
      G.heroPickPhase ||
      G.pendingDiscover ||
      G.pendingIllusion ||
      G.pendingScavenge ||
      G.pendingProvoke ||
      this.pendingReact ||
      G.cur !== me
    ) {
      throw new UserError("Sıra sende değil.");
    }
    this.touch();

    if (!G.istifciBonusChecked) {
      G.istifciBonusChecked = true;
      if (G.heroId[me] === "istifci" && (!G.usedStatus || !G.usedAction) && G.heroCharges[me] > 0) {
        G.heroCharges[me] -= 1;
        this.drawCards(me, 1);
        this.addLog(`🎒 ${G.seats[me].name} (İstifçi) kullanmadığı hak için +1 kart çekti (kalan: ${G.heroCharges[me]}).`);
        if (this.checkEnd()) return;
      }
    }

    const limit = this.getHandLimit(me);
    if (!G.seats[me].isBot && G.hand[me].length > limit) {
      G.awaitingDiscard = true;
      this.broadcast();
      return;
    }
    while (G.hand[me].length > limit) {
      let discarded = false;
      for (const d of DISCARD_ORDER) {
        const idx = G.hand[me].indexOf(d);
        if (idx !== -1) {
          G.hand[me].splice(idx, 1);
          G.discard.push(d);
          discarded = true;
          break;
        }
      }
      if (!discarded) {
        G.discard.push(G.hand[me].pop());
      }
    }
    for (const c of G.pendingArm) c.armed = true;
    G.pendingArm = [];
    G.awaitingDiscard = false;
    G.cur = (me + 1) % G.n;
    this.broadcast();
    this.beginTurn();
  }

  discardCard(me, index) {
    const G = this.G;
    if (
      !G ||
      !G.awaitingDiscard ||
      G.busy ||
      G.pendingDiscover ||
      G.pendingIllusion ||
      G.pendingScavenge ||
      G.pendingProvoke ||
      this.pendingReact ||
      G.cur !== me
    ) {
      throw new UserError("Şu an kart atma aşamasında değilsin.");
    }
    if (index < 0 || index >= G.hand[me].length) throw new UserError("Geçersiz kart.");
    const [cid] = G.hand[me].splice(index, 1);
    G.discard.push(cid);
    this.addLog(`🗑️ ${G.seats[me].name} el limitinden dolayı 1 kart attı.`);
    const limit = this.getHandLimit(me);
    if (G.hand[me].length <= limit) {
      this.endTurn(me);
    } else {
      this.broadcast();
    }
  }

  // === BOT AI ===
  makeView(me) {
    const G = this.G;
    return {
      n: G.n, cur: G.cur, hp: [...G.hp],
      slot: G.slot.map(c => (c && !c.spent && seenBy(c, me))
        ? { ...c, known: new Set(c.known), illusionPair: c.illusionPair ? [...c.illusionPair] : null }
        : null),
      heroBarrier: G.heroBarrier.map(b => Boolean(b && b.placer === me)),
    };
  }
  evalView(v, me) {
    const order = this.cfg.tiebreak === "seat"
      ? Array.from({ length: v.n }, (_, i) => i)
      : Array.from({ length: v.n }, (_, off) => (v.cur + off) % v.n);
    for (const p of order) if (v.hp[p] <= 0) return p === me ? 10 : -10;
    let sum = 0; const W = [];
    for (let p = 0; p < v.n; p++) {
      let c = this.cfg.maxHp - v.hp[p];
      const k = v.slot[p];
      if (k && !k.spent) {
        const m = k.mutedBy !== null ? 0.3 : 1.0;
        if (k.id === "saatli_bomba") {
          const dmg = k.strong ? this.cfg.maxHp : 3;
          const eff = Math.min(dmg, v.hp[p]);
          c += (eff + (eff >= v.hp[p] ? 1.5 : 0)) * (0.6 + 0.2 * k.counter) * m;
        } else if (k.id === "kalkan_duvari") c -= 0.5 * k.charges * m;
        else if (k.id === "tuzak") c -= 0.4 * m;
        else if (k.id === "paratoner") c += (k.strong ? 0.5 : 0.4) * m;
        else if (k.id === "fedai") c += ((k.strong ? 0.5 : 0.25) + 0.1 * (this.cfg.maxHp - v.hp[k.target])) * m;
        else if (k.id === "kefil") c += 0.4 * m;
        else if (k.id === "ikiz") {
          const tHp = k.target !== null && k.target >= 0 && k.target < v.n ? v.hp[k.target] : this.cfg.maxHp;
          c += ((k.strong ? 0.52 : 0.30) + 0.08 * (this.cfg.maxHp - tHp)) * m;
        } else if (k.id === "bumerang") c += (k.strong ? 0.55 : 0.32) * m;
        else if (k.id === "vadeli_cekim") c += (k.strong ? 0.22 : 0.15) * m;
        c -= 0.03;
      }
      const w = Math.exp(1.5 * c); W.push(w); sum += w;
    }
    return W[me] / sum;
  }
  evalExpectedCard(me, slotP, pair) {
    let total = 0;
    for (const cid of pair) {
      const v = this.makeView(me);
      v.slot[slotP] = makeStatusCard(cid, false, -1, null, this.cfg);
      total += this.evalView(v, me);
    }
    return total / pair.length;
  }
  dryHit(v, target, amt, att, single) {
    const n = v.n;
    if (single) {
      for (let off = 0; off < n; off++) {
        const p = (v.cur + off) % n; const c = v.slot[p];
        if (c && c.id === "paratoner" && isActive(c, this.cfg)) { c.spent = true; if (c.strong) amt += 1; target = p; break; }
      }
      const tc = v.slot[target];
      if (tc && tc.id === "tuzak" && isActive(tc, this.cfg) && att !== null && att !== target) {
        tc.spent = true; if (tc.strong) v.hp[target] = Math.min(this.cfg.maxHp, v.hp[target] + 1); target = att;
      }
    }
    const kc = v.slot[target];
    if (kc && kc.id === "kalkan_duvari" && isActive(kc, this.cfg) && kc.charges > 0) {
      kc.charges -= 1; if (kc.charges === 0) kc.spent = true; return;
    }
    if (v.heroBarrier[target]) {
      v.heroBarrier[target] = false;
      return;
    }
    for (let off = 1; off < n; off++) {
      const k = (target + off) % n; const c = v.slot[k];
      if (c && c.id === "kefil" && isActive(c, this.cfg) && c.target === target) { c.spent = true; if (c.strong) amt += 1; target = k; break; }
    }
    if (this.cfg.cap > 0) amt = Math.min(amt, this.cfg.cap);
    if (v.hp[target] - amt <= 0) {
      for (let off = 1; off < n; off++) {
        const f = (target + off) % n; const c = v.slot[f];
        if (c && c.id === "fedai" && isActive(c, this.cfg) && c.target === target) { c.spent = true; if (c.strong) amt = v.hp[f]; target = f; break; }
      }
    }
    v.hp[target] -= amt;
    if (amt > 0) {
      for (let off = 1; off < n; off++) {
        const k = (target + off) % n;
        const c = v.slot[k];
        if (c && c.id === "ikiz" && isActive(c, this.cfg) && c.target === target) {
          c.spent = true;
          const dmgIkiz = c.strong ? amt : 1;
          this.dryHit(v, k, dmgIkiz, null, false);
        }
      }
    }
  }
  dryPlay(v, me, cid, arg) {
    if (cid === "_clear_slot") { v.slot[me] = null; return; }
    const d = CARD_DEFS[cid];
    if (d.group === "status") { v.slot[arg.owner] = makeStatusCard(cid, arg.strong, me, arg.target, this.cfg); return; }
    if (cid === "kopyala") {
      const last = this.G?.lastActionDiscard;
      if (last && last !== "kopyala" && last !== "yerine_cek") this.dryPlay(v, me, last, arg);
      return;
    }
    if (cid === "hasar" || cid === "cifte_hasar" || cid === "toplu_hasar") {
      const bc = v.slot[me];
      let bumDmg = 0;
      if (bc && bc.id === "bumerang" && isActive(bc, this.cfg)) {
        bc.spent = true;
        bumDmg = bc.strong ? 2 : 1;
      }
      if (cid === "hasar") this.dryHit(v, arg, 2, me, true);
      else if (cid === "cifte_hasar") this.dryHit(v, arg, 3, me, true);
      else { for (let off = 0; off < v.n; off++) this.dryHit(v, (me + off) % v.n, this.cfg.dmgToplu, me, false); }
      if (bumDmg > 0) this.dryHit(v, me, bumDmg, null, false);
    } else if (cid === "sifa") {
      v.hp[arg] = Math.min(this.cfg.maxHp, v.hp[arg] + 1);
      const bc = v.slot[me];
      if (bc && bc.id === "bumerang" && isActive(bc, this.cfg) && bc.strong) {
        bc.spent = true;
        v.hp[me] = Math.min(this.cfg.maxHp, v.hp[me] + 1);
      }
    } else if (cid === "yok_et" && v.slot[arg]) v.slot[arg].spent = true;
    else if (cid === "kaotik_donusum" && v.slot[arg]) v.slot[arg] = null;
    else if (cid === "takas") { const [i, j] = arg; [v.slot[i], v.slot[j]] = [v.slot[j], v.slot[i]]; }
    else if (cid === "kaydir") { const old = [...v.slot]; v.slot = old.map((_, i) => old[(i - 1 + v.n) % v.n]); }
    else if (cid === "sustur" && v.slot[arg]) v.slot[arg].mutedBy = me;
    else if (cid === "sorgu") {
      const sc = v.slot[arg.target];
      if (sc && sc.id === arg.guess) {
        sc.spent = true;
        v.hp[arg.target] = Math.min(this.cfg.maxHp, v.hp[arg.target] + 1);
      } else if (sc) {
        v.hp[me] = Math.min(this.cfg.maxHp, v.hp[me] + 1);
      }
    } else if (cid === "kiskirt") {
      const G = this.G;
      if (!G || G.hand[arg].length < 2) {
        this.dryHit(v, me, 1, arg, true);
      } else {
        const vDmg = {
          n: v.n,
          cur: v.cur,
          hp: [...v.hp],
          slot: v.slot.map(c => c ? { ...c, known: new Set(c.known), illusionPair: c.illusionPair ? [...c.illusionPair] : null } : null),
          heroBarrier: [...v.heroBarrier],
        };
        this.dryHit(vDmg, me, 1, arg, true);
        if (this.evalView(vDmg, arg) >= this.evalView(v, arg) - 0.075) {
          this.dryHit(v, me, 1, arg, true);
        }
      }
    }
  }
  pickSorguGuess(me, target) {
    const G = this.G;
    const c = G.slot[target];
    if (seenBy(c, me)) return c.id;
    if (c.illusionOwner === me && c.illusionPair && c.illusionPair.length > 0) {
      return c.illusionPair[Math.floor(Math.random() * c.illusionPair.length)];
    }
    const counts = new Map();
    for (const sid of STATUS_IDS) counts.set(sid, CARD_DEFS[sid].count);
    for (const cid of G.discard) {
      if (counts.has(cid)) counts.set(cid, Math.max(0, counts.get(cid) - 1));
    }
    for (const cid of G.hand[me]) {
      if (counts.has(cid)) counts.set(cid, Math.max(0, counts.get(cid) - 1));
    }
    for (let p = 0; p < G.n; p++) {
      const sc = G.slot[p];
      if (sc && !sc.spent && seenBy(sc, me) && counts.has(sc.id)) {
        counts.set(sc.id, Math.max(0, counts.get(sc.id) - 1));
      }
    }
    if (c.placer !== target && c.placer >= 0) {
      for (const sid of STATUS_IDS) {
        if (CARD_DEFS[sid].selfOnly) counts.set(sid, 0);
      }
    }
    let bestWeight = -1;
    let bestIds = [];
    for (const [sid, w] of counts.entries()) {
      if (w > bestWeight) { bestWeight = w; bestIds = [sid]; }
      else if (w === bestWeight) { bestIds.push(sid); }
    }
    if (bestIds.length === 0 || bestWeight <= 0) return "sahte";
    return bestIds[Math.floor(Math.random() * bestIds.length)];
  }
  pushActionCandidates(me, playCid, effCid, hiddenUnk, cands) {
    const G = this.G;
    const limit = this.getHandLimit(me);
    if (effCid === "hasar" || effCid === "cifte_hasar") {
      for (let p = 0; p < G.n; p++) if (p !== me) cands.push({ cid: playCid, arg: p, bonus: 0 });
    } else if (effCid === "toplu_hasar") cands.push({ cid: playCid, arg: null, bonus: 0 });
    else if (effCid === "sifa") { for (let p = 0; p < G.n; p++) if (G.hp[p] < this.cfg.maxHp) cands.push({ cid: playCid, arg: p, bonus: 0 }); }
    else if (effCid === "kart_cek") { if (G.hand[me].length <= limit - 1) cands.push({ cid: playCid, arg: null, bonus: 0.003 }); }
    else if (effCid === "ac" || effCid === "bak") { if (hiddenUnk.length) cands.push({ cid: playCid, arg: hiddenUnk[Math.floor(Math.random() * hiddenUnk.length)], bonus: effCid === "bak" ? 0.002 : 0.0015 }); }
    else if (effCid === "yok_et" || effCid === "sustur") {
      for (let p = 0; p < G.n; p++) {
        const c = G.slot[p];
        if (seenBy(c, me) && !(effCid === "sustur" && c.mutedBy !== null)) cands.push({ cid: playCid, arg: p, bonus: 0 });
      }
    } else if (effCid === "kaotik_donusum") {
      for (let p = 0; p < G.n; p++) if (G.slot[p]) cands.push({ cid: playCid, arg: p, bonus: 0.002 });
    } else if (effCid === "takas") {
      for (let i = 0; i < G.n; i++) for (let j = i + 1; j < G.n; j++) if (G.slot[i] || G.slot[j]) cands.push({ cid: playCid, arg: [i, j], bonus: 0 });
    } else if (effCid === "kaydir") { if (G.slot.some(Boolean)) cands.push({ cid: playCid, arg: null, bonus: 0 }); }
    else if (effCid === "hirsiz") { for (let p = 0; p < G.n; p++) if (p !== me && G.hand[p].length) cands.push({ cid: playCid, arg: p, bonus: 0.002 }); }
    else if (effCid === "sorgu") {
      for (let p = 0; p < G.n; p++) {
        const c = G.slot[p];
        if (!c || c.visible) continue;
        const guess = this.pickSorguGuess(me, p);
        if (seenBy(c, me)) {
          cands.push({ cid: playCid, arg: { target: p, guess }, bonus: 0 });
        } else {
          const bonus = G.hp[me] >= this.cfg.maxHp ? 0.004 : -0.015;
          cands.push({ cid: playCid, arg: { target: p, guess }, bonus });
        }
      }
    } else if (effCid === "kiskirt") {
      for (let p = 0; p < G.n; p++) if (p !== me) cands.push({ cid: playCid, arg: p, bonus: 0.002 });
    }
  }
  botChoose(me, phase) {
    const G = this.G;
    const uniq = [...new Set(G.hand[me])];
    const cands = [];
    if (phase === "status") {
      if (this.cfg.selfClear && G.slot[me]) {
        const mySlot = G.slot[me];
        let clearBonus = seenBy(mySlot, me) ? 0 : 0.01;
        if (
          !seenBy(mySlot, me) &&
          mySlot.illusionOwner === me &&
          mySlot.illusionPair &&
          mySlot.illusionPair.length === 2
        ) {
          const emptyVal = this.evalView(this.makeView(me), me);
          const keepVal = this.evalExpectedCard(me, me, mySlot.illusionPair);
          clearBonus = emptyVal - keepVal;
        }
        cands.push({ cid: "_clear_slot", arg: null, bonus: clearBonus });
      }
      for (const cid of uniq) {
        const d = CARD_DEFS[cid];
        if (d.group !== "status") continue;
        const owners = d.selfOnly ? (G.slot[me] ? [] : [me]) : Array.from({ length: G.n }, (_, i) => i).filter(i => !G.slot[i]);
        const modes = d.hiddenOnly ? [false] : [true, false];
        const targets = d.needsTarget ? Array.from({ length: G.n }, (_, i) => i).filter(i => i !== me) : [null];
        for (const owner of owners) for (const strong of modes) for (const target of targets) {
          cands.push({ cid, arg: { owner, strong, target }, bonus: 0 });
        }
      }
    } else {
      const hiddenUnk = Array.from({ length: G.n }, (_, i) => i).filter(i => G.slot[i] && !seenBy(G.slot[i], me));
      for (const cid of uniq) {
        const d = CARD_DEFS[cid];
        if (d.group !== "action" || d.isReaction) continue;
        if (cid === "kopyala") {
          if (G.lastActionDiscard && G.lastActionDiscard !== "kopyala" && G.lastActionDiscard !== "yerine_cek") {
            this.pushActionCandidates(me, "kopyala", G.lastActionDiscard, hiddenUnk, cands);
          }
        } else {
          this.pushActionCandidates(me, cid, cid, hiddenUnk, cands);
        }
      }
    }
    if (cands.length === 0) return null;

    if (this.cfg.botDifficulty === "easy") {
      const humanSeats = [];
      for (let i = 0; i < G.n; i++) {
        if (i !== me && !G.seats[i].isBot) humanSeats.push(i);
      }
      const targetHuman =
        humanSeats.length > 0 ? humanSeats[Math.floor(Math.random() * humanSeats.length)] : -1;

      const scored = cands.map(cd => {
        const v = this.makeView(me);
        this.dryPlay(v, me, cd.cid, cd.arg);
        return {
          cd,
          sc: this.evalView(v, me) + cd.bonus,
          humanSc: targetHuman >= 0 ? this.evalView(v, targetHuman) : 0,
        };
      });

      // Low-probability (~10%) subtle human-favorable blunder in Easy mode
      if (targetHuman >= 0 && Math.random() < 0.1) {
        const baseHuman = this.evalView(this.makeView(me), targetHuman);
        const allowLethalHelp = Math.random() < 0.35;
        const helpful = scored
          .filter(
            x =>
              x.humanSc > baseHuman + 0.008 &&
              (allowLethalHelp || x.humanSc < 9.5)
          )
          .sort((a, b) => b.humanSc - a.humanSc);
        if (helpful.length > 0) {
          const top = helpful.slice(0, Math.min(3, helpful.length));
          return top[Math.floor(Math.random() * top.length)].cd;
        }
      }

      const winCands = scored.filter(x => x.sc >= 9.5);
      if (winCands.length > 0) {
        if (Math.random() >= 0.4) {
          return winCands[Math.floor(Math.random() * winCands.length)].cd;
        }
      } else if (Math.random() < 0.25) {
        return null;
      }

      let pool = scored;
      if (Math.random() < 0.7) {
        const safeCands = scored.filter(x => x.sc > -9.5);
        if (safeCands.length > 0) pool = safeCands;
      }

      if (Math.random() < 0.65) {
        return pool[Math.floor(Math.random() * pool.length)].cd;
      }

      let bestNoisy = -Infinity;
      let bestCands = [];
      for (const item of pool) {
        const noisy = item.sc + (Math.random() - 0.5) * 0.28;
        if (noisy > bestNoisy + 1e-6) {
          bestNoisy = noisy;
          bestCands = [item.cd];
        } else if (noisy >= bestNoisy - 1e-6) {
          bestCands.push(item.cd);
        }
      }
      return bestCands.length > 0 ? bestCands[Math.floor(Math.random() * bestCands.length)] : null;
    }

    const base = this.evalView(this.makeView(me), me);
    let bestSc = -Infinity;
    let bestList = [];
    for (const cd of cands) {
      const v = this.makeView(me);
      this.dryPlay(v, me, cd.cid, cd.arg);
      const sc = this.evalView(v, me) + cd.bonus;
      if (sc > bestSc + 1e-6) {
        bestSc = sc;
        bestList = [cd];
      } else if (sc >= bestSc - 1e-6) {
        bestList.push(cd);
      }
    }
    if (bestList.length === 0 || bestSc <= base + 1e-9) return null;
    return bestList[Math.floor(Math.random() * bestList.length)];
  }

  async runBotTurn(me) {
    const G = this.G;
    if (!G || G.winner !== null || G.cur !== me) return;
    try {
      const isEasy = this.cfg.botDifficulty === "easy";
      let didHero = false;
      const hid = G.heroId[me];
      if (this.cfg.heroesEnabled && hid && !G.heroUsedThisTurn[me]) {
        if (hid === "koruyucu" && G.heroCharges[me] > 0) {
          if (isEasy && Math.random() < 0.5) {
            const randTarget = Math.floor(Math.random() * G.n);
            didHero = this.useHeroSkill(me, randTarget);
          } else {
            let lowestHp = Infinity;
            let lowestOpps = [];
            for (let p = 0; p < G.n; p++) {
              if (p === me) continue;
              if (G.hp[p] < lowestHp) {
                lowestHp = G.hp[p];
                lowestOpps = [p];
              } else if (G.hp[p] === lowestHp) {
                lowestOpps.push(p);
              }
            }
            if (lowestOpps.length > 0 && lowestHp <= Math.max(2, this.cfg.maxHp - 1)) {
              const target = lowestOpps[Math.floor(Math.random() * lowestOpps.length)];
              didHero = this.useHeroSkill(me, target);
            }
          }
        } else if (hid === "illuzyonist" && G.heroCharges[me] > 0) {
          const emptySlots = Array.from({ length: G.n }, (_, i) => i).filter(i => G.slot[i] === null);
          if (emptySlots.length > 0) {
            if (isEasy) {
              if (Math.random() < 0.55) {
                const pair = rollIllusionPair();
                const realCid = pair[Math.random() < 0.5 ? 0 : 1];
                const targetSeat = emptySlots[Math.floor(Math.random() * emptySlots.length)];
                G.heroCharges[me] -= 1;
                G.heroUsedThisTurn[me] = true;
                this.placeIllusionCard(me, targetSeat, pair, realCid);
                didHero = true;
              }
            } else {
              const pair = rollIllusionPair();
              const base = this.evalView(this.makeView(me), me);
              let bestSc = -Infinity;
              let bestSlots = [];
              for (const p of emptySlots) {
                const sc = this.evalExpectedCard(me, p, pair);
                if (sc > bestSc + 1e-6) {
                  bestSc = sc;
                  bestSlots = [p];
                } else if (sc >= bestSc - 1e-6) {
                  bestSlots.push(p);
                }
              }
              if (bestSlots.length > 0 && bestSc > base + 1e-9) {
                const targetSeat = bestSlots[Math.floor(Math.random() * bestSlots.length)];
                const realCid = pair[Math.random() < 0.5 ? 0 : 1];
                G.heroCharges[me] -= 1;
                G.heroUsedThisTurn[me] = true;
                this.placeIllusionCard(me, targetSeat, pair, realCid);
                didHero = true;
              }
            }
          }
        } else if (hid === "dilekci" && G.heroCharges[me] > 0 && G.hand[me].length > 0) {
          if (isEasy) {
            if (Math.random() < 0.6) {
              const randIdx = Math.floor(Math.random() * G.hand[me].length);
              didHero = this.useHeroSkill(me, randIdx);
            }
          } else {
            const lowIdx = G.hand[me].findIndex(c => c === "sahte" || c === "bak");
            if (lowIdx >= 0) didHero = this.useHeroSkill(me, lowIdx);
          }
        } else if (hid === "copcu" && G.heroCharges[me] > 0 && G.discard.length > 0) {
          const opts = G.discard.slice(-3).reverse();
          let bestIdx = 0;
          let bestRank = -1;
          for (let i = 0; i < opts.length; i++) {
            const r = DISCARD_ORDER.indexOf(opts[i]);
            if (r > bestRank) { bestRank = r; bestIdx = i; }
          }
          const minCard = G.hand[me].length <= 2 ? "kart_cek" : "tuzak";
          const minRank = DISCARD_ORDER.indexOf(minCard);
          if (isEasy ? Math.random() < 0.6 : bestRank >= minRank) {
            const pickIdx = isEasy ? Math.floor(Math.random() * opts.length) : bestIdx;
            didHero = this.useHeroSkill(me, pickIdx);
          }
        }
        if (didHero) {
          await new Promise(r => setTimeout(r, 400));
          if (!this.G || this.G !== G || G.winner !== null) return;
        }
      }

      const st = this.botChoose(me, "status");
      if (st) {
        await this.executePlay(me, st.cid, st.arg);
        if (!this.G || this.G !== G || G.winner !== null) return;
        await new Promise(r => setTimeout(r, 450));
      }
      const ac = this.botChoose(me, "action");
      if (ac) {
        await this.executePlay(me, ac.cid, ac.arg);
        if (!this.G || this.G !== G || G.winner !== null) return;
        if (this.provokeWaiter) {
          await this.provokeWaiter.promise;
          if (!this.G || this.G !== G || G.winner !== null) return;
        }
      }

      if (this.cfg.heroesEnabled && hid === "doktor" && G.heroCharges[me] > 0 && !G.heroUsedThisTurn[me] && G.hp[me] < this.cfg.maxHp) {
        const shouldDoktor = isEasy ? Math.random() < 0.5 : Boolean(this.botChoose(me, "action"));
        if (shouldDoktor && this.useHeroSkill(me)) {
          didHero = true;
          await new Promise(r => setTimeout(r, 400));
          if (!this.G || this.G !== G || G.winner !== null) return;
          const ac2 = this.botChoose(me, "action");
          if (ac2) {
            await this.executePlay(me, ac2.cid, ac2.arg);
            if (!this.G || this.G !== G || G.winner !== null) return;
            if (this.provokeWaiter) {
              await this.provokeWaiter.promise;
              if (!this.G || this.G !== G || G.winner !== null) return;
            }
          }
        }
      }

      if (this.cfg.heroesEnabled && hid === "diplomat" && G.heroCharges[me] > 0 && !G.heroUsedThisTurn[me] && G.slot.some(Boolean)) {
        if (isEasy) {
          if (Math.random() < 0.5) {
            const pairs = [];
            for (let i = 0; i < G.n; i++) for (let j = i + 1; j < G.n; j++) if (G.slot[i] || G.slot[j]) pairs.push([i, j]);
            if (pairs.length > 0) {
              const pick = pairs[Math.floor(Math.random() * pairs.length)];
              didHero = this.useHeroSkill(me, pick);
            }
          }
        } else {
          const base = this.evalView(this.makeView(me), me);
          let bestSc = -Infinity;
          let bestPairs = [];
          for (let i = 0; i < G.n; i++) {
            for (let j = i + 1; j < G.n; j++) {
              if (!G.slot[i] && !G.slot[j]) continue;
              const v = this.makeView(me);
              [v.slot[i], v.slot[j]] = [v.slot[j], v.slot[i]];
              const sc = this.evalView(v, me);
              if (sc > bestSc + 1e-6) { bestSc = sc; bestPairs = [[i, j]]; }
              else if (sc >= bestSc - 1e-6) { bestPairs.push([i, j]); }
            }
          }
          if (bestPairs.length > 0 && bestSc > base + 0.035) {
            const pick = bestPairs[Math.floor(Math.random() * bestPairs.length)];
            didHero = this.useHeroSkill(me, pick);
          }
        }
      }

      if (!st && !ac && !didHero) { this.addLog(`💤 ${G.seats[me].name} pas geçti.`); this.broadcast(); }
      this.botTimer = setTimeout(() => { if (this.G === G && G.cur === me && G.winner === null) this.endTurn(me); }, 500);
    } catch (e) {
      console.error("Bot error:", e);
    }
  }
}

// === FEEDBACK STORAGE & AUTH ===
const FEEDBACK_FILE = process.env.FEEDBACK_FILE
  ? path.resolve(process.env.FEEDBACK_FILE)
  : path.resolve(ROOT, ".data", "feedbacks.json");
const FEEDBACK_ADMIN_KEY = (process.env.FEEDBACK_ADMIN_KEY || "").trim();
const FEEDBACK_ADMIN_ENABLED = FEEDBACK_ADMIN_KEY.length >= 10;
const FEEDBACK_MAX_ITEMS = 500;
const FEEDBACK_RATE_WINDOW_MS = 600000;
const FEEDBACK_RATE_MAX = 5;
const FEEDBACK_CATEGORIES = new Set(["bug", "idea", "balance", "general"]);
const FEEDBACK_STATUSES = new Set(["new", "reviewed", "done"]);
const feedbackRateMap = new Map();

// === RATE LIMITERS & DOS CAPS ===
const MAX_ROOMS = 500;
const MAX_SSE_PER_TOKEN = 3;

function createRateLimiter(maxHits, windowMs) {
  const store = new Map();
  return {
    check(key) {
      const now = Date.now();
      const entry = store.get(key);
      if (!entry || now >= entry.resetAt) {
        store.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (entry.count >= maxHits) {
        return false;
      }
      entry.count += 1;
      return true;
    },
    cleanup(now = Date.now()) {
      for (const [key, entry] of store.entries()) {
        if (now >= entry.resetAt) {
          store.delete(key);
        }
      }
    },
  };
}

const createRoomLimiter = createRateLimiter(10, 600000);
const joinRoomLimiter = createRateLimiter(30, 60000);
const chatLimiter = createRateLimiter(5, 10000);

function loadFeedbacks() {
  try {
    if (!fs.existsSync(FEEDBACK_FILE)) return [];
    const raw = fs.readFileSync(FEEDBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, FEEDBACK_MAX_ITEMS) : [];
  } catch (_) {
    return [];
  }
}

function saveFeedbacks(items) {
  const dir = path.dirname(FEEDBACK_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify(items.slice(0, FEEDBACK_MAX_ITEMS), null, 2);
  const tmpFile = `${FEEDBACK_FILE}.tmp`;
  try {
    fs.writeFileSync(tmpFile, payload, "utf8");
    fs.renameSync(tmpFile, FEEDBACK_FILE);
  } catch (_) {
    try {
      fs.writeFileSync(FEEDBACK_FILE, payload, "utf8");
    } catch (err) {
      console.error("Feedback save error:", err);
    }
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (_) {}
  }
}

let feedbackStore = loadFeedbacks();

function getClientIp(req) {
  const cfIp = Array.isArray(req.headers["cf-connecting-ip"])
    ? req.headers["cf-connecting-ip"][0]
    : req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) {
    return cfIp.trim();
  }
  const xffHeader = Array.isArray(req.headers["x-forwarded-for"])
    ? req.headers["x-forwarded-for"].join(",")
    : req.headers["x-forwarded-for"];
  if (typeof xffHeader === "string" && xffHeader.trim()) {
    const parts = xffHeader.split(",").map(s => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return req.socket?.remoteAddress || "local";
}

function requireAdmin(req, res) {
  if (!FEEDBACK_ADMIN_ENABLED) {
    sendJson(res, 503, { error: "Yönetici paneli yapılandırılmadı." });
    return false;
  }
  const headerVal = Array.isArray(req.headers["x-admin-key"])
    ? req.headers["x-admin-key"][0]
    : req.headers["x-admin-key"];
  const candidate = String(headerVal || "").trim();
  if (!candidate) {
    sendJson(res, 401, { error: "Geçersiz yönetici anahtarı." });
    return false;
  }
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(FEEDBACK_ADMIN_KEY, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    sendJson(res, 401, { error: "Geçersiz yönetici anahtarı." });
    return false;
  }
  return true;
}

// === SECURITY HEADERS & HTTP HELPERS ===
function extractInlineScriptHashes(htmlContent) {
  const hashes = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(htmlContent)) !== null) {
    const attrs = match[1] || "";
    const code = match[2] || "";
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (!code) continue;
    const normalized = code.replace(/\r\n?/g, "\n");
    const digest = crypto.createHash("sha256").update(normalized, "utf8").digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

function applySecurityHeaders(extraHeaders = {}, htmlContent = null) {
  const headers = {
    ...extraHeaders,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  };
  if (htmlContent !== null) {
    const scriptHashes = extractInlineScriptHashes(htmlContent);
    const scriptSrc = scriptHashes.length > 0 ? `'self' ${scriptHashes.join(" ")}` : "'self'";
    const hasGFonts = htmlContent.includes("fonts.googleapis.com");
    const styleSrc = hasGFonts
      ? "'self' 'unsafe-inline' https://fonts.googleapis.com"
      : "'self' 'unsafe-inline'";
    const fontSrc = hasGFonts
      ? "'self' data: https://fonts.gstatic.com"
      : "'self' data:";
    headers["Content-Security-Policy"] =
      `default-src 'self'; img-src 'self' data: blob:; style-src ${styleSrc}; script-src ${scriptSrc}; connect-src 'self'; font-src ${fontSrc}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`;
  }
  return headers;
}

function readJson(req, maxBytes = 32768) {
  return new Promise((resolve, reject) => {
    const contentLengthHeader = req.headers["content-length"];
    if (contentLengthHeader !== undefined) {
      const parsedLength = Number(Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
        req.on("error", () => {});
        req.pause();
        reject(new UserError("İstek gövdesi çok büyük.", 413));
        return;
      }
    }

    const chunks = [];
    let received = 0;
    let aborted = false;

    req.on("data", chunk => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buf.length;
      if (received > maxBytes) {
        aborted = true;
        chunks.length = 0;
        req.pause();
        reject(new UserError("İstek gövdesi çok büyük.", 413));
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (aborted) return;
      try {
        const body = chunks.length > 0 ? Buffer.concat(chunks, received).toString("utf8") : "";
        const parsed = body ? JSON.parse(body) : {};
        if (!parsed || typeof parsed !== "object") {
          reject(new UserError("Geçersiz JSON.", 400));
          return;
        }
        resolve(parsed);
      } catch (_) {
        reject(new UserError("Geçersiz JSON.", 400));
      }
    });

    req.on("error", () => {
      if (aborted) return;
      aborted = true;
      chunks.length = 0;
      reject(new UserError("Bağlantı hatası.", 400));
    });
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, applySecurityHeaders({ "Content-Type": "application/json; charset=utf-8" }));
  res.end(JSON.stringify(obj));
}

function sendText(res, status, text) {
  res.writeHead(status, applySecurityHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
  res.end(text);
}

function handleApiError(req, res, err) {
  if (err instanceof UserError) {
    if (err.status === 413) {
      if (!res.headersSent) {
        res.writeHead(413, applySecurityHeaders({
          "Content-Type": "application/json; charset=utf-8",
          "Connection": "close",
        }));
      }
      res.end(JSON.stringify({ error: err.message }), () => {
        try { req.destroy(); } catch (_) {}
      });
      return;
    }
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }
  console.error("Unexpected server error:", err);
  if (!res.headersSent) {
    sendJson(res, 500, { error: "Sunucu hatası." });
  } else {
    try { res.end(); } catch (_) {}
  }
}

function serveStatic(req, res, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (_) {
    sendText(res, 404, "Not Found");
    return;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) {
    sendText(res, 404, "Not Found");
    return;
  }
  if (decoded.split("/").some(seg => seg.startsWith("."))) {
    sendText(res, 404, "Not Found");
    return;
  }

  let full = null;
  if (decoded === "/" || decoded === "/online") {
    full = path.resolve(DIST_DIR, "index.html");
  } else if (decoded === "/feedback" || decoded === "/feedback/") {
    full = FEEDBACK_HTML;
  } else if (decoded === "/preview/kart-galerisi.html" || decoded === "/kurallar" || decoded === "/kurallar/") {
    full = RULES_HTML;
  } else if (decoded.startsWith("/assets/cards/")) {
    const rel = decoded.slice("/assets/cards/".length);
    const candidate = path.resolve(ASSETS_CARDS_DIR, rel);
    if (!candidate.startsWith(ASSETS_CARDS_DIR + path.sep)) {
      sendText(res, 404, "Not Found");
      return;
    }
    full = candidate;
  } else {
    const rel = decoded.replace(/^\/+/, "");
    const candidate = path.resolve(DIST_DIR, rel);
    if (!candidate.startsWith(DIST_DIR + path.sep)) {
      sendText(res, 404, "Not Found");
      return;
    }
    full = candidate;
  }

  fs.stat(full, (statErr, st) => {
    if (statErr || !st.isFile()) {
      sendText(res, 404, "Not Found");
      return;
    }
    fs.readFile(full, (err, data) => {
      if (err) {
        sendText(res, 404, "Not Found");
        return;
      }
      const ext = path.extname(full).toLowerCase();
      const extraHeaders = { "Content-Type": MIME[ext] || "application/octet-stream" };
      if (ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".svg" || ext === ".ico") {
        extraHeaders["Cache-Control"] = "public, max-age=86400";
      }
      const htmlContent = ext === ".html" ? data.toString("utf8") : null;
      res.writeHead(200, applySecurityHeaders(extraHeaders, htmlContent));
      res.end(data);
    });
  });
}

// Clean up idle rooms older than 6 hours and stale rate limits
setInterval(() => {
  const now = Date.now();
  const cutoff = now - 6 * 3600 * 1000;
  for (const [code, r] of rooms.entries()) {
    if (r.lastActivity < cutoff) {
      r.destroy();
      rooms.delete(code);
    }
  }
  for (const [ip, timestamps] of feedbackRateMap.entries()) {
    const recent = timestamps.filter(ts => now - ts < FEEDBACK_RATE_WINDOW_MS);
    if (recent.length === 0) feedbackRateMap.delete(ip);
    else feedbackRateMap.set(ip, recent);
  }
  createRoomLimiter.cleanup(now);
  joinRoomLimiter.cleanup(now);
  chatLimiter.cleanup(now);
}, 600000);

// === SERVER ===
const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  } catch (_) {
    return sendJson(res, 400, { error: "Geçersiz istek URL'si." });
  }

  if (req.method === "GET" && url.pathname === "/api/feedback") {
    if (!requireAdmin(req, res)) return;
    return sendJson(res, 200, { ok: true, items: feedbackStore });
  }

  if (req.method === "PATCH" && url.pathname === "/api/feedback") {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readJson(req);
      const id = typeof body.id === "string" ? body.id.trim() : "";
      const status = typeof body.status === "string" ? body.status.trim() : "";
      if (!id || !FEEDBACK_STATUSES.has(status)) {
        return sendJson(res, 400, { error: "Geçersiz ID veya durum." });
      }
      const item = feedbackStore.find(f => f.id === id);
      if (!item) return sendJson(res, 404, { error: "Geri bildirim bulunamadı." });
      item.status = status;
      saveFeedbacks(feedbackStore);
      return sendJson(res, 200, { ok: true, item });
    } catch (e) {
      return handleApiError(req, res, e);
    }
  }

  if (req.method === "POST" && url.pathname === "/api/feedback/import") {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readJson(req, 512 * 1024);
      const rawList = Array.isArray(body) ? body : (Array.isArray(body.items) ? body.items : null);
      if (!rawList) return sendJson(res, 400, { error: "Geçerli bir JSON yorum listesi bekleniyor." });
      const byId = new Map(feedbackStore.map(f => [f.id, f]));
      let added = 0;
      for (const raw of rawList) {
        if (!raw || typeof raw !== "object") continue;
        const msg = typeof raw.message === "string" ? stripControlChars(raw.message, true).trim() : "";
        if (msg.length < 1 || msg.length > 1000) continue;
        const rawId = typeof raw.id === "string" ? stripControlChars(raw.id, false).trim() : "";
        const id = rawId
          ? rawId.slice(0, 64)
          : ("fb_" + Date.now().toString(36) + "_" + crypto.randomBytes(3).toString("hex"));
        if (byId.has(id)) continue;
        const cat = FEEDBACK_CATEGORIES.has(raw.category) ? raw.category : "general";
        const st = FEEDBACK_STATUSES.has(raw.status) ? raw.status : "new";
        const ratingNum = Number(raw.rating);
        const rating = (Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5) ? ratingNum : null;
        const name = (typeof raw.name === "string" ? stripControlChars(raw.name, false).trim().slice(0, 30) : "") || "Anonim";
        const lang = raw.lang === "en" ? "en" : "tr";
        const mode = raw.mode === "online" ? "online" : "solo";
        const createdAt = (typeof raw.createdAt === "string" && !Number.isNaN(Date.parse(raw.createdAt)))
          ? raw.createdAt
          : new Date().toISOString();
        byId.set(id, { id, createdAt, name, category: cat, rating, message: msg, lang, mode, status: st });
        added += 1;
      }
      feedbackStore = Array.from(byId.values())
        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
        .slice(0, FEEDBACK_MAX_ITEMS);
      saveFeedbacks(feedbackStore);
      return sendJson(res, 200, { ok: true, added, total: feedbackStore.length, items: feedbackStore });
    } catch (e) {
      return handleApiError(req, res, e);
    }
  }

  if (req.method === "DELETE" && url.pathname === "/api/feedback") {
    if (!requireAdmin(req, res)) return;
    const id = (url.searchParams.get("id") || "").trim();
    const idx = id ? feedbackStore.findIndex(f => f.id === id) : -1;
    if (idx < 0) return sendJson(res, 404, { error: "Geri bildirim bulunamadı." });
    feedbackStore.splice(idx, 1);
    saveFeedbacks(feedbackStore);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "GET" && url.pathname === "/api/state") {
    const code = (url.searchParams.get("code") || "").toUpperCase();
    const token = url.searchParams.get("token") || "";
    const room = rooms.get(code);
    const member = room && room.findByToken(token);
    if (!room || !member) return sendJson(res, 404, { error: "Oda veya oturum bulunamadı" });
    member.connected = true;
    room.touch();
    return sendJson(res, 200, { state: room.serializeFor(member) });
  }

  if (req.method === "GET" && url.pathname === "/events") {
    const code = (url.searchParams.get("code") || "").toUpperCase();
    const token = url.searchParams.get("token") || "";
    const room = rooms.get(code);
    const member = room && room.findByToken(token);
    if (!room || !member) {
      sendText(res, 404, "Oda veya oturum bulunamadı");
      return;
    }

    res.writeHead(200, applySecurityHeaders({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    }));
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    try { res.write(": connected\n\n"); } catch (_) {}

    if (!room.clients.has(token)) room.clients.set(token, new Set());
    const clientSet = room.clients.get(token);
    while (clientSet.size >= MAX_SSE_PER_TOKEN) {
      const oldest = clientSet.values().next().value;
      clientSet.delete(oldest);
      try { oldest.end(); } catch (_) {}
    }
    clientSet.add(res);
    member.connected = true;
    room.touch();
    room.broadcast();

    const hb = setInterval(() => { try { res.write(": ping\n\n"); } catch (_) {} }, 10000);
    req.on("close", () => {
      clearInterval(hb);
      const set = room.clients.get(token);
      if (set) {
        set.delete(res);
        if (set.size === 0) {
          room.clients.delete(token);
          member.connected = false;
          room.broadcast();
        }
      }
    });
    return;
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/")) {
    try {
      const body = await readJson(req);
      if (url.pathname === "/api/create") {
        const ip = getClientIp(req);
        if (!createRoomLimiter.check(ip)) {
          return sendJson(res, 429, { error: "Çok sık oda oluşturdun, lütfen biraz sonra tekrar dene." });
        }
        if (rooms.size >= MAX_ROOMS) {
          return sendJson(res, 503, { error: "Sunucu şu an dolu, lütfen biraz sonra tekrar dene." });
        }
        const code = genCode();
        const room = new Room(code, body.name || "Host Koala");
        rooms.set(code, room);
        const host = room.members[0];
        return sendJson(res, 200, { code, token: host.token, playerId: host.id, state: room.serializeFor(host) });
      }
      if (url.pathname === "/api/join") {
        const ip = getClientIp(req);
        if (!joinRoomLimiter.check(ip)) {
          return sendJson(res, 429, { error: "Çok fazla katılım denemesi yaptın, lütfen biraz sonra tekrar dene." });
        }
        const code = String(body.code || "").trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) return sendJson(res, 404, { error: "Oda bulunamadı. Kodu kontrol et." });
        if (body.token) {
          const existing = room.findByToken(body.token);
          if (existing) return sendJson(res, 200, { code, token: existing.token, playerId: existing.id, state: room.serializeFor(existing) });
        }
        if (room.G && room.G.winner === null) return sendJson(res, 400, { error: "Bu odada oyun şu an devam ediyor." });
        if (room.members.length >= 6) return sendJson(res, 400, { error: "Oda dolu (en fazla 6 kişi)." });
        const m = room.addMember(body.name || "Koala", false);
        room.broadcast();
        return sendJson(res, 200, { code, token: m.token, playerId: m.id, state: room.serializeFor(m) });
      }

      if (url.pathname === "/api/feedback") {
        const ip = getClientIp(req);
        const now = Date.now();
        const recent = (feedbackRateMap.get(ip) || []).filter(ts => now - ts < FEEDBACK_RATE_WINDOW_MS);
        if (recent.length >= FEEDBACK_RATE_MAX) {
          feedbackRateMap.set(ip, recent);
          return sendJson(res, 429, { error: "Çok sık geri bildirim gönderdin, biraz sonra tekrar dene." });
        }

        const message = typeof body.message === "string" ? stripControlChars(body.message, true).trim() : "";
        if (message.length < 3 || message.length > 1000) {
          return sendJson(res, 400, { error: "Mesaj 3 ile 1000 karakter arasında olmalı." });
        }

        const rawCategory = typeof body.category === "string" ? body.category.trim() : "";
        const category = FEEDBACK_CATEGORIES.has(rawCategory) ? rawCategory : "general";

        let rating = null;
        if (body.rating !== null && body.rating !== undefined && body.rating !== "") {
          const parsedRating = Number(body.rating);
          if (Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5) {
            rating = parsedRating;
          }
        }

        const rawName = typeof body.name === "string" ? stripControlChars(body.name, false).trim().slice(0, 30) : "";
        const name = rawName || "Anonim";
        const lang = body.lang === "en" ? "en" : "tr";
        const mode = body.mode === "online" ? "online" : "solo";

        const entry = {
          id: "fb_" + Date.now().toString(36) + "_" + crypto.randomBytes(3).toString("hex"),
          createdAt: new Date().toISOString(),
          name,
          category,
          rating,
          message,
          lang,
          mode,
          status: "new",
        };

        recent.push(now);
        feedbackRateMap.set(ip, recent);

        feedbackStore.unshift(entry);
        if (feedbackStore.length > FEEDBACK_MAX_ITEMS) {
          feedbackStore.length = FEEDBACK_MAX_ITEMS;
        }
        saveFeedbacks(feedbackStore);
        return sendJson(res, 200, { ok: true, id: entry.id });
      }

      const code = String(body.code || "").trim().toUpperCase();
      const room = rooms.get(code);
      const member = room && room.findByToken(body.token);
      if (!room || !member) return sendJson(res, 401, { error: "Oturum geçersiz." });

      if (url.pathname === "/api/bot") {
        if (member.id !== room.hostId) return sendJson(res, 403, { error: "Sadece oda kurucusu bot ekleyebilir." });
        if (room.G && room.G.winner === null) return sendJson(res, 400, { error: "Oyun sürerken bot değiştirilemez." });
        if (body.action === "add") {
          if (room.members.length >= 6) return sendJson(res, 400, { error: "En fazla 6 koltuk olabilir." });
          const used = new Set(room.members.map(m => m.name));
          const botName = BOT_NAMES.find(n => !used.has(n)) || `Koala Bot ${room.members.length}`;
          room.addMember(botName, true);
        } else {
          const idx = [...room.members].reverse().findIndex(m => m.isBot);
          if (idx >= 0) room.members.splice(room.members.length - 1 - idx, 1);
        }
        room.broadcast();
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/start") {
        if (member.id !== room.hostId) return sendJson(res, 403, { error: "Sadece oda kurucusu başlatabilir." });
        if (body.cfg) {
          room.cfg = {
            maxHp: [3, 4, 5].includes(Number(body.cfg.maxHp)) ? Number(body.cfg.maxHp) : 4,
            cap: [0, 2, 3].includes(Number(body.cfg.cap)) ? Number(body.cfg.cap) : 3,
            dmgToplu: [1, 2].includes(Number(body.cfg.dmgToplu)) ? Number(body.cfg.dmgToplu) : 1,
            arming: body.cfg.arming !== false,
            tiebreak: body.cfg.tiebreak === "seat" ? "seat" : "cur",
            winnerStartsK1: body.cfg.winnerStartsK1 !== false,
            selfClear: body.cfg.selfClear !== false,
            totalRounds: [5, 10, 15].includes(Number(body.cfg.totalRounds))
              ? Number(body.cfg.totalRounds)
              : (room.cfg.totalRounds || 10),
            heroesEnabled: body.cfg.heroesEnabled !== false,
            botDifficulty: body.cfg.botDifficulty === "easy" ? "easy" : "normal",
          };
        }
        room.startGame();
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/pick_hero") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.pickHero(seat, body.heroId);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/hero") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.useHeroSkill(seat, body.arg);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/discover") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.resolveDiscover(seat, Number(body.choiceIdx));
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/illusion") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.resolveIllusion(seat, Number(body.targetSeat));
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/scavenge") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.resolveScavenge(seat, Number(body.choiceIdx));
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/provoke") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        await room.resolveProvoke(seat, body.choice, body.cardIndices);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/play") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        await room.executePlay(seat, body.cid, body.arg);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/end_turn") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.endTurn(seat);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/discard") {
        if (!room.G) return sendJson(res, 400, { error: "Oyun başlamadı." });
        const seat = room.G.seats.findIndex(s => s.id === member.id);
        room.discardCard(seat, Number(body.index));
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/react") {
        const targets = Array.isArray(body.targets) ? body.targets : (body.use ? [0] : []);
        room.submitReact(member, targets);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      if (url.pathname === "/api/chat") {
        if (!chatLimiter.check(member.id)) {
          return sendJson(res, 429, { error: "Çok hızlı mesaj gönderiyorsun, biraz yavaşla." });
        }
        room.addChat(member.name, body.text);
        return sendJson(res, 200, { ok: true, state: room.serializeFor(member) });
      }

      return sendJson(res, 404, { error: "Bilinmeyen endpoint." });
    } catch (e) {
      return handleApiError(req, res, e);
    }
  }

  if (req.method === "GET") {
    return serveStatic(req, res, url.pathname);
  }
  sendText(res, 405, "Method Not Allowed");
});

server.listen(PORT, () => {
  console.log(`🐨 Koala Blöf Online sunucusu çalışıyor: http://localhost:${PORT}`);
  if (!FEEDBACK_ADMIN_ENABLED) {
    console.warn("⚠️ FEEDBACK_ADMIN_KEY tanımlı değil veya 10 karakterden kısa — yönetici geri bildirim uç noktaları devre dışı (503).");
  }
});
