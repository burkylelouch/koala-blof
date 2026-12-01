import "./styles.css";
import { CARD_DEFS, HAND_LIMIT, HERO_DEFS } from "./cards";
import { getCardText, getHeroText, getLang, setLang, t } from "./i18n";
import { OnlineClient } from "./onlineClient";
import { CozyTableScene, type ProjectedSeat } from "./scene/CozyTableScene";
import { SoloEngine } from "./soloEngine";
import type {
  BotDifficulty,
  CardDef,
  CardId,
  GameConfig,
  HeroId,
  PendingReactView,
  RoomStateView,
  SlotView,
  UiMode,
  VisualEvent,
} from "./types";

(() => {
  const theme =
    localStorage.getItem("koala-theme") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
})();

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ALLOWED_LOG_CLASSES = new Set(["", "turn", "hit", "win"]);

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

class KoalaGameApp {
  private scene: CozyTableScene;
  private solo: SoloEngine;
  private online: OnlineClient;

  private mode: "solo" | "online" = "solo";
  private state: RoomStateView | null = null;
  private uiMode: UiMode = null;
  private reactShownKey: string | null = null;
  private winnerShownKey: string | null = null;
  private heroPickShownKey: string | null = null;
  private discoverShownKey: string | null = null;
  private illusionBannerKey = "";

  private seatBadgeEls = new Map<number, HTMLElement>();
  private slotChipEls = new Map<number, HTMLElement>();
  private lastProjections = new Map<number, ProjectedSeat>();
  private lastHandKey = "";
  private prevHandLength = 0;

  private readonly TURN_SECONDS = 35;
  private timerInterval: number | null = null;
  private timerTurnKey = "";
  private timerRemaining = 35;
  private timerAutoEndedKey = "";
  private reactTimerInterval: number | null = null;
  private soloPaused = false;
  private fbAutoCloseTimer: number | null = null;
  private fbSending = false;

  constructor() {
    this.scene = new CozyTableScene(
      $("scene-container"),
      (seatIdx) => this.onSeatClick(seatIdx),
      (projs) => this.updateSeatOverlayPositions(projs)
    );

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    this.scene.setTheme(isDark);

    this.solo = new SoloEngine(
      (st) => {
        if (this.mode === "solo") {
          this.state = st;
          this.render();
        }
      },
      (ev) => {
        if (this.mode === "solo") this.handleVisualEvent(ev);
      }
    );

    this.online = new OnlineClient(
      (st) => {
        if (this.mode === "online") {
          this.state = st;
          this.render();
        }
      },
      (ev) => {
        if (this.mode === "online") this.handleVisualEvent(ev);
      }
    );

    this.bindEvents();
    this.applyLanguage();

    // Check if URL has ?room=XXXX -> jump directly into online join/reconnect
    const urlRoom = new URLSearchParams(location.search).get("room");
    if (urlRoom) {
      this.hideHomeScreen();
      this.switchMode("online");
      ($("inp-code") as HTMLInputElement).value = urlRoom.toUpperCase();
      void this.online.tryReconnect(urlRoom);
    } else {
      // Show welcoming mode-selection Home Screen over the live 3D cozy table!
      this.showHomeScreen();
    }
  }

  private showHomeScreen() {
    this.closeMenu();
    this.stopTurnTimer();
    this.solo.destroy();
    this.online.disconnect();
    this.uiMode = null;
    this.reactShownKey = null;
    this.heroPickShownKey = null;
    this.discoverShownKey = null;
    this.illusionBannerKey = "";
    this.closeModal();
    $("hero-pick-backdrop").classList.remove("open");
    $("discover-backdrop").classList.remove("open");
    $("illusion-banner").classList.add("hidden");
    this.clearSeatOverlays();
    $("last-played-dock").innerHTML = "";
    $("last-played-dock").classList.add("hidden");
    $("online-panel").classList.add("hidden");
    $("bottom-dock").classList.add("hidden");
    $("prompt-wrap").classList.add("hidden");
    document.querySelector(".top-hud")?.classList.add("hidden");
    $("home-screen").classList.remove("hidden");
    this.scene.updateGameState(null, null);
  }

  private hideHomeScreen() {
    $("home-screen").classList.add("hidden");
    document.querySelector(".top-hud")?.classList.remove("hidden");
  }

  private displayName(name: string): string {
    return getLang() === "en" && name === "Sen" ? t("youWord") : name;
  }

  private escName(name: string): string {
    return escapeHtml(this.displayName(name));
  }

  private handleVisualEvent(ev: VisualEvent) {
    this.scene.triggerEvent(ev);
    if (ev.type === "hit" || ev.type === "heal") {
      const proj = this.lastProjections.get(ev.seat);
      if (proj && proj.visible) {
        const pop = document.createElement("div");
        pop.className = `fx-pop ${ev.type}`;
        pop.textContent = ev.type === "hit" ? `-${ev.amount} 💥` : `+${ev.amount} 💚`;
        pop.style.left = `${proj.x}px`;
        pop.style.top = `${proj.y - 24}px`;
        $("fx-layer").appendChild(pop);
        window.setTimeout(() => pop.remove(), 1200);
      }
    } else if (ev.type === "reveal_slot") {
      const proj = this.lastProjections.get(ev.seat);
      if (proj && proj.visible) {
        const name = ev.cid ? getCardText(ev.cid, this.state?.cfg).name : `${t("revealedPop")}!`;
        const pop = document.createElement("div");
        pop.className = "fx-pop reveal";
        pop.textContent = `${t("revealedPop")}: ${name}`;
        pop.style.left = `${proj.slotX}px`;
        pop.style.top = `${proj.slotY - 12}px`;
        $("fx-layer").appendChild(pop);
        window.setTimeout(() => pop.remove(), 1500);
      }
    } else if (ev.type === "destroy_slot") {
      const proj = this.lastProjections.get(ev.seat);
      if (proj && proj.visible) {
        const pop = document.createElement("div");
        pop.className = "fx-pop destroy";
        pop.textContent = t("destroyedPop");
        pop.style.left = `${proj.slotX}px`;
        pop.style.top = `${proj.slotY - 12}px`;
        $("fx-layer").appendChild(pop);
        window.setTimeout(() => pop.remove(), 1300);
      }
    }

    if (ev.type === "play_action") {
      this.showLastPlayedCard(ev.seat, ev.cid, true, ev.targetSeat ?? null, t("playedVerb"));
    } else if (ev.type === "play_status") {
      this.showLastPlayedCard(
        ev.seat,
        ev.cid,
        ev.visible,
        ev.ownerSeat !== ev.seat ? ev.ownerSeat : null,
        ev.isOpen ? t("placedOpenVerb") : t("placedHiddenVerb")
      );
    } else if (ev.type === "discard" && ev.cid) {
      this.showLastPlayedCard(ev.seat, ev.cid, true, null, t("discardedVerb"));
    } else if (ev.type === "destroy_slot") {
      this.showLastPlayedCard(
        ev.seat,
        ev.cid || "sahte",
        Boolean(ev.visible && ev.cid),
        null,
        t("clearedVerb")
      );
    }
  }

  private cardArtHtml(d: CardDef, kind: "card" | "thumb" | "toast" | "info"): string {
    const ct = getCardText(d.id, this.state?.cfg);
    const safeName = escapeHtml(ct.name);
    if (d.img) {
      if (kind === "thumb") {
        return `<img class="played-row-thumb" src="${d.img}" alt="${safeName}" draggable="false" />`;
      }
      if (kind === "toast") {
        return `<img class="action-toast-thumb" src="${d.img}" alt="${safeName}" />`;
      }
      if (kind === "info") {
        return `<img class="info-card-img" id="info-img" src="${d.img}" alt="${safeName}" />`;
      }
      return `<img class="card-art" src="${d.img}" alt="${safeName}" draggable="false" />`;
    }
    const extraCls =
      kind === "thumb"
        ? " thumb-placeholder"
        : kind === "toast"
          ? " toast-placeholder"
          : kind === "info"
            ? " info-placeholder"
            : "";
    const tag =
      kind === "card" || kind === "info"
        ? `<span class="card-placeholder-tag">${escapeHtml(t("newCardTag"))}</span>`
        : "";
    return `<div class="card-placeholder${extraCls}" style="--ph-color:${d.color}" aria-label="${safeName}">
      <span class="card-placeholder-icon">${d.icon}</span>
      ${tag}
    </div>`;
  }

  private showLastPlayedCard(
    seatIdx: number,
    cid: CardId,
    visible: boolean,
    targetSeat: number | null,
    verb: string
  ) {
    const g = this.state?.game;
    const dock = $("last-played-dock");
    if (!g || !dock) return;
    const actor = g.seats[seatIdx];
    const d = CARD_DEFS[cid];
    if (!actor || !d) return;

    const palette = ["#ff8a7a", "#6dd5b0", "#f7cf6d", "#c0a6f0", "#7ac7ee", "#ffb085"];
    const color = palette[seatIdx % palette.length];

    // Subtle directional slide origin based on which player played the card
    const proj = this.lastProjections.get(seatIdx);
    const fromX = proj && proj.visible ? Math.max(20, Math.min(90, (proj.x - 120) * 0.14)) : 48;
    const fromY = proj && proj.visible ? Math.max(-36, Math.min(36, (proj.y - 160) * 0.08)) : 0;

    const targetHtml =
      targetSeat !== null && g.seats[targetSeat]
        ? `<span class="played-row-target">→ ${this.escName(g.seats[targetSeat].name)}</span>`
        : "";

    dock.classList.remove("hidden");

    const row = document.createElement("div");
    row.className = "played-row" + (visible ? "" : " hidden-back");
    row.style.setProperty("--row-accent", visible ? d.color : "#5b8e73");
    row.style.setProperty("--from-x", `${Math.round(fromX)}px`);
    row.style.setProperty("--from-y", `${Math.round(fromY)}px`);

    const thumbHtml = visible
      ? this.cardArtHtml(d, "thumb")
      : `<div class="played-row-back">🐨</div>`;

    const cardLabel = visible ? getCardText(cid, this.state?.cfg).name : t("hiddenCard");

    row.innerHTML = `
      ${thumbHtml}
      <div class="played-row-info">
        <div class="played-row-top">
          <span class="actor-dot" style="background:${color}"></span>
          <span>${this.escName(actor.name)} ${escapeHtml(verb)}</span>
        </div>
        <div class="played-row-card">${escapeHtml(cardLabel)}${targetHtml}</div>
      </div>
    `;

    if (visible) {
      row.onclick = () => this.showCardInfo(cid);
    }

    // Prepend newest row at top; keep max 5 rows in the left list
    dock.prepend(row);
    while (dock.children.length > 5) {
      dock.lastElementChild?.remove();
    }

    // Keep each row open for 1.2s, then slowly fade out over 3s
    window.setTimeout(() => {
      if (!row.isConnected) return;
      row.classList.add("fading-out");
      window.setTimeout(() => {
        row.remove();
        if (dock.children.length === 0) dock.classList.add("hidden");
      }, 3050);
    }, 1200);
  }

  private toastTimer: number | null = null;
  private showActionToast(text: string, cid: CardId | null, tone: "info" | "hit" | "reveal" | "win") {
    const layer = $("fx-layer");
    const existing = layer.querySelector(".action-toast");
    if (existing) existing.remove();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);

    const toast = document.createElement("div");
    toast.className = `action-toast ${tone}`;
    const thumb = cid && CARD_DEFS[cid] ? this.cardArtHtml(CARD_DEFS[cid], "toast") : "";
    toast.innerHTML = `${thumb}<span>${escapeHtml(text)}</span>`;
    layer.appendChild(toast);

