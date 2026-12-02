# -*- coding: utf-8 -*-
"""
Kart oyunu denge simülasyonu (v0.7 — 77 kart + 7 kahraman).

Botlar tek hamlelik ileri bakışla (dry-run) oynar: kendi kazanma ihtimalini
(= ilk ölme ihtimalini) en çok artıran hamleyi seçer. Botlar yalnızca açık, kendi
koydukları veya Bak/Aç ile öğrendikleri durum kartlarını bilir.

Kullanım:
    python tools/simulasyon.py --games 2000
    python tools/simulasyon.py --games 2000 --heroes both --report docs/denge-analizi.md
    python tools/simulasyon.py --games 2000 --heroes on
"""
import argparse
import json
import math
import os
import random
import statistics
import sys
from collections import Counter
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data", "kartlar.json")

STATUS_IDS = {
    "fedai", "kefil", "ikiz", "bumerang", "saatli_bomba",
    "paratoner", "tuzak", "kalkan_duvari", "sahte", "vadeli_cekim",
}
SELF_ONLY = {
    "fedai", "kefil", "ikiz", "bumerang",
    "saatli_bomba", "paratoner", "vadeli_cekim",
}
ATTACK_IDS = {"hasar", "cifte_hasar", "toplu_hasar"}

HERO_POOL = [
    "koruyucu", "illuzyonist", "dilekci", "istifci", "doktor", "copcu", "diplomat",
]
HERO_INITIAL_CHARGES = {
    "koruyucu": 1,      # El başı 1 şarj
    "illuzyonist": 2,   # El başı 2 şarj
    "dilekci": 1,       # El başı 1 şarj
    "istifci": 2,       # Pasif ek çekim (elde en fazla 2 kez)
    "doktor": 1,        # El başı 1 şarj
    "copcu": 1,         # El başı 1 şarj
    "diplomat": 1,      # El başı 1 şarj
}
HERO_TR = {
    "koruyucu": "Koruyucu",
    "illuzyonist": "İllüzyonist",
    "dilekci": "Dilekçi",
    "istifci": "İstifçi",
    "doktor": "Doktor",
    "copcu": "Çöpçü",
    "diplomat": "Diplomat",
}
ILLUSION_POOL = [
    "saatli_bomba", "paratoner", "vadeli_cekim", "bumerang",
    "kalkan_duvari", "tuzak", "sahte",
]

MAX_TURNS = 500
HAND_LIMIT = 5

# Düşük değerliden yüksek değerliye (ilk bulunan el limitinde atılır; Dilekçi/Çöpçü en sondakini seçer)
DISCARD_ORDER = [
    "sahte", "bak", "ac", "sorgu", "hirsiz", "kaydir", "kaotik_donusum",
    "sifa", "sustur", "vadeli_cekim", "kart_cek", "tuzak", "kalkan_duvari",
    "kefil", "ikiz", "bumerang", "kiskirt", "paratoner", "fedai",
    "toplu_hasar", "hasar", "cifte_hasar", "kopyala", "takas", "yok_et",
    "yerine_cek", "saatli_bomba",
]
CARD_RANK = {cid: idx for idx, cid in enumerate(DISCARD_ORDER)}
DILEKCI_SWAP_MAX_RANK = CARD_RANK["kalkan_duvari"]


def load_counts():
    with open(DATA, encoding="utf-8") as f:
        j = json.load(f)
    counts = {}
    for c in j["action_cards"] + j["status_cards"]:
        counts[c["id"]] = c["count"]
    return counts


def rule_sets(heroes_mode="both"):
    cur = load_counts()
    total = sum(cur.values())
    base = dict(
        arming=True, cap=3, kefil_once=True, tiebreak="cur", max_hp=4,
        dmg_hasar=2, dmg_cifte=3, dmg_toplu=1, heal_sifa=1, heal_tuzak=1,
        dmg_bomba_open=4, dmg_bomba_hidden=3, self_clear=True, counts=cur,
    )
    out = {}
    if heroes_mode in ("both", "off"):
        out[f"{total} kart (Kahramansız)"] = dict(base, heroes_enabled=False)
    if heroes_mode in ("both", "on"):
        out[f"{total} kart (Kahramanlı)"] = dict(base, heroes_enabled=True)
    return out


class Card:
    __slots__ = (
        "id", "strong", "visible", "placer", "known", "spent", "armed",
        "target", "counter", "charges", "muted_by", "illusion_owner", "illusion_pair",
    )

    def __init__(self, cid, strong, placer, target=None):
        self.id = cid
        self.strong = strong
        self.visible = strong
        self.placer = placer
        self.known = set()
        self.spent = False
        self.armed = False
        self.target = target
        self.counter = 0
        self.charges = (2 if strong else 1) if cid == "kalkan_duvari" else 0
        self.muted_by = None
        self.illusion_owner = None
        self.illusion_pair = None

    def clone(self):
        c = Card.__new__(Card)
        for a in Card.__slots__:
            setattr(c, a, getattr(self, a))
        c.known = set(self.known)
        return c

    def seen_by(self, p):
        return self.visible or self.placer == p or p in self.known


