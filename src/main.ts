import "./styles.css";
import { CARD_DEFS, HAND_LIMIT, HERO_DEFS } from "./cards";
import { OnlineClient } from "./onlineClient";
import { CozyTableScene, type ProjectedSeat } from "./scene/CozyTableScene";
import { SoloEngine } from "./soloEngine";
import type {
  CardDef,
  CardId,
  GameConfig,
  HeroId,
  RoomStateView,
  SlotView,
  UiMode,
  VisualEvent,
} from "./types";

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

  private seatBadgeEls = new Map<number, HTMLElement>();
  private slotChipEls = new Map<number, HTMLElement>();
  private lastProjections = new Map<number, ProjectedSeat>();
  private lastHandKey = "";
  private prevHandLength = 0;

  private readonly TURN_SECONDS = 25;
  private timerInterval: number | null = null;
  private timerTurnKey = "";
  private timerRemaining = 25;
  private timerAutoEndedKey = "";
  private soloPaused = false;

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
    this.heroPickShownKey = null;
    this.discoverShownKey = null;
    this.closeModal();
    $("hero-pick-backdrop").classList.remove("open");
    $("discover-backdrop").classList.remove("open");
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
        const name = ev.cid ? CARD_DEFS[ev.cid].name : "Açıldı!";
        const pop = document.createElement("div");
        pop.className = "fx-pop reveal";
        pop.textContent = `Açıldı: ${name}`;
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
        pop.textContent = "Yok Edildi!";
        pop.style.left = `${proj.slotX}px`;
        pop.style.top = `${proj.slotY - 12}px`;
        $("fx-layer").appendChild(pop);
        window.setTimeout(() => pop.remove(), 1300);
      }
    }

    if (ev.type === "play_action") {
      this.showLastPlayedCard(ev.seat, ev.cid, true, ev.targetSeat ?? null, "oynadı");
    } else if (ev.type === "play_status") {
      this.showLastPlayedCard(
        ev.seat,
        ev.cid,
        ev.visible,
        ev.ownerSeat !== ev.seat ? ev.ownerSeat : null,
        ev.isOpen ? "açık koydu" : "gizli koydu"
      );
    } else if (ev.type === "discard" && ev.cid) {
      this.showLastPlayedCard(ev.seat, ev.cid, true, null, "attı");
    }
  }

  private cardArtHtml(d: CardDef, kind: "card" | "thumb" | "toast" | "info"): string {
    if (d.img) {
      if (kind === "thumb") {
        return `<img class="played-row-thumb" src="${d.img}" alt="${d.name}" draggable="false" />`;
      }
      if (kind === "toast") {
        return `<img class="action-toast-thumb" src="${d.img}" alt="${d.name}" />`;
      }
      if (kind === "info") {
        return `<img class="info-card-img" id="info-img" src="${d.img}" alt="${d.name}" />`;
      }
      return `<img class="card-art" src="${d.img}" alt="${d.name}" draggable="false" />`;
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
        ? `<span class="card-placeholder-tag">YENİ KART</span>`
        : "";
    return `<div class="card-placeholder${extraCls}" style="--ph-color:${d.color}" aria-label="${d.name}">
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
        ? `<span class="played-row-target">→ ${g.seats[targetSeat].name}</span>`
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

    const cardLabel = visible ? d.name : "Gizli Kart";

    row.innerHTML = `
      ${thumbHtml}
      <div class="played-row-info">
        <div class="played-row-top">
          <span class="actor-dot" style="background:${color}"></span>
          <span>${actor.name} ${verb}</span>
        </div>
        <div class="played-row-card">${cardLabel}${targetHtml}</div>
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
    toast.innerHTML = `${thumb}<span>${text}</span>`;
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

  private switchMode(next: "solo" | "online", resetSeries = false) {
    this.mode = next;
    this.uiMode = null;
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
    const box = $("hero-hover-preview");
    if (!h || !box) return;
    const statusText =
      h.kind === "passive"
        ? "Pasif Yetenek"
        : charges > 0
        ? `Kalan Hak: ${charges}`
        : "Hak Tükendi";
    box.style.setProperty("--hero-accent", h.color);
    box.innerHTML = `
      <div class="hero-hover-inner">
        <div class="hero-hover-head">
          <span class="hero-hover-icon">${h.icon}</span>
          <div>
            <div class="hero-hover-name">${h.name}</div>
            <div class="hero-hover-sub">${h.title}</div>
          </div>
        </div>
        <div class="hero-hover-tags">
          <span class="hero-hover-tag">${h.limitText}</span>
          <span class="hero-hover-tag owner">${ownerName} • ${statusText}</span>
        </div>
        <div class="hero-hover-desc">${h.desc}</div>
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
    $("top-badge").textContent = `v0.5 • ${st.cfg.maxHp} Can`;
    CARD_DEFS.toplu_hasar.desc = `Oynayan dahil herkes ${st.cfg.dmgToplu} hasar alır.`;
    CARD_DEFS.sifa.desc = `Seçtiğin oyuncuya +1 can verir (en fazla ${st.cfg.maxHp}).`;

    if (st.mode === "online" && st.code) {
      $("room-pill").textContent = `Oda: ${st.code}`;
      $("room-pill").classList.remove("hidden");
      $("btn-copy-link").classList.remove("hidden");
    }

    if (st.mode === "online" && (st.phase === "landing" || st.phase === "lobby")) {
      $("online-panel").classList.remove("hidden");
      $("bottom-dock").classList.add("hidden");
      $("prompt-wrap").classList.add("hidden");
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
        <span>${m.isBot ? "🤖" : "🐨"} ${m.name} ${m.id === st.hostId ? "👑" : ""} ${
          m.id === st.myId ? "(Sen)" : ""
        }</span>
        <span style="font-size:0.75rem;color:${m.connected ? "#2a8f67" : "#d93848"}">
          ${m.isBot ? "Bot" : m.connected ? "● Bağlı" : "○ Koptu"}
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
        ? `🎮 Oyunu Başlat (En az 3 kişi — şu an ${st.members.length})`
        : `🎮 Oyunu Başlat (${st.members.length} Kişi)`;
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
        const heroPills: string[] = [];
        if (heroDef) {
          heroPills.push(
            `<span class="seat-hero-pill" style="--hero-accent:${heroDef.color}" title="${heroDef.name} — ${heroDef.title}">${heroDef.icon} ${heroDef.name}</span>`
          );
        }
        if (s.hasHiddenBarrier) {
          heroPills.push(
            `<span class="seat-barrier-pill" title="Koruyucu Gizli Kalkanı aktif">🛡️ Gizli Kalkan</span>`
          );
        }
        const heroRowHtml = heroPills.length
          ? `<div class="seat-badge-hero">${heroPills.join("")}</div>`
          : "";
        badge.innerHTML = `
          <div class="seat-badge-head">
            <span class="seat-badge-name">${s.isBot ? "🤖" : "🐨"} ${s.name}</span>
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
        const chip = document.createElement("div");
        chip.className =
          "slot-chip " +
          (c.visible ? "open" : "hidden-card") +
          (c.muted ? " muted" : "");
        const extras: string[] = [];
        if (c.known && c.id === "saatli_bomba" && c.counter !== null) extras.push(`⏱️${c.counter}/2`);
        if (c.known && c.id === "vadeli_cekim" && c.counter !== null) extras.push(`⏳${c.counter}/1`);
        if (c.known && c.id === "kalkan_duvari" && c.charges !== null) extras.push(`🛡️${c.charges}`);
        if (c.known && c.targetName) extras.push(`🎯${c.targetName}`);
        if (!c.armed && st.cfg.arming) extras.push("⏳");
        if (c.muted) extras.push("🤫");
        const label = def ? def.name : "Gizli Kart";
        chip.innerHTML = `<span>${c.visible ? "☀️" : "🌑"} ${label}${
          extras.length ? " " + extras.join(" ") : ""
        }</span>`;
        if (c.known && c.id) {
          const infoBtn = document.createElement("button");
          infoBtn.type = "button";
          infoBtn.className = "slot-chip-info";
          infoBtn.textContent = "i";
          infoBtn.title = "Kart bilgisi";
          infoBtn.onclick = (e) => {
            e.stopPropagation();
            this.showCardInfo(c.id!, c);
          };
          chip.appendChild(infoBtn);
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
      $("my-name").innerHTML = `🐨 ${myS.name} <span class="seat-tag ${me === 0 ? "k1" : ""}">K${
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
        bp.title = "Koruyucu Gizli Kalkanı aktif";
        bp.textContent = "🛡️ Gizli Kalkan";
        slotInline.appendChild(bp);
      }
      const canClear =
        st.cfg.selfClear &&
        myS.slot !== null &&
        g.cur === me &&
        !g.usedStatus &&
        !g.busy &&
        !g.heroPickPhase &&
        !g.pendingDiscover &&
        !g.awaitingDiscard &&
        g.winner === null &&
        !this.uiMode;
      if (canClear) {
        const clrBtn = document.createElement("button");
        clrBtn.type = "button";
        clrBtn.className = "btn-danger";
        clrBtn.style.padding = "4px 10px";
        clrBtn.style.fontSize = "0.74rem";
        clrBtn.textContent = "🗑️ Slotunu Kaldır";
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
        heroRow.classList.remove("hidden");
        heroBtn.style.setProperty("--hero-accent", h.color);
        heroBtn.title = `${h.name} — ${h.title}: ${h.desc}`;

        let statusText = "";
        if (h.id === "koruyucu") {
          statusText = myS.heroUsedThisTurn ? "0/tur" : "1/tur";
        } else if (h.kind === "passive") {
          statusText = "Pasif";
        } else {
          statusText = String(myS.heroCharges);
        }
        heroBtn.textContent = `${h.icon} ${h.name} (${statusText})`;

        const baseTurnReady =
          g.cur === me &&
          g.winner === null &&
          !g.busy &&
          !g.heroPickPhase &&
          !g.pendingDiscover &&
          !g.awaitingDiscard &&
          !g.pendingReact;

        let canUseSkill = false;
        if (h.id === "koruyucu") {
          canUseSkill = baseTurnReady && !myS.heroUsedThisTurn;
        } else if (h.id === "illuzyonist") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && g.seats.some((s) => s.slot === null);
        } else if (h.id === "dilekci") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && g.myHand.length > 0;
        } else if (h.id === "doktor") {
          canUseSkill = baseTurnReady && myS.heroCharges > 0 && myS.hp < st.cfg.maxHp;
        }

        const isHeroUiActive = Boolean(
          this.uiMode && (this.uiMode.type === "hero_target" || this.uiMode.type === "hero_dilekci_card")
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
      !g.awaitingDiscard &&
      g.winner === null
    );
    $("btn-cancel").classList.toggle("hidden", !this.uiMode || this.uiMode.type === "discard");

    const isHost = st.mode === "solo" || st.myId === st.hostId;
    const nextRoundBtn = $("btn-next-round");
    nextRoundBtn.classList.toggle("hidden", !(g.winner !== null && isHost));
    nextRoundBtn.textContent = g.seriesFinished ? "🏆 Yeni Seri Başlat" : "🔄 Sonraki El";

    // Prompt banner
    const myHandLimit = g.myHandLimit || HAND_LIMIT;
    if (!this.uiMode) {
      if (g.winner !== null) {
        this.setPrompt(`🏆 ${g.winnerName} kazandı! (${g.cause})`, true);
      } else if (g.heroPickPhase) {
        this.setPrompt(
          myS && !myS.heroId
            ? "🦸 Bu el için 2 kahramandan 1'ini seç!"
            : "⏳ Diğer oyuncular kahraman seçiyor...",
          true
        );
      } else if (g.pendingDiscover) {
        this.setPrompt(
          g.pendingDiscover.seat === me
            ? "✨ Dilekçi: Desteden eline alacağın 1 kartı seç!"
            : "⏳ Dilekçi desteden kart seçiyor...",
          true
        );
      } else if (g.pendingReact) {
        this.setPrompt(
          g.pendingReact.forMe
            ? "🎩 TEPKİ: Yerine Çek oynayabilirsin!"
            : `⏳ ${g.pendingReact.seatName} tepki düşünüyor...`,
          true
        );
      } else if (g.awaitingDiscard && g.cur === me) {
        this.setPrompt(
          `El limiti ${myHandLimit}! Elinden ${g.myHand.length - myHandLimit} kart seçip at.`,
          true
        );
      } else if (g.cur === me) {
        this.setPrompt("Senin sıran! En fazla 1 Durum + 1 Hamle oynayıp turu bitirebilirsin.");
      } else {
        this.setPrompt(`⏳ Sıra ${g.seats[g.cur].name} oyuncusunda...`);
      }
    }

    // Fanned Hand of Cards at the bottom
    this.renderFannedHand();
    this.syncTurnTimer();

    // Scores, chat, logs
    $("score-grid").innerHTML = st.members
      .map((m) => `<div class="score-chip"><span>${m.name}</span><span>${m.wins} 🏆</span></div>`)
      .join("");
    $("chat-list").innerHTML = st.chat
      .map((c) => `<div class="log-item"><b>${c.sender}:</b> ${c.text}</div>`)
      .join("");
    $("log-list").innerHTML = g.logs
      .map((l) => `<div class="log-item ${l.cls}">${l.msg}</div>`)
      .join("");

    // Hero Picker Modal (Choose 1 of 2 Heroes)
    const heroPickBackdrop = $("hero-pick-backdrop");
    if (g.heroPickPhase && g.myHeroChoices.length > 0 && myS && !myS.heroId) {
      const pickKey = `${matchRound}_${g.myHeroChoices.join(",")}`;
      if (this.heroPickShownKey !== pickKey) {
        this.heroPickShownKey = pickKey;
        const grid = $("hero-pick-grid");
        grid.innerHTML = "";
        for (const hid of g.myHeroChoices) {
          const h = HERO_DEFS[hid];
          if (!h) continue;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "hero-choice-card";
          btn.style.setProperty("--hero-accent", h.color);
          btn.innerHTML = `
            <div class="hero-choice-icon">${h.icon}</div>
            <div class="hero-choice-name">${h.name}</div>
            <div class="hero-choice-title">${h.title}</div>
            <span class="hero-limit-badge">${h.limitText}</span>
            <div class="hero-choice-desc">${h.desc}</div>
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
      const discKey = `${g.turns}_${g.pendingDiscover.options.join(",")}`;
      if (this.discoverShownKey !== discKey) {
        this.discoverShownKey = discKey;
        const grid = $("discover-grid");
        grid.innerHTML = "";
        g.pendingDiscover.options.forEach((cid, idx) => {
          const d = CARD_DEFS[cid];
          if (!d) return;
          const desc = d.group === "status" ? (d.hiddenOnly ? d.hidden : d.open) : d.desc;
          const typeLabel = d.group === "status" ? "DURUM" : "HAMLE";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "discover-card";
          btn.style.setProperty("--card-accent", d.color);
          btn.innerHTML = `
            <div class="card-inner">
              <div class="card-banner">
                <span class="card-title-text">${d.name}</span>
              </div>
              <div class="card-art-wrap">
                ${this.cardArtHtml(d, "card")}
                <span class="card-type-ribbon">${typeLabel}</span>
              </div>
              <div class="card-desc">${desc || ""}</div>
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
    if (g.pendingReact && g.pendingReact.forMe) {
      const key = `${g.turns}_${g.pendingReact.expiresAt}`;
      if (this.reactShownKey !== key) {
        this.reactShownKey = key;
        const pr = g.pendingReact;
        const lethal = pr.victimHp - pr.amt <= 0;
        this.openModal(
          "🎩 Tepki: Yerine Çek!",
          `${pr.victimName}, ${pr.amt} hasar almak üzere (Can: ${pr.victimHp}).` +
            (lethal ? " ⚠️ Bu hasarla ölüp OYUNU KAZANACAK!" : ""),
          [
            {
              label: "🎩 Yerine Çek Oyna",
              sub: `Hasarı iptal et; ${pr.victimName} yerine 2 kart çeksin.`,
              onClick: () => {
                this.closeModal();
                void this.sendReact(true);
              },
            },
            {
              label: "Pas Geç",
              sub: "Hasar gerçekleşsin.",
              onClick: () => {
                this.closeModal();
                void this.sendReact(false);
              },
            },
          ],
          []
        );
      }
    } else if (this.reactShownKey) {
      this.reactShownKey = null;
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
            const champNames = champs.map((c) => c.name).join(" & ") || wName;
            const standings = sorted.map((m) => `${m.name}: ${m.wins}🏆`).join(" • ");
            const body =
              champs.length > 1
                ? `${totalRounds} turluk seri bitti! Lobi Şampiyonları (${topWins} galibiyet): ${champNames}. Skor: ${standings}`
                : `${totalRounds} turluk seri bitti! Lobi Şampiyonu: ${champNames} (${topWins} galibiyet). Skor: ${standings}`;
            this.openModal(
              "🏆 Seri Bitti! Lobi Şampiyonu",
              body,
              [],
              canStartNext
                ? [
                    {
                      label: "🏆 Yeni Seri Başlat",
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
                      label: "Tamam",
                      cls: "btn-primary",
                      onClick: () => this.closeModal(),
                    },
                  ]
            );
          } else {
            this.openModal(
              wName === "Sen" ? "🏆 Tebrikler, Kazandın!" : `🏆 ${wName} Kazandı!`,
              `(${matchRound}/${totalRounds} Tur) ${wName} 0 cana ilk düşen oyuncu oldu (${g.cause}).` +
                (st.cfg.winnerStartsK1 ? ` Bir sonraki elde ${wName} ilk başlayan (K1) olacak.` : ""),
              [],
              [
                {
                  label: "🔄 Sonraki Eli Başlat",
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
          if (curG.awaitingDiscard && curG.myHand.length > limit) {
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
    const handKey = `${cards.join(",")}|${playableFlags.join("")}|${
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

      const desc = d.group === "status" ? (d.hiddenOnly ? d.hidden : d.open) : d.desc;
      const typeLabel = d.group === "status" ? "DURUM" : "HAMLE";

      card.innerHTML = `
        <div class="card-inner">
          <div class="card-banner">
            <span class="card-title-text">${d.name}</span>
          </div>
          <div class="card-art-wrap">
            <button type="button" class="card-info-btn" title="Kart bilgisi">i</button>
            ${this.cardArtHtml(d, "card")}
            <span class="card-type-ribbon">${typeLabel}</span>
          </div>
          <div class="card-desc">${desc || ""}</div>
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
      alert(e.message || "Hamle yapılamadı.");
    }
  }

  private async sendReact(use: boolean) {
    try {
      if (this.mode === "solo") {
        this.solo.submitReact(use);
      } else {
        await this.online.submitReact(use);
      }
    } catch (e: any) {
      alert(e.message || "Tepki gönderilemedi.");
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
      alert(e.message || "Kahraman seçilemedi.");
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
      alert(e.message || "Kahraman yeteneği kullanılamadı.");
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
      alert(e.message || "Kart seçilemedi.");
    }
  }

  private onHeroSkillClick(heroId: HeroId) {
    const g = this.state?.game;
    const h = HERO_DEFS[heroId];
    if (!g || !h) return;

    if (h.kind === "passive") {
      this.openModal(
        `${h.icon} ${h.name} — ${h.title}`,
        `${h.desc}`,
        [],
        [{ label: "Anladım", cls: "btn-primary", onClick: () => this.closeModal() }]
      );
      return;
    }

    if (heroId === "koruyucu") {
      const valid = g.seats.map((s) => s.seat);
      this.uiMode = { type: "hero_target", heroId: "koruyucu", valid };
      this.setPrompt("🛡️ Gizli Kalkan koyacağın oyuncuyu masadan seç (kendin dahil):", true);
      this.renderGame();
      return;
    }

    if (heroId === "illuzyonist") {
      const valid = g.seats.filter((s) => s.slot === null).map((s) => s.seat);
      if (valid.length === 0) return;
      this.uiMode = { type: "hero_target", heroId: "illuzyonist", valid };
      this.setPrompt("🎩 Gizli Sahte kart koyacağın boş slotlu oyuncuyu seç:", true);
      this.renderGame();
      return;
    }

    if (heroId === "dilekci") {
      if (g.myHand.length === 0) return;
      this.uiMode = { type: "hero_dilekci_card" };
      this.setPrompt("✨ Desteye karıştıracağın 1 kartı elinden seç:", true);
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
        this.openModal(
          `🃏 ${d.name} — Nasıl Oynansın?`,
          "Açık oynarsan herkes görür ama güçlendirilmiş etkisi çalışır; gizli oynarsan rakipler göremez.",
          [
            {
              label: "☀️ Açık Oyna (Güçlü)",
              sub: d.open,
              onClick: () => {
                this.closeModal();
                this.pickStatusOwner(cid, true);
              },
            },
            {
              label: "🌑 Gizli Oyna (Zayıf / Blöf)",
              sub: d.hidden,
              onClick: () => {
                this.closeModal();
                this.pickStatusOwner(cid, false);
              },
            },
          ],
          [{ label: "İptal", onClick: () => this.closeModal() }]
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
    const displayName = copyOf ? `Kopyala (${CARD_DEFS[copyOf].name})` : d.name;
    this.uiMode = { type: "action_target", cid, valid, picked: [], copyOf };
    this.setPrompt(
      effectiveCid === "takas"
        ? `${displayName} için masadan 2 oyuncu seç (en az birinde kart olmalı).`
        : `${displayName} için masadan hedef oyuncuya tıkla:`,
      true
    );
    this.renderGame();
  }

  private pickStatusOwner(cid: CardId, strong: boolean) {
    const d = CARD_DEFS[cid];
    const g = this.state!.game!;
    if (d.selfOnly) {
      if (d.needsTarget) {
        const opts = g.seats
          .filter((s) => s.seat !== g.mySeat)
          .map((s) => ({
            label: `🎯 ${s.name} (Can: ${s.hp}/${this.state!.cfg.maxHp})`,
            sub:
              cid === "fedai"
                ? "Bu oyuncu ölürse onun yerine sen ölürsün."
                : "Bu oyuncunun alacağı bir sonraki hasarı sen üstlenirsin.",
            onClick: () => {
              this.closeModal();
              void this.sendPlay(cid, { owner: g.mySeat, strong, target: s.seat });
            },
          }));
        this.openModal(
          `🎯 ${d.name} Hedefi Seç`,
          "Bu durum kartı hangi oyuncuya bağlansın?",
          opts,
          [{ label: "İptal", onClick: () => this.closeModal() }]
        );
      } else {
        void this.sendPlay(cid, { owner: g.mySeat, strong, target: null });
      }
      return;
    }

    const valid = g.seats.filter((s) => s.slot === null).map((s) => s.seat);
    this.uiMode = { type: "status_owner", cid, strong, valid };
    this.setPrompt(`${d.name} kartını koymak için masadan boş bir koltuğa tıkla:`, true);
    this.renderGame();
  }

  private onSeatClick(seatIdx: number) {
    if (!this.uiMode || !this.state?.game) return;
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
            this.setPrompt("İki boş slot takas edilemez! En az birinde kart olan oyuncu seç.", true);
            this.renderGame();
            return;
          }
          const playCid = this.uiMode.cid;
          this.uiMode = null;
          void this.sendPlay(playCid, [a, b]);
        } else {
          this.setPrompt(
            `Takas: ${this.state.game.seats[seatIdx].name} seçildi, 2. oyuncuyu seç.`,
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
    $("info-media").innerHTML = this.cardArtHtml(d, "info");
    $("info-title").textContent = d.name;
    const typeLabel = d.group === "status" ? "Durum Kartı" : "Hamle Kartı";
    $("info-badges").innerHTML = `<span class="soft-pill" style="background:${d.color};color:#1e2520">${typeLabel}</span><span class="soft-pill">Destede ×${d.count}</span>`;

    if (d.group === "status") {
      $("info-placement").textContent = d.selfOnly
        ? "📍 Sadece kendi önüne konur"
        : "📍 Kendi önüne veya rakibin boş slotuna konur";
      let html = "";
      if (!d.hiddenOnly) html += `<div class="info-box"><b>☀️ Açık (Güçlü):</b>${d.open}</div>`;
      html += `<div class="info-box"><b>🌑 Gizli (Zayıf / Blöf):</b>${d.hidden}</div>`;
      if (slotView) {
        const durum = slotView.visible
          ? slotView.strong
            ? "Açık (Güçlü)"
            : "Sonradan açıldı (Zayıf)"
          : "Gizli (Zayıf)";
        html += `<div class="info-box highlight"><b>📌 Şu Anki Durum:</b>${durum}${
          slotView.muted ? " • Susturuldu" : ""
        }${!slotView.armed && this.state?.cfg.arming ? " • Hazırlanıyor" : ""}</div>`;
      }
      $("info-content").innerHTML = html;
    } else {
      $("info-placement").textContent = d.isReaction
        ? "⚡ Sıran olmasa bile hasar anında oynanabilir."
        : "🎯 Turunda en fazla 1 Hamle Kartı oynayabilirsin.";
      $("info-content").innerHTML = `<div class="info-box"><b>📜 Etki:</b>${d.desc}</div>`;
    }
    $("info-backdrop").classList.add("open");
  }

  private setPrompt(text: string, hi = false) {
    $("prompt-text").textContent = text;
    $("prompt-banner").className = "prompt-banner" + (hi ? " highlight" : "");
  }

  private openModal(
    title: string,
    body: string,
    options: { label: string; sub?: string; onClick: () => void }[],
    actions: { label: string; cls?: string; onClick: () => void }[]
  ) {
    $("modal-title").textContent = title;
    $("modal-body").textContent = body;
    const og = $("modal-options");
    og.innerHTML = "";
    options.forEach((o) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "opt-btn";
      b.innerHTML = `<span>${o.label}</span>${o.sub ? `<small>${o.sub}</small>` : ""}`;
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
    };
  }

  private copyInviteLink() {
    if (!this.online.session) return;
    const url = `${location.origin}/?room=${this.online.session.code}`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => alert(`Davet linki kopyalandı!\n${url}`))
      .catch(() => prompt("Davet linkini kopyala:", url));
  }

  private setMenuOpen(open: boolean) {
    $("menu-dropdown").classList.toggle("open", open);
    $("btn-menu-toggle").classList.toggle("open", open);
    if (this.mode === "solo") {
      this.soloPaused = open;
      this.solo.setPaused(open);
      if (open) {
        this.setPrompt("⏸ Oyun duraklatıldı (Menü açık)", true);
      } else if (this.state?.game) {
        this.renderGame();
      }
    }
  }

  private closeMenu() {
    this.setMenuOpen(false);
  }

  private bindEvents() {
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

    // Home Screen mode selection
    $("btn-home-solo").onclick = () => {
      const n = parseInt(($("home-player-count") as HTMLSelectElement).value, 10) || 6;
      const rounds = this.parseTotalRounds(($("home-total-rounds") as HTMLSelectElement).value);
      const heroesEnabled = ($("home-heroes") as HTMLSelectElement).value === "1";
      ($("player-count") as HTMLSelectElement).value = String(n);
      this.syncRoundSelectors(rounds);
      this.syncHeroesSelectors(heroesEnabled);
      this.solo.playerCount = n;
      this.solo.cfg = { ...this.solo.cfg, totalRounds: rounds, heroesEnabled };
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
      $("settings-backdrop").classList.remove("open");
      if (this.mode === "solo") {
        this.winnerShownKey = null;
        this.solo.updateConfig(cfg);
      }
    };

    // Info modal
    $("btn-info-close").onclick = () => $("info-backdrop").classList.remove("open");
    $("info-backdrop").onclick = (e) => {
      if (e.target === $("info-backdrop")) $("info-backdrop").classList.remove("open");
    };
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") $("info-backdrop").classList.remove("open");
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
      this.syncRoundSelectors(cfg.totalRounds);
      this.syncHeroesSelectors(cfg.heroesEnabled);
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
      const label = isDark ? "☀️ Açık Tema" : "🌙 Koyu Tema";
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
