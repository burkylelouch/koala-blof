import { BOT_NAMES, CARD_DEFS, DISCARD_ORDER, HAND_LIMIT, HERO_DEFS, HERO_IDS } from "./cards";
import type {
  CardId,
  GameConfig,
  HeroId,
  LogEntry,
  PendingDiscoverView,
  PendingReactTarget,
  PendingReactView,
  PendingScavengeView,
  RoomStateView,
  SlotView,
  VisualEvent,
} from "./types";

const REACT_TIMEOUT_MS = 5000;
const REACT_MIN_DELAY_MS = 1200;
const PROVOKE_TIMEOUT_MS = 15000;

const STATUS_IDS = new Set<CardId>(
  Object.values(CARD_DEFS)
    .filter((d) => d.group === "status")
    .map((d) => d.id)
);

interface RawHit {
  v: number;
  amt: number;
  att: number | null;
  single: boolean;
  cause: string;
  nocap?: boolean;
}

interface PendingHit {
  hitIdx: number;
  victim: number;
  amt: number;
  cause: string;
}

interface PendingReactState {
  id: string;
  isMulti: boolean;
  targets: PendingReactTarget[];
  eligibleSeats: Set<number>;
  maxPicksBySeat: Map<number, number>;
  responses: Map<number, number[]>;
  startedAt: number;
  expiresAt: number;
  minDelayMs: number;
  timeoutTimer: number | null;
  minDelayTimer: number | null;
  resolved: boolean;
  finish: () => void;
  resolve: (responses: Map<number, number[]>) => void;
}

const ILLUSION_POOL: CardId[] = [
  "saatli_bomba",
  "paratoner",
  "vadeli_cekim",
  "kalkan_duvari",
  "tuzak",
  "sahte",
  "bumerang",
];

interface PendingProvokeState {
  id: string;
  caster: number;
  casterName: string;
  target: number;
  targetName: string;
  canDiscard: boolean;
  expiresAt: number;
}

interface StatusCardState {
  id: CardId;
  strong: boolean;
  visible: boolean;
  placer: number;
  known: Set<number>;
  spent: boolean;
  armed: boolean;
  target: number | null;
  counter: number;
  charges: number;
  mutedBy: number | null;
  illusionOwner?: number | null;
  illusionPair?: CardId[] | null;
}

interface SoloGameState {
  n: number;
  names: string[];
  human: number;
  deck: CardId[];
  discard: CardId[];
  lastActionDiscard: CardId | null;
  hp: number[];
  hand: CardId[][];
  slot: (StatusCardState | null)[];
  cur: number;
  turns: number;
  usedStatus: boolean;
  usedAction: boolean;
  extraActions: number;
  playedAnyCardThisTurn: boolean;
  istifciBonusChecked: boolean;
  awaitingDiscard: boolean;
  pendingArm: StatusCardState[];
  winner: number | null;
  cause: string | null;
  lastCause: Record<number, string>;
  logs: LogEntry[];
  busy: boolean;
  heroPickPhase: boolean;
  heroChoices: HeroId[][];
  heroId: (HeroId | null)[];
  heroCharges: number[];
  heroUsedThisTurn: boolean[];
  heroBarrier: ({ placer: number } | null)[];
  pendingDiscover: PendingDiscoverView | null;
  pendingIllusion: { seat: number; options: CardId[]; realCid: CardId } | null;
  pendingScavenge: PendingScavengeView | null;
  pendingProvoke: PendingProvokeState | null;
}

interface SimView {
  n: number;
  cur: number;
  hp: number[];
  slot: (StatusCardState | null)[];
  heroBarrier: boolean[];
}

interface BotCandidate {
  cid: CardId | "_clear_slot";
  arg: any;
  bonus: number;
}

export class SoloEngine {
  cfg: GameConfig = {
    maxHp: 4,
    cap: 3,
    dmgToplu: 1,
    arming: true,
    tiebreak: "cur",
    winnerStartsK1: true,
    selfClear: true,
    totalRounds: 10,
    heroesEnabled: true,
    botDifficulty: "normal",
  };

  playerCount = 6;
  private matchRound = 0;
  private lobbyScores: Record<string, number> = {};
  private nextStarterName: string | null = null;
  private G: SoloGameState | null = null;
  private botTimer: number | null = null;
  private paused = false;
  private pauseResolvers: (() => void)[] = [];
  private reactSeq = 0;
  private pendingReact: PendingReactState | null = null;
  private provokeSeq = 0;
  private provokeWaiter: { promise: Promise<void>; resolve: () => void } | null = null;

  private onStateChange: (state: RoomStateView) => void;
  private onVisualEvent: (ev: VisualEvent) => void;

  constructor(
    onStateChange: (state: RoomStateView) => void,
    onVisualEvent: (ev: VisualEvent) => void
  ) {
    this.onStateChange = onStateChange;
    this.onVisualEvent = onVisualEvent;
  }

  private clearPendingReact() {
    if (this.pendingReact) {
      const pr = this.pendingReact;
      this.pendingReact = null;
      if (!pr.resolved) {
        pr.resolved = true;
        if (pr.timeoutTimer !== null) {
          window.clearTimeout(pr.timeoutTimer);
          pr.timeoutTimer = null;
        }
        if (pr.minDelayTimer !== null) {
          window.clearTimeout(pr.minDelayTimer);
          pr.minDelayTimer = null;
        }
        pr.resolve(new Map());
      }
    }
  }