class Game:
    def __init__(self, n, rng, R):
        self.n, self.rng, self.R = n, rng, R
        deck = [k for k, v in R["counts"].items() for _ in range(v)]
        rng.shuffle(deck)
        self.deck, self.discard = deck, []
        self.last_action_discard = None
        self.max_hp = R.get("max_hp", 4)
        self.hp = [self.max_hp] * n
        self.hand = [[self.deck.pop() for _ in range(4)] for _ in range(n)]
        self._view_hand_counts = None
        self.slot = [None] * n
        self.cur = 0
        self.turns = 0
        self.winner = None
        self.lastc = {}
        self.react = True
        self.pending = []
        self.reshuffles = 0
        self.cause = None

        # Kahraman durumu
        self.heroes_enabled = bool(R.get("heroes_enabled", False))
        self.hero_id = [None] * n
        self.hero_charges = [0] * n
        self.hero_used_turn = [False] * n
        self.hero_barrier = [None] * n  # placer koltuğu veya None
        self.extra_actions = 0
        self.played_any_card = False

        if self.heroes_enabled:
            for p in range(n):
                choices = rng.sample(HERO_POOL, 2)
                chosen = choices[0]  # 2 rastgele kahramandan 1'ini seçer (eşit dağılım)
                self.hero_id[p] = chosen
                self.hero_charges[p] = HERO_INITIAL_CHARGES[chosen]

    # ---------- yardımcılar ----------
    def hand_limit(self, p):
        return 6 if self.hero_id[p] == "istifci" else HAND_LIMIT

    def hand_len(self, p):
        return self._view_hand_counts[p] if self._view_hand_counts is not None else len(self.hand[p])

    def view(self, me):
        v = Game.__new__(Game)
        v.n, v.rng, v.R, v.cur, v.turns = self.n, self.rng, self.R, self.cur, self.turns
        v.max_hp = self.max_hp
        v.hp = list(self.hp)
        v.hand = [[] for _ in range(self.n)]
        v._view_hand_counts = (
            list(self._view_hand_counts)
            if self._view_hand_counts is not None
            else [len(h) for h in self.hand]
        )
        v.deck, v.discard, v.pending = [], [], []
        v.last_action_discard = self.last_action_discard
        v.winner, v.lastc, v.react, v.reshuffles, v.cause = None, {}, False, 0, None
        v.slot = [
            c.clone() if (c is not None and not c.spent and c.seen_by(me)) else None
            for c in self.slot
        ]
        v.heroes_enabled = self.heroes_enabled
        v.hero_id = list(self.hero_id)
        v.hero_charges = list(self.hero_charges)
        v.hero_used_turn = list(self.hero_used_turn)
        # Koruyucu yalnızca kendi koyduğu gizli bariyerleri bilir
        v.hero_barrier = [me if b == me else None for b in self.hero_barrier]
        v.extra_actions = self.extra_actions
        v.played_any_card = self.played_any_card
        return v

    def _clone_for_eval(self):
        v = Game.__new__(Game)
        v.n, v.rng, v.R, v.cur, v.turns = self.n, self.rng, self.R, self.cur, self.turns
        v.max_hp = self.max_hp
        v.hp = list(self.hp)
        v.hand = [[] for _ in range(self.n)]
        v._view_hand_counts = (
            list(self._view_hand_counts)
            if self._view_hand_counts is not None
            else [len(h) for h in self.hand]
        )
        v.deck, v.discard, v.pending = [], [], []
        v.last_action_discard = self.last_action_discard
        v.winner, v.lastc, v.react, v.reshuffles, v.cause = None, {}, False, 0, None
        v.slot = [c.clone() if (c is not None and not c.spent) else None for c in self.slot]
        v.heroes_enabled = self.heroes_enabled
        v.hero_id = list(self.hero_id)
        v.hero_charges = list(self.hero_charges)
        v.hero_used_turn = list(self.hero_used_turn)
        v.hero_barrier = list(self.hero_barrier)
        v.extra_actions = self.extra_actions
        v.played_any_card = self.played_any_card
        return v

    def act(self, c):
        return (not c.spent) and c.muted_by is None and (c.armed or not self.R["arming"])

    def draw(self, p, k):
        for _ in range(k):
            if not self.deck:
                if not self.discard:
                    return
                self.rng.shuffle(self.discard)
                self.deck, self.discard = self.discard, []
                self.reshuffles += 1
                for q in range(self.n):
                    self.hp[q] -= 1
                    self.lastc[q] = "deste_bitti"
            self.hand[p].append(self.deck.pop())

    def cleanup(self, real):
        for p in range(self.n):
            c = self.slot[p]
            if c is not None and c.spent:
                self.slot[p] = None
                if real:
                    self.discard.append(c.id)

    def check_end(self):
        if self.winner is not None:
            return True
        if self.R.get("tiebreak") == "seat_order":
            order = range(self.n)
        else:
            order = ((self.cur + off) % self.n for off in range(self.n))
        for p in order:
            if self.hp[p] <= 0:
                self.winner = p
                self.cause = self.lastc.get(p, "?")
                return True
        return False

    # ---------- hasar çözümleme ----------
    def apply_hit(self, v, amt, att, single, cause, nocap=False):
        n, R = self.n, self.R
        if single:
            for off in range(n):
                p = (self.cur + off) % n
                c = self.slot[p]
                if c and c.id == "paratoner" and self.act(c):
                    c.spent = True
                    c.visible = True
                    if c.strong:
                        amt += 1
                    v, cause = p, "paratoner"
                    break
            c = self.slot[v]
            if c and c.id == "tuzak" and self.act(c) and att is not None and att != v:
                c.spent = True
                c.visible = True
                if c.strong:
                    self.hp[v] = min(self.max_hp, self.hp[v] + R.get("heal_tuzak", 1))
                v, cause = att, "tuzak"
        # Kalkan Duvarı
        c = self.slot[v]
        if c and c.id == "kalkan_duvari" and self.act(c) and c.charges > 0:
            c.charges -= 1
            c.visible = True
            if c.charges == 0:
                c.spent = True
            return
        # Koruyucu gizli bariyeri (durum slotunu işgal etmez, 1 hasar olayını engeller)
        if self.hero_barrier[v] is not None:
            self.hero_barrier[v] = None
            return
        for off in range(1, n):
            k = (v + off) % n
            c = self.slot[k]
            if c and c.id == "kefil" and self.act(c) and c.target == v:
                if R["kefil_once"]:
                    c.spent = True
                c.visible = True
                if c.strong:
                    amt += 1
                v, cause = k, "kefil"
                break
        if R["cap"] and not nocap:
            amt = min(amt, R["cap"])
        if self.hp[v] - amt <= 0:
            for off in range(1, n):
                f = (v + off) % n
                c = self.slot[f]
                if c and c.id == "fedai" and self.act(c) and c.target == v:
                    c.visible = True
                    c.spent = True
                    if c.strong:
                        amt = self.hp[f]
                    v, cause = f, "fedai"
                    break
        if self.hp[v] - amt <= 0 and self.react:
            for off in range(n):
                h = (self.cur + off) % n
                if h != v and "yerine_cek" in self.hand[h]:
                    self.hand[h].remove("yerine_cek")
                    self.discard.append("yerine_cek")
                    self.draw(v, 2)
                    return
        self.hp[v] -= amt
        self.lastc[v] = cause
        # İkiz: seçilen hedef gerçekten hasar aldığında tetiklenir (tek seferlik)
        if amt > 0:
            for off in range(1, n):
                k = (v + off) % n
                c = self.slot[k]
                if c and c.id == "ikiz" and self.act(c) and c.target == v:
                    c.visible = True
                    c.spent = True
                    ikiz_amt = amt if c.strong else 1
                    self.apply_hit(k, ikiz_amt, None, False, "ikiz")

    # ---------- hamle efektleri ----------
    def _apply_action_effect(self, me, cid, a, real):
        n = self.n
        if cid == "hasar":
            self.apply_hit(a, self.R.get("dmg_hasar", 2), me, True, "hasar")
        elif cid == "cifte_hasar":
            self.apply_hit(a, self.R.get("dmg_cifte", 3), me, True, "cifte_hasar")
        elif cid == "toplu_hasar":
            for off in range(n):
                self.apply_hit((me + off) % n, self.R.get("dmg_toplu", 1), me, False, "toplu_hasar")
        elif cid == "sifa":
            self.hp[a] = min(self.max_hp, self.hp[a] + self.R.get("heal_sifa", 1))
        elif cid == "kart_cek":
            if real:
                self.draw(me, 2)
        elif cid == "yok_et":
            if self.slot[a] is not None:
                self.slot[a].spent = True
        elif cid == "takas":
            i, j = a
            self.slot[i], self.slot[j] = self.slot[j], self.slot[i]
        elif cid == "kaydir":
            old = self.slot
            self.slot = [old[(i - 1) % n] for i in range(n)]
        elif cid == "sustur":
            if self.slot[a] is not None:
                self.slot[a].muted_by = me
        elif cid == "bak":
            if self.slot[a] is not None:
                self.slot[a].known.add(me)
        elif cid == "ac":
            if self.slot[a] is not None:
                self.slot[a].visible = True
        elif cid == "hirsiz":
            if real and self.hand[a]:
                card = self.rng.choice(self.hand[a])
                self.hand[a].remove(card)
                self.hand[me].append(card)
        elif cid == "kaotik_donusum":
            if self.slot[a] is not None:
                if real:
                    self.discard.append(self.slot[a].id)
                self.slot[a] = None
            if real:
                pulled = None
                for idx in range(len(self.deck) - 1, -1, -1):
                    if self.deck[idx] in STATUS_IDS:
                        pulled = self.deck.pop(idx)
                        break
                if pulled is not None:
                    tgt = None
                    if pulled in ("fedai", "kefil", "ikiz"):
                        others = [q for q in range(n) if q != a]
                        tgt = self.rng.choice(others) if others else None
                    nc = Card(pulled, False, -1, tgt)
                    nc.armed = not self.R["arming"]
                    self.slot[a] = nc
                    if self.R["arming"]:
                        self.pending.append(nc)
        elif cid == "sorgu":
            tgt, guess = a
            c = self.slot[tgt]
            if c is not None and not c.visible:
                if c.id == guess:
                    c.visible = True
                    c.spent = True
                    self.hp[tgt] = min(self.max_hp, self.hp[tgt] + 1)
                else:
                    self.hp[me] = min(self.max_hp, self.hp[me] + 1)
        elif cid == "kiskirt":
            hlen = self.hand_len(a)
            if hlen < 2:
                choose_hit = True
            else:
                card_cost = 0.04 if hlen <= 3 else 0.025
                if real:
                    v_base = self.view(a)
                    v_hit = self.view(a)
                    v_hit.apply_hit(me, 1, a, True, "kiskirt")
                    choose_hit = evaluate(v_hit, a) >= evaluate(v_base, a) - card_cost
                else:
                    v_hit = self._clone_for_eval()
                    v_hit.apply_hit(me, 1, a, True, "kiskirt")
                    choose_hit = evaluate(v_hit, a) >= evaluate(self, a) - card_cost
            if choose_hit:
                self.apply_hit(me, 1, a, True, "kiskirt")
            elif real:
                for _ in range(2):
                    discarded = False
                    for d in DISCARD_ORDER:
                        if d in self.hand[a]:
                            self.hand[a].remove(d)
                            self.discard.append(d)
                            discarded = True
                            break
                    if not discarded and self.hand[a]:
                        self.discard.append(self.hand[a].pop())

        # Bumerang: saldırı kartında kendine 2 (açık) / 1 (gizli) hasar; açıkken Şifa'da kendine +1 can
        bc = self.slot[me]
        if bc and bc.id == "bumerang" and self.act(bc):
            if cid in ATTACK_IDS:
                bc.visible = True
                bc.spent = True
                self.apply_hit(me, 2 if bc.strong else 1, None, False, "bumerang")
            elif cid == "sifa" and bc.strong:
                bc.visible = True
                bc.spent = True
                self.hp[me] = min(self.max_hp, self.hp[me] + 1)

    # ---------- hamle uygulama ----------
    def play(self, me, cid, a, real):
        if cid == "_clear_slot":
            if self.slot[me] is not None:
                if real:
                    self.discard.append(self.slot[me].id)
                    self.played_any_card = True
                self.slot[me] = None
            return
        if cid in STATUS_IDS:
            owner, strong, target = a
            c = Card(cid, strong, me, target)
            c.armed = not self.R["arming"]
            self.slot[owner] = c
            if real and self.R["arming"]:
                self.pending.append(c)
            if real:
                self.hand[me].remove(cid)
                self.played_any_card = True
            return
        if real:
            self.hand[me].remove(cid)
            self.discard.append(cid)
            self.played_any_card = True
        if cid == "kopyala":
            copied = self.last_action_discard
            if copied is not None:
                self._apply_action_effect(me, copied, a, real)
        else:
            if real and cid != "yerine_cek":
                self.last_action_discard = cid
            self._apply_action_effect(me, cid, a, real)
        self.cleanup(real)