    this.toastTimer = window.setTimeout(() => {
      toast.classList.add("fade-out");
      window.setTimeout(() => toast.remove(), 260);
    }, 2400);
  }

  private parseTotalRounds(val: string | number | undefined): 5 | 10 | 15 {
    const n = typeof val === "number" ? val : parseInt(String(val || "10"), 10);
    return n === 5 || n === 15 ? n : 10;
  }

  private syncRoundSelectors(rounds: 5 | 10 | 15) {
    const v = String(rounds);
    for (const id of ["home-total-rounds", "lobby-rounds", "set-total-rounds"]) {
      const el = $(id) as HTMLSelectElement | null;
      if (el && el.value !== v) el.value = v;
    }
  }

  private syncHeroesSelectors(enabled: boolean) {
    const v = enabled ? "1" : "0";
    for (const id of ["home-heroes", "lobby-heroes", "set-heroes"]) {
      const el = $(id) as HTMLSelectElement | null;
      if (el && el.value !== v) el.value = v;
    }
  }

  private parseBotDifficulty(val: string | undefined): BotDifficulty {
    return val === "easy" ? "easy" : "normal";
  }

  private syncBotDifficultySelectors(diff: BotDifficulty) {
    for (const id of ["home-bot-difficulty", "lobby-bot-difficulty", "set-bot-difficulty"]) {
      const el = $(id) as HTMLSelectElement | null;
      if (el && el.value !== diff) el.value = diff;
    }
  }

  private switchMode(next: "solo" | "online", resetSeries = false) {
    this.mode = next;
    this.uiMode = null;
    this.reactShownKey = null;
    this.illusionBannerKey = "";
    $("illusion-banner").classList.add("hidden");
    this.closeModal();
    $("btn-mode-solo").classList.toggle("active", next === "solo");
    $("btn-mode-online").classList.toggle("active", next === "online");
    $("menu-player-row").classList.toggle("hidden", next === "online");
    $("btn-new-game").classList.toggle("hidden", next === "online");
    $("chat-section").classList.toggle("hidden", next === "solo");
    this.closeMenu();

    if (next === "solo") {
      this.online.disconnect();
      $("online-panel").classList.add("hidden");
      $("room-pill").classList.add("hidden");
      $("btn-copy-link").classList.add("hidden");
      $("bottom-dock").classList.remove("hidden");
      $("prompt-wrap").classList.remove("hidden");
      if (resetSeries) {
        this.solo.updateConfig({ ...this.solo.cfg });
      } else {
        this.solo.startGame();
      }
    } else {
      this.solo.destroy();
      this.state = {
        mode: "online",
        code: null,
        hostId: null,
        myId: null,
        cfg: this.solo.cfg,
        matchRound: 0,
        members: [],
        chat: [],
        phase: "landing",
        game: null,
      };
      this.scene.updateGameState(null, null);
      this.clearSeatOverlays();
      this.render();
    }
  }

  private clearSeatOverlays() {
    $("seat-overlay").innerHTML = "";
    this.seatBadgeEls.clear();
    this.slotChipEls.clear();
    this.hideHeroPreview();
  }

  private showHeroPreview(hid: HeroId, ownerName: string, charges: number) {
    const h = HERO_DEFS[hid];
    const ht = getHeroText(hid);
    const box = $("hero-hover-preview");
    if (!h || !box) return;
    const statusText =
      h.kind === "passive"
        ? t("passiveSkill")
        : charges > 0
        ? `${t("chargesLeft")}: ${charges}`
        : t("noCharges");
    box.style.setProperty("--hero-accent", h.color);
    box.innerHTML = `
      <div class="hero-hover-inner">
        <div class="hero-hover-head">
          <span class="hero-hover-icon">${h.icon}</span>
          <div>
            <div class="hero-hover-name">${escapeHtml(ht.name)}</div>
            <div class="hero-hover-sub">${escapeHtml(ht.title)}</div>
          </div>
        </div>
        <div class="hero-hover-tags">
          <span class="hero-hover-tag">${escapeHtml(ht.limitText)}</span>
          <span class="hero-hover-tag owner">${this.escName(ownerName)} • ${escapeHtml(statusText)}</span>
        </div>
        <div class="hero-hover-desc">${escapeHtml(ht.desc)}</div>
      </div>
    `;
    box.classList.remove("hidden");
  }

  private hideHeroPreview() {
    $("hero-hover-preview")?.classList.add("hidden");
  }

  private heartsHTML(hp: number): string {
    const maxHp = this.state?.cfg.maxHp ?? 4;
    const c = Math.max(0, hp);
    return "❤️".repeat(c) + "🤍".repeat(Math.max(0, maxHp - c));
  }

  private canPlayActionId(cid: CardId): boolean {
    const g = this.state?.game;
    if (!g) return false;
    const maxHp = this.state!.cfg.maxHp;
    if (cid === "sifa") return g.seats.some((s) => s.hp < maxHp);
    if (cid === "ac") return g.seats.some((s) => s.slot && !s.slot.visible);
    if (cid === "bak") return g.seats.some((s) => s.slot && !s.slot.known);
    if (cid === "yok_et" || cid === "takas" || cid === "kaydir" || cid === "kaotik_donusum")
      return g.seats.some((s) => s.slot !== null);
    if (cid === "sustur") return g.seats.some((s) => s.slot && !s.slot.muted);
    if (cid === "hirsiz") return g.seats.some((s) => s.seat !== g.mySeat && s.handCount > 0);
    if (cid === "kopyala") {
      if (!g.lastActionDiscard) return false;
      return this.canPlayActionId(g.lastActionDiscard);
    }
    return true;
  }

  private canPlayCard(cid: CardId): boolean {
    const g = this.state?.game;
    if (
      !g ||
      g.winner !== null ||
      g.busy ||
      g.awaitingDiscard ||
      g.heroPickPhase ||
      g.pendingDiscover ||
      g.pendingIllusion ||
      g.cur !== g.mySeat
    ) {
      return false;
    }
    const d = CARD_DEFS[cid];
    if (!d || d.isReaction) return false;
    if (d.group === "status") {
      if (g.usedStatus) return false;
      if (d.selfOnly) return g.seats[g.mySeat].slot === null;
      return g.seats.some((s) => s.slot === null);
    }
    if (g.usedAction) return false;
    return this.canPlayActionId(cid);
  }

  private render() {
    if (!this.state) return;
    const st = this.state;
    $("top-badge").textContent = `v0.6 • ${st.cfg.maxHp} ${t("hpUnit")}`;
    CARD_DEFS.toplu_hasar.desc = `Oynayan dahil herkes ${st.cfg.dmgToplu} hasar alır.`;
    CARD_DEFS.sifa.desc = `Seçtiğin oyuncuya +1 can verir (en fazla ${st.cfg.maxHp}).`;

    if (st.mode === "online" && st.code) {
      $("room-pill").textContent = `${t("roomPrefix")}: ${st.code}`;
      $("room-pill").classList.remove("hidden");
      $("btn-copy-link").classList.remove("hidden");
    }

    if (st.mode === "online" && (st.phase === "landing" || st.phase === "lobby")) {
      $("online-panel").classList.remove("hidden");
      $("bottom-dock").classList.add("hidden");
      $("prompt-wrap").classList.add("hidden");
      $("illusion-banner").classList.add("hidden");
      this.illusionBannerKey = "";
      $("view-landing").classList.toggle("hidden", st.phase !== "landing");
      $("view-lobby").classList.toggle("hidden", st.phase !== "lobby");
      if (st.phase === "lobby") this.renderLobby();
      this.scene.updateGameState(null, null);
      this.clearSeatOverlays();
      return;
    }

    $("online-panel").classList.add("hidden");
    $("bottom-dock").classList.remove("hidden");
    $("prompt-wrap").classList.remove("hidden");
    this.renderGame();
  }

  private renderLobby() {
    const st = this.state!;
    const isHost = st.myId === st.hostId;
    $("lobby-code").textContent = st.code || "----";
    $("lobby-count").textContent = String(st.members.length);
    $("lobby-members").innerHTML = st.members
      .map(
        (m) => `
      <div class="member-row">
        <span>${m.isBot ? "🤖" : "🐨"} ${this.escName(m.name)} ${m.id === st.hostId ? "👑" : ""} ${
          m.id === st.myId ? escapeHtml(t("youTag")) : ""
        }</span>
        <span style="font-size:0.75rem;color:${m.connected ? "#2a8f67" : "#d93848"}">
          ${m.isBot ? "Bot" : m.connected ? escapeHtml(t("connected")) : escapeHtml(t("disconnected"))}
        </span>
      </div>`
      )
      .join("");
    $("host-controls").classList.toggle("hidden", !isHost);
    $("wait-host-msg").classList.toggle("hidden", isHost);
    const startBtn = $("btn-start") as HTMLButtonElement;
    startBtn.disabled = st.members.length < 3;
    startBtn.textContent =
      st.members.length < 3
        ? t("startGameNeedMin").replace("{n}", String(st.members.length))
        : t("startGameCount").replace("{n}", String(st.members.length));
  }

  private renderGame() {
    const st = this.state!;
    const g = st.game;
    if (!g) return;
    const me = g.mySeat;

    $("deck-count").textContent = String(g.deckCount);
    $("discard-count").textContent = String(g.discardCount);
    const totalRounds = g.totalRounds || st.cfg.totalRounds || 10;
    const matchRound = g.matchRound || 1;
    $("round-num").textContent = `${matchRound}/${totalRounds}`;

    // Non-blocking Floating Illusionist Banner & forced slot-pick uiMode
    const illusionBanner = $("illusion-banner");
    if (
      g.winner === null &&
      g.pendingIllusion &&
      g.pendingIllusion.seat === me &&
      g.pendingIllusion.options.length === 2
    ) {
      const opts = g.pendingIllusion.options;
      const valid = g.seats.filter((s) => s.slot === null).map((s) => s.seat);
      this.uiMode = { type: "hero_illusion_slot", options: opts, valid };
      const bannerKey = `${getLang()}_${g.turns}_${opts.join(",")}`;
      if (this.illusionBannerKey !== bannerKey) {
        this.illusionBannerKey = bannerKey;
        const [c1, c2] = opts;
        const d1 = CARD_DEFS[c1];
        const d2 = CARD_DEFS[c2];
        const ct1 = getCardText(c1, st.cfg);
        const ct2 = getCardText(c2, st.cfg);
        illusionBanner.innerHTML = `
          <div class="illusion-banner-inner">
            <div class="illusion-banner-head">
              <div class="illusion-banner-title">${escapeHtml(t("illusionBannerTitle"))}</div>
              <div class="illusion-banner-sub">${escapeHtml(t("illusionBannerSub"))}</div>
            </div>
            <div class="illusion-banner-cards">
              <div class="illusion-mini-card" style="--card-accent:${d1.color}">
                ${this.cardArtHtml(d1, "thumb")}
                <div class="illusion-mini-body">
                  <div class="illusion-mini-name">${d1.icon} ${escapeHtml(ct1.name)}</div>
                  <div class="illusion-mini-desc">${escapeHtml(ct1.hidden)}</div>
                </div>
              </div>
              <span class="illusion-or-pill">${escapeHtml(t("illusionOr"))}</span>
              <div class="illusion-mini-card" style="--card-accent:${d2.color}">
                ${this.cardArtHtml(d2, "thumb")}
                <div class="illusion-mini-body">
                  <div class="illusion-mini-name">${d2.icon} ${escapeHtml(ct2.name)}</div>
                  <div class="illusion-mini-desc">${escapeHtml(ct2.hidden)}</div>
                </div>
              </div>
            </div>
          </div>
        `;
      }
      illusionBanner.classList.remove("hidden");
      this.setPrompt(t("illusionBannerSub"), true);
    } else {
      illusionBanner.classList.add("hidden");
      this.illusionBannerKey = "";
      if (this.uiMode?.type === "hero_illusion_slot") {
        this.uiMode = null;
      }
    }

    // Sync 3D table scene
    this.scene.updateGameState(g, this.uiMode);

    // Build / update projected floating seat badges & slot chips
    this.clearSeatOverlays();
    const overlay = $("seat-overlay");
    for (const s of g.seats) {
      if (s.seat !== me) {
        const sel = Boolean(this.uiMode && "valid" in this.uiMode && this.uiMode.valid.includes(s.seat));
        const picked = Boolean(
          this.uiMode && this.uiMode.type === "action_target" && this.uiMode.picked.includes(s.seat)
        );
        const badge = document.createElement("div");
        badge.className =
          "seat-badge" +
          (g.cur === s.seat && g.winner === null ? " active-turn" : "") +
          (sel ? " selectable" : "") +
          (picked ? " selected-swap" : "");
        const heroDef = s.heroId ? HERO_DEFS[s.heroId] : null;
        const heroText = s.heroId ? getHeroText(s.heroId) : null;
        const heroPills: string[] = [];
        if (heroDef && heroText) {
          heroPills.push(
            `<span class="seat-hero-pill" style="--hero-accent:${heroDef.color}" title="${escapeHtml(heroText.name)} — ${escapeHtml(heroText.title)}">${heroDef.icon} ${escapeHtml(heroText.name)}</span>`
          );
        }
        if (s.hasHiddenBarrier) {
          heroPills.push(
            `<span class="seat-barrier-pill">${escapeHtml(t("hiddenBarrier"))}</span>`
          );
        }
        const heroRowHtml = heroPills.length
          ? `<div class="seat-badge-hero">${heroPills.join("")}</div>`
          : "";
        badge.innerHTML = `
          <div class="seat-badge-head">
            <span class="seat-badge-name">${s.isBot ? "🤖" : "🐨"} ${this.escName(s.name)}</span>
            <span class="seat-tag ${s.seat === 0 ? "k1" : ""}">K${s.seat + 1}</span>
          </div>
          <div class="seat-badge-stats">
            <span class="seat-hearts">${this.heartsHTML(s.hp)}</span>
            <span class="seat-cards-cnt">🃏 ${s.handCount}</span>
          </div>
          ${heroRowHtml}
        `;
        if (sel) badge.onclick = () => this.onSeatClick(s.seat);
        const heroPillEl = badge.querySelector(".seat-hero-pill") as HTMLElement | null;
        if (heroPillEl && s.heroId) {
          const hid = s.heroId;
          const ownerLabel = `${s.name}`;
          const charges = s.heroCharges;
          heroPillEl.onmouseenter = () => this.showHeroPreview(hid, ownerLabel, charges);
          heroPillEl.onmouseleave = () => this.hideHeroPreview();
        }
        overlay.appendChild(badge);
        this.seatBadgeEls.set(s.seat, badge);
      }

      if (s.slot) {
        const c = s.slot;
        const def = c.known && c.id ? CARD_DEFS[c.id] : null;
        const hasIllusionHints = Boolean(
          !c.known && c.illusionHints && c.illusionHints.length === 2
        );
        const chip = document.createElement("div");
        chip.className =
          "slot-chip " +
          (c.visible ? "open" : hasIllusionHints ? "hidden-card illusion-hint" : "hidden-card") +
          (c.muted ? " muted" : "");
        const extras: string[] = [];
        if (c.known && c.id === "saatli_bomba" && c.counter !== null) extras.push(`⏱️${c.counter}/2`);
        if (c.known && c.id === "vadeli_cekim" && c.counter !== null) extras.push(`⏳${c.counter}/1`);
        if (c.known && c.id === "kalkan_duvari" && c.charges !== null) extras.push(`🛡️${c.charges}`);
        if (c.known && c.targetName) extras.push(`🎯${this.escName(c.targetName)}`);
        if (!c.armed && st.cfg.arming) extras.push("⏳");
        if (c.muted) extras.push("🤫");
        if (hasIllusionHints) {
          const [h1, h2] = c.illusionHints!;
          const d1 = CARD_DEFS[h1];
          const d2 = CARD_DEFS[h2];
          const iconPair = d1 && d2 ? `${d1.icon}/${d2.icon}` : t("hiddenCard");
          chip.innerHTML = `<span>❓ ${escapeHtml(iconPair)}${
            extras.length ? " " + extras.join(" ") : ""
          }</span>`;
          const infoBtn = document.createElement("button");
          infoBtn.type = "button";
          infoBtn.className = "slot-chip-info";
          infoBtn.textContent = "i";
          infoBtn.title = t("illusionHintTitle");
          infoBtn.onclick = (e) => {
            e.stopPropagation();
            this.showIllusionHintInfo(c.illusionHints!, c);
          };
          chip.appendChild(infoBtn);
        } else {
          const label = def ? getCardText(c.id!, st.cfg).name : t("hiddenCard");
          chip.innerHTML = `<span>${c.visible ? "☀️" : "🌑"} ${escapeHtml(label)}${
            extras.length ? " " + extras.join(" ") : ""
          }</span>`;
          if (c.known && c.id) {
            const infoBtn = document.createElement("button");
            infoBtn.type = "button";
            infoBtn.className = "slot-chip-info";
            infoBtn.textContent = "i";
            infoBtn.title = t("cardInfoTitle");
            infoBtn.onclick = (e) => {
              e.stopPropagation();
              this.showCardInfo(c.id!, c);
            };
            chip.appendChild(infoBtn);
          }
        }
        overlay.appendChild(chip);
        this.slotChipEls.set(s.seat, chip);
      }
    }

    // Bottom active player bar
    const myS = g.seats[me];
    const mySel = Boolean(this.uiMode && "valid" in this.uiMode && this.uiMode.valid.includes(me));
    const playerBar = document.querySelector(".player-bar") as HTMLElement;
    playerBar.className =
      "player-bar" +
      (g.cur === me && g.winner === null ? " active-turn" : "") +
      (mySel ? " selectable" : "");
    playerBar.onclick = mySel ? () => this.onSeatClick(me) : null;

    if (myS) {
      $("my-name").innerHTML = `🐨 ${this.escName(myS.name)} <span class="seat-tag ${me === 0 ? "k1" : ""}">K${
        me + 1
      }</span>`;
      $("my-hearts").innerHTML = `${this.heartsHTML(myS.hp)} <b>${Math.max(0, myS.hp)}/${
        st.cfg.maxHp
      }</b>`;

      const slotInline = $("my-slot-inline");
      slotInline.innerHTML = "";
      if (myS.hasHiddenBarrier) {
        const bp = document.createElement("span");
        bp.className = "seat-barrier-pill";
        bp.title = t("hiddenBarrierTitle");
        bp.textContent = t("hiddenBarrier");
        slotInline.appendChild(bp);
      }
      if (
        myS.slot &&
        !myS.slot.known &&
        myS.slot.illusionHints &&
        myS.slot.illusionHints.length === 2
      ) {
        const mySlot = myS.slot;
        const [h1, h2] = mySlot.illusionHints!;
        const chip = document.createElement("span");
        chip.className =
          "slot-chip hidden-card illusion-hint inline-slot-chip" +
          (mySlot.muted ? " muted" : "");
        chip.innerHTML = `<span>❓ ${escapeHtml(getCardText(h1, st.cfg).name)} / ${escapeHtml(
          getCardText(h2, st.cfg).name
        )}</span>`;
        const infoBtn = document.createElement("button");
        infoBtn.type = "button";
        infoBtn.className = "slot-chip-info";
        infoBtn.textContent = "i";
        infoBtn.title = t("illusionHintTitle");
        infoBtn.onclick = (e) => {
          e.stopPropagation();
          this.showIllusionHintInfo(mySlot.illusionHints!, mySlot);
        };
        chip.appendChild(infoBtn);
        slotInline.appendChild(chip);
      }
      const canClear =
        st.cfg.selfClear &&
        myS.slot !== null &&
        g.cur === me &&
        !g.usedStatus &&
        !g.busy &&
        !g.heroPickPhase &&
        !g.pendingDiscover &&
        !g.pendingIllusion &&
        !g.awaitingDiscard &&
        g.winner === null &&
        !this.uiMode;
      if (canClear) {
        const clrBtn = document.createElement("button");
        clrBtn.type = "button";
        clrBtn.className = "btn-danger";
        clrBtn.style.padding = "4px 10px";
        clrBtn.style.fontSize = "0.74rem";
        clrBtn.textContent = t("clearSlotBtn");
        clrBtn.onclick = (e) => {
          e.stopPropagation();
          void this.sendPlay("_clear_slot", null);
        };
        slotInline.appendChild(clrBtn);
      }

      // Hero Skill Button
      const heroRow = $("hero-skill-row");
      const heroBtn = $("btn-hero-skill") as HTMLButtonElement;
      if (st.cfg.heroesEnabled && myS.heroId && HERO_DEFS[myS.heroId]) {
        const h = HERO_DEFS[myS.heroId];
        const ht = getHeroText(myS.heroId);
        heroRow.classList.remove("hidden");
        heroBtn.style.setProperty("--hero-accent", h.color);
        heroBtn.title = `${ht.name} — ${ht.title}: ${ht.desc}`;

        const statusText = h.kind === "passive" ? t("passiveTag") : String(myS.heroCharges);
        heroBtn.textContent = `${h.icon} ${ht.name} (${statusText})`;

        const baseTurnReady =
          g.cur === me &&
          g.winner === null &&
          !g.busy &&
          !g.heroPickPhase &&
          !g.pendingDiscover &&
          !g.pendingIllusion &&
          !g.awaitingDiscard &&
          !g.pendingReact;

        let canUseSkill = false;
        if (h.id === "koruyucu") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && !myS.heroUsedThisTurn;
        } else if (h.id === "illuzyonist") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && g.seats.some((s) => s.slot === null);
        } else if (h.id === "dilekci") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && g.myHand.length > 0;
        } else if (h.id === "doktor") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && myS.hp < st.cfg.maxHp;
        }

        const isHeroUiActive = Boolean(
          this.uiMode &&
            (this.uiMode.type === "hero_target" ||
              this.uiMode.type === "hero_dilekci_card" ||
              this.uiMode.type === "hero_illusion_slot")
        );
        heroBtn.className =
          "btn-hero-skill" +
          (h.kind === "passive" ? " passive" : "") +
          (isHeroUiActive ? " active-mode" : "");
        heroBtn.disabled = h.kind !== "passive" && !canUseSkill;
        heroBtn.onclick = (e) => {
          e.stopPropagation();
          this.onHeroSkillClick(h.id);
        };
      } else {
        heroRow.classList.add("hidden");
        heroBtn.onclick = null;
      }
    }

    $("chip-status").className = "limit-chip" + (g.usedStatus ? " used" : "");
    $("chip-action").className = "limit-chip" + (g.usedAction ? " used" : "");
    ($("btn-end-turn") as HTMLButtonElement).disabled = !(
      g.cur === me &&
      !g.busy &&
      !g.heroPickPhase &&
      !g.pendingDiscover &&
      !g.pendingIllusion &&
      !g.awaitingDiscard &&
      g.winner === null
    );
    $("btn-cancel").classList.toggle(
      "hidden",
      !this.uiMode ||
        this.uiMode.type === "discard" ||
        this.uiMode.type === "hero_illusion_slot"
    );

    const isHost = st.mode === "solo" || st.myId === st.hostId;
    const nextRoundBtn = $("btn-next-round");
    nextRoundBtn.classList.toggle("hidden", !(g.winner !== null && isHost));
    nextRoundBtn.textContent = g.seriesFinished ? t("newSeriesBtn") : t("nextRoundBtn");

    // Prompt banner
    const myHandLimit = g.myHandLimit || HAND_LIMIT;
    const isEn = getLang() === "en";
    if (!this.uiMode) {
      if (g.winner !== null) {
        const wDisp = this.displayName(g.winnerName || "Koala");
        this.setPrompt(
          isEn ? `🏆 ${wDisp} won! (${g.cause})` : `🏆 ${wDisp} kazandı! (${g.cause})`,
          true
        );
      } else if (g.heroPickPhase) {
        this.setPrompt(
          myS && !myS.heroId ? t("chooseHeroPrompt") : t("waitingHeroPick"),
          true
        );
      } else if (g.pendingDiscover) {
        this.setPrompt(
          g.pendingDiscover.seat === me
            ? t("discoverPrompt")
            : isEn ? "⏳ Wisher is choosing a card..." : "⏳ Dilekçi desteden kart seçiyor...",
          true
        );
      } else if (g.pendingIllusion) {
        this.setPrompt(t("illusionWaiting"), true);
      } else if (g.pendingReact) {
        this.setPrompt(
          g.pendingReact.forMe ? t("reactPromptMe") : t("reactWindowWaiting"),
          true
        );
      } else if (g.awaitingDiscard && g.cur === me) {
        const excess = g.myHand.length - myHandLimit;
        this.setPrompt(
          isEn
            ? `Hand limit ${myHandLimit}! Discard ${excess} card(s) from your hand.`
            : `El limiti ${myHandLimit}! Elinden ${excess} kart seçip at.`,
          true
        );
      } else if (g.cur === me) {
        this.setPrompt(t("yourTurnPrompt"));
      } else {
        const curName = this.displayName(g.seats[g.cur].name);
        this.setPrompt(
          isEn
            ? `⏳ ${curName}'s turn...`
            : `⏳ Sıra ${curName} oyuncusunda...`
        );
      }
    }

    // Fanned Hand of Cards at the bottom
    this.renderFannedHand();
    this.syncTurnTimer();

    // Scores, chat, logs
    $("score-grid").innerHTML = st.members
      .map(
        (m) =>
          `<div class="score-chip"><span>${this.escName(m.name)}</span><span>${m.wins} 🏆</span></div>`
      )
      .join("");
    $("chat-list").innerHTML = st.chat
      .map((c) => `<div class="log-item"><b>${this.escName(c.sender)}:</b> ${escapeHtml(c.text)}</div>`)
      .join("");
    $("log-list").innerHTML = g.logs
      .map(
        (l) =>
          `<div class="log-item ${ALLOWED_LOG_CLASSES.has(l.cls) ? l.cls : ""}">${escapeHtml(l.msg)}</div>`
      )
      .join("");

    // Hero Picker Modal (Choose 1 of 2 Heroes)
    const heroPickBackdrop = $("hero-pick-backdrop");
    if (g.heroPickPhase && g.myHeroChoices.length > 0 && myS && !myS.heroId) {
      const pickKey = `${getLang()}_${matchRound}_${g.myHeroChoices.join(",")}`;
      if (this.heroPickShownKey !== pickKey) {
        this.heroPickShownKey = pickKey;
        const grid = $("hero-pick-grid");
        grid.innerHTML = "";
        for (const hid of g.myHeroChoices) {
          const h = HERO_DEFS[hid];
          if (!h) continue;
          const ht = getHeroText(hid);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "hero-choice-card";
          btn.style.setProperty("--hero-accent", h.color);
          btn.innerHTML = `
            <div class="hero-choice-icon">${h.icon}</div>
            <div class="hero-choice-name">${escapeHtml(ht.name)}</div>
            <div class="hero-choice-title">${escapeHtml(ht.title)}</div>
            <span class="hero-limit-badge">${escapeHtml(ht.limitText)}</span>
            <div class="hero-choice-desc">${escapeHtml(ht.desc)}</div>
          `;
          btn.onclick = () => {
            heroPickBackdrop.classList.remove("open");
            this.heroPickShownKey = null;
            void this.sendPickHero(hid);
          };
          grid.appendChild(btn);
        }
      }
      heroPickBackdrop.classList.add("open");
    } else {
      heroPickBackdrop.classList.remove("open");
      this.heroPickShownKey = null;
    }

    // Dilekçi Discover Modal (Pick 1 of 3 Cards)
    const discoverBackdrop = $("discover-backdrop");
    if (g.pendingDiscover && g.pendingDiscover.seat === me && g.pendingDiscover.options.length > 0) {
      const discKey = `${getLang()}_${g.turns}_${g.pendingDiscover.options.join(",")}`;
      if (this.discoverShownKey !== discKey) {
        this.discoverShownKey = discKey;
        const grid = $("discover-grid");
        grid.innerHTML = "";
        g.pendingDiscover.options.forEach((cid, idx) => {
          const d = CARD_DEFS[cid];
          if (!d) return;
          const ct = getCardText(cid, st.cfg);
          const desc = d.group === "status" ? (d.hiddenOnly ? ct.hidden : ct.open) : ct.desc;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "discover-card";
          btn.style.setProperty("--card-accent", d.color);
          btn.innerHTML = `
            <div class="card-inner">
              <div class="card-banner">
                <span class="card-title-text">${escapeHtml(ct.name)}</span>
              </div>
              <div class="card-art-wrap">
                ${this.cardArtHtml(d, "card")}
                <span class="card-type-ribbon">${escapeHtml(ct.ribbon)}</span>
              </div>
              <div class="card-desc">${escapeHtml(desc || "")}</div>
            </div>
          `;
          btn.onclick = () => {
            discoverBackdrop.classList.remove("open");
            this.discoverShownKey = null;
            void this.sendResolveDiscover(idx);
          };
          grid.appendChild(btn);
        });
      }
      discoverBackdrop.classList.add("open");
    } else {
      discoverBackdrop.classList.remove("open");
      this.discoverShownKey = null;
    }

    // Pending Reaction Modal
    if (g.pendingReact && g.pendingReact.forMe && g.pendingReact.targets.length > 0) {
      const key = g.pendingReact.id;
      if (this.reactShownKey !== key) {
        this.reactShownKey = key;
        this.openReactModal(g.pendingReact);
      }
    } else if (this.reactShownKey) {
      this.reactShownKey = null;
      this.clearReactTimer();
      this.closeModal();
    }

    // Winner / Series Champion celebration modal
    if (g.winner !== null && (st.mode === "solo" || g.seriesFinished)) {
      const winKey = `${st.mode}_${matchRound}_${g.turns}_${g.winner}_${g.seriesFinished ? "S" : "R"}`;
      if (this.winnerShownKey !== winKey) {
        this.winnerShownKey = winKey;
        const wName = g.winnerName || "Koala";
        const isSeriesEnd = Boolean(g.seriesFinished);
        const membersSnapshot = [...st.members];
        const canStartNext = isHost;
        window.setTimeout(() => {
          if (this.state?.game?.winner === null) return;
          if (isSeriesEnd) {
            const sorted = [...membersSnapshot].sort((a, b) => b.wins - a.wins);
            const topWins = sorted[0]?.wins ?? 0;
            const champs = sorted.filter((m) => m.wins === topWins);
            const champNames =
              champs.map((c) => this.displayName(c.name)).join(" & ") || this.displayName(wName);
            const standings = sorted
              .map((m) => `${this.displayName(m.name)}: ${m.wins}🏆`)
              .join(" • ");
            const body = (champs.length > 1 ? t("seriesEndBodyTie") : t("seriesEndBodySingle"))
              .replace("{rounds}", String(totalRounds))
              .replace("{wins}", String(topWins))
              .replace("{champs}", champNames)
              .replace("{standings}", standings);
            this.openModal(
              t("seriesEndTitle"),
              body,
              [],
              canStartNext
                ? [
                    {
                      label: t("newSeriesBtn"),
                      cls: "btn-primary",
                      onClick: () => {
                        this.closeModal();
                        this.winnerShownKey = null;
                        if (this.mode === "solo") {
                          this.solo.resetScores();
                        } else {
                          void this.online.startGame(this.getCfgFromUI()).catch((e) => alert(e.message));
                        }
                      },
                    },
                  ]
                : [
                    {
                      label: t("okBtn"),
                      cls: "btn-primary",
                      onClick: () => this.closeModal(),
                    },
                  ]
            );
          } else {
            const dispWinner = this.displayName(wName);
            const winTitle =
              wName === "Sen" ? t("youWonTitle") : t("otherWonTitle").replace("{name}", dispWinner);
            const winBody =
              t("roundWonBody")
                .replace("{round}", String(matchRound))
                .replace("{total}", String(totalRounds))
                .replace("{name}", dispWinner)
                .replace("{cause}", g.cause || "") +
              (st.cfg.winnerStartsK1 ? t("roundWonNextK1").replace("{name}", dispWinner) : "");
            this.openModal(
              winTitle,
              winBody,
              [],
              [
                {
                  label: t("startNextRoundBtn"),
                  cls: "btn-primary",
                  onClick: () => {
                    this.closeModal();
                    this.winnerShownKey = null;
                    this.solo.startGame();
                  },
                },
              ]
            );
          }
        }, 650);
      }
    }
  }

  private stopTurnTimer() {
    if (this.timerInterval !== null) {
      window.clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    this.timerTurnKey = "";
    $("turn-timer").classList.add("hidden");
    $("turn-timer").classList.remove("urgent");
    $("btn-end-turn").classList.remove("urgent");
  }

  private updateTurnTimerUI() {
    const timerEl = $("turn-timer");
    const endBtn = $("btn-end-turn");
    const secEl = $("timer-sec");
    secEl.textContent = String(Math.max(0, this.timerRemaining));
    const urgent = this.timerRemaining <= 10 && this.timerRemaining > 0;
    timerEl.classList.toggle("urgent", urgent);
    endBtn.classList.toggle("urgent", urgent);
  }

  private syncTurnTimer() {
    const g = this.state?.game;
    const isMyTurn = Boolean(
      g &&
        g.winner === null &&
        g.cur === g.mySeat &&
        !g.heroPickPhase &&
        !g.pendingDiscover &&
        !g.pendingReact
    );

    if (!isMyTurn || !g) {
      this.stopTurnTimer();
      return;
    }

    const key = `${this.mode}_${g.turns}_${g.cur}`;
    $("turn-timer").classList.remove("hidden");

    if (this.timerTurnKey !== key) {
      this.timerTurnKey = key;
      this.timerRemaining = this.TURN_SECONDS;
      this.timerAutoEndedKey = "";
      this.updateTurnTimerUI();

      if (this.timerInterval !== null) window.clearInterval(this.timerInterval);
      this.timerInterval = window.setInterval(() => {
        if (this.soloPaused && this.mode === "solo") return;
        const curG = this.state?.game;
        if (
          !curG ||
          curG.winner !== null ||
          curG.cur !== curG.mySeat ||
          curG.heroPickPhase ||
          curG.pendingDiscover ||
          curG.pendingReact
        ) {
          this.stopTurnTimer();
          return;
        }
        this.timerRemaining = Math.max(0, this.timerRemaining - 1);
        this.updateTurnTimerUI();

        if (this.timerRemaining === 0 && this.timerAutoEndedKey !== key) {
          this.timerAutoEndedKey = key;
          this.uiMode = null;
          this.closeModal();
          const limit = curG.myHandLimit || HAND_LIMIT;
          if (curG.pendingIllusion && curG.pendingIllusion.seat === curG.mySeat) {
            const empty = curG.seats.filter((s) => s.slot === null).map((s) => s.seat);
            if (empty.length > 0) {
              const pick = empty[Math.floor(Math.random() * empty.length)];
              void this.sendResolveIllusion(pick);
            }
          } else if (curG.awaitingDiscard && curG.myHand.length > limit) {
            if (this.mode === "solo") this.solo.discardCard(curG.myHand.length - 1);
            else void this.online.discardCard(curG.myHand.length - 1).catch(() => {});
          } else {
            if (this.mode === "solo") this.solo.finishTurn();
            else void this.online.endTurn().catch(() => {});
          }
        }
      }, 1000);
    }
  }

  private renderFannedHand() {
    const g = this.state?.game;
    if (!g) return;
    const handEl = $("my-hand");
    const isMyTurn = g.cur === g.mySeat && g.winner === null;
    handEl.classList.toggle("off-turn", !isMyTurn);

    const discardMode = g.awaitingDiscard && g.cur === g.mySeat;
    const dilekciPick = this.uiMode?.type === "hero_dilekci_card";
    const cards = g.myHand;
    const playableFlags = cards.map((cid) =>
      discardMode || dilekciPick || this.canPlayCard(cid) ? "1" : "0"
    );
    const handKey = `${getLang()}|${cards.join(",")}|${playableFlags.join("")}|${
      discardMode ? "D" : dilekciPick ? "P" : "N"
    }`;

    // Skip rebuilding hand DOM when nothing changed (keeps cards completely still during bots' turns!)
    if (handKey === this.lastHandKey) return;
    const grew = cards.length > this.prevHandLength && isMyTurn;
    const oldLen = this.prevHandLength;
    this.lastHandKey = handKey;
    this.prevHandLength = cards.length;

    handEl.innerHTML = "";
    const total = cards.length;
    const maxFanDeg = Math.min(16, Math.max(3, (total - 1) * 3.0));
    const overlap = total >= 6 ? -16 : total >= 5 ? -10 : -4;

    cards.forEach((cid, idx) => {
      const d = CARD_DEFS[cid];
      const playable = playableFlags[idx] === "1";
      const t = total <= 1 ? 0 : idx / (total - 1) - 0.5;
      const angle = t * maxFanDeg * 2;
      const archY = Math.pow(t * 2, 2) * 12;
      const isNewCard = grew && idx >= oldLen;

      const card = document.createElement("div");
      card.className =
        "card" +
        (playable ? "" : " disabled") +
        (discardMode ? " discard-mode" : "") +
        (dilekciPick ? " dilekci-pick" : "") +
        (isNewCard ? " card-new" : "");
      card.style.setProperty("--fan-angle", `${angle.toFixed(2)}deg`);
      card.style.setProperty("--fan-y", `${archY.toFixed(1)}px`);
      card.style.setProperty("--fan-overlap", `${overlap}px`);
      card.style.setProperty("--card-z", String(idx + 1));
      card.style.setProperty("--card-accent", d.color);

      const ct = getCardText(cid, this.state?.cfg);
      const desc = d.group === "status" ? (d.hiddenOnly ? ct.hidden : ct.open) : ct.desc;

      card.innerHTML = `
        <div class="card-inner">
          <div class="card-banner">
            <span class="card-title-text">${escapeHtml(ct.name)}</span>
          </div>
          <div class="card-art-wrap">
            <button type="button" class="card-info-btn" title="${escapeHtml(ct.name)}">i</button>
            ${this.cardArtHtml(d, "card")}
            <span class="card-type-ribbon">${escapeHtml(ct.ribbon)}</span>
          </div>
          <div class="card-desc">${escapeHtml(desc || "")}</div>
        </div>
      `;

      const infoBtn = card.querySelector(".card-info-btn") as HTMLButtonElement;
      infoBtn.onclick = (e) => {
        e.stopPropagation();
        this.showCardInfo(cid);
      };
      card.onclick = (e) => {
        e.stopPropagation();
        this.onHandCardClick(idx);
      };
      handEl.appendChild(card);
    });
  }

  private updateSeatOverlayPositions(projs: ProjectedSeat[]) {
    this.lastProjections.clear();
    for (const p of projs) {
      this.lastProjections.set(p.seatIndex, p);
      const badge = this.seatBadgeEls.get(p.seatIndex);
      if (badge) {
        badge.style.display = p.visible ? "block" : "none";
        badge.style.left = `${p.x}px`;
        // Keep badge cleanly above the koala's head without clipping the top edge
        const clampedTop = Math.max(58, p.y - 6);
        badge.style.top = `${clampedTop}px`;
      }
      const chip = this.slotChipEls.get(p.seatIndex);
      if (chip) {
        chip.style.display = p.visible ? "inline-flex" : "none";
        chip.style.left = `${p.slotX}px`;
        chip.style.top = `${p.slotY + 18}px`;
      }
    }
  }

  private async sendPlay(cid: CardId | "_clear_slot", arg: any) {
    try {
      if (this.mode === "solo") {
        await this.solo.playCard(cid, arg);
      } else {
        await this.online.playCard(cid, arg);
      }
    } catch (e: any) {
      alert(e.message || t("errPlayCard"));
    }
  }

  private async sendReact(hitIndices: number[]) {
    try {
      if (this.mode === "solo") {
        this.solo.submitReact(hitIndices);
      } else {
        await this.online.submitReact(hitIndices);
      }
    } catch (e: any) {
      alert(e.message || t("errReact"));
    }
  }

  private async sendPickHero(heroId: HeroId) {
    try {
      if (this.mode === "solo") {
        this.solo.pickHero(heroId);
      } else {
        await this.online.pickHero(heroId);
      }
    } catch (e: any) {
      alert(e.message || t("errPickHero"));
    }
  }

  private async sendUseHeroSkill(arg: any) {
    try {
      if (this.mode === "solo") {
        await this.solo.useHeroSkill(arg);
      } else {
        await this.online.useHeroSkill(arg);
      }
    } catch (e: any) {
      alert(e.message || t("errHeroSkill"));
    }
  }

  private async sendResolveDiscover(choiceIdx: number) {
    try {
      if (this.mode === "solo") {
        this.solo.resolveDiscover(choiceIdx);
      } else {
        await this.online.resolveDiscover(choiceIdx);
      }
    } catch (e: any) {
      alert(e.message || t("errDiscover"));
    }
  }

  private async sendResolveIllusion(targetSeat: number) {
    try {
      if (this.mode === "solo") {
        await this.solo.resolveIllusion(targetSeat);
      } else {
        await this.online.resolveIllusion(targetSeat);
      }
    } catch (e: any) {
      alert(e.message || t("errIllusion"));
    }
  }

  private onHeroSkillClick(heroId: HeroId) {
    const g = this.state?.game;
    const h = HERO_DEFS[heroId];
    if (!g || !h) return;
    const ht = getHeroText(heroId);

    if (h.kind === "passive") {
      this.openModal(
        `${h.icon} ${ht.name} — ${ht.title}`,
        `${ht.desc}`,
        [],
        [{ label: t("gotItBtn"), cls: "btn-primary", onClick: () => this.closeModal() }]
      );
      return;
    }

    if (heroId === "koruyucu") {
      const valid = g.seats.map((s) => s.seat);
      this.uiMode = { type: "hero_target", heroId: "koruyucu", valid };
      this.setPrompt(t("heroGuardianPrompt"), true);
      this.renderGame();
      return;
    }

    if (heroId === "illuzyonist") {
      if (!g.seats.some((s) => s.slot === null)) return;
      this.uiMode = null;
      void this.sendUseHeroSkill(null);
      return;
    }

    if (heroId === "dilekci") {
      if (g.myHand.length === 0) return;
      this.uiMode = { type: "hero_dilekci_card" };
      this.setPrompt(t("heroWisherPrompt"), true);
      this.renderGame();
      return;
    }

    if (heroId === "doktor") {
      this.uiMode = null;
      void this.sendUseHeroSkill(null);
    }
  }

  private onHandCardClick(idx: number) {
    const g = this.state?.game;
    if (!g) return;
    const cid = g.myHand[idx];

    if (this.uiMode?.type === "hero_dilekci_card") {
      this.uiMode = null;
      void this.sendUseHeroSkill(idx);
      return;
    }

    if (g.awaitingDiscard && g.cur === g.mySeat) {
      if (this.mode === "solo") {
        this.solo.discardCard(idx);
      } else {
        void this.online.discardCard(idx).catch((e) => alert(e.message));
      }
      return;
    }

    if (!this.canPlayCard(cid)) return;
    this.uiMode = null;
    const d = CARD_DEFS[cid];

    if (d.group === "status") {
      if (d.hiddenOnly) {
        this.pickStatusOwner(cid, false);
      } else {
        const ct = getCardText(cid, this.state?.cfg);
        this.openModal(
          `🃏 ${ct.name} — ${t("howToPlayTitle")}`,
          t("howToPlayDesc"),
          [
            {
              label: t("playOpenOpt"),
              sub: ct.open,
              onClick: () => {
                this.closeModal();
                this.pickStatusOwner(cid, true);
              },
            },
            {
              label: t("playHiddenOpt"),
              sub: ct.hidden,
              onClick: () => {
                this.closeModal();
                this.pickStatusOwner(cid, false);
              },
            },
          ],
          [{ label: t("cancelBtn"), onClick: () => this.closeModal() }]
        );
      }
      return;
    }

    const effectiveCid: CardId | null = cid === "kopyala" ? g.lastActionDiscard : cid;
    if (!effectiveCid) return;

    if (effectiveCid === "toplu_hasar" || effectiveCid === "kart_cek" || effectiveCid === "kaydir") {
      void this.sendPlay(cid, null);
      return;
    }

    const valid: number[] = [];
    const maxHp = this.state!.cfg.maxHp;
    g.seats.forEach((s) => {
      if ((effectiveCid === "hasar" || effectiveCid === "cifte_hasar") && s.seat !== g.mySeat)
        valid.push(s.seat);
      else if (effectiveCid === "sifa" && s.hp < maxHp) valid.push(s.seat);
      else if (effectiveCid === "ac" && s.slot && !s.slot.visible) valid.push(s.seat);
      else if (effectiveCid === "bak" && s.slot && !s.slot.known) valid.push(s.seat);
      else if ((effectiveCid === "yok_et" || effectiveCid === "kaotik_donusum") && s.slot)
        valid.push(s.seat);
      else if (effectiveCid === "sustur" && s.slot && !s.slot.muted) valid.push(s.seat);
      else if (effectiveCid === "hirsiz" && s.seat !== g.mySeat && s.handCount > 0)
        valid.push(s.seat);
      else if (effectiveCid === "takas") valid.push(s.seat);
    });

    const copyOf = cid === "kopyala" ? effectiveCid : undefined;
    const cardName = getCardText(cid, this.state?.cfg).name;
    const displayName = copyOf
      ? `${cardName} (${getCardText(copyOf, this.state?.cfg).name})`
      : cardName;
    this.uiMode = { type: "action_target", cid, valid, picked: [], copyOf };
    this.setPrompt(
      effectiveCid === "takas"
        ? t("swapTargetPrompt").replace("{card}", displayName)
        : t("actionTargetPrompt").replace("{card}", displayName),
      true
    );
    this.renderGame();
  }

  private pickStatusOwner(cid: CardId, strong: boolean) {
    const d = CARD_DEFS[cid];
    const ct = getCardText(cid, this.state?.cfg);
    const g = this.state!.game!;
    if (d.selfOnly) {
      if (d.needsTarget) {
        const opts = g.seats
          .filter((s) => s.seat !== g.mySeat)
          .map((s) => ({
            label: `🎯 ${this.displayName(s.name)} (${t("hpUnit")}: ${s.hp}/${this.state!.cfg.maxHp})`,
            sub: cid === "fedai" ? t("fedaiTargetSub") : t("kefilTargetSub"),
            onClick: () => {
              this.closeModal();
              void this.sendPlay(cid, { owner: g.mySeat, strong, target: s.seat });
            },
          }));
        this.openModal(
          `🎯 ${ct.name} — ${t("pickTargetTitle")}`,
          t("linkStatusDesc"),
          opts,
          [{ label: t("cancelBtn"), onClick: () => this.closeModal() }]
        );
      } else {
        void this.sendPlay(cid, { owner: g.mySeat, strong, target: null });
      }
      return;
    }

    const valid = g.seats.filter((s) => s.slot === null).map((s) => s.seat);
    this.uiMode = { type: "status_owner", cid, strong, valid };
    this.setPrompt(t("statusSlotPrompt").replace("{card}", ct.name), true);
    this.renderGame();
  }

  private onSeatClick(seatIdx: number) {
    if (!this.uiMode || !this.state?.game) return;
    if (this.uiMode.type === "hero_illusion_slot" && this.uiMode.valid.includes(seatIdx)) {
      this.uiMode = null;
      this.illusionBannerKey = "";
      $("illusion-banner").classList.add("hidden");
      void this.sendResolveIllusion(seatIdx);
      return;
    }
    if (this.uiMode.type === "hero_target" && this.uiMode.valid.includes(seatIdx)) {
      this.uiMode = null;
      void this.sendUseHeroSkill(seatIdx);
      return;
    }
    if (this.uiMode.type === "status_owner" && this.uiMode.valid.includes(seatIdx)) {
      const { cid, strong } = this.uiMode;
      this.uiMode = null;
      void this.sendPlay(cid, { owner: seatIdx, strong, target: null });
      return;
    }
    if (this.uiMode.type === "action_target" && this.uiMode.valid.includes(seatIdx)) {
      const effectiveCid = this.uiMode.copyOf ?? this.uiMode.cid;
      if (effectiveCid === "takas") {
        if (this.uiMode.picked.includes(seatIdx)) return;
        this.uiMode.picked.push(seatIdx);
        if (this.uiMode.picked.length === 2) {
          const [a, b] = this.uiMode.picked;
          if (!this.state.game.seats[a].slot && !this.state.game.seats[b].slot) {
            this.uiMode.picked = [seatIdx];
            this.setPrompt(t("swapEmptyErr"), true);
            this.renderGame();
            return;
          }
          const playCid = this.uiMode.cid;
          this.uiMode = null;
          void this.sendPlay(playCid, [a, b]);
        } else {
          this.setPrompt(
            t("swapPickSecond").replace(
              "{name}",
              this.displayName(this.state.game.seats[seatIdx].name)
            ),
            true
          );
          this.renderGame();
        }
      } else {
        const cid = this.uiMode.cid;
        this.uiMode = null;
        void this.sendPlay(cid, seatIdx);
      }
    }
  }

  private showCardInfo(cid: CardId, slotView: SlotView | null = null) {
    const d = CARD_DEFS[cid];
    if (!d) return;
    const ct = getCardText(cid, this.state?.cfg);
    $("info-media").innerHTML = this.cardArtHtml(d, "info");
    $("info-title").textContent = ct.name;
    $("info-badges").innerHTML = `<span class="soft-pill" style="background:${d.color};color:#1e2520">${escapeHtml(ct.typeLabel)}</span><span class="soft-pill">${escapeHtml(t("deckCountLabel"))} ×${d.count}</span>`;

    if (d.group === "status") {
      $("info-placement").textContent = d.selfOnly ? t("selfOnlyPlace") : t("anySlotPlace");
      let html = "";
      if (!d.hiddenOnly) html += `<div class="info-box"><b>${escapeHtml(t("openStrong"))}</b>${escapeHtml(ct.open)}</div>`;
      html += `<div class="info-box"><b>${escapeHtml(t("hiddenWeak"))}</b>${escapeHtml(ct.hidden)}</div>`;
      if (slotView) {
        const isEn = getLang() === "en";
        const durum = slotView.visible
          ? slotView.strong
            ? isEn ? "Open (Strong)" : "Açık (Güçlü)"
            : isEn ? "Revealed (Weak)" : "Sonradan açıldı (Zayıf)"
          : isEn ? "Hidden (Weak)" : "Gizli (Zayıf)";
        const targetPart = slotView.targetName ? ` • 🎯 ${this.escName(slotView.targetName)}` : "";
        html += `<div class="info-box highlight"><b>${escapeHtml(t("currentStatus"))}</b>${durum}${targetPart}${
          slotView.muted ? (isEn ? " • Silenced" : " • Susturuldu") : ""
        }${!slotView.armed && this.state?.cfg.arming ? (isEn ? " • Arming" : " • Hazırlanıyor") : ""}</div>`;
      }
      $("info-content").innerHTML = html;
    } else {
      $("info-placement").textContent = d.isReaction ? t("reactionPlace") : t("actionPlace");
      $("info-content").innerHTML = `<div class="info-box"><b>${escapeHtml(t("effectLabel"))}</b>${escapeHtml(ct.desc)}</div>`;
    }
    $("info-backdrop").classList.add("open");
  }

  private showIllusionHintInfo(hints: CardId[], slotView: SlotView) {
    const isEn = getLang() === "en";
    $("info-media").innerHTML = `
      <div class="card-placeholder info-placeholder" style="--ph-color:#b38cf7" aria-label="${escapeHtml(t("illusionHintTitle"))}">
        <span class="card-placeholder-icon">🎩</span>
        <span class="card-placeholder-tag">50 / 50</span>
      </div>
    `;
    $("info-title").textContent = t("illusionHintTitle");
    const badgePills = hints
      .map((cid) => {
        const d = CARD_DEFS[cid];
        const ct = getCardText(cid, this.state?.cfg);
        return d
          ? `<span class="soft-pill" style="background:${d.color};color:#1e2520">${d.icon} ${escapeHtml(ct.name)}</span>`
          : "";
      })
      .join("");
    $("info-badges").innerHTML = badgePills;
    $("info-placement").textContent = t("illusionHintDesc");

    const optionsHtml = hints
      .map((cid) => {
        const d = CARD_DEFS[cid];
        if (!d) return "";
        const ct = getCardText(cid, this.state?.cfg);
        return `
          <div class="info-box illusion-option-box" style="--card-accent:${d.color}">
            ${this.cardArtHtml(d, "thumb")}
            <div class="illusion-option-body">
              <b>${d.icon} ${escapeHtml(ct.name)}</b>
              <div>${escapeHtml(ct.hidden)}</div>
            </div>
          </div>
        `;
      })
      .join("");

    const durum = isEn ? "Hidden (Weak)" : "Gizli (Zayıf)";
    const targetPart = slotView.targetName ? ` • 🎯 ${this.escName(slotView.targetName)}` : "";
    const statusHtml = `<div class="info-box highlight"><b>${escapeHtml(t("currentStatus"))}</b>${durum}${targetPart}${
      slotView.muted ? (isEn ? " • Silenced" : " • Susturuldu") : ""
    }${!slotView.armed && this.state?.cfg.arming ? (isEn ? " • Arming" : " • Hazırlanıyor") : ""}</div>`;

    $("info-content").innerHTML = optionsHtml + statusHtml;
    $("info-backdrop").classList.add("open");
  }

  private setPrompt(text: string, hi = false) {
    $("prompt-text").textContent = text;
    $("prompt-banner").className = "prompt-banner" + (hi ? " highlight" : "");
  }

  private clearReactTimer() {
    if (this.reactTimerInterval !== null) {
      window.clearInterval(this.reactTimerInterval);
      this.reactTimerInterval = null;
    }
  }

  private startReactCountdown(expiresAt: number) {
    this.clearReactTimer();
    const update = () => {
      const rem = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      const el = document.getElementById("react-countdown");
      if (el) {
        el.textContent = `⏱ ${rem}s`;
        el.classList.toggle("urgent", rem <= 2);
      }
      if (rem <= 0) {
        this.clearReactTimer();
      }
    };
    update();
    this.reactTimerInterval = window.setInterval(update, 150);
  }

  private openReactModal(pr: PendingReactView) {
    this.clearReactTimer();
    const isEn = getLang() === "en";
    const initSec = Math.max(0, Math.ceil((pr.expiresAt - Date.now()) / 1000));
    const titleEl = $("modal-title");
    const bodyEl = $("modal-body");
    const og = $("modal-options");
    const ag = $("modal-actions");
    og.innerHTML = "";
    ag.innerHTML = "";

    const renderHeader = (titleText: string) => {
      titleEl.innerHTML = `<div class="react-header-row"><span>${escapeHtml(titleText)}</span><span class="react-countdown${
        initSec <= 2 ? " urgent" : ""
      }" id="react-countdown">⏱ ${initSec}s</span></div>`;
    };

    if (!pr.isMulti && pr.targets.length > 0) {
      const t0 = pr.targets[0];
      const victimDisp = this.displayName(t0.victimName);
      const lethal = t0.victimHp - t0.amt <= 0;
      renderHeader(t("reactModalTitle"));
      bodyEl.textContent = isEn
        ? `${victimDisp} is about to take ${t0.amt} damage (HP: ${t0.victimHp}).` +
          (lethal ? ` ${t("reactLethalTag")} This hit will drop them to 0 HP and WIN!` : "")
        : `${victimDisp}, ${t0.amt} hasar almak üzere (Can: ${t0.victimHp}).` +
          (lethal ? ` ${t("reactLethalTag")} Bu hasarla ölüp OYUNU KAZANACAK!` : "");

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "opt-btn";
      const playLabel = document.createElement("span");
      playLabel.textContent = t("reactPlaySingleBtn");
      const playSub = document.createElement("small");
      playSub.textContent = isEn
        ? `Cancel the damage; ${victimDisp} draws 2 cards instead.`
        : `Hasarı iptal et; ${victimDisp} yerine 2 kart çeksin.`;
      playBtn.append(playLabel, playSub);
      playBtn.onclick = () => {
        this.closeModal();
        void this.sendReact([t0.hitIdx]);
      };
      og.appendChild(playBtn);

      const passBtn = document.createElement("button");
      passBtn.type = "button";
      passBtn.className = "opt-btn";
      const passLabel = document.createElement("span");
      passLabel.textContent = t("passOpt");
      const passSub = document.createElement("small");
      passSub.textContent = t("passSub");
      passBtn.append(passLabel, passSub);
      passBtn.onclick = () => {
        this.closeModal();
        void this.sendReact([]);
      };
      og.appendChild(passBtn);
    } else if (pr.isMulti) {
      renderHeader(t("reactMultiTitle"));
      bodyEl.textContent = t("reactMultiSub").replace("{max}", String(pr.maxPicks));

      const selected = new Set<number>();
      const list = document.createElement("div");
      list.className = "react-target-list";
      const rowEntries: { hitIdx: number; el: HTMLButtonElement; checkEl: HTMLElement }[] = [];

      const passBtn = document.createElement("button");
      passBtn.type = "button";
      passBtn.className = "btn-soft";
      passBtn.textContent = t("reactProtectNoneBtn");
      passBtn.onclick = () => {
        this.closeModal();
        void this.sendReact([]);
      };

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "btn-primary";
      confirmBtn.disabled = true;
      confirmBtn.onclick = () => {
        if (selected.size === 0) return;
        this.closeModal();
        void this.sendReact([...selected]);
      };

      const syncChecklist = () => {
        const atCap = selected.size >= pr.maxPicks && pr.maxPicks > 1;
        for (const r of rowEntries) {
          const isSel = selected.has(r.hitIdx);
          r.el.classList.toggle("selected", isSel);
          r.el.classList.toggle("at-cap", !isSel && atCap);
          r.el.setAttribute("aria-pressed", String(isSel));
          r.checkEl.textContent = isSel ? "☑" : "☐";
        }
        confirmBtn.disabled = selected.size === 0;
        confirmBtn.textContent = `${t("reactConfirmBtn")} (${selected.size}/${pr.maxPicks})`;
      };

      for (const target of pr.targets) {
        const lethal = target.victimHp - target.amt <= 0;
        const row = document.createElement("button");
        row.type = "button";
        row.className = "react-target-item";
        row.setAttribute("aria-pressed", "false");
        row.innerHTML = `
          <span class="react-target-left">
            <span class="react-check">☐</span>
            <span class="react-target-name">${this.escName(target.victimName)}</span>
            <span class="react-target-hp">❤️ ${target.victimHp}</span>
          </span>
          <span class="react-target-pills">
            <span class="react-dmg-pill">-${target.amt} 💥</span>
            ${lethal ? `<span class="react-lethal-pill">${escapeHtml(t("reactLethalTag"))}</span>` : ""}
          </span>
        `;
        const checkEl = row.querySelector(".react-check") as HTMLElement;
        row.onclick = () => {
          if (selected.has(target.hitIdx)) {
            selected.delete(target.hitIdx);
          } else if (selected.size < pr.maxPicks) {
            selected.add(target.hitIdx);
          } else if (pr.maxPicks === 1) {
            selected.clear();
            selected.add(target.hitIdx);
          }
          syncChecklist();
        };
        list.appendChild(row);
        rowEntries.push({ hitIdx: target.hitIdx, el: row, checkEl });
      }

      og.appendChild(list);
      ag.appendChild(passBtn);
      ag.appendChild(confirmBtn);
      syncChecklist();
    }

    $("modal-backdrop").classList.add("open");
    this.startReactCountdown(pr.expiresAt);
  }

  private openModal(
    title: string,
    body: string,
    options: { label: string; sub?: string; onClick: () => void }[],
    actions: { label: string; cls?: string; onClick: () => void }[]
  ) {
    this.clearReactTimer();
    $("modal-title").textContent = title;
    $("modal-body").textContent = body;
    const og = $("modal-options");
    og.innerHTML = "";
    options.forEach((o) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "opt-btn";
      b.innerHTML = `<span>${escapeHtml(o.label)}</span>${o.sub ? `<small>${escapeHtml(o.sub)}</small>` : ""}`;
      b.onclick = o.onClick;
      og.appendChild(b);
    });
    const ag = $("modal-actions");
    ag.innerHTML = "";
    actions.forEach((a) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = a.cls || "";
      b.textContent = a.label;
      b.onclick = a.onClick;
      ag.appendChild(b);
    });
    $("modal-backdrop").classList.add("open");
  }

  private closeModal() {
    this.clearReactTimer();
    $("modal-backdrop").classList.remove("open");
  }

  private getCfgFromUI(): GameConfig {
    return {
      maxHp: parseInt(($("set-hp") as HTMLSelectElement).value, 10),
      cap: parseInt(($("set-cap") as HTMLSelectElement).value, 10),
      dmgToplu: parseInt(($("set-toplu") as HTMLSelectElement).value, 10),
      arming: ($("set-arming") as HTMLSelectElement).value === "1",
      tiebreak: ($("set-tiebreak") as HTMLSelectElement).value === "seat" ? "seat" : "cur",
      winnerStartsK1: ($("set-winner-k1") as HTMLSelectElement).value === "1",
      selfClear: ($("set-self-clear") as HTMLSelectElement).value === "1",
      totalRounds: this.parseTotalRounds(($("set-total-rounds") as HTMLSelectElement).value),
      heroesEnabled: ($("set-heroes") as HTMLSelectElement).value === "1",
      botDifficulty: this.parseBotDifficulty(($("set-bot-difficulty") as HTMLSelectElement).value),
    };
  }

  private copyInviteLink() {
    if (!this.online.session) return;
    const url = `${location.origin}/?room=${this.online.session.code}`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => alert(`${t("copyLinkCopied")}\n${url}`))
      .catch(() => prompt(t("copyLinkPrompt"), url));
  }

  private setMenuOpen(open: boolean) {
    $("menu-dropdown").classList.toggle("open", open);
    $("btn-menu-toggle").classList.toggle("open", open);
    if (this.mode === "solo") {
      this.soloPaused = open;
      this.solo.setPaused(open);
      if (open) {
        this.setPrompt(t("pausedPrompt"), true);
      } else if (this.state?.game) {
        this.renderGame();
      }
    }
  }

  private closeMenu() {
    this.setMenuOpen(false);
  }

  private applyLanguage() {
    const isEn = getLang() === "en";
    document.documentElement.lang = getLang();
    document.title = isEn ? "🐨 Koala Bluff — 3D Table (v0.6)" : "🐨 Koala Blöf — 3D Masa (v0.6)";

    // Language toggle buttons
    $("btn-lang").textContent = t("langBtn");
    $("btn-home-lang").textContent = t("langBtn");

    // Top HUD & Menu
    const menuTriggerSpans = document.querySelectorAll("#btn-menu-toggle span");
    if (menuTriggerSpans[1]) menuTriggerSpans[1].textContent = t("menu");
    $("stat-deck").title = t("statDeckTitle");
    $("stat-discard").title = t("statDiscardTitle");
    $("stat-round").title = t("statRoundTitle");
    $("lbl-round-word").textContent = t("roundWord");
    $("menu-brand-title").textContent = t("brandTitle");
    $("top-badge").textContent = `v0.6 • ${this.state?.cfg.maxHp ?? this.solo.cfg.maxHp} ${t("hpUnit")}`;
    $("lbl-game-mode").textContent = t("gameMode");
    $("lbl-player-count").textContent = t("playerCount");
    ($("player-count") as HTMLSelectElement).title = t("playerCount");
    $("btn-drawer").textContent = t("logBtn");
    $("btn-drawer").title = t("drawerTooltip");
    $("btn-mode-solo").textContent = t("soloMode");
    $("btn-mode-online").textContent = t("onlineMode");
    $("btn-home").textContent = t("homeBtn");
    $("btn-new-game").textContent = t("newRoundBtn");
    $("btn-copy-link").textContent = t("inviteLinkBtn");
    $("btn-settings").textContent = t("rulesBtn");
    $("btn-gallery").textContent = t("galleryBtn");
    $("btn-home-gallery").textContent = t("galleryBtn");
    $("btn-feedback").textContent = t("feedbackBtn");
    $("btn-home-feedback").textContent = t("feedbackBtn");

    // Sync theme label with current language
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const themeLabel = isDark ? t("lightTheme") : t("darkTheme");
    $("btn-theme").textContent = themeLabel;
    $("btn-home-theme").textContent = themeLabel;

    // Home screen
    const homeBadge = document.querySelector(".home-badge");
    if (homeBadge) homeBadge.textContent = t("homeBadge");
    const homeTitle = document.querySelector(".home-title");
    if (homeTitle) homeTitle.textContent = t("homeTitle");
    const homeSub = document.querySelector(".home-sub");
    if (homeSub) homeSub.innerHTML = t("homeSub");
    const soloH3 = document.querySelector(".mode-card.solo h3");
    if (soloH3) soloH3.textContent = t("homeSoloTitle");
    const soloP = document.querySelector(".mode-card.solo p");
    if (soloP) soloP.textContent = t("homeSoloDesc");
    $("lbl-home-table").textContent = t("tableLabel");
    $("lbl-home-rounds").textContent = t("roundsLabel");
    $("lbl-home-heroes").textContent = t("heroesLabel");
    $("lbl-home-bot-diff").textContent = t("botDiffLabel");
    ($("home-player-count") as HTMLSelectElement).title = t("playerCount");
    ($("home-total-rounds") as HTMLSelectElement).title = t("roundCountLabel");
    ($("home-heroes") as HTMLSelectElement).title = t("lobbyHeroesLabel");
    ($("home-bot-difficulty") as HTMLSelectElement).title = t("setBotDiff");
    const multiH3 = document.querySelector(".mode-card.multi h3");
    if (multiH3) multiH3.textContent = t("homeMultiTitle");
    const multiP = document.querySelector(".mode-card.multi p");
    if (multiP) multiP.textContent = t("homeMultiDesc");
    const multiInfo = document.querySelector(".home-count-row.muted-info span");
    if (multiInfo) multiInfo.textContent = t("homeMultiInfo");
    $("btn-home-solo").textContent = t("startSoloBtn");
    $("btn-home-online").textContent = t("enterOnlineBtn");

    // Online landing / lobby
    const onlineH2 = document.querySelector("#view-landing h2");
    if (onlineH2) onlineH2.textContent = t("onlineTitle");
    const onlineP = document.querySelector("#view-landing p");
    if (onlineP) onlineP.innerHTML = t("onlineDesc");
    $("btn-online-back").textContent = t("backBtn");
    ($("inp-name") as HTMLInputElement).placeholder = t("namePlaceholder");
    $("btn-create").textContent = t("createRoomBtn");
    const divider = document.querySelector("#view-landing .divider");
    if (divider) divider.textContent = t("orJoin");
    ($("inp-code") as HTMLInputElement).placeholder = t("codePlaceholder");
    $("btn-join").textContent = t("joinBtn");
    $("lbl-room-code").textContent = t("roomCodeLabel");
    $("btn-lobby-copy").textContent = t("copyLinkBtn");
    $("lbl-lobby-players").textContent = t("playersLabel");
    $("lbl-lobby-rounds").textContent = t("lobbyRoundsLabel");
    $("lbl-lobby-heroes").textContent = t("lobbyHeroesLabel");
    $("lbl-lobby-bot-diff").textContent = t("setBotDiff");
    ($("lobby-rounds") as HTMLSelectElement).title = t("roundCountLabel");
    ($("lobby-heroes") as HTMLSelectElement).title = t("lobbyHeroesLabel");
    ($("lobby-bot-difficulty") as HTMLSelectElement).title = t("setBotDiff");
    $("btn-add-bot").textContent = t("addBotBtn");
    $("btn-rem-bot").textContent = t("remBotBtn");
    $("btn-open-cfg").textContent = t("rulesBtn");
    $("btn-start").textContent = t("startGameBtn");
    $("wait-host-msg").textContent = t("waitHostMsg");

    // Bottom dock & controls
    if (!this.state?.game) {
      $("my-name").textContent = `🐨 ${t("youWord")}`;
      $("prompt-text").textContent = t("preparingTable");
    }
    $("chip-status").textContent = t("statusLimitChip");
    $("chip-action").textContent = t("actionLimitChip");
    $("turn-timer").title = t("turnTimerTitle");
    $("btn-next-round").textContent = this.state?.game?.seriesFinished
      ? t("newSeriesBtn")
      : t("nextRoundBtn");
    $("btn-end-turn").textContent = t("endTurnBtn");
    $("btn-cancel").textContent = t("cancelBtn");

    // Drawer & emotes
    const drawerTitle = document.querySelector(".drawer-header span");
    if (drawerTitle) drawerTitle.textContent = t("drawerTitle");
    $("lbl-lobby-score").textContent = t("lobbyScoreTitle");
    $("btn-reset-score").textContent = t("resetBtn");
    $("lbl-bluff-chat").textContent = t("chatTitle");
    const emotes: [string, string, string][] = [
      ["btn-emote-1", t("emote1Label"), t("emote1Text")],
      ["btn-emote-2", t("emote2Label"), t("emote2Text")],
      ["btn-emote-3", t("emote3Label"), t("emote3Text")],
      ["btn-emote-4", t("emote4Label"), t("emote4Text")],
    ];
    for (const [id, label, msg] of emotes) {
      const btn = $(id);
      if (btn) {
        btn.textContent = label;
        btn.setAttribute("data-emote", msg);
      }
    }
    ($("inp-chat") as HTMLInputElement).placeholder = t("chatPlaceholder");
    $("btn-send-chat").textContent = t("sendBtn");
    $("lbl-match-log").textContent = t("matchLogTitle");
    $("btn-info-close").textContent = t("gotItBtn");

    // Hero pick & Discover modals
    $("hero-pick-pill").textContent = t("heroPickPill");
    const heroPickH2 = document.querySelector("#hero-pick-backdrop h2");
    if (heroPickH2) heroPickH2.textContent = t("heroPickTitle");
    const heroPickP = document.querySelector("#hero-pick-backdrop p");
    if (heroPickP) heroPickP.textContent = t("heroPickSub");
    $("discover-pill").textContent = t("discoverPill");
    const discH2 = document.querySelector("#discover-backdrop h2");
    if (discH2) discH2.textContent = t("discoverTitle");
    const discP = document.querySelector("#discover-backdrop p");
    if (discP) discP.textContent = t("discoverSub");

    // Settings / Options modal (headers, all 10 labels & all select options)
    $("settings-title").textContent = t("settingsTitle");
    $("settings-note").innerHTML = t("settingsNote");
    $("lbl-set-total-rounds").textContent = t("setTotalRounds");
    $("lbl-set-heroes").textContent = t("setHeroes");
    $("lbl-set-bot-diff").textContent = t("setBotDiff");
    ($("set-bot-difficulty") as HTMLSelectElement).title = t("setBotDiff");
    $("lbl-set-hp").textContent = t("setHp");
    $("lbl-set-cap").textContent = t("setCap");
    $("lbl-set-toplu").textContent = t("setToplu");
    $("lbl-set-arming").textContent = t("setArming");
    $("lbl-set-tiebreak").textContent = t("setTiebreak");
    $("lbl-set-winner-k1").textContent = t("setWinnerK1");
    $("lbl-set-self-clear").textContent = t("setSelfClear");
    $("btn-settings-close").textContent = t("closeBtn");
    $("btn-settings-apply").textContent = t("saveApplyBtn");

    // Feedback modal
    $("fb-title").textContent = t("fbTitle");
    $("fb-sub").textContent = t("fbSub");
    $("lbl-fb-category").textContent = t("fbCategoryLabel");
    const fbCatSel = $("fb-category") as HTMLSelectElement | null;
    if (fbCatSel) {
      const catMap: Record<string, string> = {
        idea: t("fbCatIdea"),
        bug: t("fbCatBug"),
        balance: t("fbCatBalance"),
        general: t("fbCatGeneral"),
      };
      Array.from(fbCatSel.options).forEach((opt) => {
        if (catMap[opt.value]) opt.textContent = catMap[opt.value];
      });
    }
    $("lbl-fb-rating").textContent = t("fbRatingLabel");
    $("lbl-fb-name").textContent = t("fbNameLabel");
    ($("fb-name") as HTMLInputElement).placeholder = t("fbNamePlaceholder");
    $("lbl-fb-message").textContent = t("fbMsgLabel");
    ($("fb-message") as HTMLTextAreaElement).placeholder = t("fbMsgPlaceholder");
    $("btn-fb-close").textContent = t("closeBtn");
    $("btn-fb-submit").textContent = this.fbSending ? t("fbSending") : t("fbSubmitBtn");

    // Player count select options (Home + Top Menu)
    for (const selId of ["home-player-count", "player-count"]) {
      const sel = $(selId) as HTMLSelectElement | null;
      if (sel) {
        Array.from(sel.options).forEach((opt) => {
          opt.textContent = `${opt.value} ${t("personSuffix")}`;
        });
      }
    }

    // Round count select options (Home + Lobby + Settings)
    for (const selId of ["home-total-rounds", "lobby-rounds", "set-total-rounds"]) {
      const sel = $(selId) as HTMLSelectElement | null;
      if (sel) {
        Array.from(sel.options).forEach((opt) => {
          opt.textContent = `${opt.value} ${t("roundSuffix")}`;
        });
      }
    }

    // Heroes On/Off select options
    for (const selId of ["home-heroes", "lobby-heroes", "set-heroes"]) {
      const sel = $(selId) as HTMLSelectElement | null;
      if (sel && sel.options.length >= 2) {
        sel.options[0].textContent = t("on");
        sel.options[1].textContent = t("off");
      }
    }

    // Bot Difficulty select options
    for (const selId of ["home-bot-difficulty", "lobby-bot-difficulty", "set-bot-difficulty"]) {
      const sel = $(selId) as HTMLSelectElement | null;
      if (sel && sel.options.length >= 2) {
        sel.options[0].textContent = t("diffEasy");
        sel.options[1].textContent = t("diffNormal");
      }
    }

    // Settings-specific select options
    const setSelectLabels: [string, string[]][] = [
      ["set-hp", [t("optHp3"), t("optHp4"), t("optHp5")]],
      ["set-cap", [t("optCap2"), t("optCap3"), t("optCapNone")]],
      ["set-toplu", [t("optToplu1"), t("optToplu2")]],
      ["set-arming", [t("optArmingOn"), t("optArmingOff")]],
      ["set-tiebreak", [t("optTieCur"), t("optTieSeat")]],
      ["set-winner-k1", [t("optWinnerK1On"), t("optWinnerK1Off")]],
      ["set-self-clear", [t("optSelfClearOn"), t("optSelfClearOff")]],
    ];
    for (const [selId, labels] of setSelectLabels) {
      const sel = $(selId) as HTMLSelectElement | null;
      if (sel) {
        labels.forEach((lbl, idx) => {
          if (sel.options[idx]) sel.options[idx].textContent = lbl;
        });
      }
    }

    // Re-render current view so cards, heroes, badges, and prompts update live
    this.lastHandKey = "";
    if (this.state) this.render();
    if (this.soloPaused && this.mode === "solo") {
      this.setPrompt(t("pausedPrompt"), true);
    }
  }

  private bindEvents() {
    // Language switcher (TR / EN)
    const toggleLang = () => {
      setLang(getLang() === "tr" ? "en" : "tr");
      this.applyLanguage();
    };
    $("btn-lang").onclick = toggleLang;
    $("btn-home-lang").onclick = toggleLang;

    // Hover own hero skill button to preview hero card on the right
    $("btn-hero-skill").onmouseenter = () => {
      const g = this.state?.game;
      const myS = g?.seats[g.mySeat];
      if (myS?.heroId) this.showHeroPreview(myS.heroId, myS.name, myS.heroCharges);
    };
    $("btn-hero-skill").onmouseleave = () => this.hideHeroPreview();

    // Sync all Tur Sayısı selectors (Home, Lobby, Rules modal)
    for (const id of ["home-total-rounds", "lobby-rounds", "set-total-rounds"]) {
      ($(id) as HTMLSelectElement).onchange = (e) => {
        const rounds = this.parseTotalRounds((e.target as HTMLSelectElement).value);
        this.syncRoundSelectors(rounds);
      };
    }

    // Sync all Kahramanlar selectors (Home, Lobby, Rules modal)
    for (const id of ["home-heroes", "lobby-heroes", "set-heroes"]) {
      ($(id) as HTMLSelectElement).onchange = (e) => {
        const enabled = (e.target as HTMLSelectElement).value === "1";
        this.syncHeroesSelectors(enabled);
      };
    }

    // Sync all Bot Zorluğu selectors (Home, Lobby, Rules modal)
    for (const id of ["home-bot-difficulty", "lobby-bot-difficulty", "set-bot-difficulty"]) {
      ($(id) as HTMLSelectElement).onchange = (e) => {
        const diff = this.parseBotDifficulty((e.target as HTMLSelectElement).value);
        this.syncBotDifficultySelectors(diff);
      };
    }

    // Home Screen mode selection
    $("btn-home-solo").onclick = () => {
      const n = parseInt(($("home-player-count") as HTMLSelectElement).value, 10) || 6;
      const rounds = this.parseTotalRounds(($("home-total-rounds") as HTMLSelectElement).value);
      const heroesEnabled = ($("home-heroes") as HTMLSelectElement).value === "1";
      const botDifficulty = this.parseBotDifficulty(
        ($("home-bot-difficulty") as HTMLSelectElement).value
      );
      ($("player-count") as HTMLSelectElement).value = String(n);
      this.syncRoundSelectors(rounds);
      this.syncHeroesSelectors(heroesEnabled);
      this.syncBotDifficultySelectors(botDifficulty);
      this.solo.playerCount = n;
      this.solo.cfg = { ...this.solo.cfg, totalRounds: rounds, heroesEnabled, botDifficulty };
      this.lastHandKey = "";
      this.prevHandLength = 0;
      this.winnerShownKey = null;
      this.hideHomeScreen();
      this.switchMode("solo", true);
    };
    $("btn-home-online").onclick = () => {
      this.hideHomeScreen();
      this.switchMode("online");
    };
    $("btn-online-back").onclick = () => this.showHomeScreen();
    $("btn-home").onclick = () => this.showHomeScreen();

    // Collapsible menu toggle + click outside to close (pauses solo bot game when open!)
    $("btn-menu-toggle").onclick = (e) => {
      e.stopPropagation();
      const willOpen = !$("menu-dropdown").classList.contains("open");
      this.setMenuOpen(willOpen);
    };
    $("menu-dropdown").onclick = (e) => e.stopPropagation();
    document.addEventListener("click", () => {
      if ($("menu-dropdown").classList.contains("open")) this.closeMenu();
    });

    $("btn-mode-solo").onclick = () => this.switchMode("solo");
    $("btn-mode-online").onclick = () => this.switchMode("online");

    ($("player-count") as HTMLSelectElement).onchange = (e) => {
      const n = parseInt((e.target as HTMLSelectElement).value, 10);
      this.solo.setPlayerCount(n);
    };

    $("btn-new-game").onclick = () => {
      this.closeMenu();
      this.uiMode = null;
      this.winnerShownKey = null;
      this.lastHandKey = "";
      this.prevHandLength = 0;
      $("last-played-dock").innerHTML = "";
      $("last-played-dock").classList.add("hidden");
      this.solo.startGame();
    };

    $("btn-next-round").onclick = () => {
      this.uiMode = null;
      this.winnerShownKey = null;
      const isSeriesEnd = Boolean(this.state?.game?.seriesFinished);
      if (this.mode === "solo") {
        if (isSeriesEnd) {
          this.solo.resetScores();
        } else {
          this.solo.startGame();
        }
      } else {
        void this.online
          .startGame(isSeriesEnd ? this.getCfgFromUI() : undefined)
          .catch((e) => alert(e.message));
      }
    };

    $("btn-end-turn").onclick = () => {
      this.uiMode = null;
      if (this.mode === "solo") {
        this.solo.finishTurn();
      } else {
        void this.online.endTurn().catch((e) => alert(e.message));
      }
    };

    $("btn-cancel").onclick = () => {
      this.uiMode = null;
      this.renderGame();
    };

    // Drawer
    $("btn-drawer").onclick = () => $("side-drawer").classList.toggle("open");
    $("btn-close-drawer").onclick = () => $("side-drawer").classList.remove("open");
    $("btn-reset-score").onclick = () => {
      if (this.mode === "solo") this.solo.resetScores();
    };

    // Settings
    $("btn-settings").onclick = () => {
      this.closeMenu();
      $("settings-backdrop").classList.add("open");
    };
    $("btn-open-cfg").onclick = () => $("settings-backdrop").classList.add("open");
    $("btn-settings-close").onclick = () => $("settings-backdrop").classList.remove("open");
    $("btn-settings-apply").onclick = () => {
      const cfg = this.getCfgFromUI();
      this.syncRoundSelectors(cfg.totalRounds);
      this.syncHeroesSelectors(cfg.heroesEnabled);
      this.syncBotDifficultySelectors(cfg.botDifficulty);
      $("settings-backdrop").classList.remove("open");
      if (this.mode === "solo") {
        this.winnerShownKey = null;
        this.solo.updateConfig(cfg);
      }
    };

    // Info modal & Feedback modal
    $("btn-info-close").onclick = () => $("info-backdrop").classList.remove("open");
    $("info-backdrop").onclick = (e) => {
      if (e.target === $("info-backdrop")) $("info-backdrop").classList.remove("open");
    };

    let selectedRating: number | null = null;
    const fbStars = Array.from(document.querySelectorAll<HTMLButtonElement>("#fb-stars .fb-star"));
    const syncFbStars = () => {
      fbStars.forEach((btn) => {
        const val = Number(btn.dataset.star || 0);
        const active = selectedRating !== null && val <= selectedRating;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    };
    fbStars.forEach((btn) => {
      btn.onclick = () => {
        const val = Number(btn.dataset.star || 0);
        if (!val) return;
        selectedRating = selectedRating === val ? null : val;
        syncFbStars();
      };
    });

    const closeFeedback = () => {
      if (this.fbAutoCloseTimer !== null) {
        window.clearTimeout(this.fbAutoCloseTimer);
        this.fbAutoCloseTimer = null;
      }
      $("feedback-backdrop").classList.remove("open");
    };
    const openFeedback = () => {
      if (this.fbAutoCloseTimer !== null) {
        window.clearTimeout(this.fbAutoCloseTimer);
        this.fbAutoCloseTimer = null;
      }
      const fbName = $("fb-name") as HTMLInputElement;
      const inpName = $("inp-name") as HTMLInputElement;
      if (!fbName.value.trim() && inpName.value.trim()) {
        fbName.value = inpName.value.trim().slice(0, 30);
      }
      const statusEl = $("fb-status");
      statusEl.textContent = "";
      statusEl.className = "fb-status";
      $("feedback-backdrop").classList.add("open");
    };

    $("btn-feedback").onclick = () => {
      this.closeMenu();
      openFeedback();
    };
    $("btn-home-feedback").onclick = () => openFeedback();
    $("btn-fb-close").onclick = () => closeFeedback();
    $("feedback-backdrop").onclick = (e) => {
      if (e.target === $("feedback-backdrop")) closeFeedback();
    };
    $("btn-fb-submit").onclick = async () => {
      if (this.fbSending) return;
      const msgEl = $("fb-message") as HTMLTextAreaElement;
      const nameEl = $("fb-name") as HTMLInputElement;
      const catEl = $("fb-category") as HTMLSelectElement;
      const statusEl = $("fb-status");
      const submitBtn = $("btn-fb-submit") as HTMLButtonElement;

      const message = msgEl.value.trim();
      if (message.length < 3) {
        statusEl.textContent = t("fbTooShort");
        statusEl.className = "fb-status err";
        msgEl.focus();
        return;
      }

      this.fbSending = true;
      submitBtn.disabled = true;
      submitBtn.textContent = t("fbSending");
      statusEl.textContent = "";
      statusEl.className = "fb-status";

      try {
        const res = await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nameEl.value.trim(),
            category: catEl.value,
            rating: selectedRating,
            message,
            lang: getLang(),
            mode: this.mode,
          }),
        });
        let data: { ok?: boolean; error?: string } | null = null;
        try {
          data = (await res.json()) as { ok?: boolean; error?: string };
        } catch {
          data = null;
        }
        if (res.ok && data?.ok !== false) {
          statusEl.textContent = t("fbSuccess");
          statusEl.className = "fb-status ok";
          msgEl.value = "";
          selectedRating = null;
          syncFbStars();
          this.fbAutoCloseTimer = window.setTimeout(() => {
            this.fbAutoCloseTimer = null;
            closeFeedback();
          }, 1300);
        } else {
          statusEl.textContent = data?.error || t("fbFailed");
          statusEl.className = "fb-status err";
        }
      } catch {
        statusEl.textContent = t("fbFailed");
        statusEl.className = "fb-status err";
      } finally {
        this.fbSending = false;
        submitBtn.disabled = false;
        submitBtn.textContent = t("fbSubmitBtn");
      }
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        $("info-backdrop").classList.remove("open");
        closeFeedback();
      }
    });

    // Online room controls
    $("btn-create").onclick = async () => {
      $("landing-err").textContent = "";
      try {
        await this.online.createRoom(($("inp-name") as HTMLInputElement).value);
      } catch (e: any) {
        $("landing-err").textContent = e.message;
      }
    };
    $("btn-join").onclick = async () => {
      $("landing-err").textContent = "";
      try {
        await this.online.joinRoom(
          ($("inp-code") as HTMLInputElement).value,
          ($("inp-name") as HTMLInputElement).value
        );
      } catch (e: any) {
        $("landing-err").textContent = e.message;
      }
    };
    $("btn-copy-link").onclick = () => this.copyInviteLink();
    $("btn-lobby-copy").onclick = () => this.copyInviteLink();
    $("btn-add-bot").onclick = () =>
      this.online.botAction("add").catch((e) => ($("lobby-err").textContent = e.message));
    $("btn-rem-bot").onclick = () =>
      this.online.botAction("remove").catch((e) => ($("lobby-err").textContent = e.message));
    $("btn-start").onclick = () => {
      const cfg = this.getCfgFromUI();
      cfg.totalRounds = this.parseTotalRounds(($("lobby-rounds") as HTMLSelectElement).value);
      cfg.heroesEnabled = ($("lobby-heroes") as HTMLSelectElement).value === "1";
      cfg.botDifficulty = this.parseBotDifficulty(
        ($("lobby-bot-difficulty") as HTMLSelectElement).value
      );
      this.syncRoundSelectors(cfg.totalRounds);
      this.syncHeroesSelectors(cfg.heroesEnabled);
      this.syncBotDifficultySelectors(cfg.botDifficulty);
      this.winnerShownKey = null;
      void this.online
        .startGame(cfg)
        .catch((e) => ($("lobby-err").textContent = e.message));
    };

    // Chat
    const sendChat = () => {
      const inp = $("inp-chat") as HTMLInputElement;
      if (inp.value.trim()) {
        void this.online.sendChat(inp.value);
        inp.value = "";
      }
    };
    $("btn-send-chat").onclick = sendChat;
    $("inp-chat").addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendChat();
    });
    document.querySelectorAll("[data-emote]").forEach((b) => {
      (b as HTMLButtonElement).onclick = () =>
        void this.online.sendChat(b.getAttribute("data-emote") || "");
    });

    // Theme toggle (both in-game menu & home screen)
    const btnTheme = $("btn-theme");
    const btnHomeTheme = $("btn-home-theme");
    const syncTheme = () => {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      const label = isDark ? t("lightTheme") : t("darkTheme");
      btnTheme.textContent = label;
      btnHomeTheme.textContent = label;
      this.scene.setTheme(isDark);
    };
    syncTheme();
    const toggleTheme = () => {
      const next =
        document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("koala-theme", next);
      syncTheme();
    };
    btnTheme.onclick = toggleTheme;
    btnHomeTheme.onclick = toggleTheme;
  }
}

new KoalaGameApp();
