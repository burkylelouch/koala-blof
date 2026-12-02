export type CardId =
  | "hasar"
  | "cifte_hasar"
  | "toplu_hasar"
  | "sifa"
  | "kart_cek"
  | "yerine_cek"
  | "ac"
  | "yok_et"
  | "takas"
  | "bak"
  | "hirsiz"
  | "kaydir"
  | "sustur"
  | "kaotik_donusum"
  | "kopyala"
  | "sorgu"
  | "kiskirt"
  | "fedai"
  | "kefil"
  | "ikiz"
  | "bumerang"
  | "saatli_bomba"
  | "paratoner"
  | "tuzak"
  | "kalkan_duvari"
  | "sahte"
  | "vadeli_cekim";

export type HeroId =
  | "koruyucu"
  | "illuzyonist"
  | "dilekci"
  | "istifci"
  | "doktor"
  | "copcu"
  | "diplomat";

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  kind: "active" | "passive";
  limitText: string;
  color: string;
  icon: string;
  desc: string;
  maxCharges: number; // -1 for once-per-turn, 0 for passive, >0 for per-round charges
}

export type CardGroup = "action" | "status";

export interface CardDef {
  id: CardId;
  name: string;
  group: CardGroup;
  count: number;
  color: string;
  softBg: string;
  badgeText: string;
  icon: string;
  img: string;
  desc?: string;
  isReaction?: boolean;
  selfOnly?: boolean;
  needsTarget?: boolean;
  hiddenOnly?: boolean;
  open?: string;
  hidden?: string;
}

export type BotDifficulty = "easy" | "normal";

export interface GameConfig {
  maxHp: number;
  cap: number;
  dmgToplu: number;
  arming: boolean;
  tiebreak: "cur" | "seat";
  winnerStartsK1: boolean;
  selfClear: boolean;
  totalRounds: 5 | 10 | 15;
  heroesEnabled: boolean;
  botDifficulty: BotDifficulty;
}

export interface SlotView {
  known: boolean;
  visible: boolean;
  strong: boolean | null;
  id: CardId | null;
  armed: boolean;
  muted: boolean;
  counter: number | null;
  charges: number | null;
  target: number | null;
  targetName: string | null;
  illusionHints?: CardId[] | null;
}

export interface SeatView {
  seat: number;
  id: string;
  name: string;
  isBot: boolean;
  hp: number;
  handCount: number;
  slot: SlotView | null;
  heroId: HeroId | null;
  heroCharges: number;
  heroUsedThisTurn: boolean;
  hasHiddenBarrier: boolean;
}

export interface LogEntry {
  msg: string;
  cls: "" | "turn" | "hit" | "win";
}

export interface ChatEntry {
  sender: string;
  text: string;
  ts: number;
}

export interface MemberView {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  wins: number;
}

export interface PendingReactTarget {
  hitIdx: number;
  victim: number;
  victimName: string;
  victimHp: number;
  amt: number;
}

export interface PendingReactView {
  id: string;
  isMulti: boolean;
  forMe: boolean;
  maxPicks: number;
  targets: PendingReactTarget[];
  expiresAt: number;
}

export interface PendingDiscoverView {
  seat: number;
  options: CardId[];
}

export interface PendingIllusionView {
  seat: number;
  options: CardId[];
}

export interface PendingScavengeView {
  seat: number;
  options: CardId[];
}

export interface PendingProvokeView {
  id: string;
  caster: number;
  casterName: string;
  target: number;
  targetName: string;
  forMe: boolean;
  canDiscard: boolean;
  expiresAt: number;
}

export interface GameView {
  n: number;
  mySeat: number;
  cur: number;
  turns: number;
  round: number;
  matchRound: number;
  totalRounds: 5 | 10 | 15;
  seriesFinished: boolean;
  deckCount: number;
  discardCount: number;
  topDiscard: CardId | null;
  lastActionDiscard: CardId | null;
  usedStatus: boolean;
  usedAction: boolean;
  awaitingDiscard: boolean;
  busy: boolean;
  winner: number | null;
  winnerName: string | null;
  cause: string | null;
  logs: LogEntry[];
  myHand: CardId[];
  myHandLimit: number;
  heroPickPhase: boolean;
  myHeroChoices: HeroId[];
  pendingDiscover: PendingDiscoverView | null;
  pendingIllusion: PendingIllusionView | null;
  pendingScavenge: PendingScavengeView | null;
  pendingProvoke: PendingProvokeView | null;
  pendingReact: PendingReactView | null;
  seats: SeatView[];
}

export interface RoomStateView {
  mode: "solo" | "online";
  code: string | null;
  hostId: string | null;
  myId: string | null;
  cfg: GameConfig;
  matchRound: number;
  members: MemberView[];
  chat: ChatEntry[];
  phase: "landing" | "lobby" | "playing" | "ended";
  game: GameView | null;
}

export type UiMode =
  | { type: "discard" }
  | { type: "status_owner"; cid: CardId; strong: boolean; valid: number[] }
  | { type: "action_target"; cid: CardId; valid: number[]; picked: number[]; copyOf?: CardId }
  | { type: "sorgu_guess"; targetSeat: number; copyOf?: CardId }
  | { type: "hero_target"; heroId: HeroId; valid: number[] }
  | { type: "hero_dilekci_card" }
  | { type: "hero_illusion_slot"; options: CardId[]; valid: number[] }
  | { type: "hero_diplomat_swap"; valid: number[]; picked: number[] }
  | null;

export type VisualEvent =
  | { type: "draw"; seat: number; count: number }
  | { type: "play_action"; seat: number; cid: CardId; targetSeat?: number | null }
  | {
      type: "play_status";
      seat: number;
      ownerSeat: number;
      cid: CardId;
      visible: boolean;
      isOpen: boolean;
    }
  | { type: "discard"; seat: number; cid: CardId | null }
  | { type: "reveal_slot"; seat: number; cid: CardId | null }
  | { type: "destroy_slot"; seat: number; cid: CardId | null; visible: boolean }
  | { type: "hit"; seat: number; amount: number }
  | { type: "heal"; seat: number; amount: number }
  | { type: "turn"; seat: number }
  | { type: "thinking"; seat: number | null }
  | { type: "swap"; seatA: number; seatB: number }
  | { type: "shift" }
  | { type: "win"; seat: number }
  | { type: "announce"; text: string; cid?: CardId | null; tone?: "info" | "hit" | "reveal" | "win" };