# ---------- değerlendirme ----------
def evaluate(s, me):
    if s.check_end():
        return 10.0 if s.winner == me else -10.0
    W = []
    for p in range(s.n):
        c = float(s.max_hp - s.hp[p])
        k = s.slot[p]
        if k is not None and not k.spent:
            m = 0.3 if k.muted_by is not None else 1.0
            i = k.id
            if i == "saatli_bomba":
                dmg = s.R.get("dmg_bomba_open", 4) if k.strong else s.R.get("dmg_bomba_hidden", 3)
                eff = min(dmg, s.hp[p])
                lethal = 1.5 if eff >= s.hp[p] else 0.0
                c += (eff + lethal) * (0.6 + 0.2 * k.counter) * m
            elif i == "kalkan_duvari":
                c -= 0.5 * k.charges * m
            elif i == "tuzak":
                c -= 0.4 * m
            elif i == "paratoner":
                c += (0.5 if k.strong else 0.4) * m
            elif i == "fedai":
                c += ((0.5 if k.strong else 0.25) + 0.1 * (s.max_hp - s.hp[k.target])) * m
            elif i == "kefil":
                c += 0.4 * m
            elif i == "ikiz":
                tgt_hp = s.hp[k.target] if k.target is not None else s.max_hp
                c += ((0.50 if k.strong else 0.28) + (0.08 if tgt_hp >= 2 else -0.05)) * m
            elif i == "bumerang":
                c += (0.55 if k.strong else 0.32) * m
            elif i == "vadeli_cekim":
                c += (0.28 if k.strong else 0.18) * m
            c -= 0.03
        if s.hero_barrier[p] is not None:
            c -= 0.55
        W.append(math.exp(1.5 * c))
    return W[me] / sum(W)


