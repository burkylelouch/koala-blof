import type { CardId, GameConfig, HeroId, RoomStateView, VisualEvent } from "./types";

interface OnlineSession {
  code: string;
  token: string;
  playerId: string;
}

export class OnlineClient {
  session: OnlineSession | null = null;
  private es: EventSource | null = null;
  private pollTimer: number | null = null;
  private lastRawHash = "";
  private prevState: RoomStateView | null = null;
  private onStateChange: (state: RoomStateView) => void;
  private onVisualEvent: (ev: VisualEvent) => void;

  constructor(
    onStateChange: (state: RoomStateView) => void,
    onVisualEvent: (ev: VisualEvent) => void
  ) {
    this.onStateChange = onStateChange;
    this.onVisualEvent = onVisualEvent;
  }

  private async api<T = any>(path: string, body: unknown): Promise<T> {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "İstek başarısız");
    return data as T;
  }

  private normalizeState(raw: any): RoomStateView {
    const rawCfg = raw.cfg || {};
    const totalRounds = (
      [5, 10, 15].includes(Number(rawCfg.totalRounds)) ? Number(rawCfg.totalRounds) : 10
    ) as 5 | 10 | 15;
    const cfg: GameConfig = {
      ...rawCfg,
      totalRounds,
      heroesEnabled: rawCfg.heroesEnabled !== false,
    };
    const matchRound = Number(raw.matchRound ?? 0);
    const game = raw.game
      ? {
          ...raw.game,
          matchRound: Number(raw.game.matchRound ?? matchRound),
          totalRounds: (
            [5, 10, 15].includes(Number(raw.game.totalRounds))
              ? Number(raw.game.totalRounds)
              : totalRounds
          ) as 5 | 10 | 15,
          seriesFinished: Boolean(
            raw.game.seriesFinished ??
              (raw.game.winner !== null && Number(raw.game.matchRound ?? matchRound) >= totalRounds)
          ),
          topDiscard: (raw.game.topDiscard ?? null) as CardId | null,
          lastActionDiscard: (raw.game.lastActionDiscard ?? null) as CardId | null,
          myHandLimit: Number(raw.game.myHandLimit ?? 5),
          heroPickPhase: Boolean(raw.game.heroPickPhase),
          myHeroChoices: (raw.game.myHeroChoices ?? []) as HeroId[],
          pendingDiscover: raw.game.pendingDiscover ?? null,
          pendingIllusion: raw.game.pendingIllusion ?? null,
          pendingScavenge: raw.game.pendingScavenge ?? null,
          pendingProvoke: raw.game.pendingProvoke ?? null,
          pendingReact: raw.game.pendingReact ?? null,
          seats: (raw.game.seats || []).map((s: any) => ({
            ...s,
            slot: s.slot
              ? {
                  ...s.slot,
                  illusionHints: s.slot.illusionHints ?? null,
                }
              : null,
            heroId: (s.heroId ?? null) as HeroId | null,
            heroCharges: Number(s.heroCharges ?? 0),
            heroUsedThisTurn: Boolean(s.heroUsedThisTurn),
            hasHiddenBarrier: Boolean(s.hasHiddenBarrier),
          })),
        }
      : null;
    return {
      mode: "online",
      code: raw.code,
      hostId: raw.hostId,
      myId: raw.myId,
      cfg,
      matchRound,
      members: raw.members || [],
      chat: raw.chat || [],
      phase: raw.phase,
      game,
    };
  }

  private diffVisualEvents(prev: RoomStateView | null, next: RoomStateView) {
    const ng = next.game;
    const pg = prev?.game;
    if (!ng) return;

    if (!pg) {
      this.onVisualEvent({ type: "turn", seat: ng.cur });
      return;
    }

    if (ng.cur !== pg.cur) {
      this.onVisualEvent({ type: "turn", seat: ng.cur });
      const active = ng.seats[ng.cur];
      if (active && active.isBot && ng.winner === null) {
        this.onVisualEvent({ type: "thinking", seat: ng.cur });
      } else {
        this.onVisualEvent({ type: "thinking", seat: null });
      }
    }

    const discardIncreased = ng.discardCount > pg.discardCount;
    const removedSlots: { seat: number; cid: CardId | null; visible: boolean }[] = [];
    const addedSlots: number[] = [];

    for (const s of ng.seats) {
      const ps = pg.seats[s.seat];
      if (!ps) continue;
      if (s.hp < ps.hp) {
        this.onVisualEvent({ type: "hit", seat: s.seat, amount: ps.hp - s.hp });
      } else if (s.hp > ps.hp) {
        this.onVisualEvent({ type: "heal", seat: s.seat, amount: s.hp - ps.hp });
      }
      if (s.handCount > ps.handCount) {
        this.onVisualEvent({ type: "draw", seat: s.seat, count: s.handCount - ps.handCount });
      } else if (s.handCount < ps.handCount && discardIncreased && !s.slot) {
        // Player played an action card or discarded from hand
        this.onVisualEvent({ type: "discard", seat: s.seat, cid: ng.topDiscard });
      } else if (s.handCount < ps.handCount && discardIncreased && ps.slot) {
        this.onVisualEvent({ type: "discard", seat: s.seat, cid: ng.topDiscard });
      }

      if (s.slot && !ps.slot) {
        addedSlots.push(s.seat);
        this.onVisualEvent({
          type: "play_status",
          seat: pg.cur,
          ownerSeat: s.seat,
          cid: s.slot.id || "sahte",
          visible: s.slot.visible || s.slot.known,
          isOpen: s.slot.visible,
        });
      } else if (!s.slot && ps.slot) {
        removedSlots.push({
          seat: s.seat,
          cid: ps.slot.id,
          visible: ps.slot.visible || ps.slot.known,
        });
      } else if (s.slot && ps.slot) {
        const becameVisible = !ps.slot.visible && s.slot.visible;
        const becameKnown = !ps.slot.known && s.slot.known;
        if (becameVisible || becameKnown) {
          this.onVisualEvent({
            type: "reveal_slot",
            seat: s.seat,
            cid: s.slot.id,
          });
        }
      }
    }

    // If slots disappeared while discard grew -> card was destroyed / cleared / spent -> fly to center pile!
    if (removedSlots.length > 0 && discardIncreased) {
      for (const rem of removedSlots) {
        this.onVisualEvent({
          type: "destroy_slot",
          seat: rem.seat,
          cid: rem.cid,
          visible: rem.visible,
        });
      }
    } else if (removedSlots.length === 1 && addedSlots.length === 1) {
      this.onVisualEvent({ type: "swap", seatA: removedSlots[0].seat, seatB: addedSlots[0] });
    }

    // Show clear action toast for latest new log message
    const latestLog = ng.logs[0];
    const prevLog = pg.logs[0];
    if (latestLog && (!prevLog || latestLog.msg !== prevLog.msg) && latestLog.cls !== "turn") {
      this.onVisualEvent({
        type: "announce",
        text: latestLog.msg,
        cid: ng.topDiscard,
        tone: latestLog.cls === "hit" ? "hit" : latestLog.cls === "win" ? "win" : "info",
      });
    }

    if (ng.winner !== null && pg.winner === null) {
      this.onVisualEvent({ type: "thinking", seat: null });
      this.onVisualEvent({ type: "win", seat: ng.winner });
    }
  }

  private handleIncoming(raw: any) {
    if (!raw) return;
    const rawHash = JSON.stringify(raw);
    if (rawHash === this.lastRawHash) return;
    this.lastRawHash = rawHash;

    const next = this.normalizeState(raw);
    this.diffVisualEvents(this.prevState, next);
    this.prevState = next;
    this.onStateChange(next);
  }

  private connectSSE() {
    if (this.es) this.es.close();
    if (!this.session) return;
    this.es = new EventSource(
      `/events?code=${encodeURIComponent(this.session.code)}&token=${encodeURIComponent(
        this.session.token
      )}`
    );
    this.es.onmessage = (ev) => {
      try {
        this.handleIncoming(JSON.parse(ev.data));
      } catch {
        // ignore malformed ping
      }
    };
  }

  private startSyncFallback() {
    if (this.pollTimer !== null) window.clearInterval(this.pollTimer);
    this.pollTimer = window.setInterval(() => {
      if (!this.session) return;
      fetch(
        `/api/state?code=${encodeURIComponent(this.session.code)}&token=${encodeURIComponent(
          this.session.token
        )}`,
        { cache: "no-store" }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.state) this.handleIncoming(data.state);
        })
        .catch(() => {});
    }, 1000);
  }

  disconnect() {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.session = null;
    this.prevState = null;
    this.lastRawHash = "";
  }

  async createRoom(name: string) {
    const data = await this.api("/api/create", { name: name || "Koala" });
    this.enterRoom(data);
  }

  async joinRoom(code: string, name: string, token?: string) {
    const data = await this.api("/api/join", { code, name: name || "Koala", token });
    this.enterRoom(data);
  }

  async tryReconnect(urlRoom: string | null): Promise<boolean> {
    const saved = sessionStorage.getItem("koala_session");
    if (!saved) return false;
    try {
      const s = JSON.parse(saved) as OnlineSession;
      if (!urlRoom || urlRoom.toUpperCase() === s.code) {
        await this.joinRoom(s.code, "Koala", s.token);
        return true;
      }
    } catch {
      sessionStorage.removeItem("koala_session");
    }
    return false;
  }

  private enterRoom(data: any) {
    this.session = { code: data.code, token: data.token, playerId: data.playerId };
    this.lastRawHash = "";
    sessionStorage.setItem("koala_session", JSON.stringify(this.session));
    history.replaceState(null, "", `/?room=${this.session.code}`);
    this.handleIncoming(data.state);
    this.connectSSE();
    this.startSyncFallback();
  }

  async botAction(action: "add" | "remove") {
    if (!this.session) return;
    const res = await this.api("/api/bot", { ...this.session, action });
    if (res?.state) this.handleIncoming(res.state);
  }

  async startGame(cfg?: GameConfig) {
    if (!this.session) return;
    const res = await this.api("/api/start", { ...this.session, cfg });
    if (res?.state) this.handleIncoming(res.state);
  }

  async playCard(cid: CardId | "_clear_slot", arg: any) {
    if (!this.session) return;
    const res = await this.api("/api/play", { ...this.session, cid, arg });
    if (res?.state) this.handleIncoming(res.state);
  }

  async endTurn() {
    if (!this.session) return;
    const res = await this.api("/api/end_turn", { ...this.session });
    if (res?.state) this.handleIncoming(res.state);
  }

  async discardCard(index: number) {
    if (!this.session) return;
    const res = await this.api("/api/discard", { ...this.session, index });
    if (res?.state) this.handleIncoming(res.state);
  }

  async submitReact(hitIndices: number[]) {
    if (!this.session) return;
    const res = await this.api("/api/react", { ...this.session, targets: hitIndices });
    if (res?.state) this.handleIncoming(res.state);
  }

  async pickHero(heroId: HeroId) {
    if (!this.session) return;
    const res = await this.api("/api/pick_hero", { ...this.session, heroId });
    if (res?.state) this.handleIncoming(res.state);
  }

  async useHeroSkill(arg?: any) {
    if (!this.session) return;
    const res = await this.api("/api/hero", { ...this.session, arg });
    if (res?.state) this.handleIncoming(res.state);
  }

  async resolveDiscover(choiceIdx: number) {
    if (!this.session) return;
    const res = await this.api("/api/discover", { ...this.session, choiceIdx });
    if (res?.state) this.handleIncoming(res.state);
  }

  async resolveIllusion(targetSeat: number) {
    if (!this.session) return;
    const res = await this.api("/api/illusion", { ...this.session, targetSeat });
    if (res?.state) this.handleIncoming(res.state);
  }

  async resolveScavenge(choiceIdx: number) {
    if (!this.session) return;
    const res = await this.api("/api/scavenge", { ...this.session, choiceIdx });
    if (res?.state) this.handleIncoming(res.state);
  }

  async resolveProvoke(choice: "damage" | "discard", cardIndices?: number[]) {
    if (!this.session) return;
    const res = await this.api("/api/provoke", { ...this.session, choice, cardIndices });
    if (res?.state) this.handleIncoming(res.state);
  }

  async sendChat(text: string) {
    if (!this.session || !text.trim()) return;
    const res = await this.api("/api/chat", { ...this.session, text }).catch(() => null);
    if (res?.state) this.handleIncoming(res.state);
  }
}