  private clearPendingProvoke() {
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
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.paused = false;
    this.pauseResolvers.forEach((r) => r());
    this.pauseResolvers = [];
    this.clearPendingProvoke();
    this.G = null;
    this.clearPendingReact();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) {
      const list = this.pauseResolvers.splice(0);
      list.forEach((r) => r());
    }
  }

  private async waitPauseAware(ms: number): Promise<void> {
    let remaining = ms;
    const step = 60;
    while (remaining > 0) {
      if (this.paused) {
        await new Promise<void>((resolve) => this.pauseResolvers.push(resolve));
      }
      const chunk = Math.min(step, remaining);
      await new Promise<void>((resolve) => {
        this.botTimer = window.setTimeout(resolve, chunk);
      });
      if (!this.paused) remaining -= chunk;
    }
  }

  private shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private makeStatusCard(
    cid: CardId,
    strong: boolean,
    placer: number,
    target: number | null = null
  ): StatusCardState {
    return {
      id: cid,
      strong: !!strong,
      visible: !!strong,
      placer,
      known: new Set<number>(),
      spent: false,
      armed: !this.cfg.arming,
      target,
      counter: 0,
      charges: cid === "kalkan_duvari" ? (strong ? 2 : 1) : 0,
      mutedBy: null,
      illusionOwner: null,
      illusionPair: null,
    };
  }

  private cloneSlot(c: StatusCardState | null): StatusCardState | null {
    return c
      ? {
          ...c,
          known: new Set(c.known),
          illusionPair: c.illusionPair ? [...c.illusionPair] : null,
        }
      : null;
  }

  private rollIllusionPair(): [CardId, CardId] {
    const pool = this.shuffle([...ILLUSION_POOL]);
    return [pool[0], pool[1]];
  }

  private seenBy(c: StatusCardState | null, p: number): boolean {
    return Boolean(c && (c.visible || c.placer === p || c.known.has(p)));
  }

  private isActive(c: StatusCardState | null): boolean {
    return Boolean(c && !c.spent && c.mutedBy === null && (c.armed || !this.cfg.arming));
  }

  private log(msg: string, cls: LogEntry["cls"] = "") {
    if (!this.G) return;
    this.G.logs.unshift({ msg, cls });
    if (this.G.logs.length > 80) this.G.logs.pop();
  }

  private emitState() {
    this.onStateChange(this.getView());
  }

  resetScores() {
    this.lobbyScores = {};
    this.nextStarterName = null;
    this.startGame(true);
  }

  setPlayerCount(n: number) {
    this.playerCount = Math.max(3, Math.min(6, n));
    this.nextStarterName = null;
    this.startGame(true);
  }

  updateConfig(newCfg: GameConfig) {
    this.cfg = { ...newCfg };
    this.startGame(true);
  }

  private getHandLimit(seat: number): number {
    return this.G && this.G.heroId[seat] === "istifci" ? 6 : HAND_LIMIT;
  }

  startGame(resetSeries = false) {
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.clearPendingReact();
    this.clearPendingProvoke();

    const n = this.playerCount;
    const names = ["Sen", ...BOT_NAMES.slice(0, n - 1)];
    if (resetSeries || this.matchRound >= this.cfg.totalRounds || this.matchRound === 0) {
      this.matchRound = 1;
      this.lobbyScores = {};
      names.forEach((nm) => {
        this.lobbyScores[nm] = 0;
      });
      this.nextStarterName = null;
    } else {
      this.matchRound += 1;
      names.forEach((nm) => {
        if (this.lobbyScores[nm] == null) this.lobbyScores[nm] = 0;
      });
    }

    let startIdx = 0;
    if (this.cfg.winnerStartsK1 && this.nextStarterName && names.includes(this.nextStarterName)) {
      startIdx = names.indexOf(this.nextStarterName);
    }
    const orderedNames = names.map((_, i) => names[(startIdx + i) % n]);
    const humanSeat = orderedNames.indexOf("Sen");

    const deck: CardId[] = [];
    for (const def of Object.values(CARD_DEFS)) {
      for (let i = 0; i < def.count; i++) deck.push(def.id);
    }
    this.shuffle(deck);

    const heroChoices: HeroId[][] = Array.from({ length: n }, () => []);
    const heroId: (HeroId | null)[] = Array(n).fill(null);
    const heroCharges: number[] = Array(n).fill(0);
    let heroPickPhase = false;

    if (this.cfg.heroesEnabled) {
      for (let i = 0; i < n; i++) {
        const pool = this.shuffle([...HERO_IDS]);
        heroChoices[i] = [pool[0], pool[1]];
        if (i !== humanSeat) {
          const chosen = heroChoices[i][0];
          heroId[i] = chosen;
          heroCharges[i] = HERO_DEFS[chosen].maxCharges;
        }
      }
      heroPickPhase = humanSeat >= 0 && heroId[humanSeat] === null;
    }

    this.G = {
      n,
      names: orderedNames,
      human: humanSeat,
      deck,
      discard: [],
      lastActionDiscard: null,
      hp: Array(n).fill(this.cfg.maxHp),
      hand: Array.from({ length: n }, () => [
        deck.pop()!,
        deck.pop()!,
        deck.pop()!,
        deck.pop()!,
      ]),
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

    CARD_DEFS.toplu_hasar.desc = `Oynayan dahil herkes ${this.cfg.dmgToplu} hasar alır.`;
    CARD_DEFS.sifa.desc = `Seçtiğin oyuncuya +1 can verir (en fazla ${this.cfg.maxHp}).`;
    this.log(`Yeni el başladı (${n} kişi). K1: ${this.G.names[0]}`, "turn");
    this.emitState();
    if (!heroPickPhase) {
      void this.beginTurn();
    }
  }

  pickHero(heroId: HeroId) {
    const G = this.G;
    if (!G || !G.heroPickPhase || G.winner !== null) return;
    const me = G.human;
    if (me < 0 || G.heroId[me] !== null) return;
    if (!G.heroChoices[me].includes(heroId)) return;

    G.heroId[me] = heroId;
    G.heroCharges[me] = HERO_DEFS[heroId].maxCharges;
    G.heroPickPhase = false;
    this.log(`🦸 ${G.names[me]} kahramanını seçti: ${HERO_DEFS[heroId].name}.`, "turn");
    this.emitState();
    void this.beginTurn();
  }

  useHeroSkill(arg?: any) {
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
      G.awaitingDiscard
    )
      return;
    if (G.cur !== G.human) return;
    this.executeHeroSkill(G.human, arg);
  }

  private placeIllusionCard(me: number, targetSeat: number, options: CardId[], realCid: CardId) {
    const G = this.G!;
    const card = this.makeStatusCard(realCid, false, -1, null);
    card.illusionOwner = me;
    card.illusionPair = [...options];
    G.slot[targetSeat] = card;
    if (this.cfg.arming) G.pendingArm.push(card);
    G.playedAnyCardThisTurn = true;
    const where = targetSeat === me ? "kendi önüne" : `${G.names[targetSeat]} önüne`;
    this.log(`🎩 ${G.names[me]} (İllüzyonist), ${where} gizli bir illüzyon kartı koydu!`);
    this.onVisualEvent({
      type: "play_status",
      seat: me,
      ownerSeat: targetSeat,
      cid: "sahte",
      visible: false,
      isOpen: false,
    });
    this.onVisualEvent({
      type: "announce",
      text: `${G.names[me]} (İllüzyonist), ${where} gizli bir illüzyon kartı koydu!`,
      tone: "info",
    });
    this.emitState();
  }

  private executeHeroSkill(me: number, arg?: any): boolean {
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
      G.awaitingDiscard
    ) {
      return false;
    }
    if (G.cur !== me) return false;
    const hid = G.heroId[me];
    if (!hid || G.heroUsedThisTurn[me]) return false;

    if (hid === "koruyucu") {
      if (G.heroCharges[me] <= 0) return false;
      const targetSeat = Number(arg);
      if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= G.n) return false;
      G.heroBarrier[targetSeat] = { placer: me };
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.log(
        me === G.human
          ? `🛡️ Gizli Kalkanını ${G.names[targetSeat]} üzerine yerleştirdin.`
          : `🛡️ ${G.names[me]} (Koruyucu) gizli bir kalkan yerleştirdi.`
      );
      this.onVisualEvent({
        type: "announce",
        text:
          me === G.human
            ? `${G.names[targetSeat]} üzerine gizli kalkan yerleştirdin`
            : `${G.names[me]} gizli bir kalkan yerleştirdi`,
        tone: "info",
      });
      this.emitState();
      return true;
    }

    if (hid === "illuzyonist") {
      if (G.heroCharges[me] <= 0 || G.pendingIllusion) return false;
      if (!G.slot.some((s) => s === null)) return false;
      const options = this.rollIllusionPair();
      const realCid = options[Math.random() < 0.5 ? 0 : 1];
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      if (me === G.human) {
        G.pendingIllusion = { seat: me, options, realCid };
        this.log(`🎩 ${G.names[me]} (İllüzyonist) 2 gizli olasılık çekti...`);
        this.emitState();
        return true;
      }
      const emptySlots = Array.from({ length: G.n }, (_, i) => i).filter(
        (i) => G.slot[i] === null
      );
      const targetSeat =
        Number.isInteger(Number(arg)) && emptySlots.includes(Number(arg))
          ? Number(arg)
          : emptySlots[Math.floor(Math.random() * emptySlots.length)];
      this.placeIllusionCard(me, targetSeat, options, realCid);
      return true;
    }

    if (hid === "dilekci") {
      if (G.heroCharges[me] <= 0) return false;
      const handIdx = Number(arg);
      if (!Number.isInteger(handIdx) || handIdx < 0 || handIdx >= G.hand[me].length) return false;
      const [returned] = G.hand[me].splice(handIdx, 1);
      G.deck.push(returned);
      this.shuffle(G.deck);

      const options: CardId[] = [];
      for (let k = 0; k < 3 && G.deck.length > 0; k++) {
        options.push(G.deck.pop()!);
      }
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;

      if (options.length === 0) {
        this.emitState();
        return true;
      }

      if (me === G.human) {
        G.pendingDiscover = { seat: me, options };
        this.log(`✨ ${G.names[me]} (Dilekçi) desteden 3 kart arasından seçim yapıyor...`);
        this.emitState();
      } else {
        const chosen = options[0];
        G.hand[me].push(chosen);
        for (let k = 1; k < options.length; k++) G.deck.push(options[k]);
        this.shuffle(G.deck);
        this.onVisualEvent({ type: "draw", seat: me, count: 1 });
        this.log(`✨ ${G.names[me]} (Dilekçi) desteden yeni bir kart diledi.`);
        this.emitState();
      }
      return true;
    }

    if (hid === "doktor") {
      if (G.heroCharges[me] <= 0 || G.hp[me] >= this.cfg.maxHp) return false;
      const before = G.hp[me];
      G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
      if (G.usedAction) {
        G.usedAction = false;
      } else {
        G.extraActions += 1;
      }
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.onVisualEvent({ type: "heal", seat: me, amount: 1 });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} (Doktor): +1 can ve +1 hamle hakkı!`,
        tone: "info",
      });
      this.log(
        `🩺 ${G.names[me]} (Doktor) kendine +1 can verdi (${before} → ${G.hp[me]}) ve +1 ek hamle hakkı kazandı!`
      );
      this.emitState();
      return true;
    }

    if (hid === "copcu") {
      if (G.heroCharges[me] <= 0 || G.discard.length === 0) return false;
      const options = G.discard.slice(-3).reverse();
      if (me === G.human) {
        G.pendingScavenge = { seat: me, options };
        this.log(`♻️ ${G.names[me]} (Çöpçü) çöpteki son kartları inceliyor...`);
        this.emitState();
        return true;
      }
      const rawIdx = Number(arg);
      const choiceIdx =
        Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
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
      this.onVisualEvent({ type: "draw", seat: me, count: 1 });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} (Çöpçü) çöpten ${CARD_DEFS[chosen].name} kartını geri aldı!`,
        cid: chosen,
        tone: "info",
      });
      this.log(`♻️ ${G.names[me]} (Çöpçü) çöpten ${CARD_DEFS[chosen].name} kartını geri aldı!`);
      this.emitState();
      return true;
    }

    if (hid === "diplomat") {
      if (G.heroCharges[me] <= 0) return false;
      if (!Array.isArray(arg) || arg.length !== 2) return false;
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
        return false;
      }
      [G.slot[seatA], G.slot[seatB]] = [G.slot[seatB], G.slot[seatA]];
      G.heroCharges[me] -= 1;
      G.heroUsedThisTurn[me] = true;
      this.onVisualEvent({ type: "swap", seatA, seatB });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} (Diplomat): ${G.names[seatA]} ↔ ${G.names[seatB]} takas!`,
        tone: "info",
      });
      this.log(
        `🤝 ${G.names[me]} (Diplomat), ${G.names[seatA]} ↔ ${G.names[seatB]} slotlarını takas etti!`
      );
      this.emitState();
      return true;
    }

    return false;
  }

  resolveDiscover(choiceIdx: number) {
    const G = this.G;
    if (
      !G ||
      !G.pendingDiscover ||
      G.pendingDiscover.seat !== G.human ||
      G.winner !== null ||
      G.busy ||
      G.pendingProvoke ||
      this.pendingReact
    )
      return;
    const { options } = G.pendingDiscover;
    if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= options.length) return;
    const chosen = options[choiceIdx];
    G.hand[G.human].push(chosen);
    for (let i = 0; i < options.length; i++) {
      if (i !== choiceIdx) G.deck.push(options[i]);
    }
    this.shuffle(G.deck);
    G.pendingDiscover = null;
    this.onVisualEvent({ type: "draw", seat: G.human, count: 1 });
    this.log(`✨ Dilekçi ile ${CARD_DEFS[chosen].name} kartını seçtin!`);
    this.emitState();
  }

  resolveIllusion(targetSeat: number) {
    const G = this.G;
    if (!G || !G.pendingIllusion || G.pendingIllusion.seat !== G.human) return;
    if (G.winner !== null || G.busy || G.pendingProvoke || this.pendingReact) return;
    if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= G.n) return;
    if (G.slot[targetSeat] !== null) return;
    const { options, realCid } = G.pendingIllusion;
    G.pendingIllusion = null;
    this.placeIllusionCard(G.human, targetSeat, options, realCid);
  }

  resolveScavenge(choiceIdx: number) {
    const G = this.G;
    if (!G || !G.pendingScavenge || G.pendingScavenge.seat !== G.human) return;
    if (G.winner !== null || G.busy || G.pendingProvoke || this.pendingReact) return;
    const { options } = G.pendingScavenge;
    if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= options.length) return;
    const chosen = options[choiceIdx];
    const startIdx = Math.max(0, G.discard.length - 3);
    for (let i = G.discard.length - 1; i >= startIdx; i--) {
      if (G.discard[i] === chosen) {
        G.discard.splice(i, 1);
        break;
      }
    }
    G.hand[G.human].push(chosen);
    G.heroCharges[G.human] -= 1;
    G.heroUsedThisTurn[G.human] = true;
    G.pendingScavenge = null;
    this.onVisualEvent({ type: "draw", seat: G.human, count: 1 });
    this.onVisualEvent({
      type: "announce",
      text: `Çöpçü ile çöpten ${CARD_DEFS[chosen].name} kartını geri aldın!`,
      cid: chosen,
      tone: "info",
    });
    this.log(`♻️ Çöpçü ile çöpten ${CARD_DEFS[chosen].name} kartını geri aldın!`);
    this.emitState();
  }

  private drawCards(p: number, k: number) {
    const G = this.G!;
    let drawn = 0;
    for (let i = 0; i < k; i++) {
      if (G.deck.length === 0) {
        if (G.discard.length === 0) break;
        G.deck = this.shuffle([...G.discard]);
        G.discard = [];
        this.log("🔄 Deste bitti! Çöp karıştırıldı, herkes 1 can kaybetti.", "hit");
        for (let q = 0; q < G.n; q++) {
          G.hp[q] -= 1;
          G.lastCause[q] = "deste_bitti";
          this.onVisualEvent({ type: "hit", seat: q, amount: 1 });
        }
      }
      const card = G.deck.pop();
      if (card) {
        G.hand[p].push(card);
        drawn++;
      }
    }
    if (drawn > 0) {
      this.onVisualEvent({ type: "draw", seat: p, count: drawn });
    }
  }

  private cleanupSlots() {
    const G = this.G!;
    for (let p = 0; p < G.n; p++) {
      if (G.slot[p] && G.slot[p]!.spent) {
        const sc = G.slot[p]!;
        G.discard.push(sc.id);
        this.onVisualEvent({
          type: "destroy_slot",
          seat: p,
          cid: sc.id,
          visible: this.seenBy(sc, G.human),
        });
        G.slot[p] = null;
      }
    }
  }

  private checkEnd(): boolean {
    const G = this.G;
    if (!G || G.winner !== null) return true;
    const order =
      this.cfg.tiebreak === "seat"
        ? Array.from({ length: G.n }, (_, i) => i)
        : Array.from({ length: G.n }, (_, off) => (G.cur + off) % G.n);
    for (const p of order) {
      if (G.hp[p] <= 0) {
        G.winner = p;
        G.cause = G.lastCause[p] || "hasar";
        G.busy = false;
        this.clearPendingProvoke();
        const wName = G.names[p];
        this.lobbyScores[wName] = (this.lobbyScores[wName] || 0) + 1;
        this.nextStarterName = wName;
        this.log(`🏆 ${wName} 0 cana düşerek oyunu KAZANDI! (${G.cause})`, "win");
        this.onVisualEvent({ type: "thinking", seat: null });
        this.onVisualEvent({ type: "win", seat: p });
        this.emitState();
        return true;
      }
    }
    return false;
  }

  private async beginTurn() {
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

    this.onVisualEvent({ type: "turn", seat: me });

    const rnd = Math.floor((G.turns - 1) / G.n) + 1;
    if (me === 0) this.log(`━━ TUR ${rnd} ━━`, "turn");

    for (let i = 0; i < G.n; i++) {
      if (G.slot[i] && G.slot[i]!.mutedBy === me) G.slot[i]!.mutedBy = null;
    }

    const sc = G.slot[me];
    if (sc && sc.id === "saatli_bomba" && this.isActive(sc)) {
      sc.counter += 1;
      this.log(`⏱️ ${G.names[me]} önündeki Saatli Bomba: ${sc.counter}/2`, "hit");
      if (sc.counter >= 2) {
        sc.visible = true;
        sc.spent = true;
        const bdmg = sc.strong ? this.cfg.maxHp : 3;
        this.log(`💣 ${G.names[me]} önündeki Saatli Bomba patladı! (${bdmg} hasar)`, "hit");
        await this.applyHit(me, bdmg, null, false, "bomba", sc.strong);
        if (!this.G || this.G !== G) return;
        this.cleanupSlots();
      }
    }
    if (this.checkEnd()) return;

    const vc = G.slot[me];
    if (vc && vc.id === "vadeli_cekim" && this.isActive(vc)) {
      vc.counter += 1;
      if (vc.counter >= 1) {
        vc.visible = true;
        vc.spent = true;
        const cnt = vc.strong ? 3 : 2;
        this.log(`⏳ ${G.names[me]} önündeki Vadeli Çekim açıldı! (+${cnt} kart)`, "turn");
        this.onVisualEvent({ type: "reveal_slot", seat: me, cid: "vadeli_cekim" });
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} Vadeli Çekim ile +${cnt} kart çekti!`,
          cid: "vadeli_cekim",
          tone: "reveal",
        });
        this.drawCards(me, cnt);
        this.cleanupSlots();
      }
    }
    if (this.checkEnd()) return;

    this.drawCards(me, 1);
    if (this.checkEnd()) return;

    G.busy = false;
    this.emitState();

    if (me !== G.human) {
      this.onVisualEvent({ type: "thinking", seat: me });
      const thinkMs = 1600 + Math.floor(Math.random() * 700);
      void this.waitPauseAware(thinkMs).then(() => {
        if (this.G === G && G.cur === me && G.winner === null) {
          void this.runBotTurn(me);
        }
      });
    } else {
      this.onVisualEvent({ type: "thinking", seat: null });
    }
  }

  private serializePendingReact(viewerSeat: number): PendingReactView | null {
    const pr = this.pendingReact;
    if (!pr) return null;
    if (viewerSeat >= 0 && pr.eligibleSeats.has(viewerSeat) && !pr.responses.has(viewerSeat)) {
      return {
        id: pr.id,
        isMulti: pr.isMulti,
        forMe: true,
        maxPicks: pr.maxPicksBySeat.get(viewerSeat) ?? 0,
        targets: pr.targets.map((t) => ({ ...t })),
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

  private async openReactionWindow(
    G: SoloGameState,
    pendingHits: PendingHit[],
    isMulti: boolean
  ): Promise<Map<number, number[]>> {
    const targets: PendingReactTarget[] = pendingHits.map((h) => ({
      hitIdx: h.hitIdx,
      victim: h.victim,
      victimName: G.names[h.victim],
      victimHp: G.hp[h.victim],
      amt: h.amt,
    }));

    const eligibleSeats = new Set<number>();
    const maxPicksBySeat = new Map<number, number>();
    if (G.human >= 0 && G.human < G.n) {
      const count = G.hand[G.human].filter((c) => c === "yerine_cek").length;
      if (count > 0) {
        eligibleSeats.add(G.human);
        maxPicksBySeat.set(G.human, Math.min(count, pendingHits.length));
      }
    }

    const id = `react_${Date.now()}_${++this.reactSeq}`;
    const hasEligibleHuman = eligibleSeats.size > 0;

    if (!hasEligibleHuman) {
      const suspenseMs = REACT_MIN_DELAY_MS + Math.floor(Math.random() * 500);
      const startedAt = Date.now();
      const pr: PendingReactState = {
        id,
        isMulti,
        targets,
        eligibleSeats,
        maxPicksBySeat,
        responses: new Map(),
        startedAt,
        expiresAt: startedAt + suspenseMs,
        minDelayMs: REACT_MIN_DELAY_MS,
        timeoutTimer: null,
        minDelayTimer: null,
        resolved: false,
        finish: () => {},
        resolve: () => {},
      };
      this.pendingReact = pr;
      this.emitState();
      await this.waitPauseAware(suspenseMs);
      if (this.pendingReact === pr) {
        pr.resolved = true;
        this.pendingReact = null;
      }
      return new Map();
    }

    return new Promise<Map<number, number[]>>((resolve) => {
      const startedAt = Date.now();
      const expiresAt = startedAt + REACT_TIMEOUT_MS;
      const pr: PendingReactState = {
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
        finish: () => {},
        resolve,
      };
      pr.finish = () => {
        if (pr.resolved) return;
        pr.resolved = true;
        if (pr.timeoutTimer !== null) {
          window.clearTimeout(pr.timeoutTimer);
          pr.timeoutTimer = null;
        }
        if (pr.minDelayTimer !== null) {
          window.clearTimeout(pr.minDelayTimer);
          pr.minDelayTimer = null;
        }
        if (this.pendingReact === pr) {
          this.pendingReact = null;
        }
        resolve(pr.responses);
      };
      pr.timeoutTimer = window.setTimeout(() => pr.finish(), REACT_TIMEOUT_MS);
      this.pendingReact = pr;
      this.emitState();
    });
  }

  submitReact(hitIndices: number[]) {
    if (!this.pendingReact || !this.G) return;
    const pr = this.pendingReact;
    const seat = this.G.human;
    if (seat < 0 || !pr.eligibleSeats.has(seat) || pr.responses.has(seat)) return;

    const maxPicks = pr.maxPicksBySeat.get(seat) ?? 0;
    const maxHitIdx = pr.targets.length - 1;
    const sanitized: number[] = [];
    const seen = new Set<number>();
    if (Array.isArray(hitIndices)) {
      for (const raw of hitIndices) {
        const idx = Number(raw);
        if (!Number.isInteger(idx) || idx < 0 || idx > maxHitIdx) continue;
        if (seen.has(idx)) continue;
        seen.add(idx);
        sanitized.push(idx);
        if (sanitized.length >= maxPicks) break;
      }
    }

    pr.responses.set(seat, sanitized);
    if (pr.timeoutTimer !== null) {
      window.clearTimeout(pr.timeoutTimer);
      pr.timeoutTimer = null;
    }
    this.emitState();

    let allResponded = true;
    for (const s of pr.eligibleSeats) {
      if (!pr.responses.has(s)) {
        allResponded = false;
        break;
      }
    }
    if (allResponded) {
      const elapsed = Date.now() - pr.startedAt;
      const remainingMin = pr.minDelayMs - elapsed;
      if (remainingMin <= 0) {
        pr.finish();
      } else if (pr.minDelayTimer === null) {
        pr.minDelayTimer = window.setTimeout(() => pr.finish(), remainingMin);
      }
    }
  }

  private async resolveHitsBatch(rawHits: RawHit[], isMulti: boolean) {
    const G = this.G;
    if (!G || G.winner !== null) return;
    const n = G.n;

    // Stage A — Pre-Reaction Resolution
    const pendingHits: PendingHit[] = [];
    for (const raw of rawHits) {
      let v = raw.v;
      let amt = raw.amt;
      let cause = raw.cause;
      const { att, single, nocap = false } = raw;

      if (single) {
        for (let off = 0; off < n; off++) {
          const p = (G.cur + off) % n;
          const c = G.slot[p];
          if (c && c.id === "paratoner" && this.isActive(c)) {
            c.spent = true;
            c.visible = true;
            if (c.strong) amt += 1;
            this.log(`⚡ ${G.names[p]} Paratoner ile hasarı üzerine çekti!`, "hit");
            v = p;
            cause = "paratoner";
            break;
          }
        }
        const tc = G.slot[v];
        if (tc && tc.id === "tuzak" && this.isActive(tc) && att !== null && att !== v) {
          tc.spent = true;
          tc.visible = true;
          if (tc.strong) {
            G.hp[v] = Math.min(this.cfg.maxHp, G.hp[v] + 1);
            this.onVisualEvent({ type: "heal", seat: v, amount: 1 });
          }
          this.log(
            `🪤 ${G.names[v]} Tuzağı hasarı ${G.names[att]} üzerine geri yansıttı!`,
            "hit"
          );
          v = att;
          cause = "tuzak";
        }
      }

      const kc = G.slot[v];
      if (kc && kc.id === "kalkan_duvari" && this.isActive(kc) && kc.charges > 0) {
        kc.charges -= 1;
        kc.visible = true;
        if (kc.charges === 0) kc.spent = true;
        this.log(`🛡️ ${G.names[v]} Kalkan Duvarı hasarı engelledi!`, "hit");
        continue;
      }

      if (G.heroBarrier[v]) {
        G.heroBarrier[v] = null;
        this.log(`🛡️ Koruyucu'nun gizli kalkanı ${G.names[v]} oyuncusuna gelen hasarı engelledi!`, "hit");
        this.onVisualEvent({
          type: "announce",
          text: `Koruyucu'nun gizli kalkanı ${G.names[v]}'ye gelen hasarı engelledi!`,
          tone: "reveal",
        });
        continue;
      }

      for (let off = 1; off < n; off++) {
        const k = (v + off) % n;
        const c = G.slot[k];
        if (c && c.id === "kefil" && this.isActive(c) && c.target === v) {
          c.spent = true;
          c.visible = true;
          if (c.strong) amt += 1;
          this.log(`📜 ${G.names[k]} Kefil olarak ${G.names[v]} yerine hasarı üstlendi!`, "hit");
          v = k;
          cause = "kefil";
          break;
        }
      }

      if (this.cfg.cap > 0 && !nocap) amt = Math.min(amt, this.cfg.cap);

      if (G.hp[v] - amt <= 0) {
        for (let off = 1; off < n; off++) {
          const f = (v + off) % n;
          const c = G.slot[f];
          if (c && c.id === "fedai" && this.isActive(c) && c.target === v) {
            c.visible = true;
            c.spent = true;
            if (c.strong) amt = G.hp[f];
            this.log(`🕶️ ${G.names[f]} Fedai olarak ${G.names[v]} yerine atladı!`, "hit");
            v = f;
            cause = "fedai";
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

    const cancelledHitIndices = new Set<number>();
    for (let off = 0; off < n; off++) {
      const h = (G.cur + off) % n;
      if (h === G.human) {
        const rawChosen = responses.get(h);
        if (!rawChosen || rawChosen.length === 0) continue;
        const maxPicks = G.hand[h].filter((c) => c === "yerine_cek").length;
        const seen = new Set<number>();
        const chosen: number[] = [];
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
          this.onVisualEvent({ type: "play_action", seat: h, cid: "yerine_cek", targetSeat: hit.victim });
          this.log(
            `🎩 Sen Yerine Çek oynadın! ${G.names[hit.victim]} hasar yerine 2 kart çekti.`,
            "hit"
          );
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
          const victimIsHuman = hit.victim === G.human;
          const shouldReact =
            this.cfg.botDifficulty === "easy"
              ? isLethal
                ? Math.random() < (victimIsHuman ? 0.35 : 0.45)
                : Math.random() < (victimIsHuman ? 0.15 : 0.2)
              : isLethal;
          if (shouldReact) {
            G.hand[h].splice(cardPos, 1);
            G.discard.push("yerine_cek");
            cancelledHitIndices.add(hit.hitIdx);
            this.onVisualEvent({ type: "play_action", seat: h, cid: "yerine_cek", targetSeat: hit.victim });
            this.log(
              isLethal
                ? `🎩 ${G.names[h]} Yerine Çek ile ${G.names[hit.victim]}'nin kazanmasını engelledi!`
                : `🎩 ${G.names[h]} Yerine Çek oynadı! ${G.names[hit.victim]} hasar yerine 2 kart çekti.`,
              "hit"
            );
            this.drawCards(hit.victim, 2);
          }
        }
      }
    }

    // Stage C — Apply Remaining Damage
    const ikizHits: RawHit[] = [];
    for (const hit of pendingHits) {
      if (cancelledHitIndices.has(hit.hitIdx)) continue;
      const before = G.hp[hit.victim];
      G.hp[hit.victim] -= hit.amt;
      G.lastCause[hit.victim] = hit.cause;
      this.onVisualEvent({ type: "hit", seat: hit.victim, amount: hit.amt });
      this.log(
        `💥 ${G.names[hit.victim]} ${hit.amt} hasar aldı (${before} → ${Math.max(0, G.hp[hit.victim])} can).`,
        "hit"
      );
      if (hit.amt > 0) {
        for (let off = 1; off < n; off++) {
          const k = (hit.victim + off) % n;
          const c = G.slot[k];
          if (c && c.id === "ikiz" && this.isActive(c) && c.target === hit.victim) {
            c.visible = true;
            c.spent = true;
            const dmgIkiz = c.strong ? hit.amt : 1;
            this.onVisualEvent({ type: "reveal_slot", seat: k, cid: "ikiz" });
            this.onVisualEvent({
              type: "announce",
              text: `${G.names[k]}'nin İkiz'i tetiklendi! (${dmgIkiz} hasar)`,
              cid: "ikiz",
              tone: "hit",
            });
            this.log(
              `🔗 ${G.names[k]} önündeki İkiz tetiklendi! (${G.names[hit.victim]} hasar aldı → ${G.names[k]} ${dmgIkiz} hasar)`,
              "hit"
            );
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

  private async applyHit(
    v: number,
    amt: number,
    att: number | null,
    single: boolean,
    cause: string,
    nocap = false
  ) {
    await this.resolveHitsBatch([{ v, amt, att, single, cause, nocap }], false);
  }

  private isValidActionArg(me: number, effCid: CardId, arg: any): boolean {
    const G = this.G!;
    if (effCid === "hasar" || effCid === "cifte_hasar") {
      return typeof arg === "number" && arg >= 0 && arg < G.n && arg !== me;
    }
    if (effCid === "sifa") {
      return typeof arg === "number" && arg >= 0 && arg < G.n && G.hp[arg] < this.cfg.maxHp;
    }
    if (effCid === "ac") {
      return typeof arg === "number" && Boolean(G.slot[arg]) && !G.slot[arg]!.visible;
    }
    if (effCid === "bak") {
      return typeof arg === "number" && Boolean(G.slot[arg]) && !this.seenBy(G.slot[arg], me);
    }
    if (effCid === "yok_et" || effCid === "kaotik_donusum") {
      return typeof arg === "number" && arg >= 0 && arg < G.n && Boolean(G.slot[arg]);
    }
    if (effCid === "sustur") {
      return typeof arg === "number" && Boolean(G.slot[arg]) && G.slot[arg]!.mutedBy === null;
    }
    if (effCid === "takas") {
      return (
        Array.isArray(arg) &&
        arg.length === 2 &&
        arg[0] !== arg[1] &&
        arg[0] >= 0 &&
        arg[0] < G.n &&
        arg[1] >= 0 &&
        arg[1] < G.n &&
        Boolean(G.slot[arg[0]] || G.slot[arg[1]])
      );
    }
    if (effCid === "kaydir") {
      return G.slot.some(Boolean);
    }
    if (effCid === "hirsiz") {
      return typeof arg === "number" && arg >= 0 && arg < G.n && arg !== me && G.hand[arg].length > 0;
    }
    if (effCid === "sorgu") {
      return (
        Boolean(arg) &&
        typeof arg === "object" &&
        Number.isInteger(arg.target) &&
        arg.target >= 0 &&
        arg.target < G.n &&
        Boolean(G.slot[arg.target]) &&
        !G.slot[arg.target]!.visible &&
        typeof arg.guess === "string" &&
        STATUS_IDS.has(arg.guess as CardId)
      );
    }
    if (effCid === "kiskirt") {
      return Number.isInteger(arg) && arg >= 0 && arg < G.n && arg !== me;
    }
    return true;
  }

  private pickTwoWorstCardIndices(hand: CardId[]): [number, number] {
    const ranked = hand.map((cid, idx) => {
      const r = DISCARD_ORDER.indexOf(cid);
      return { idx, rank: r >= 0 ? r : 999 };
    });
    ranked.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
    return [ranked[0].idx, ranked[1].idx];
  }

  private botShouldProvokeDamage(targetSeat: number, caster: number): boolean {
    const vBase = this.makeView(targetSeat);
    const vDmg = this.makeView(targetSeat);
    this.dryHit(vDmg, caster, 1, targetSeat, true);
    return this.evalView(vDmg, targetSeat) >= this.evalView(vBase, targetSeat) - 0.075;
  }

  private applyProvokeDiscard(targetSeat: number, caster: number, indices: [number, number]) {
    const G = this.G!;
    const sorted = [...indices].sort((a, b) => b - a);
    const discardedNames: string[] = [];
    for (const idx of sorted) {
      const [cid] = G.hand[targetSeat].splice(idx, 1);
      G.discard.push(cid);
      discardedNames.push(CARD_DEFS[cid].name);
      this.onVisualEvent({ type: "discard", seat: targetSeat, cid });
    }
    this.onVisualEvent({
      type: "announce",
      text: `${G.names[targetSeat]}, ${G.names[caster]}'nin Kışkırt'ına karşılık 2 kart attı.`,
      cid: "kiskirt",
      tone: "info",
    });
    this.log(
      `🃏 ${G.names[targetSeat]}, ${G.names[caster]}'nin Kışkırt'ına karşılık 2 kart attı (${discardedNames.join(", ")}).`
    );
  }

  private consumeBumerangAttack(me: number): RawHit | null {
    const G = this.G!;
    const bc = G.slot[me];
    if (bc && bc.id === "bumerang" && this.isActive(bc)) {
      bc.visible = true;
      bc.spent = true;
      const dmg = bc.strong ? 2 : 1;
      this.onVisualEvent({ type: "reveal_slot", seat: me, cid: "bumerang" });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} önündeki Bumerang geri tepti! (${dmg} hasar)`,
        cid: "bumerang",
        tone: "hit",
      });
      this.log(`🪃 ${G.names[me]} önündeki Bumerang geri tepti! (${dmg} hasar)`, "hit");
      return { v: me, amt: dmg, att: null, single: false, cause: "bumerang", nocap: false };
    }
    return null;
  }

  async resolveProvoke(choice: "damage" | "discard", cardIndices?: number[]) {
    const G = this.G;
    if (!G || !G.pendingProvoke || G.winner !== null || G.busy || this.pendingReact) return;
    if (G.pendingProvoke.target !== G.human) return;
    if (choice !== "damage" && choice !== "discard") return;

    const { caster, target } = G.pendingProvoke;

    if (choice === "discard") {
      if (G.hand[target].length < 2) return;
      let picked: [number, number];
      if (cardIndices !== undefined && cardIndices !== null) {
        if (!Array.isArray(cardIndices) || cardIndices.length !== 2) return;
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
          return;
        }
        picked = [i0, i1];
      } else {
        picked = this.pickTwoWorstCardIndices(G.hand[target]);
      }
      G.pendingProvoke = null;
      this.applyProvokeDiscard(target, caster, picked);
      this.emitState();
      if (this.provokeWaiter) {
        const w = this.provokeWaiter;
        this.provokeWaiter = null;
        w.resolve();
      }
      return;
    }

    G.pendingProvoke = null;
    G.busy = true;
    this.log(`😤 ${G.names[target]} kışkırtıldı ve ${G.names[caster]}'ye 1 hasar vurdu!`, "hit");
    await this.applyHit(caster, 1, target, true, "kiskirt");
    if (!this.G || this.G !== G) return;
    this.cleanupSlots();
    G.busy = false;
    if (!this.checkEnd()) this.emitState();
    if (this.provokeWaiter) {
      const w = this.provokeWaiter;
      this.provokeWaiter = null;
      w.resolve();
    }
  }

  async playCard(cid: CardId | "_clear_slot", arg: any) {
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
      G.cur !== G.human ||
      G.awaitingDiscard
    )
      return;
    await this.executePlay(G.human, cid, arg);
  }

  private async executePlay(me: number, cid: CardId | "_clear_slot", arg: any) {
    const G = this.G!;
    if (cid === "_clear_slot") {
      const removed = G.slot[me];
      if (!removed || G.usedStatus) return;
      G.discard.push(removed.id);
      this.onVisualEvent({
        type: "destroy_slot",
        seat: me,
        cid: removed.id,
        visible: this.seenBy(removed, G.human),
      });
      G.slot[me] = null;
      G.usedStatus = true;
      G.playedAnyCardThisTurn = true;
      this.log(
        `🗑️ ${G.names[me]}, durum hakkını kullanarak önündeki kartı kaldırdı (${CARD_DEFS[removed.id].name}).`
      );
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} önündeki kartı kaldırdı`,
        cid: removed.id,
        tone: "info",
      });
      this.emitState();
      return;
    }

    const def = CARD_DEFS[cid];
    if (!def || def.isReaction) return;
    const cardIdx = G.hand[me].indexOf(cid);
    if (cardIdx === -1) return;

    if (def.group === "status") {
      if (G.usedStatus) return;
      const { owner, strong, target } = arg as {
        owner: number;
        strong: boolean;
        target: number | null;
      };
      G.busy = true;
      const c = this.makeStatusCard(cid, strong, me, target);
      G.slot[owner] = c;
      if (this.cfg.arming) G.pendingArm.push(c);
      G.hand[me].splice(cardIdx, 1);
      G.usedStatus = true;
      G.playedAnyCardThisTurn = true;
      const where = owner === me ? "kendi önüne" : `${G.names[owner]} önüne`;
      const mode = strong
        ? `AÇIK ${def.name}`
        : me === G.human
        ? `GİZLİ ${def.name}`
        : "GİZLİ bir kart";
      const tgt = target !== null ? ` (hedef: ${G.names[target]})` : "";
      this.log(`🃏 ${G.names[me]}, ${where} ${mode}${tgt} koydu.`);
      this.onVisualEvent({
        type: "play_status",
        seat: me,
        ownerSeat: owner,
        cid,
        visible: strong || me === G.human,
        isOpen: strong,
      });
      G.busy = false;
      this.emitState();
      return;
    }

    if (G.usedAction) return;

    const effectiveCid: CardId | null = cid === "kopyala" ? G.lastActionDiscard : cid;
    if (!effectiveCid || effectiveCid === "kopyala" || effectiveCid === "yerine_cek") return;
    if (!this.isValidActionArg(me, effectiveCid, arg)) return;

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

    const targetSeat =
      typeof arg === "number"
        ? arg
        : arg && typeof arg === "object" && typeof arg.target === "number"
        ? arg.target
        : null;
    this.onVisualEvent({ type: "play_action", seat: me, cid, targetSeat });
    if (cid === "kopyala") {
      this.log(`🪞 ${G.names[me]} Kopyala ile ${CARD_DEFS[effectiveCid].name} kartını kopyaladı!`);
    }

    if (effectiveCid === "hasar") {
      this.log(`⚔️ ${G.names[me]} → ${G.names[arg]} (Hasar: 2)`);
      this.onVisualEvent({ type: "announce", text: `${G.names[me]} → ${G.names[arg]} (Hasar: 2)`, cid: effectiveCid, tone: "hit" });
      const rawHits: RawHit[] = [{ v: arg, amt: 2, att: me, single: true, cause: "hasar", nocap: false }];
      const bumHit = this.consumeBumerangAttack(me);
      if (bumHit) rawHits.push(bumHit);
      await this.resolveHitsBatch(rawHits, rawHits.length > 1);
      if (!this.G || this.G !== G) return;
    } else if (effectiveCid === "cifte_hasar") {
      this.log(`⚔️ ${G.names[me]} → ${G.names[arg]} (Çifte Hasar: 3)`);
      this.onVisualEvent({ type: "announce", text: `${G.names[me]} → ${G.names[arg]} (Çifte Hasar: 3)`, cid: effectiveCid, tone: "hit" });
      const rawHits: RawHit[] = [{ v: arg, amt: 3, att: me, single: true, cause: "cifte_hasar", nocap: false }];
      const bumHit = this.consumeBumerangAttack(me);
      if (bumHit) rawHits.push(bumHit);
      await this.resolveHitsBatch(rawHits, rawHits.length > 1);
      if (!this.G || this.G !== G) return;
    } else if (effectiveCid === "toplu_hasar") {
      this.log(`🌩️ ${G.names[me]} Toplu Hasar (${this.cfg.dmgToplu}) oynadı!`);
      this.onVisualEvent({ type: "announce", text: `${G.names[me]} Toplu Hasar oynadı!`, cid: effectiveCid, tone: "hit" });
      const rawHits: RawHit[] = [];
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
      const b = G.hp[arg];
      G.hp[arg] = Math.min(this.cfg.maxHp, G.hp[arg] + 1);
      this.onVisualEvent({ type: "heal", seat: arg, amount: 1 });
      this.onVisualEvent({ type: "announce", text: `${G.names[me]}, ${G.names[arg]}'ye Şifa attı (+1 can)`, cid: effectiveCid, tone: "info" });
      this.log(`💚 ${G.names[me]}, ${G.names[arg]}'ye Şifa attı (${b} → ${G.hp[arg]}).`);
      const bc = G.slot[me];
      if (bc && bc.id === "bumerang" && this.isActive(bc) && bc.strong) {
        bc.visible = true;
        bc.spent = true;
        const bBefore = G.hp[me];
        G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
        this.onVisualEvent({ type: "reveal_slot", seat: me, cid: "bumerang" });
        if (G.hp[me] > bBefore) {
          this.onVisualEvent({ type: "heal", seat: me, amount: G.hp[me] - bBefore });
        }
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} önündeki Açık Bumerang Şifa'yı geri yansıttı! (+1 can)`,
          cid: "bumerang",
          tone: "info",
        });
        this.log(
          `🪃 ${G.names[me]} önündeki Açık Bumerang Şifa'yı geri yansıttı! (${bBefore} → ${G.hp[me]} can)`
        );
      }
    } else if (effectiveCid === "kart_cek") {
      this.drawCards(me, 2);
      this.onVisualEvent({ type: "announce", text: `${G.names[me]} 2 kart çekti`, cid: effectiveCid, tone: "info" });
      this.log(`📚 ${G.names[me]} 2 kart çekti.`);
    } else if (effectiveCid === "yok_et") {
      this.log(`🔨 ${G.names[me]}, ${G.names[arg]} önündeki kartı yok etti.`);
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]}, ${G.names[arg]} önündeki kartı yok etti!`,
        cid: "yok_et",
        tone: "hit",
      });
      if (G.slot[arg]) G.slot[arg]!.spent = true;
    } else if (effectiveCid === "kaotik_donusum") {
      const oldSlot = G.slot[arg];
      if (oldSlot) {
        G.discard.push(oldSlot.id);
        this.onVisualEvent({
          type: "destroy_slot",
          seat: arg,
          cid: oldSlot.id,
          visible: this.seenBy(oldSlot, G.human),
        });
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
        let foundTarget: number | null = null;
        if (foundDef.needsTarget) {
          const others = Array.from({ length: G.n }, (_, i) => i).filter((i) => i !== arg);
          foundTarget = others[Math.floor(Math.random() * others.length)];
        }
        const newCard = this.makeStatusCard(foundId, false, -1, foundTarget);
        G.slot[arg] = newCard;
        if (this.cfg.arming) G.pendingArm.push(newCard);
        this.onVisualEvent({
          type: "play_status",
          seat: me,
          ownerSeat: arg,
          cid: foundId,
          visible: false,
          isOpen: false,
        });
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]}, ${G.names[arg]} önündeki kartı Kaotik Dönüşüm ile değiştirdi!`,
          cid: "kaotik_donusum",
          tone: "info",
        });
        this.log(
          `🌀 ${G.names[me]}, ${G.names[arg]} önündeki kartı Kaotik Dönüşüm ile gizli bir durum kartına dönüştürdü!`
        );
      } else {
        this.log(
          `🌀 ${G.names[me]}, ${G.names[arg]} önündeki kartı Kaotik Dönüşüm ile yok etti (destede durum kartı kalmadı).`
        );
      }
    } else if (effectiveCid === "takas") {
      const [i, j] = arg as [number, number];
      [G.slot[i], G.slot[j]] = [G.slot[j], G.slot[i]];
      this.onVisualEvent({ type: "swap", seatA: i, seatB: j });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]}: ${G.names[i]} ↔ ${G.names[j]} takas!`,
        cid: "takas",
        tone: "info",
      });
      this.log(`🔀 ${G.names[me]}, ${G.names[i]} ↔ ${G.names[j]} kartlarını takas etti.`);
    } else if (effectiveCid === "kaydir") {
      const old = [...G.slot];
      G.slot = old.map((_, i) => old[(i - 1 + G.n) % G.n]);
      this.onVisualEvent({ type: "shift" });
      this.onVisualEvent({
        type: "announce",
        text: `${G.names[me]} Kaydır oynadı! Kartlar saat yönünde kaydı.`,
        cid: "kaydir",
        tone: "info",
      });
      this.log(`➡️ ${G.names[me]} Kaydır oynadı! Tüm slotlar saat yönünde kaydı.`);
    } else if (effectiveCid === "sustur") {
      if (G.slot[arg]) G.slot[arg]!.mutedBy = me;
      this.log(`🤫 ${G.names[me]}, ${G.names[arg]} önündeki kartı 1 tur susturdu.`);
    } else if (effectiveCid === "bak") {
      if (G.slot[arg]) {
        G.slot[arg]!.known.add(me);
        if (me === G.human) {
          this.onVisualEvent({ type: "reveal_slot", seat: arg, cid: G.slot[arg]!.id });
          this.onVisualEvent({
            type: "announce",
            text: `${G.names[arg]} önündeki gizli kart: ${CARD_DEFS[G.slot[arg]!.id].name}`,
            cid: G.slot[arg]!.id,
            tone: "reveal",
          });
        }
      }
      this.log(
        me === G.human
          ? `🔭 ${G.names[arg]} önündeki gizli karta baktın: ${CARD_DEFS[G.slot[arg]!.id].name}!`
          : `🔭 ${G.names[me]}, ${G.names[arg]} önündeki gizli karta baktı.`
      );
    } else if (effectiveCid === "ac") {
      if (G.slot[arg]) {
        G.slot[arg]!.visible = true;
        this.onVisualEvent({ type: "reveal_slot", seat: arg, cid: G.slot[arg]!.id });
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[arg]} önündeki kart açıldı: ${CARD_DEFS[G.slot[arg]!.id].name}!`,
          cid: G.slot[arg]!.id,
          tone: "reveal",
        });
        this.log(
          `🔦 ${G.names[me]}, ${G.names[arg]} önündeki gizli kartı açtı: ${CARD_DEFS[G.slot[arg]!.id].name}!`
        );
      }
    } else if (effectiveCid === "hirsiz" && G.hand[arg].length > 0) {
      const idx = Math.floor(Math.random() * G.hand[arg].length);
      const st = G.hand[arg].splice(idx, 1)[0];
      G.hand[me].push(st);
      this.onVisualEvent({ type: "draw", seat: me, count: 1 });
      this.log(
        `🦝 ${G.names[me]}, ${G.names[arg]} elinden 1 kart çaldı${
          me === G.human ? ` (${CARD_DEFS[st].name})` : ""
        }.`
      );
    } else if (effectiveCid === "sorgu") {
      const { target, guess } = arg as { target: number; guess: CardId };
      const sc = G.slot[target];
      if (sc && sc.id === guess) {
        sc.visible = true;
        sc.spent = true;
        const before = G.hp[target];
        G.hp[target] = Math.min(this.cfg.maxHp, G.hp[target] + 1);
        this.onVisualEvent({ type: "reveal_slot", seat: target, cid: sc.id });
        if (G.hp[target] > before) {
          this.onVisualEvent({ type: "heal", seat: target, amount: G.hp[target] - before });
        }
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} Sorgu'da bildi: ${CARD_DEFS[sc.id].name}! ${G.names[target]}'nin kartı yok oldu (+1 can).`,
          cid: sc.id,
          tone: "reveal",
        });
        this.log(
          `🕵️ ${G.names[me]} Sorgu ile ${G.names[target]} önündeki kartı BİLDİ (${CARD_DEFS[sc.id].name})! Kart yok edildi ve ${G.names[target]} +1 can aldı (${before} → ${G.hp[target]}).`
        );
      } else {
        const before = G.hp[me];
        G.hp[me] = Math.min(this.cfg.maxHp, G.hp[me] + 1);
        if (G.hp[me] > before) {
          this.onVisualEvent({ type: "heal", seat: me, amount: G.hp[me] - before });
        }
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} Sorgu'da yanıldı (${CARD_DEFS[guess].name})! +1 can aldı.`,
          cid: "sorgu",
          tone: "info",
        });
        this.log(
          `🕵️ ${G.names[me]} Sorgu ile ${G.names[target]} için "${CARD_DEFS[guess].name}" tahmin etti ama YANILDI! ${G.names[me]} +1 can aldı (${before} → ${G.hp[me]}).`
        );
      }
    } else if (effectiveCid === "kiskirt") {
      const target: number = arg;
      if (G.hand[target].length < 2) {
        this.log(
          `😤 ${G.names[me]}, ${G.names[target]}'yi Kışkırttı! Yeterli kartı yok, zorunlu 1 hasar vurdu.`,
          "hit"
        );
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} → ${G.names[target]} (Kışkırt: zorunlu 1 hasar!)`,
          cid: "kiskirt",
          tone: "hit",
        });
        await this.applyHit(me, 1, target, true, "kiskirt");
        if (!this.G || this.G !== G) return;
      } else if (target !== G.human) {
        if (this.botShouldProvokeDamage(target, me)) {
          this.log(
            `😤 ${G.names[me]}, ${G.names[target]}'yi Kışkırttı! ${G.names[target]} 1 hasar vurmayı seçti.`,
            "hit"
          );
          this.onVisualEvent({
            type: "announce",
            text: `${G.names[target]} kışkırtıldı ve ${G.names[me]}'ye 1 hasar vurdu!`,
            cid: "kiskirt",
            tone: "hit",
          });
          await this.applyHit(me, 1, target, true, "kiskirt");
          if (!this.G || this.G !== G) return;
        } else {
          const picked = this.pickTwoWorstCardIndices(G.hand[target]);
          this.applyProvokeDiscard(target, me, picked);
        }
      } else {
        G.pendingProvoke = {
          id: `provoke_${Date.now()}_${++this.provokeSeq}`,
          caster: me,
          casterName: G.names[me],
          target,
          targetName: G.names[target],
          canDiscard: true,
          expiresAt: Date.now() + PROVOKE_TIMEOUT_MS,
        };
        let resolveWaiter!: () => void;
        const promise = new Promise<void>((res) => {
          resolveWaiter = res;
        });
        this.provokeWaiter = { promise, resolve: resolveWaiter };
        this.log(`😤 ${G.names[me]}, ${G.names[target]}'yi Kışkırttı! Seçim bekleniyor...`);
        this.onVisualEvent({
          type: "announce",
          text: `${G.names[me]} seni Kışkırttı! 1 hasar vur veya 2 kart at.`,
          cid: "kiskirt",
          tone: "hit",
        });
      }
    }

    this.cleanupSlots();
    G.busy = false;
    if (!this.checkEnd()) this.emitState();
  }

  discardCard(index: number) {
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
      G.cur !== G.human
    )
      return;
    if (index < 0 || index >= G.hand[G.human].length) return;
    const [cid] = G.hand[G.human].splice(index, 1);
    G.discard.push(cid);
    this.onVisualEvent({ type: "discard", seat: G.human, cid });
    this.onVisualEvent({
      type: "announce",
      text: `El limitinden dolayı ${CARD_DEFS[cid].name} attın.`,
      cid,
      tone: "info",
    });
    this.log(`🗑️ El limitinden dolayı ${CARD_DEFS[cid].name} attın.`);
    const limit = this.getHandLimit(G.human);
    if (G.hand[G.human].length <= limit) {
      G.awaitingDiscard = false;
      this.finishTurn();
    } else {
      this.emitState();
    }
  }

  finishTurn() {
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
      this.pendingReact
    )
      return;
    const me = G.cur;

    if (!G.istifciBonusChecked) {
      G.istifciBonusChecked = true;
      if (G.heroId[me] === "istifci" && (!G.usedStatus || !G.usedAction) && G.heroCharges[me] > 0) {
        G.heroCharges[me] -= 1;
        this.drawCards(me, 1);
        this.log(
          `🎒 ${G.names[me]} (İstifçi) kullanmadığı hak için +1 kart çekti (kalan: ${G.heroCharges[me]}).`
        );
        if (this.checkEnd()) return;
      }
    }

    const limit = this.getHandLimit(me);
    if (me === G.human && G.hand[me].length > limit) {
      G.awaitingDiscard = true;
      this.emitState();
      return;
    }
    while (G.hand[me].length > limit) {
      let discarded = false;
      for (const d of DISCARD_ORDER) {
        const idx = G.hand[me].indexOf(d);
        if (idx !== -1) {
          G.hand[me].splice(idx, 1);
          G.discard.push(d);
          this.onVisualEvent({ type: "discard", seat: me, cid: d });
          discarded = true;
          break;
        }
      }
      if (!discarded) {
        const fallback = G.hand[me].pop()!;
        G.discard.push(fallback);
        this.onVisualEvent({ type: "discard", seat: me, cid: fallback });
      }
    }
    for (const c of G.pendingArm) c.armed = true;
    G.pendingArm = [];
    G.awaitingDiscard = false;
    G.cur = (me + 1) % G.n;
    this.emitState();
    void this.beginTurn();
  }

  // === BOT AI (exact port) ===
  private makeView(me: number): SimView {
    const G = this.G!;
    return {
      n: G.n,
      cur: G.cur,
      hp: [...G.hp],
      slot: G.slot.map((c) => (c && !c.spent && this.seenBy(c, me) ? this.cloneSlot(c) : null)),
      heroBarrier: G.heroBarrier.map((b) => Boolean(b && b.placer === me)),
    };
  }

  private evalView(v: SimView, me: number): number {
    const order =
      this.cfg.tiebreak === "seat"
        ? Array.from({ length: v.n }, (_, i) => i)
        : Array.from({ length: v.n }, (_, off) => (v.cur + off) % v.n);
    for (const p of order) if (v.hp[p] <= 0) return p === me ? 10 : -10;
    const W: number[] = [];
    let sum = 0;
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
        else if (k.id === "fedai")
          c += ((k.strong ? 0.5 : 0.25) + 0.1 * (this.cfg.maxHp - v.hp[k.target!])) * m;
        else if (k.id === "kefil") c += 0.4 * m;
        else if (k.id === "ikiz") {
          const tHp =
            k.target !== null && k.target >= 0 && k.target < v.n ? v.hp[k.target] : this.cfg.maxHp;
          c += ((k.strong ? 0.52 : 0.30) + 0.08 * (this.cfg.maxHp - tHp)) * m;
        } else if (k.id === "bumerang") c += (k.strong ? 0.55 : 0.32) * m;
        else if (k.id === "vadeli_cekim") c += (k.strong ? 0.22 : 0.15) * m;
        c -= 0.03;
      }
      const w = Math.exp(1.5 * c);
      W.push(w);
      sum += w;
    }
    return W[me] / sum;
  }

  private evalExpectedCard(me: number, slotP: number, pair: CardId[]): number {
    let total = 0;
    for (const cid of pair) {
      const v = this.makeView(me);
      v.slot[slotP] = this.makeStatusCard(cid, false, -1, null);
      total += this.evalView(v, me);
    }
    return total / pair.length;
  }

  private dryHit(v: SimView, target: number, amt: number, att: number | null, single: boolean) {
    const n = v.n;
    if (single) {
      for (let off = 0; off < n; off++) {
        const p = (v.cur + off) % n;
        const c = v.slot[p];
        if (c && c.id === "paratoner" && this.isActive(c)) {
          c.spent = true;
          if (c.strong) amt += 1;
          target = p;
          break;
        }
      }
      const tc = v.slot[target];
      if (tc && tc.id === "tuzak" && this.isActive(tc) && att !== null && att !== target) {
        tc.spent = true;
        if (tc.strong) v.hp[target] = Math.min(this.cfg.maxHp, v.hp[target] + 1);
        target = att;
      }
    }
    const kc = v.slot[target];
    if (kc && kc.id === "kalkan_duvari" && this.isActive(kc) && kc.charges > 0) {
      kc.charges -= 1;
      if (kc.charges === 0) kc.spent = true;
      return;
    }
    if (v.heroBarrier[target]) {
      v.heroBarrier[target] = false;
      return;
    }
    for (let off = 1; off < n; off++) {
      const k = (target + off) % n;
      const c = v.slot[k];
      if (c && c.id === "kefil" && this.isActive(c) && c.target === target) {
        c.spent = true;
        if (c.strong) amt += 1;
        target = k;
        break;
      }
    }
    if (this.cfg.cap > 0) amt = Math.min(amt, this.cfg.cap);
    if (v.hp[target] - amt <= 0) {
      for (let off = 1; off < n; off++) {
        const f = (target + off) % n;
        const c = v.slot[f];
        if (c && c.id === "fedai" && this.isActive(c) && c.target === target) {
          c.spent = true;
          if (c.strong) amt = v.hp[f];
          target = f;
          break;
        }
      }
    }
    v.hp[target] -= amt;
    if (amt > 0) {
      for (let off = 1; off < n; off++) {
        const k = (target + off) % n;
        const c = v.slot[k];
        if (c && c.id === "ikiz" && this.isActive(c) && c.target === target) {
          c.spent = true;
          const dmgIkiz = c.strong ? amt : 1;
          this.dryHit(v, k, dmgIkiz, null, false);
        }
      }
    }
  }

  private dryPlay(v: SimView, me: number, cid: CardId | "_clear_slot", arg: any) {
    if (cid === "_clear_slot") {
      v.slot[me] = null;
      return;
    }
    const d = CARD_DEFS[cid];
    if (d.group === "status") {
      v.slot[arg.owner] = this.makeStatusCard(cid, arg.strong, me, arg.target);
      return;
    }
    if (cid === "kopyala") {
      const last = this.G?.lastActionDiscard;
      if (last && last !== "kopyala" && last !== "yerine_cek") {
        this.dryPlay(v, me, last, arg);
      }
      return;
    }
    if (cid === "hasar" || cid === "cifte_hasar" || cid === "toplu_hasar") {
      const bc = v.slot[me];
      let bumDmg = 0;
      if (bc && bc.id === "bumerang" && this.isActive(bc)) {
        bc.spent = true;
        bumDmg = bc.strong ? 2 : 1;
      }
      if (cid === "hasar") this.dryHit(v, arg, 2, me, true);
      else if (cid === "cifte_hasar") this.dryHit(v, arg, 3, me, true);
      else {
        for (let off = 0; off < v.n; off++)
          this.dryHit(v, (me + off) % v.n, this.cfg.dmgToplu, me, false);
      }
      if (bumDmg > 0) this.dryHit(v, me, bumDmg, null, false);
    } else if (cid === "sifa") {
      v.hp[arg] = Math.min(this.cfg.maxHp, v.hp[arg] + 1);
      const bc = v.slot[me];
      if (bc && bc.id === "bumerang" && this.isActive(bc) && bc.strong) {
        bc.spent = true;
        v.hp[me] = Math.min(this.cfg.maxHp, v.hp[me] + 1);
      }
    } else if (cid === "yok_et" && v.slot[arg]) v.slot[arg]!.spent = true;
    else if (cid === "kaotik_donusum" && v.slot[arg]) v.slot[arg] = null;
    else if (cid === "takas") {
      const [i, j] = arg as [number, number];
      [v.slot[i], v.slot[j]] = [v.slot[j], v.slot[i]];
    } else if (cid === "kaydir") {
      const old = [...v.slot];
      v.slot = old.map((_, i) => old[(i - 1 + v.n) % v.n]);
    } else if (cid === "sustur" && v.slot[arg]) v.slot[arg]!.mutedBy = me;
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
        const vDmg: SimView = {
          n: v.n,
          cur: v.cur,
          hp: [...v.hp],
          slot: v.slot.map((c) => this.cloneSlot(c)),
          heroBarrier: [...v.heroBarrier],
        };
        this.dryHit(vDmg, me, 1, arg, true);
        if (this.evalView(vDmg, arg) >= this.evalView(v, arg) - 0.075) {
          this.dryHit(v, me, 1, arg, true);
        }
      }
    }
  }

  private pickSorguGuess(me: number, target: number): CardId {
    const G = this.G!;
    const c = G.slot[target]!;
    if (this.seenBy(c, me)) return c.id;
    if (c.illusionOwner === me && c.illusionPair && c.illusionPair.length > 0) {
      return c.illusionPair[Math.floor(Math.random() * c.illusionPair.length)];
    }
    const counts = new Map<CardId, number>();
    for (const sid of STATUS_IDS) {
      counts.set(sid, CARD_DEFS[sid].count);
    }
    for (const cid of G.discard) {
      if (counts.has(cid)) counts.set(cid, Math.max(0, counts.get(cid)! - 1));
    }
    for (const cid of G.hand[me]) {
      if (counts.has(cid)) counts.set(cid, Math.max(0, counts.get(cid)! - 1));
    }
    for (let p = 0; p < G.n; p++) {
      const sc = G.slot[p];
      if (sc && !sc.spent && this.seenBy(sc, me) && counts.has(sc.id)) {
        counts.set(sc.id, Math.max(0, counts.get(sc.id)! - 1));
      }
    }
    if (c.placer !== target && c.placer >= 0) {
      for (const sid of STATUS_IDS) {
        if (CARD_DEFS[sid].selfOnly) counts.set(sid, 0);
      }
    }
    let bestWeight = -1;
    let bestIds: CardId[] = [];
    for (const [sid, w] of counts.entries()) {
      if (w > bestWeight) {
        bestWeight = w;
        bestIds = [sid];
      } else if (w === bestWeight) {
        bestIds.push(sid);
      }
    }
    if (bestIds.length === 0 || bestWeight <= 0) return "sahte";
    return bestIds[Math.floor(Math.random() * bestIds.length)];
  }

  private pushActionCandidates(
    me: number,
    playCid: CardId,
    effCid: CardId,
    hiddenUnk: number[],
    cands: BotCandidate[]
  ) {
    const G = this.G!;
    const limit = this.getHandLimit(me);
    if (effCid === "hasar" || effCid === "cifte_hasar") {
      for (let p = 0; p < G.n; p++) if (p !== me) cands.push({ cid: playCid, arg: p, bonus: 0 });
    } else if (effCid === "toplu_hasar") cands.push({ cid: playCid, arg: null, bonus: 0 });
    else if (effCid === "sifa") {
      for (let p = 0; p < G.n; p++)
        if (G.hp[p] < this.cfg.maxHp) cands.push({ cid: playCid, arg: p, bonus: 0 });
    } else if (effCid === "kart_cek") {
      if (G.hand[me].length <= limit - 1) cands.push({ cid: playCid, arg: null, bonus: 0.003 });
    } else if (effCid === "ac" || effCid === "bak") {
      if (hiddenUnk.length)
        cands.push({
          cid: playCid,
          arg: hiddenUnk[Math.floor(Math.random() * hiddenUnk.length)],
          bonus: effCid === "bak" ? 0.002 : 0.0015,
        });
    } else if (effCid === "yok_et" || effCid === "sustur") {
      for (let p = 0; p < G.n; p++) {
        const c = G.slot[p];
        if (this.seenBy(c, me) && !(effCid === "sustur" && c!.mutedBy !== null))
          cands.push({ cid: playCid, arg: p, bonus: 0 });
      }
    } else if (effCid === "kaotik_donusum") {
      for (let p = 0; p < G.n; p++) {
        if (G.slot[p]) cands.push({ cid: playCid, arg: p, bonus: 0.002 });
      }
    } else if (effCid === "takas") {
      for (let i = 0; i < G.n; i++)
        for (let j = i + 1; j < G.n; j++)
          if (G.slot[i] || G.slot[j]) cands.push({ cid: playCid, arg: [i, j], bonus: 0 });
    } else if (effCid === "kaydir") {
      if (G.slot.some(Boolean)) cands.push({ cid: playCid, arg: null, bonus: 0 });
    } else if (effCid === "hirsiz") {
      for (let p = 0; p < G.n; p++)
        if (p !== me && G.hand[p].length) cands.push({ cid: playCid, arg: p, bonus: 0.002 });
    } else if (effCid === "sorgu") {
      for (let p = 0; p < G.n; p++) {
        const c = G.slot[p];
        if (!c || c.visible) continue;
        const guess = this.pickSorguGuess(me, p);
        if (this.seenBy(c, me)) {
          cands.push({ cid: playCid, arg: { target: p, guess }, bonus: 0 });
        } else {
          const bonus = G.hp[me] >= this.cfg.maxHp ? 0.004 : -0.015;
          cands.push({ cid: playCid, arg: { target: p, guess }, bonus });
        }
      }
    } else if (effCid === "kiskirt") {
      for (let p = 0; p < G.n; p++) {
        if (p !== me) cands.push({ cid: playCid, arg: p, bonus: 0.002 });
      }
    }
  }

  private botChoose(me: number, phase: "status" | "action"): BotCandidate | null {
    const G = this.G!;
    const uniq = [...new Set(G.hand[me])];
    const cands: BotCandidate[] = [];

    if (phase === "status") {
      if (this.cfg.selfClear && G.slot[me]) {
        const mySlot = G.slot[me]!;
        let clearBonus = this.seenBy(mySlot, me) ? 0 : 0.01;
        if (
          !this.seenBy(mySlot, me) &&
          mySlot.illusionOwner === me &&
          mySlot.illusionPair &&
          mySlot.illusionPair.length === 2
        ) {
          const emptyVal = this.evalView(this.makeView(me), me);
          const keepVal = this.evalExpectedCard(me, me, mySlot.illusionPair);
          clearBonus = emptyVal - keepVal;
        }
        cands.push({
          cid: "_clear_slot",
          arg: null,
          bonus: clearBonus,
        });
      }
      for (const cid of uniq) {
        const d = CARD_DEFS[cid];
        if (d.group !== "status") continue;
        const owners = d.selfOnly
          ? G.slot[me]
            ? []
            : [me]
          : Array.from({ length: G.n }, (_, i) => i).filter((i) => !G.slot[i]);
        const modes = d.hiddenOnly ? [false] : [true, false];
        const targets = d.needsTarget
          ? Array.from({ length: G.n }, (_, i) => i).filter((i) => i !== me)
          : [null];
        for (const owner of owners)
          for (const strong of modes)
            for (const target of targets)
              cands.push({ cid, arg: { owner, strong, target }, bonus: 0 });
      }
    } else {
      const hiddenUnk = Array.from({ length: G.n }, (_, i) => i).filter(
        (i) => G.slot[i] && !this.seenBy(G.slot[i], me)
      );
      for (const cid of uniq) {
        const d = CARD_DEFS[cid];
        if (d.group !== "action" || d.isReaction) continue;
        if (cid === "kopyala") {
          if (
            G.lastActionDiscard &&
            G.lastActionDiscard !== "kopyala" &&
            G.lastActionDiscard !== "yerine_cek"
          ) {
            this.pushActionCandidates(me, "kopyala", G.lastActionDiscard, hiddenUnk, cands);
          }
        } else {
          this.pushActionCandidates(me, cid, cid, hiddenUnk, cands);
        }
      }
    }

    if (cands.length === 0) return null;

    if (this.cfg.botDifficulty === "easy") {
      const scored = cands.map((cd) => {
        const v = this.makeView(me);
        this.dryPlay(v, me, cd.cid, cd.arg);
        return {
          cd,
          sc: this.evalView(v, me) + cd.bonus,
          humanSc: me !== G.human ? this.evalView(v, G.human) : 0,
        };
      });

      // Low-probability (~10%) subtle human-favorable blunder in Easy mode
      if (me !== G.human && Math.random() < 0.1) {
        const baseHuman = this.evalView(this.makeView(me), G.human);
        const allowLethalHelp = Math.random() < 0.35;
        const helpful = scored
          .filter(
            (x) =>
              x.humanSc > baseHuman + 0.008 &&
              (allowLethalHelp || x.humanSc < 9.5)
          )
          .sort((a, b) => b.humanSc - a.humanSc);
        if (helpful.length > 0) {
          const top = helpful.slice(0, Math.min(3, helpful.length));
          return top[Math.floor(Math.random() * top.length)].cd;
        }
      }

      const winCands = scored.filter((x) => x.sc >= 9.5);
      if (winCands.length > 0) {
        if (Math.random() >= 0.4) {
          return winCands[Math.floor(Math.random() * winCands.length)].cd;
        }
      } else if (Math.random() < 0.25) {
        return null;
      }

      let pool = scored;
      if (Math.random() < 0.7) {
        const safeCands = scored.filter((x) => x.sc > -9.5);
        if (safeCands.length > 0) pool = safeCands;
      }

      if (Math.random() < 0.65) {
        return pool[Math.floor(Math.random() * pool.length)].cd;
      }

      let bestNoisy = -Infinity;
      let bestCands: BotCandidate[] = [];
      for (const item of pool) {
        const noisy = item.sc + (Math.random() - 0.5) * 0.28;
        if (noisy > bestNoisy + 1e-6) {
          bestNoisy = noisy;
          bestCands = [item.cd];
        } else if (noisy >= bestNoisy - 1e-6) {
          bestCands.push(item.cd);
        }
      }
      return bestCands.length > 0
        ? bestCands[Math.floor(Math.random() * bestCands.length)]
        : null;
    }

    const base = this.evalView(this.makeView(me), me);
    let bestSc = -Infinity;
    let bestList: BotCandidate[] = [];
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

  private async runBotTurn(me: number) {
    const G = this.G;
    if (!G || G.winner !== null || G.cur !== me) return;

    const isEasy = this.cfg.botDifficulty === "easy";
    let didHero = false;
    const hid = G.heroId[me];
    if (this.cfg.heroesEnabled && hid && !G.heroUsedThisTurn[me]) {
      if (hid === "koruyucu" && G.heroCharges[me] > 0) {
        if (isEasy && Math.random() < 0.5) {
          const randTarget = Math.floor(Math.random() * G.n);
          didHero = this.executeHeroSkill(me, randTarget);
        } else {
          let lowestHp = Infinity;
          let lowestOpps: number[] = [];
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
            didHero = this.executeHeroSkill(me, target);
          }
        }
      } else if (hid === "illuzyonist" && G.heroCharges[me] > 0) {
        const emptySlots = Array.from({ length: G.n }, (_, i) => i).filter(
          (i) => G.slot[i] === null
        );
        if (emptySlots.length > 0) {
          if (isEasy) {
            if (Math.random() < 0.55) {
              const pair = this.rollIllusionPair();
              const realCid = pair[Math.random() < 0.5 ? 0 : 1];
              const targetSeat = emptySlots[Math.floor(Math.random() * emptySlots.length)];
              G.heroCharges[me] -= 1;
              G.heroUsedThisTurn[me] = true;
              this.placeIllusionCard(me, targetSeat, pair, realCid);
              didHero = true;
            }
          } else {
            const pair = this.rollIllusionPair();
            const base = this.evalView(this.makeView(me), me);
            let bestSc = -Infinity;
            let bestSlots: number[] = [];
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
            didHero = this.executeHeroSkill(me, randIdx);
          }
        } else {
          const lowIdx = G.hand[me].findIndex((c) => c === "sahte" || c === "bak");
          if (lowIdx >= 0) {
            didHero = this.executeHeroSkill(me, lowIdx);
          }
        }
      } else if (hid === "copcu" && G.heroCharges[me] > 0 && G.discard.length > 0) {
        const opts = G.discard.slice(-3).reverse();
        let bestIdx = 0;
        let bestRank = -1;
        for (let i = 0; i < opts.length; i++) {
          const r = DISCARD_ORDER.indexOf(opts[i]);
          if (r > bestRank) {
            bestRank = r;
            bestIdx = i;
          }
        }
        const minCard: CardId = G.hand[me].length <= 2 ? "kart_cek" : "tuzak";
        const minRank = DISCARD_ORDER.indexOf(minCard);
        if (isEasy ? Math.random() < 0.6 : bestRank >= minRank) {
          const pickIdx = isEasy ? Math.floor(Math.random() * opts.length) : bestIdx;
          didHero = this.executeHeroSkill(me, pickIdx);
        }
      }
      if (didHero) {
        await this.waitPauseAware(1450);
        if (!this.G || this.G !== G || G.winner !== null) return;
      }
    }

    const st = this.botChoose(me, "status");
    if (st) {
      await this.executePlay(me, st.cid, st.arg);
      if (!this.G || this.G !== G || G.winner !== null) return;
      await this.waitPauseAware(1650);
      if (!this.G || this.G !== G || G.winner !== null) return;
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

    // Doktor bot: if damaged and has charges, heal + take a second action!
    if (
      this.cfg.heroesEnabled &&
      hid === "doktor" &&
      G.heroCharges[me] > 0 &&
      !G.heroUsedThisTurn[me] &&
      G.hp[me] < this.cfg.maxHp
    ) {
      const shouldDoktor = isEasy
        ? Math.random() < 0.5
        : Boolean(this.botChoose(me, "action"));
      if (shouldDoktor && this.executeHeroSkill(me)) {
        didHero = true;
        await this.waitPauseAware(1450);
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

    // Diplomat bot: post-play slot swap evaluation
    if (
      this.cfg.heroesEnabled &&
      hid === "diplomat" &&
      G.heroCharges[me] > 0 &&
      !G.heroUsedThisTurn[me] &&
      G.slot.some(Boolean)
    ) {
      if (isEasy) {
        if (Math.random() < 0.5) {
          const pairs: [number, number][] = [];
          for (let i = 0; i < G.n; i++) {
            for (let j = i + 1; j < G.n; j++) {
              if (G.slot[i] || G.slot[j]) pairs.push([i, j]);
            }
          }
          if (pairs.length > 0) {
            const pick = pairs[Math.floor(Math.random() * pairs.length)];
            didHero = this.executeHeroSkill(me, pick);
          }
        }
      } else {
        const base = this.evalView(this.makeView(me), me);
        let bestSc = -Infinity;
        let bestPairs: [number, number][] = [];
        for (let i = 0; i < G.n; i++) {
          for (let j = i + 1; j < G.n; j++) {
            if (!G.slot[i] && !G.slot[j]) continue;
            const v = this.makeView(me);
            [v.slot[i], v.slot[j]] = [v.slot[j], v.slot[i]];
            const sc = this.evalView(v, me);
            if (sc > bestSc + 1e-6) {
              bestSc = sc;
              bestPairs = [[i, j]];
            } else if (sc >= bestSc - 1e-6) {
              bestPairs.push([i, j]);
            }
          }
        }
        if (bestPairs.length > 0 && bestSc > base + 0.035) {
          const pick = bestPairs[Math.floor(Math.random() * bestPairs.length)];
          didHero = this.executeHeroSkill(me, pick);
        }
      }
    }

    if (!st && !ac && !didHero) {
      this.log(`💤 ${G.names[me]} pas geçti.`);
      this.emitState();
    }

    this.onVisualEvent({ type: "thinking", seat: null });
    await this.waitPauseAware(1350);
    if (this.G === G && G.cur === me && G.winner === null) this.finishTurn();
  }

  getView(): RoomStateView {
    const G = this.G;
    const members = Object.entries(this.lobbyScores).map(([name, wins], idx) => ({
      id: `solo_${idx}`,
      name,
      isBot: name !== "Sen",
      connected: true,
      wins,
    }));

    if (!G) {
      return {
        mode: "solo",
        code: null,
        hostId: "solo_0",
        myId: "solo_0",
        cfg: this.cfg,
        matchRound: this.matchRound,
        members,
        chat: [],
        phase: "playing",
        game: null,
      };
    }

    const mySeat = G.human;
    return {
      mode: "solo",
      code: null,
      hostId: "solo_0",
      myId: "solo_0",
      cfg: this.cfg,
      matchRound: this.matchRound,
      members,
      chat: [],
      phase: G.winner !== null ? "ended" : "playing",
      game: {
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
        winnerName: G.winner !== null ? G.names[G.winner] : null,
        cause: G.cause,
        logs: [...G.logs],
        myHand: [...G.hand[mySeat]],
        myHandLimit: this.getHandLimit(mySeat),
        heroPickPhase: G.heroPickPhase,
        myHeroChoices: G.heroChoices[mySeat] ? [...G.heroChoices[mySeat]] : [],
        pendingDiscover:
          G.pendingDiscover && G.pendingDiscover.seat === mySeat
            ? { seat: G.pendingDiscover.seat, options: [...G.pendingDiscover.options] }
            : null,
        pendingIllusion: G.pendingIllusion
          ? {
              seat: G.pendingIllusion.seat,
              options: G.pendingIllusion.seat === mySeat ? [...G.pendingIllusion.options] : [],
            }
          : null,
        pendingScavenge:
          G.pendingScavenge && G.pendingScavenge.seat === mySeat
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
        seats: G.names.map((name, i) => {
          const c = G.slot[i];
          let slotView: SlotView | null = null;
          if (c && !c.spent) {
            const vis = this.seenBy(c, mySeat);
            const illusionHints =
              !vis && c.illusionOwner === mySeat && c.illusionPair && c.illusionPair.length === 2
                ? [...c.illusionPair]
                : null;
            slotView = {
              known: vis,
              visible: c.visible,
              strong: c.visible ? c.strong : vis ? c.strong : null,
              id: vis ? c.id : null,
              armed: c.armed,
              muted: c.mutedBy !== null,
              counter: vis ? c.counter : null,
              charges: vis ? c.charges : null,
              target: vis ? c.target : null,
              targetName: vis && c.target !== null ? G.names[c.target] : null,
              illusionHints,
            };
          }
          return {
            seat: i,
            id: `seat_${i}`,
            name,
            isBot: i !== mySeat,
            hp: G.hp[i],
            handCount: G.hand[i].length,
            slot: slotView,
            heroId: G.heroId[i],
            heroCharges: G.heroCharges[i],
            heroUsedThisTurn: G.heroUsedThisTurn[i],
            hasHiddenBarrier: Boolean(G.heroBarrier[i] && G.heroBarrier[i]!.placer === mySeat),
          };
        }),
      },
    };
  }
}