def eval_expected_card(s, me, slot_p, pair):
    total = 0.0
    for cid in pair:
        v = s.view(me)
        c = Card(cid, False, -1, None)
        c.armed = not s.R["arming"]
        v.slot[slot_p] = c
        total += evaluate(v, me)
    return total / len(pair)


def _action_candidates_for_card(s, me, play_cid, eff_cid, hidden_unknown, seen):
    n = s.n
    out = []
    if eff_cid in ("hasar", "cifte_hasar"):
        out += [(play_cid, p, 0.0) for p in range(n) if p != me]
    elif eff_cid == "toplu_hasar":
        out.append((play_cid, None, 0.0))
    elif eff_cid == "sifa":
        out += [(play_cid, p, 0.0) for p in range(n) if s.hp[p] < s.max_hp]
    elif eff_cid == "kart_cek":
        if len(s.hand[me]) <= s.hand_limit(me) - 1:
            out.append((play_cid, None, 0.003))
    elif eff_cid in ("ac", "bak"):
        if hidden_unknown:
            out.append((play_cid, s.rng.choice(hidden_unknown), 0.002 if eff_cid == "bak" else 0.0015))
    elif eff_cid in ("yok_et", "sustur"):
        for p in range(n):
            c = s.slot[p]
            if seen(c) and not (eff_cid == "sustur" and c.muted_by is not None):
                out.append((play_cid, p, 0.0))
    elif eff_cid == "kaotik_donusum":
        for p in range(n):
            c = s.slot[p]
            if c is not None:
                if seen(c):
                    out.append((play_cid, p, 0.0))
                elif p != me:
                    out.append((play_cid, p, 0.0005))
    elif eff_cid == "takas":
        for i in range(n):
            for j in range(i + 1, n):
                if s.slot[i] is not None or s.slot[j] is not None:
                    out.append((play_cid, (i, j), 0.0))
    elif eff_cid == "kaydir":
        if any(s.slot):
            out.append((play_cid, None, 0.0))
    elif eff_cid == "hirsiz":
        out += [(play_cid, p, 0.002) for p in range(n) if p != me and s.hand[p]]
    elif eff_cid == "sorgu":
        base = evaluate(s.view(me), me)
        for p in range(n):
            c = s.slot[p]
            if c is None or c.visible:
                continue
            if seen(c):
                out.append((play_cid, (p, c.id), 0.0))
            elif p != me:
                if c.illusion_owner == me and c.illusion_pair:
                    guess = s.rng.choice(c.illusion_pair)
                    p_hit = 0.5
                else:
                    pool = (
                        ["sahte", "tuzak", "kalkan_duvari"]
                        if (c.placer != -1 and c.placer != p)
                        else list(STATUS_IDS)
                    )
                    weights = [s.R["counts"].get(x, 1) for x in pool]
                    guess = s.rng.choices(pool, weights=weights, k=1)[0]
                    p_hit = s.R["counts"].get(guess, 1) / max(1, sum(weights))
                v_hit = s.view(me)
                v_hit.hp[p] = min(v_hit.max_hp, v_hit.hp[p] + 1)
                sc_hit = evaluate(v_hit, me) + 0.02
                v_miss = s.view(me)
                v_miss.hp[me] = min(v_miss.max_hp, v_miss.hp[me] + 1)
                sc_miss = evaluate(v_miss, me)
                exp_delta = p_hit * (sc_hit - base) + (1.0 - p_hit) * (sc_miss - base)
                if exp_delta > 0.0:
                    out.append((play_cid, (p, guess), exp_delta))
    elif eff_cid == "kiskirt":
        for p in range(n):
            if p != me:
                out.append((play_cid, p, 0.012 if len(s.hand[p]) >= 2 else 0.0))
    return out


def candidates(s, me, phase):
    n = s.n
    out = []
    hand = set(s.hand[me])
    if phase == "status":
        if s.R.get("self_clear") and s.slot[me] is not None:
            c_me = s.slot[me]
            if c_me.illusion_owner == me and not c_me.seen_by(me) and c_me.illusion_pair:
                bonus = evaluate(s.view(me), me) - eval_expected_card(s, me, me, c_me.illusion_pair)
            else:
                bonus = 0.01 if not c_me.seen_by(me) else 0.0
            out.append(("_clear_slot", None, bonus))
        for cid in hand & STATUS_IDS:
            owners = [me] if cid in SELF_ONLY else [p for p in range(n) if s.slot[p] is None]
            if cid in SELF_ONLY and s.slot[me] is not None:
                continue
            stl = [False] if cid == "sahte" else [True, False]
            tg = [p for p in range(n) if p != me] if cid in ("fedai", "kefil", "ikiz") else [None]
            for o in owners:
                for st in stl:
                    for t in tg:
                        out.append((cid, (o, st, t), 0.0))
        return out
    seen = lambda c: c is not None and c.seen_by(me)
    hidden_unknown = [p for p in range(n) if s.slot[p] is not None and not seen(s.slot[p])]
    for cid in hand - STATUS_IDS:
        if cid == "yerine_cek":
            continue
        if cid == "kopyala":
            if s.last_action_discard is not None:
                out += _action_candidates_for_card(
                    s, me, "kopyala", s.last_action_discard, hidden_unknown, seen
                )
        else:
            out += _action_candidates_for_card(s, me, cid, cid, hidden_unknown, seen)
    return out


def bot_pick(s, me, phase, base_override=None):
    cands = candidates(s, me, phase)
    if not cands:
        return None, None
    base = evaluate(s.view(me), me) if base_override is None else base_override
    best, best_score = None, base + 1e-9
    for cid, a, bonus in cands:
        v = s.view(me)
        v.play(me, cid, a, False)
        sc = evaluate(v, me) + bonus
        if sc > best_score:
            best, best_score = (cid, a), sc
    return best, best_score


def bot(s, me, phase):
    best, _ = bot_pick(s, me, phase)
    if best:
        s.play(me, best[0], best[1], True)
        return True
    return False


# ---------- kahraman bot yetenekleri ----------
def _bot_try_diplomat(s, me, min_gain):
    if s.hero_charges[me] <= 0:
        return False
    base = evaluate(s.view(me), me)
    best_pair, best_sc = None, base + min_gain
    for i in range(s.n):
        for j in range(i + 1, s.n):
            if s.slot[i] is None and s.slot[j] is None:
                continue
            v = s.view(me)
            v.slot[i], v.slot[j] = v.slot[j], v.slot[i]
            sc = evaluate(v, me)
            if sc > best_sc:
                best_pair, best_sc = (i, j), sc
    if best_pair is not None:
        i, j = best_pair
        s.slot[i], s.slot[j] = s.slot[j], s.slot[i]
        s.hero_charges[me] -= 1
        s.hero_used_turn[me] = True
        return True
    return False


def bot_hero_pre_play(s, me):
    """Tur içi kart oynamadan önce kullanılabilecek kahraman yetenekleri."""
    if not s.heroes_enabled or s.hero_used_turn[me]:
        return
    hid = s.hero_id[me]

    if hid == "dilekci":
        if s.hero_charges[me] <= 0 or not s.hand[me] or len(s.deck) < 2:
            return
        # Eldeki en düşük değerli kartı bul
        worst = min(s.hand[me], key=lambda c: CARD_RANK.get(c, 0))
        if CARD_RANK.get(worst, 0) > DILEKCI_SWAP_MAX_RANK:
            return
        s.hand[me].remove(worst)
        s.deck.append(worst)
        s.rng.shuffle(s.deck)
        opts = [s.deck.pop() for _ in range(min(3, len(s.deck)))]
        if opts:
            chosen = max(opts, key=lambda c: CARD_RANK.get(c, 0))
            opts.remove(chosen)
            s.hand[me].append(chosen)
            s.deck.extend(opts)
            s.rng.shuffle(s.deck)
        s.hero_charges[me] -= 1
        s.hero_used_turn[me] = True

    elif hid == "copcu":
        # El başı 1 kez: çöp yığınındaki son 3 karttan 1'ini elinden kart atmadan direkt eline alır
        if s.hero_charges[me] <= 0 or not s.discard:
            return
        top3 = s.discard[-3:]
        best_rel = max(range(len(top3)), key=lambda idx: CARD_RANK.get(top3[idx], 0))
        chosen = top3[best_rel]
        min_rank = CARD_RANK["kart_cek"] if len(s.hand[me]) <= 2 else CARD_RANK["kefil"]
        if CARD_RANK.get(chosen, 0) < min_rank:
            return
        abs_idx = len(s.discard) - len(top3) + best_rel
        s.discard.pop(abs_idx)
        s.hand[me].append(chosen)
        s.hero_charges[me] -= 1
        s.hero_used_turn[me] = True

    elif hid == "diplomat":
        # Yüksek getirili bir slot takası varsa hamle öncesi kullan
        _bot_try_diplomat(s, me, 0.05)

    elif hid == "illuzyonist":
        if s.hero_charges[me] <= 0:
            return
        empty_slots = [p for p in range(s.n) if s.slot[p] is None]
        if not empty_slots:
            return
        pair = s.rng.sample(ILLUSION_POOL, 2)
        base = evaluate(s.view(me), me)
        best_sc = float("-inf")
        best_slots = []
        for p in empty_slots:
            sc = eval_expected_card(s, me, p, pair)
            if sc > best_sc + 1e-6:
                best_sc = sc
                best_slots = [p]
            elif sc >= best_sc - 1e-6:
                best_slots.append(p)
        if best_slots and best_sc > base + 1e-9:
            best_p = s.rng.choice(best_slots)
            real_cid = s.rng.choice(pair)
            c = Card(real_cid, False, -1, None)
            c.armed = not s.R["arming"]
            c.illusion_owner = me
            c.illusion_pair = tuple(pair)
            s.slot[best_p] = c
            if s.R["arming"]:
                s.pending.append(c)
            s.hero_charges[me] -= 1
            s.hero_used_turn[me] = True
            s.played_any_card = True


def bot_hero_post_play(s, me):
    """Kart oynandıktan sonra kullanılabilecek kahraman yetenekleri (Koruyucu, Doktor, Diplomat)."""
    if not s.heroes_enabled or s.hero_used_turn[me]:
        return
    hid = s.hero_id[me]

    if hid == "koruyucu":
        # El başı 1 kez: canı kritik seviyeye inen rakiplerden en tehlikelisini gizli bariyerle koru
        if s.hero_charges[me] <= 0:
            return
        base = evaluate(s.view(me), me)
        best_t, best_sc = None, base + 1e-9
        for p in range(s.n):
            if p == me or s.hero_barrier[p] == me or s.hp[p] > max(2, s.max_hp - 1):
                continue
            v = s.view(me)
            v.hero_barrier[p] = me
            sc = evaluate(v, me)
            if sc > best_sc:
                best_t, best_sc = p, sc
        if best_t is not None:
            s.hero_barrier[best_t] = me
            s.hero_charges[me] -= 1
            s.hero_used_turn[me] = True

    elif hid == "doktor":
        # Oyun başı 1 kez: canı eksikse kendine +1 can verip +1 ek hamle kartı oynar
        if s.hero_charges[me] <= 0 or s.hp[me] >= s.max_hp:
            return
        cands = candidates(s, me, "action")
        if not cands:
            return
        base = evaluate(s.view(me), me)
        best, best_sc = None, base + 1e-9
        for cid, a, bonus in cands:
            v = s.view(me)
            v.hp[me] = min(v.max_hp, v.hp[me] + 1)
            v.play(me, cid, a, False)
            sc = evaluate(v, me) + bonus
            if sc > best_sc:
                best, best_sc = (cid, a), sc
        if best is not None:
            s.hp[me] = min(s.max_hp, s.hp[me] + 1)
            s.hero_charges[me] -= 1
            s.hero_used_turn[me] = True
            s.extra_actions += 1
            s.play(me, best[0], best[1], True)

    elif hid == "diplomat":
        # Hamle sonrası taktik slot takası
        _bot_try_diplomat(s, me, 0.02)


def run_game(args):
    n, seed, rname, R = args
    rng = random.Random(seed)
    g = Game(n, rng, R)
    while g.winner is None and g.turns < MAX_TURNS:
        me = g.cur
        g.turns += 1
        g.hero_used_turn[me] = False
        g.extra_actions = 0
        g.played_any_card = False

        # Susturma kalkar
        for c in g.slot:
            if c and c.muted_by == me:
                c.muted_by = None

        # Tur başı durum kartları (Saatli Bomba & Vadeli Çekim)
        c = g.slot[me]
        if c and c.id == "saatli_bomba" and g.act(c):
            c.counter += 1
            if c.counter >= 2:
                c.visible = True
                c.spent = True
                bdmg = R.get("dmg_bomba_open", 4) if c.strong else R.get("dmg_bomba_hidden", 3)
                g.apply_hit(me, bdmg, None, False, "bomba", nocap=c.strong)
                g.cleanup(True)
        elif c and c.id == "vadeli_cekim" and g.act(c):
            c.counter += 1
            if c.counter >= 1:
                c.visible = True
                c.spent = True
                draw_cnt = 3 if c.strong else 2
                g.cleanup(True)
                g.draw(me, draw_cnt)
        if g.check_end():
            break

        # Tur başı 1 kart çek
        g.draw(me, 1)
        if g.check_end():
            break

        # Kahraman yeteneği (kart oynamadan önce: Dilekçi, Çöpçü, Diplomat, İllüzyonist)
        bot_hero_pre_play(g, me)
        if g.check_end():
            break

        # 1 Durum kartı (veya kendi slotunu kaldırma)
        used_status = bot(g, me, "status")
        if g.check_end():
            break

        # 1 Hamle kartı
        used_action = bot(g, me, "action")
        if g.check_end():
            break

        # Kahraman yeteneği (hamle sonrası: Koruyucu, Doktor +1 ek hamle, Diplomat)
        bot_hero_post_play(g, me)
        if g.check_end():
            break

        # İstifçi pasifi: durum veya hamle hakkından en az biri kullanılmazsa tur sonunda +1 kart çeker (elde en fazla 2 kez)
        if (
            g.heroes_enabled
            and g.hero_id[me] == "istifci"
            and g.hero_charges[me] > 0
            and (not used_status or not used_action)
        ):
            g.hero_charges[me] -= 1
            g.draw(me, 1)
            if g.check_end():
                break

        # Silahlanma (arming)
        for c in g.pending:
            c.armed = True
        g.pending = []

        # El limiti (İstifçi için 6, diğerleri için 5)
        hlim = g.hand_limit(me)
        while len(g.hand[me]) > hlim:
            discarded = False
            for d in DISCARD_ORDER:
                if d in g.hand[me]:
                    g.hand[me].remove(d)
                    g.discard.append(d)
                    discarded = True
                    break
            if not discarded:
                g.discard.append(g.hand[me].pop())

        g.cur = (me + 1) % n

    heroes_tuple = tuple(g.hero_id) if g.heroes_enabled else None
    if g.winner is None:
        return (n, rname, None, g.turns, "zaman_asimi", g.reshuffles, heroes_tuple)
    return (n, rname, g.winner, g.turns, g.cause, g.reshuffles, heroes_tuple)


CAUSE_TR = {
    "hasar": "Hasar (doğrudan)", "cifte_hasar": "Çifte Hasar", "toplu_hasar": "Toplu Hasar",
    "kiskirt": "Kışkırt", "bomba": "Saatli Bomba", "fedai": "Fedai", "kefil": "Kefil",
    "ikiz": "İkiz", "bumerang": "Bumerang", "paratoner": "Paratoner",
    "tuzak": "Tuzak (yansıma)", "deste_bitti": "Deste bitti", "zaman_asimi": "Zaman aşımı", "?": "?",
}


def summarize(rows, n, rname):
    r = [x for x in rows if x[0] == n and x[1] == rname]
    done = [x for x in r if x[2] is not None]
    N = len(r)
    wins = Counter(x[2] for x in done)
    shares = [wins.get(i, 0) / max(1, len(done)) for i in range(n)]
    tvd = 0.5 * sum(abs(s - 1 / n) for s in shares)
    rounds = [math.ceil(x[3] / n) for x in done]
    turns_list = [x[3] for x in done]
    causes = Counter(x[4] for x in r)
    reshuffle_games = sum(1 for x in r if x[5] > 0)
    mean_reshuffles = statistics.mean(x[5] for x in r) if r else 0.0

    # Kahraman bazlı kazanma istatistikleri
    hero_stats = None
    if any(x[6] is not None for x in done):
        h_played = Counter()
        h_wins = Counter()
        for x in done:
            hids = x[6]
            if not hids:
                continue
            for hid in hids:
                h_played[hid] += 1
            h_wins[hids[x[2]]] += 1
        hero_stats = {}
        expected = 1.0 / n
        for hid in HERO_POOL:
            pl = h_played.get(hid, 0)
            wn = h_wins.get(hid, 0)
            wr = wn / max(1, pl)
            ci = 1.96 * math.sqrt(wr * (1.0 - wr) / max(1, pl)) * 100
            hero_stats[hid] = dict(
                played=pl,
                wins=wn,
                wr=wr * 100,
                delta=(wr - expected) * 100,
                lift=wr / expected,
                ci=ci,
            )

    # Çoklu el (lobi) simülasyonu: her 10 oyunluk lobide önceki elin kazananı K1 başlar
    lobby_len = 10
    p_wins = Counter()
    streaks = 0
    pairs = 0
    for start in range(0, len(done) - lobby_len + 1, lobby_len):
        starter = 0
        prev_w = None
        for x in done[start:start + lobby_len]:
            w_player = (starter + x[2]) % n
            p_wins[w_player] += 1
            if prev_w is not None:
                pairs += 1
                if w_player == prev_w:
                    streaks += 1
            prev_w = w_player
            starter = w_player
    total_lobby_games = sum(p_wins.values())
    lobby_shares = [p_wins.get(i, 0) / max(1, total_lobby_games) for i in range(n)]
    lobby_tvd = 0.5 * sum(abs(s - 1 / n) for s in lobby_shares)

    return dict(
        n=n, rule=rname, games=N, timeouts=N - len(done), shares=shares,
        fairness=100 * (1 - tvd), max_dev=max(abs(s - 1 / n) for s in shares) * 100,
        ci=1.96 * math.sqrt((1 / n) * (1 - 1 / n) / max(1, len(done))) * 100,
        mean_turns=statistics.mean(turns_list) if turns_list else 0.0,
        mean_rounds=statistics.mean(rounds) if rounds else 0.0,
        med_rounds=statistics.median(rounds) if rounds else 0.0,
        p10=sorted(rounds)[int(0.1 * len(rounds))] if rounds else 0,
        p90=sorted(rounds)[int(0.9 * len(rounds))] if rounds else 0,
        quick=100 * sum(1 for x in rounds if x <= 1) / max(1, len(rounds)),
        reshuffle_pct=100 * reshuffle_games / max(1, N),
        mean_reshuffles=mean_reshuffles,
        causes={k: 100 * v / N for k, v in causes.items()},
        lobby_shares=lobby_shares,
        lobby_fairness=100 * (1 - lobby_tvd),
        streak_pct=100 * streaks / max(1, pairs),
        hero_stats=hero_stats,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=2000)
    ap.add_argument("--players", type=int, nargs="*", default=[3, 4, 5, 6])
    ap.add_argument("--heroes", nargs="?", const="on", default="both", choices=["both", "on", "off"])
    ap.add_argument("--report", default=None)
    ap.add_argument("--seed", type=int, default=12345)
    a = ap.parse_args()
    rules = rule_sets(a.heroes)
    jobs = []
    for n in a.players:
        for rname, R in rules.items():
            for g in range(a.games):
                jobs.append((n, a.seed + g * 7919 + n, rname, R))
    try:
        with Pool() as pool:
            rows = pool.map(run_game, jobs, chunksize=50)
    except Exception as e:  # sandbox vb.
        print("Pool başarısız, sıralı çalışıyor:", e, file=sys.stderr)
        rows = [run_game(j) for j in jobs]

    sums = [summarize(rows, n, rn) for n in a.players for rn in rules]
    lines = []
    lines.append("# Denge Simülasyon Raporu (v0.7 — 77 Kart & 7 Kahraman)\n")
    lines.append(
        f"Her oyuncu sayısı ve kural seti için **{a.games}** oyun, botlar tek hamlelik ileri bakışla oynar "
        "(bkz. `tools/simulasyon.py`). Bu rapor betik tarafından üretilmiştir.\n"
    )
    lines.append("## Özet\n")
    lines.append(
        "| Oyuncu | Kural | Adillik* | Maks. koltuk sapması | Ort. hamle | Ort. tur | Medyan | P10–P90 | 1. turda biten % | Karıştırma % (ort.) | Zaman aşımı |"
    )
    lines.append("|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for s in sums:
        lines.append(
            f"| {s['n']} | {s['rule']} | %{s['fairness']:.1f} | ±{s['max_dev']:.1f} puan (±{s['ci']:.1f}) | "
            f"{s['mean_turns']:.1f} | {s['mean_rounds']:.1f} | {s['med_rounds']:.0f} | {s['p10']}–{s['p90']} | "
            f"%{s['quick']:.1f} | %{s['reshuffle_pct']:.1f} ({s['mean_reshuffles']:.2f}) | {s['timeouts']} |"
        )
    lines.append("\n\\* Adillik = 100 × (1 − toplam sapma/2). %100 = her koltuk tam eşit kazanır. Koltuk 1 oyuna ilk başlayandır.\n")

    # Kahraman kazanma oranları
    hero_sums = [s for s in sums if s["hero_stats"] is not None]
    if hero_sums:
        lines.append("## Kahraman Bazlı Kazanma Oranları\n")
        lines.append(
            "| Oyuncu | Adil oran | " + " | ".join(HERO_TR[h] for h in HERO_POOL) + " |"
        )
        lines.append("|---:|---:|" + "---:|" * len(HERO_POOL))
        for s in hero_sums:
            expected = 100.0 / s["n"]
            cells = []
            for h in HERO_POOL:
                hs = s["hero_stats"][h]
                sign = "+" if hs["delta"] >= 0 else ""
                cells.append(f"%{hs['wr']:.1f} ({sign}{hs['delta']:.1f}p, {hs['lift']:.2f}x)")
            lines.append(f"| {s['n']} | %{expected:.1f} | " + " | ".join(cells) + " |")

        lines.append("\n### Kahraman Genel Özeti (3–6 Oyuncu Ortalaması)\n")
        lines.append("| Kahraman | Toplam seçim | Toplam galibiyet | Ort. Göreli Güç (1.00x = adil) | Ort. Sapma (puan) |")
        lines.append("|---|---:|---:|---:|---:|")
        for h in HERO_POOL:
            tot_pl = sum(s["hero_stats"][h]["played"] for s in hero_sums)
            tot_wn = sum(s["hero_stats"][h]["wins"] for s in hero_sums)
            avg_lift = statistics.mean(s["hero_stats"][h]["lift"] for s in hero_sums)
            avg_delta = statistics.mean(s["hero_stats"][h]["delta"] for s in hero_sums)
            sign = "+" if avg_delta >= 0 else ""
            lines.append(
                f"| {HERO_TR[h]} | {tot_pl} | {tot_wn} | **{avg_lift:.2f}x** | {sign}{avg_delta:.2f} puan |"
            )
        lines.append("")

    lines.append("## Koltuk bazında kazanma oranı\n")
    lines.append("| Oyuncu | Kural | " + " | ".join(f"K{i+1}" for i in range(6)) + " |")
    lines.append("|---:|---|" + "---:|" * 6)
    for s in sums:
        cells = [f"%{x*100:.1f}" for x in s["shares"]] + ["–"] * (6 - s["n"])
        lines.append(f"| {s['n']} | {s['rule']} | " + " | ".join(cells) + " |")

    lines.append("\n## Çoklu el lobisi (10'ar oyunluk seriler, önceki kazanan K1 başlar)\n")
    lines.append("| Oyuncu | Kural | Lobi adilliği | Üst üste kazanma (adil) | " + " | ".join(f"O{i+1}" for i in range(6)) + " |")
    lines.append("|---:|---|---:|---:|" + "---:|" * 6)
    for s in sums:
        cells = [f"%{x*100:.1f}" for x in s["lobby_shares"]] + ["–"] * (6 - s["n"])
        lines.append(
            f"| {s['n']} | {s['rule']} | %{s['lobby_fairness']:.1f} | %{s['streak_pct']:.1f} (%{100/s['n']:.1f}) | "
            + " | ".join(cells) + " |"
        )

    lines.append("\n## Oyunu bitiren neden (%)\n")
    keys = [
        "bomba", "toplu_hasar", "fedai", "kefil", "ikiz", "bumerang",
        "paratoner", "tuzak", "hasar", "cifte_hasar", "kiskirt",
        "deste_bitti", "zaman_asimi",
    ]
    lines.append("| Oyuncu | Kural | " + " | ".join(CAUSE_TR[k] for k in keys) + " |")
    lines.append("|---:|---|" + "---:|" * len(keys))
    for s in sums:
        lines.append(f"| {s['n']} | {s['rule']} | " + " | ".join(f"{s['causes'].get(k, 0):.1f}" for k in keys) + " |")

    text = "\n".join(lines)
    print(text)
    if a.report:
        with open(os.path.join(HERE, "..", a.report), "w", encoding="utf-8") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    main()
