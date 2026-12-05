'use strict';

/**
 * Mutlu Akvaryum CANLI — oyun kuralları.
 *
 * Sunucu tek doğru kaynaktır: kimin balığı var, kaç kg, hangi tür, kalkanı var mı, kral kim...
 * Gelen her olay (beğeni / hediye / yorum / takip / paylaşım / katılma) burada işlenir ve
 * oyun ekranlarına gönderilecek mesajlar ("spawn", "update", "fx", "toast"...) döndürülür.
 * Zamana bağlı şeyler (köpek balığı avı, Dev Ahtapot) sunucunun her 250 ms'de çağırdığı tick() ile ilerler.
 *
 * Puan: 1 jeton = 10 puan (config: kurallar.jetonBasinaPuan). Ekranda puan / 10 = kg gösterilir.
 * "Oturum" = programın açık olduğu süre (bir yayın). Kral ve VIP renkleri oturumluktur.
 */

const MAX_NAME_CHARS = 24;
const MAX_SAY_CHARS = 70;
const DENY_TOAST_COOLDOWN_MS = 30_000;
const GIFT_AGG_MS = 3000;
const WELCOME_EVERY_MS = 7000; // hoş geldin kartları en fazla bu sıklıkla; arada gelenler tek kartta toplanır
const HUNT_FIRST_BITE_MS = 2500;
const HUNT_BITE_EVERY_MS = 2200;
const SESSION_RESUME_MS = 20 * 60_000; // program kapanıp 20 dk içinde açılırsa aynı yayın sayılır
const VIP_NAMES = ['', 'Bronz', 'Gümüş', 'Altın', 'Elmas'];

// config.json'da eksik olan bölümler bu değerlerle tamamlanır
const DEFAULTS = {
  // sessizBalikDakika: bu kadar dakika hiç etkileşmeyen izleyicinin balığı ekrandan yüzüp çıkar
  // (kilosu durur, beğeni / yorum / hediyeyle geri gelir; kral ve kalkanlılar çıkmaz). 0 = kapalı.
  // hosGeldin: yayına giren herkes (yayında bir kez) ekranda adıyla karşılanır ve balığı nasıl alacağı söylenir
  kurallar: { sessizBalikDakika: 10, hosGeldin: true },
  buyukHediyeJeton: 99,
  vipSeviyeleri: [10, 100, 500, 1000],
  kopekbaligi: { isirmaSayisi: 5, sureSaniye: 15, kayipOrani: 0.3, isirmaBasinaMaxKg: 100, sahibininPayi: 0.5 },
  boss: { can: 1500, sureSaniye: 180, begeniHasari: 1, jetonHasari: 100, kazanincaHerkeseKg: 2, otomatikDakika: 0 },
  // Bot balıklar: izleyici azken akvaryumu canlı tutar. Açıkça BOT etiketlidir; hediye atmaz, beğeni yapmaz,
  // sıralamaya / krallığa / kayda girmez. İzleyici sayısı izleyiciEsigi'ne yaklaştıkça bot sayısı sıfıra iner.
  botlar: { acik: false, hiz: 'yavas', enFazlaBot: 5, izleyiciEsigi: 30 },
  // !ye dengesi: bir ısırıkta en fazla bu kadar kg gider; bu kilonun altındaki yeni (yavru) balıklar yenmez
  yeme: { enFazlaKayipKg: 20, korunanKucukKg: 5 },
  // Hediye atan bu kadar saniye yenmez (kalkan); "El Kalpleri" ayrıca kendi 5 dk kalkanını verir
  efektler: { hediyeKalkaniSaniye: 120 },
  // Aşk balıkları: iki kişi teklifSaniye içinde birbirine !@isim yazınca çift olur
  // teklifBekleme: bir kişi en fazla bu kadar saniyede bir yeni teklif edebilir (aynı kişiye tekrar teklif yok sayılır)
  cift: { acik: true, teklifSaniye: 60, teklifBekleme: 20 },
};

// Her çifte sırayla bir kalp rengi (8'den fazla çift olunca renkler tekrar eder)
const KALPLER = ['💜', '💛', '💚', '💙', '🧡', '❤️', '🩷', '🤍'];
const KALP_RENK = ['#b46cff', '#ffd34d', '#3fe08a', '#4fa3ff', '#ff9a3d', '#ff4d5e', '#ff8fd0', '#f2f2f2'];

/** Yorum tek başına "erkek" / "kız" / "kiz" ise cinsiyet; cümle içindeki kelime sayılmaz. */
function cinsiyetKelimesi(text) {
  const w = String(text || '').toLocaleLowerCase('tr-TR').replace(/[\s.!?…,]+$/u, '').trim();
  if (w === 'erkek') return 'erkek';
  if (w === 'kız' || w === 'kiz') return 'kiz';
  return null;
}

// Kalabalık modu (yayında): isimsiz dekor balıklar. Konuşmazlar, adları ekranda yazmaz (iç ad sadece panel/günlük için)
const BOT_SPEED_MS = { cokyavas: 12000, yavas: 6000, orta: 3000, hizli: 1200 }; // panelde seçilen hız (yayın kapalıyken deneme hızı)
const BOT_NAMES = ['Boncuk', 'Fıstık', 'Pamuk', 'Lokum', 'Tarçın', 'Kuki', 'Zıpzıp', 'Bulut', 'Minnoş', 'Pıtırcık', 'Şeker', 'Mırmır', 'Fındık', 'Karamel'];
const DEKOR_TURLER = ['anchovy', 'scad', 'clown', 'mullet', 'bluefish']; // hamsi, istavrit, palyaço, barbunya, lüfer

function withDefaults(config) {
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (config[key] === undefined) config[key] = structuredClone(value);
    else if (value && typeof value === 'object' && !Array.isArray(value)) config[key] = { ...value, ...config[key] };
  }
  return config;
}

const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('tr-TR');
const fmtKg = (kg) => nf1.format(Math.round(kg * 10) / 10);
const round1 = (x) => Math.round(x * 10) / 10;
const lower = (s) => String(s || '').toLocaleLowerCase('tr-TR');

function clampInt(v, min, max) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

const EKRAN_SIRALAMA = 4; // oyun ekranında fotoğraflı ilk 4 (yatay)

function cleanText(s, maxChars = 200) {
  const chars = Array.from(String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim());
  return chars.slice(0, maxChars).join('');
}

function truncate(s, maxChars) {
  const chars = Array.from(s);
  return chars.length > maxChars ? chars.slice(0, maxChars - 1).join('') + '…' : s;
}

class GameLogic {
  constructor(config, saved = null) {
    this.players = new Map();
    this.giftStats = {};      // hediye adı → yayınlarda kaç tane atıldı (en çok atılanlar öne çıkar)
    this.welcomed = new Set(); // bu yayında karşılanan izleyiciler (herkes bir kez)
    this.welcomeQ = [];        // karşılanmayı bekleyenler
    this.nextWelcomeAt = 0;
    this.giftAgg = new Map(); // kombo bildirimlerini birleştirmek için
    this.hunts = [];          // aktif köpek balığı avları
    this.boss = null;         // aktif Dev Ahtapot
    this.king = null;         // oturumun kralının id'si
    this.seq = 0;
    this.random = Math.random; // testlerde sabitlenebilir
    this.nextAutoBossAt = 0;
    this.botSeq = 0;
    this.nextBotSpawnAt = 0;
    this.nextBotActAt = 0;
    this.audience = 0;        // TikTok'taki izleyici sayısı (bot sayısını belirler)
    this.nextIdleCheckAt = 0;
    this.teklifler = new Map(); // teklif edenin id'si → { to, until }
    this.ciftSayac = 0;         // sıradaki çiftin kalp rengi
    this.lastCiftSig = '';
    this.setConfig(config);
    this.botsOn = !!this.BOT.acik;
    this.botSpeed = BOT_SPEED_MS[this.BOT.hiz] ? this.BOT.hiz : 'yavas';
    this.goal = { progress: 0, target: this.R.begeniHedefi, level: 1 };
    this.lastBoardSig = '';
    this.dirty = false;
    if (saved) this.load(saved);
  }

  setConfig(config) {
    withDefaults(config);
    this.cfg = config;
    this.R = config.kurallar;
    this.E = config.yeme;
    this.FX = config.efektler || {};
    this.K = config.kopekbaligi;
    this.B = config.boss;
    this.BOT = config.botlar;
    this.C = config.cift;
    this.vipLevels = [...config.vipSeviyeleri].sort((a, b) => a - b);
    this.tiers = [...config.turler].sort((a, b) => a.jeton - b.jeton);
    this.giftRules = config.hediyeler || [];
    this.fallbackRules = [...(config.digerHediyeler || [])].sort((a, b) => b.minJeton - a.minJeton);
  }

  // ---------------------------------------------------------------- olaylar

  /** @returns {object[]} oyun ekranlarına gidecek mesajlar */
  handle(ev, now = Date.now(), source = '') {
    const out = [];
    if (!ev || !ev.type) return out;
    // Panelin sahte test izleyicisi ilk kez geliyorsa işaretlenir: "sahte izleyicileri sil" onu tanır
    const testId = source === 'test' && ev.user && ev.user.id ? String(ev.user.id).slice(0, 64) : '';
    const freshTest = testId && !this.players.has(testId);
    switch (ev.type) {
      case 'like': this.onLike(ev, now, out); break;
      case 'gift': this.onGift(ev, now, out); break;
      case 'chat': this.onChat(ev, now, out); break;
      case 'follow': this.onFollow(ev, now, out); break;
      case 'share': this.onShare(ev, now, out); break;
      case 'join': this.onJoin(ev, now, out); break;
      default: break;
    }
    if (freshTest && this.players.has(testId)) this.players.get(testId).test = true;
    if (ev.type === 'gift' && ev.gift && source !== 'test') this.countGift(ev.gift, ev.count);
    this.boardIfChanged(out);
    this.ciftlerIfChanged(out);
    return out;
  }

  /** Gerçek yayında atılan hediyeleri sayar (test hediyeleri sayılmaz). */
  countGift(gift, count) {
    const rule = this.ruleForGift(gift);
    const key = rule ? rule.ad : String(gift.name || '').slice(0, 40);
    if (!key) return;
    this.giftStats[key] = (this.giftStats[key] || 0) + clampInt(count, 1, 10_000);
    this.dirty = true;
  }

  /**
   * Oyun ekranındaki hediye kartları: en çok atılan 3 hediye en üstte ("EN ÇOK ATILAN"), kalanlar ucuzdan pahalıya.
   * Her kart gönderenin ne kazandığını söyler (kg + kalkan + efekt).
   */
  giftGuide(n = 8) {
    const kgPerCoin = this.R.jetonBasinaPuan / 10;
    const shieldSec = Number(this.FX.hediyeKalkaniSaniye) || 0;
    const cards = this.giftRules.map((r, i) => ({
      ad: r.ad, tr: r.tr || r.ad, emoji: r.emoji || '🎁', jeton: r.jeton, efekt: r.efekt, aciklama: r.aciklama || '',
      kg: round1(r.jeton * kgPerCoin), sent: this.giftStats[r.ad] || 0, order: i,
      shieldMin: r.efekt === 'kalkan' ? (Number(this.FX.kalkanDakika) || 5) : Math.round(shieldSec / 60 * 10) / 10,
    }));
    const top = cards.filter((c) => c.sent > 0).sort((a, b) => b.sent - a.sent || a.jeton - b.jeton).slice(0, 3);
    const rest = cards.filter((c) => !top.includes(c)).sort((a, b) => a.jeton - b.jeton || a.order - b.order);
    return [...top.map((c, i) => ({ ...c, top: i + 1 })), ...rest].slice(0, n).map(({ order, ...c }) => c);
  }

  /** Zamana bağlı olaylar: köpek balığı ısırıkları, ahtapotun kaçması, otomatik ahtapot. */
  tick(now = Date.now()) {
    const out = [];
    for (const h of [...this.hunts]) {
      if (now < h.endsAt && h.bitesLeft > 0 && now >= h.nextAt) this.huntBite(h, now, out);
      if (now >= h.endsAt || (h.bitesLeft <= 0 && now >= h.nextAt)) this.endHunt(h, out);
    }
    if (this.boss && now >= this.boss.endsAt) this.endBoss('escape', now, out);
    if (this.botsOn) this.manageBots(now, out);
    if (this.welcomeQ.length && now >= this.nextWelcomeAt) this.flushWelcome(now, out);
    if (now >= this.nextIdleCheckAt) {
      this.nextIdleCheckAt = now + 5000;
      this.sendIdleAway(now, out);
    }
    const auto = Number(this.B.otomatikDakika) || 0;
    if (auto > 0 && !this.boss) {
      if (!this.nextAutoBossAt) this.nextAutoBossAt = now + auto * 60_000;
      else if (now >= this.nextAutoBossAt) out.push(...this.startBoss(now));
    }
    if (out.length) this.boardIfChanged(out);
    return out;
  }

  onLike(ev, now, out) {
    const p = this.getPlayer(ev.user, now);
    if (!p) return;
    const n = clampInt(ev.count, 1, 1000);
    p.likes += n;
    p.points += n * this.R.begeniBasinaPuan; // balığı olmasa da birikir, balık gelince görünür
    p.lastActive = now;
    this.dirty = true;

    const need = this.R.baliginGelmesiIcinBegeni;
    if (!p.onScreen) {
      if (p.hasFish) {
        this.show(p, now, out, 'return');
      } else if (p.likes >= need) {
        this.show(p, now, out, 'likes');
        out.push({ t: 'toast', icon: '❤️', text: `${p.name} ${need} beğeniyle balığını kaptı!`, kind: 'join', id: p.id });
      }
    } else {
      out.push({ t: 'update', p: this.view(p), gainKg: round1(n * this.R.begeniBasinaPuan / 10), quiet: true });
    }
    if (this.boss) this.damageBoss(p, n * this.B.begeniHasari, 'like', now, out);
    this.addToGoal(n, out);
  }

  onGift(ev, now, out) {
    const p = this.getPlayer(ev.user, now);
    if (!p || !ev.gift) return;
    const count = clampInt(ev.count, 1, 10_000);
    const unit = Math.max(1, Number(ev.gift.coins) || 1);
    const coins = unit * count;
    const rule = this.ruleForGift(ev.gift);
    const effect = rule ? rule.efekt : this.fallbackEffect(unit);
    const vipBefore = this.vipLevel(p.sessionCoins);

    p.coins += coins;
    p.sessionCoins += coins;
    p.lastActive = now;
    // Hediye atan bir süre yenmez (El Kalpleri kendi 5 dk kalkanını efektte verir)
    const shieldMs = effect === 'kalkan' ? 0 : (Number(this.FX.hediyeKalkaniSaniye) || 0) * 1000;
    if (shieldMs > 0) p.shieldUntil = Math.max(p.shieldUntil, now + shieldMs);
    this.updateKing(p, out);
    this.show(p, now, out, 'gift');
    this.addPoints(p, coins * this.R.jetonBasinaPuan, out);

    // Kombo seri halinde gelir: aynı kişinin aynı hediyesi 3 sn içinde tekrar gelirse tek bildirimde toplanır
    const key = `${p.id}|${ev.gift.name}`;
    const agg = this.giftAgg.get(key);
    const fresh = !agg || now - agg.at >= GIFT_AGG_MS;
    const total = fresh ? count : agg.total + count;
    const aggCoins = fresh ? coins : agg.coins + coins;
    this.giftAgg.set(key, { total, coins: aggCoins, at: now });
    if (this.giftAgg.size > 500) {
      for (const [k, v] of this.giftAgg) if (now - v.at > GIFT_AGG_MS) this.giftAgg.delete(k);
    }

    const gift = {
      name: ev.gift.name,
      tr: rule?.tr || ev.gift.name,
      emoji: rule?.emoji || '🎁',
      image: ev.gift.image || '',
      count,
      total,
      coins,
      // ekrandaki hediye kartı için: bu seride kazanılan kilo, kalkan süresi, efektin adı
      kg: round1(aggCoins * this.R.jetonBasinaPuan / 10),
      coinsTotal: aggCoins,
      shieldSec: effect === 'kalkan' ? (Number(this.FX.kalkanDakika) || 5) * 60 : shieldMs / 1000,
      desc: rule?.aciklama || 'Büyüme',
    };
    this.applyEffect(effect, p, gift, count, now, out);
    const what = rule?.aciklama || 'Büyüme';
    out.push({
      t: 'toast', key, icon: gift.emoji, image: gift.image, kind: 'gift', id: p.id,
      text: `${p.name}: ${what}! (${gift.tr}${total > 1 ? ' ×' + total : ''})`,
    });

    // Büyük hediye teşekkürü: serinin toplamı eşiği ilk geçtiğinde bir kez
    const big = Number(this.cfg.buyukHediyeJeton) || 0;
    if (big > 0 && aggCoins >= big && aggCoins - coins < big) {
      out.push({ t: 'thanks', p: this.view(p), gift, coins: aggCoins });
    }
    const vipAfter = this.vipLevel(p.sessionCoins);
    if (vipAfter > vipBefore) {
      out.push({ t: 'toast', icon: '💎', text: `${p.name} ${VIP_NAMES[vipAfter]} VIP oldu!`, kind: 'vip', id: p.id });
    }
    if (this.boss) this.damageBoss(p, coins * this.B.jetonHasari, 'gift', now, out);
  }

  onChat(ev, now, out) {
    const p = this.getPlayer(ev.user, now);
    if (!p) return;
    const text = cleanText(ev.text);
    if (!text) return;
    const cins = cinsiyetKelimesi(text);
    if (cins) {
      this.cinsiyetSec(p, cins, now, out);
      return;
    }
    if (text.startsWith('!')) {
      this.command(p, text, now, out);
      return;
    }
    if (!p.onScreen) {
      if (!p.hasFish) return; // balığı olmayanın yazısı akvaryumda görünmez
      this.show(p, now, out, 'return');
    }
    p.lastActive = now;
    out.push({ t: 'say', id: p.id, text: truncate(text, MAX_SAY_CHARS) });
  }

  onFollow(ev, now, out) {
    const p = this.getPlayer(ev.user, now);
    if (!p) return;
    p.lastActive = now;
    if (p.follows) { // takip bir kez ödüllendirilir (çık-gir yapanlara tekrar puan yok)
      if (p.hasFish) this.show(p, now, out, 'return');
      return;
    }
    p.follows = true;
    this.dirty = true;
    this.show(p, now, out, 'follow');
    this.addPoints(p, this.R.takipPuani, out);
    out.push({ t: 'toast', icon: '💙', text: `${p.name} takip etti! +${fmtKg(this.R.takipPuani / 10)} kg`, kind: 'follow', id: p.id });
  }

  onShare(ev, now, out) {
    const p = this.getPlayer(ev.user, now);
    if (!p) return;
    p.lastActive = now;
    if (p.sessionShares >= this.R.oturumBasinaPaylasimLimiti) {
      if (p.hasFish) this.show(p, now, out, 'return');
      return;
    }
    p.sessionShares += 1;
    this.show(p, now, out, 'share');
    this.addPoints(p, this.R.paylasimPuani, out);
    out.push({ t: 'toast', icon: '🔁', text: `${p.name} yayını paylaştı! +${fmtKg(this.R.paylasimPuani / 10)} kg`, kind: 'share', id: p.id });
    // Paylaşım kutlaması: ekranda büyük teşekkür + konfeti (kişi başı oturumda en fazla oturumBasinaPaylasimLimiti kez)
    out.push({ t: 'fx', kind: 'paylasim', by: { id: p.id, name: p.name }, p: this.view(p), kg: round1(this.R.paylasimPuani / 10), count: 1 });
  }

  onJoin(ev, now, out) {
    // Yeni izleyiciler için kayıt açmıyoruz (yüzlerce kişi girip çıkabilir); sadece eski balıklar geri döner.
    const id = ev.user && String(ev.user.id || '').slice(0, 64);
    if (!id) return;
    const p = this.players.get(id);
    // Hoş geldin: yayına giren herkes (yayında bir kez) ekranda adıyla karşılanır, balığı nasıl alacağı söylenir
    if (this.R.hosGeldin !== false && !this.welcomed.has(id) && !(p && p.bot)) {
      if (this.welcomed.size >= 5000) this.welcomed.clear(); // çok uzun yayında bellek şişmesin
      this.welcomed.add(id);
      this.welcomeQ.push({ id, name: cleanText(ev.user.name, MAX_NAME_CHARS) || id, avatar: String(ev.user.avatar || ''), back: !!(p && p.hasFish), at: now });
      if (this.welcomeQ.length > 30) this.welcomeQ.shift();
    }
    if (!p || !p.hasFish || p.onScreen) return;
    this.getPlayer(ev.user, now); // isim / foto güncellensin
    this.show(p, now, out, 'return');
  }

  /** Bekleyen girişleri tek hoş geldin kartında toplar: ilk 3 kişi adıyla, kalanlar "+N". */
  flushWelcome(now, out) {
    this.welcomeQ = this.welcomeQ.filter((w) => now - w.at < 60_000); // 1 dakikadan eski girişler bayatlar
    if (!this.welcomeQ.length) return;
    const people = this.welcomeQ.slice(0, 3).map(({ id, name, avatar, back }) => ({ id, name, avatar, back }));
    const more = this.welcomeQ.length - people.length;
    this.welcomeQ = [];
    this.nextWelcomeAt = now + WELCOME_EVERY_MS;
    out.push({ t: 'welcome', people, more, need: this.R.baliginGelmesiIcinBegeni });
  }

  // ---------------------------------------------------------------- komutlar

  command(p, text, now, out) {
    const [cmdRaw = '', ...rest] = text.slice(1).trim().split(/\s+/);
    const cmd = lower(cmdRaw);
    const arg = rest.join(' ');
    if (cmdRaw.startsWith('@')) { // !@ece ya da !@ ece → aşk teklifi
      this.teklif(p, `${cmdRaw.slice(1)} ${arg}`.trim(), now, out);
    } else if (cmd === 'ayrıl' || cmd === 'ayril') {
      if (!this.C.acik) return;
      if (!p.es) { this.deny(p, 'Çiftin yok 💔', now, out); return; }
      p.lastActive = now;
      this.ayir(p.id, out);
    } else if (cmd === 'ye' || cmd === 'yee' || cmd === 'ısır' || cmd === 'isir') {
      this.tryEat(p, arg, now, out);
    } else if (['balık', 'balik', 'balığım', 'baligim', 'ben'].includes(cmd)) {
      if (!p.hasFish) {
        this.deny(p, `Balığın yok: ${this.R.baliginGelmesiIcinBegeni} beğeni at!`, now, out);
        return;
      }
      this.show(p, now, out, 'return');
      p.lastActive = now;
      const v = this.view(p);
      out.push({ t: 'say', id: p.id, text: `${v.spName} · ${fmtKg(v.kg)} kg`, highlight: true });
    }
  }

  tryEat(p, arg, now, out) {
    if (!this.E.acik) return;
    if (!p.hasFish) {
      this.deny(p, `Önce balığın olmalı (${this.R.baliginGelmesiIcinBegeni} beğeni)`, now, out);
      return;
    }
    this.show(p, now, out, 'return');
    p.lastActive = now;
    const query = String(arg || '').trim();
    if (!query) return this.deny(p, 'Kimi yiyeceksin? !ye @isim', now, out);
    const target = this.findPlayer(query, p);
    if (!target) return this.deny(p, `${truncate(query, 20)} bulunamadı`, now, out);
    if (!target.onScreen) return this.deny(p, `${target.name} şu an akvaryumda değil`, now, out);
    if (p.es && p.es === target.id) return this.deny(p, 'Sevgilini yiyemezsin 💞', now, out);
    if (now < p.eatReadyAt) return this.deny(p, `${Math.ceil((p.eatReadyAt - now) / 1000)} sn bekle`, now, out);
    if (now < target.shieldUntil) return this.deny(p, `${target.name} kalkanlı 🛡️`, now, out);
    if (now < target.safeUntil) return this.deny(p, `${target.name} az önce yenildi`, now, out);
    const smallKg = Number(this.E.korunanKucukKg) || 0;
    if (smallKg > 0 && target.points < smallKg * 10) return this.deny(p, `${target.name} daha yavru, yenmez 🐣`, now, out);
    if (p.points < target.points * this.E.gerekenBuyuklukOrani) return this.deny(p, `${target.name} senden büyük!`, now, out);

    // Denge: kayıp hedefin kilosunun bir oranı ama bir ısırıkta en fazla enFazlaKayipKg
    const maxLoss = (Number(this.E.enFazlaKayipKg) || 0) * 10;
    const loss = maxLoss > 0 ? Math.min(target.points * this.E.hedefinKaybettigiOran, maxLoss) : target.points * this.E.hedefinKaybettigiOran;
    const gain = loss * this.E.yiyeninAldigiPay;
    p.eatReadyAt = now + this.E.beklemeSaniye * 1000;
    target.safeUntil = now + this.E.yenilenKorunmaSaniye * 1000;
    target.lastActive = now;

    out.push({ t: 'eat', attacker: p.id, target: target.id, lostKg: round1(loss / 10), gainKg: round1(gain / 10) });
    this.addPoints(target, -loss, out, { quiet: true });
    this.addPoints(p, gain, out, { quiet: true });
    out.push({ t: 'toast', icon: '😋', text: `${p.name}, ${target.name} balığını ısırdı! (+${fmtKg(gain / 10)} kg)`, kind: 'eat', id: p.id });
    this.botOuch(target, out);
  }

  // ---------------------------------------------------------------- erkek / kız ve aşk balıkları

  cinsiyetSec(p, cins, now, out) {
    p.lastActive = now;
    if (p.hasFish && !p.onScreen) this.show(p, now, out, 'return');
    if (p.cins === cins) return;
    p.cins = cins;
    this.dirty = true;
    if (p.onScreen) out.push({ t: 'update', p: this.view(p), quiet: true });
    out.push({ t: 'toast', icon: cins === 'kiz' ? '🎀' : '🧢', text: `${p.name} ${cins === 'kiz' ? 'kız' : 'erkek'} oldu`, kind: 'cins', id: p.id });
  }

  teklif(p, query, now, out) {
    if (!this.C.acik) return;
    if (!p.hasFish) return this.deny(p, `Önce balığın olmalı (${this.R.baliginGelmesiIcinBegeni} beğeni)`, now, out);
    this.show(p, now, out, 'return');
    p.lastActive = now;
    const key = lower(String(query || '').replace(/^@+/, '').trim());
    if (!key) return this.deny(p, 'Kime? !@isim yaz', now, out);
    if (key === lower(p.id) || key === lower(p.name)) return this.deny(p, 'Kendine teklif edemezsin 😄', now, out);
    const target = this.findPlayer(query, p);
    if (!target) return this.deny(p, `${truncate(query, 20)} bulunamadı`, now, out);
    if (target.bot) return this.deny(p, 'Botlara teklif edilemez 🤖', now, out);
    if (p.es) return this.deny(p, 'Zaten çiftsin 💞 (ayrılmak için !ayrıl)', now, out);
    if (target.es) return this.deny(p, `${target.name} zaten çift 💞`, now, out);
    const karsi = this.teklifler.get(target.id);
    if (karsi && karsi.to === p.id && karsi.until > now) return this.ciftOl(target, p, now, out); // kabul: beklemeye takılmaz
    // Taciz olmasın: aynı kişiye tekrar teklif sessizce yok sayılır, başka birine teklif için beklenir
    const benim = this.teklifler.get(p.id);
    if (benim && benim.to === target.id && benim.until > now) return;
    const bekleme = (Number(this.C.teklifBekleme) || 0) * 1000;
    if (benim && now - benim.at < bekleme) return this.deny(p, `Yeni teklif için ${Math.ceil((benim.at + bekleme - now) / 1000)} sn bekle`, now, out);
    if (this.teklifler.size > 300) for (const [id, t] of this.teklifler) if (t.until <= now) this.teklifler.delete(id);
    const until = now + (Number(this.C.teklifSaniye) || 60) * 1000;
    this.teklifler.set(p.id, { to: target.id, until, at: now });
    out.push({ t: 'teklif', from: this.view(p), to: this.view(target), until });
    out.push({ t: 'toast', icon: '💌', text: `${p.name} → ${target.name}`, kind: 'teklif', id: p.id });
  }

  /** a teklif etmişti, b kabul etti (birbirlerini yazdılar). */
  ciftOl(a, b, now, out) {
    this.teklifler.delete(a.id);
    this.teklifler.delete(b.id);
    const kalp = this.ciftSayac % KALPLER.length;
    this.ciftSayac += 1;
    a.es = b.id; b.es = a.id;
    a.kalp = kalp; b.kalp = kalp;
    this.dirty = true;
    this.show(a, now, out, 'return');
    this.show(b, now, out, 'return');
    out.push({ t: 'cift', a: this.view(a), b: this.view(b), kalp: KALPLER[kalp], renk: KALP_RENK[kalp] });
    out.push({ t: 'toast', icon: KALPLER[kalp], text: `${a.name} ile ${b.name} artık çift!`, kind: 'cift' });
    this.ciftlerIfChanged(out);
  }

  /** Çifti ayırır (oyuncu !ayrıl yazınca ya da yayıncı panelden). */
  ayir(id, out = []) {
    const a = this.players.get(String(id));
    if (!a || !a.es) return out;
    const b = this.players.get(a.es);
    delete a.es; delete a.kalp;
    if (b && b.es === a.id) { delete b.es; delete b.kalp; }
    this.dirty = true;
    out.push({ t: 'ayrildi', a: a.id, b: b ? b.id : null });
    out.push({ t: 'toast', icon: '💔', text: `${a.name} ile ${b ? b.name : 'eşi'} ayrıldı`, kind: 'ayrildi' });
    for (const x of [a, b]) if (x && x.onScreen) out.push({ t: 'update', p: this.view(x), quiet: true });
    this.ciftlerIfChanged(out);
    return out;
  }

  /** Kişinin yaptığı ve ona yapılmış bütün teklifler düşer (öldürülünce / silinince). */
  teklifleriSil(id) {
    this.teklifler.delete(id);
    for (const [from, t] of this.teklifler) if (t.to === id) this.teklifler.delete(from);
  }

  /** Bütün çiftler, toplam kiloya göre (panel listesi ve ekrandaki "En tatlı çiftler"). */
  ciftler(n = 50) {
    const seen = new Set();
    const list = [];
    for (const p of this.players.values()) {
      if (!p.es || seen.has(p.id)) continue;
      const q = this.players.get(p.es);
      if (!q || q.es !== p.id) continue;
      seen.add(p.id); seen.add(q.id);
      const k = (p.kalp || 0) % KALPLER.length;
      list.push({
        a: { id: p.id, name: p.name, avatar: p.avatar }, b: { id: q.id, name: q.name, avatar: q.avatar },
        kalp: KALPLER[k], renk: KALP_RENK[k], kg: round1((p.points + q.points) / 10),
      });
    }
    return list.sort((x, y) => y.kg - x.kg).slice(0, n);
  }

  ciftlerIfChanged(out) {
    if (!this.C.acik) return;
    const top = this.ciftler(EKRAN_SIRALAMA);
    const sig = top.map((c) => `${c.a.id}:${c.b.id}:${Math.round(c.kg)}:${c.a.name}:${c.b.name}`).join('|');
    if (sig === this.lastCiftSig) return;
    this.lastCiftSig = sig;
    out.push({ t: 'ciftler', top });
  }

  deny(p, text, now, out) {
    if (p.onScreen) {
      out.push({ t: 'say', id: p.id, text: '⛔ ' + text, deny: true });
    } else if (now - (p.lastDenyToast || 0) > DENY_TOAST_COOLDOWN_MS) {
      p.lastDenyToast = now;
      out.push({ t: 'toast', icon: '💬', text: `${p.name}: ${text}`, kind: 'info' });
    }
  }

  findPlayer(query, self) {
    const key = lower(query.replace(/^@+/, '').trim());
    if (!key) return null;
    // dekor balıklar (kalabalık modu, yayında) isimsizdir: kimse adıyla hedef alamaz
    const all = [...this.players.values()].filter((x) => x !== self && x.hasFish && !x.bot);
    const onScreenFirst = (arr) => arr.sort((a, b) => Number(b.onScreen) - Number(a.onScreen));
    return all.find((x) => lower(x.id) === key)
      || onScreenFirst(all.filter((x) => lower(x.name) === key))[0]
      || onScreenFirst(all.filter((x) => lower(x.id).startsWith(key)))[0]
      || onScreenFirst(all.filter((x) => lower(x.name).startsWith(key)))[0]
      || null;
  }

  // ---------------------------------------------------------------- efektler

  ruleForGift(gift) {
    const name = lower(gift.name).trim();
    const id = String(gift.id || '');
    return this.giftRules.find((r) =>
      (r.id && String(r.id) === id)
      || (r.ad && lower(r.ad) === name)
      || (Array.isArray(r.diger) && r.diger.some((a) => lower(a) === name))) || null;
  }

  fallbackEffect(unitCoins) {
    const r = this.fallbackRules.find((x) => unitCoins >= x.minJeton);
    return r ? r.efekt : 'buyu';
  }

  // Hediyenin kilosu sadece gönderene gider (jeton başına, onGift'te). Efektler görseldir:
  // balina ve hazine sandığı başkalarının balığını büyütmez.
  applyEffect(kind, p, gift, count, now, out, { support = false } = {}) {
    const fx = { t: 'fx', kind, by: { id: p.id, name: p.name }, count };
    if (gift) fx.gift = gift;  // destekte hediye bilgisi yok: ekranda hediye simgesi çıkmasın
    if (support) fx.support = true;
    switch (kind) {
      case 'kalkan': {
        const ms = (this.FX.kalkanDakika || 5) * 60_000 * count;
        p.shieldUntil = Math.min(Math.max(now, p.shieldUntil) + ms, now + 60 * 60_000);
        fx.until = p.shieldUntil;
        out.push({ t: 'update', p: this.view(p), quiet: true });
        break;
      }
      case 'kopekbaligi':
        this.startHunt(p, count, now, out, { neutral: support });
        break;
      default:
        break;
    }
    if (gift) fx.p = this.view(p); // hediye kartında gönderenin fotoğrafı, kilosu, kalkanı
    out.push(fx);
  }

  everyone(kg, except, out) {
    const pts = (Number(kg) || 0) * 10;
    if (!pts) return;
    for (const x of this.players.values()) {
      if (x.onScreen && x !== except && !x.bot) this.addPoints(x, pts, out, { quiet: true });
    }
  }

  addToGoal(n, out) {
    const g = this.goal;
    if (this.R.festival === false) { // Gece Neon: beğeni hedefi çubuğu ve festival kapalı (ayardan açılabilir)
      g.progress = Math.min(g.progress + n, g.target - 1);
      this.dirty = true;
      return;
    }
    g.progress += n;
    if (g.progress >= g.target) {
      g.progress = Math.min(g.progress - g.target, g.target - 1);
      g.level += 1;
      const bonus = this.R.festivalHediyesiPuan || 0;
      out.push({ t: 'fx', kind: 'festival', level: g.level - 1, bonusKg: bonus / 10 });
      out.push({ t: 'toast', icon: '🎉', text: `Beğeni hedefi tamam! Herkese +${fmtKg(bonus / 10)} kg`, kind: 'festival' });
      for (const p of this.players.values()) if (p.onScreen && !p.bot) this.addPoints(p, bonus, out, { quiet: true });
      const next = Math.round((g.target * (this.R.begeniHedefiArtisi || 1)) / 100) * 100;
      g.target = Math.max(g.target, next);
    }
    this.dirty = true;
    out.push({ t: 'goal', goal: { ...g } });
  }

  setGoalTarget(target) {
    this.goal.target = Math.max(10, Math.floor(target));
    if (this.goal.progress >= this.goal.target) this.goal.progress = this.goal.target - 1;
    this.dirty = true;
    return [{ t: 'goal', goal: { ...this.goal } }];
  }

  /** Panelden: herkese hediye veren festival (beğeni hedefini etkilemez). */
  festival() {
    const out = [];
    const bonus = this.R.festivalHediyesiPuan || 0;
    out.push({ t: 'fx', kind: 'festival', bonusKg: bonus / 10 });
    out.push({ t: 'toast', icon: '🎉', text: `Festival! Herkese +${fmtKg(bonus / 10)} kg`, kind: 'festival' });
    for (const p of this.players.values()) if (p.onScreen && !p.bot) this.addPoints(p, bonus, out, { quiet: true });
    this.boardIfChanged(out);
    return out;
  }

  // ---------------------------------------------------------------- kral & VIP (oturumluk)

  vipLevel(sessionCoins) {
    let lvl = 0;
    for (const min of this.vipLevels) if (sessionCoins >= min) lvl += 1;
    return Math.min(lvl, VIP_NAMES.length - 1);
  }

  updateKing(p, out) {
    const cur = this.king ? this.players.get(this.king) : null;
    if (cur === p) { // kral hediye atmaya devam ediyor: sadece jetonu güncelle
      out.push({ t: 'king', king: this.kingView(), changed: false });
      return;
    }
    if (cur && p.sessionCoins <= cur.sessionCoins) return;
    this.king = p.id;
    out.push({ t: 'king', king: this.kingView(), prev: cur ? { id: cur.id, name: cur.name } : null, changed: true });
    out.push({
      t: 'toast', icon: '👑', kind: 'king', id: p.id,
      text: cur ? `Taht değişti! ${p.name} yeni kral` : `${p.name} akvaryumun kralı oldu!`,
    });
  }

  kingView() {
    const k = this.king ? this.players.get(this.king) : null;
    return k && k.sessionCoins > 0 ? { id: k.id, name: k.name, avatar: k.avatar, coins: k.sessionCoins } : null;
  }

  /** Panelden "Kralı göster" */
  showKing() {
    const king = this.kingView();
    return king
      ? [{ t: 'kingShow', king }]
      : [{ t: 'toast', icon: '👑', text: 'Henüz kral yok. İlk hediyeyi atan kral olur!', kind: 'king' }];
  }

  /**
   * Destek: panelden gerçek bir izleyicinin balığına yardım.
   * Ekranda sadece olan şey yazılır ("Ayşe +3 kg · Yem yağmuru!"); izleyici hediye atmış gibi
   * GÖSTERİLMEZ (hediye adı, hediye simgesi, teşekkür yok). Kral / VIP / oturum jetonu / ahtapot hasarı değişmez.
   */
  support(user, action, opts = {}, now = Date.now()) {
    const out = [];
    const p = this.getPlayer(user, now);
    if (!p) return out;
    p.lastActive = now;
    const kalkanDk = this.FX.kalkanDakika || 5;
    const joined = () => {
      if (this.show(p, now, out, 'support')) {
        out.push({ t: 'toast', icon: '🐟', kind: 'support', id: p.id, text: `${p.name} akvaryuma katıldı!` });
      }
    };
    switch (action) {
      case 'fish':
        joined();
        break;
      case 'likes': {
        const n = clampInt(opts.count, 1, 1000);
        p.likes += n;
        p.points += n * this.R.begeniBasinaPuan;
        this.dirty = true;
        if (p.onScreen) out.push({ t: 'update', p: this.view(p), gainKg: round1(n * this.R.begeniBasinaPuan / 10), quiet: true });
        else if (p.hasFish || p.likes >= this.R.baliginGelmesiIcinBegeni) joined();
        break;
      }
      case 'gift': {
        const rule = this.giftRules.find((r) => r.ad === opts.gift);
        if (!rule) break;
        const count = clampInt(opts.count, 1, 100);
        const pts = rule.jeton * count * this.R.jetonBasinaPuan;
        joined();
        this.addPoints(p, pts, out);
        this.applyEffect(rule.efekt, p, null, count, now, out, { support: true });
        out.push({ t: 'toast', icon: '✨', kind: 'support', id: p.id, text: `${p.name} +${fmtKg(pts / 10)} kg · ${rule.aciklama}!` });
        break;
      }
      case 'shield':
        joined();
        p.shieldUntil = Math.min(Math.max(now, p.shieldUntil) + kalkanDk * 60_000, now + 60 * 60_000);
        out.push({ t: 'update', p: this.view(p), quiet: true });
        out.push({ t: 'fx', kind: 'kalkan', by: { id: p.id, name: p.name }, count: 1, support: true });
        out.push({ t: 'toast', icon: '🛡️', kind: 'support', id: p.id, text: `${p.name}: ${kalkanDk} dk kalkan!` });
        break;
      case 'spotlight':
        this.show(p, now, out, 'support');
        out.push({ t: 'spotlight', p: this.view(p) });
        break;
      default:
        break;
    }
    this.boardIfChanged(out);
    return out;
  }

  /** Yeni yayın: kral, VIP renkleri, av ve ahtapot sıfırlanır; balıklar ve kilolar durur. */
  newSession() {
    const out = [];
    for (const p of this.players.values()) {
      p.sessionShares = 0;
      if (p.sessionCoins) {
        p.sessionCoins = 0;
        if (p.onScreen) out.push({ t: 'update', p: this.view(p), quiet: true });
      }
    }
    this.king = null;
    this.giftAgg.clear();
    this.welcomed.clear(); // yeni yayında herkes yeniden karşılanır
    this.welcomeQ = [];
    for (const h of [...this.hunts]) this.endHunt(h, out);
    if (this.boss) { this.boss = null; out.push({ t: 'bossEnd', result: 'cancel', top: [] }); }
    out.push({ t: 'king', king: null, changed: false });
    return out;
  }

  /**
   * Panelden: yayıncı bir balığı öldürür (uygunsuz isim, spam, trol için).
   * Balık ekranda ölerek çıkar; kilosu ve beğeni sayacı sıfırlanır, kişi yeniden beğeniyle başlar.
   * Jetonları, kral ve VIP durumu değişmez.
   */
  kill(userId, now = Date.now()) {
    const out = [];
    const p = this.players.get(String(userId || ''));
    if (!p || !p.hasFish) return { ok: false, out, reason: 'Bu izleyicinin balığı yok.' };
    if (p.onScreen) out.push({ t: 'kill', id: p.id }, { t: 'despawn', id: p.id }); // eski ekranlar 'kill'i bilmez: despawn ile çıkar
    for (const h of [...this.hunts]) if (h.ownerId === p.id) this.endHunt(h, out);
    if (p.es) this.ayir(p.id, out); // trol / uygunsuz isim: çifti de bozulur
    this.teklifleriSil(p.id);
    if (p.bot) {
      this.players.delete(p.id);
    } else {
      Object.assign(p, { hasFish: false, onScreen: false, points: 0, likes: 0, shieldUntil: 0, safeUntil: 0, eatReadyAt: 0, lastActive: now });
      this.dirty = true;
      out.push({
        t: 'toast', icon: '💀', kind: 'kill', id: p.id,
        text: `${p.name}: balığın öldü! Yeniden başlamak için ${this.R.baliginGelmesiIcinBegeni} beğeni at.`,
      });
    }
    this.boardIfChanged(out);
    return { ok: true, out, name: p.name };
  }

  /**
   * Panelden: sahte TEST izleyicisini tamamen siler (balığı, kilosu, jetonu, krallığı).
   * Gerçek izleyiciler için kill() kullanılır; onların jetonu ve krallığı silinmez.
   */
  removeFake(userId) {
    const out = [];
    const p = this.players.get(String(userId || ''));
    if (!p || p.bot) return { ok: false, out, reason: 'Bu sahte izleyici kayıtta yok.' };
    this.dropPlayer(p, out);
    this.boardIfChanged(out);
    return { ok: true, out, name: p.name };
  }

  /** Panelden: listedeki ve test işaretli bütün sahte izleyicileri siler; isReal(id) doğru dönenlere dokunmaz. */
  removeFakes(ids = [], isReal = () => false) {
    const out = [];
    const names = [];
    const listed = new Set(ids.map(String));
    for (const p of [...this.players.values()]) {
      if (p.bot || !(p.test || listed.has(p.id)) || isReal(p.id)) continue;
      names.push(p.name);
      this.dropPlayer(p, out);
    }
    this.boardIfChanged(out);
    return { out, names };
  }

  dropPlayer(p, out) {
    if (p.es) this.ayir(p.id, out);
    this.teklifleriSil(p.id);
    if (p.onScreen) out.push({ t: 'kill', id: p.id }, { t: 'despawn', id: p.id });
    for (const h of [...this.hunts]) if (h.ownerId === p.id) this.endHunt(h, out);
    this.boss?.dmg.delete(p.id);
    this.players.delete(p.id);
    this.dirty = true;
    if (this.king === p.id) this.recomputeKing(out);
  }

  /** Kral silinince taht, bu yayında en çok jeton atan kişiye sessizce geçer (kimse yoksa boş kalır). */
  recomputeKing(out) {
    let best = null;
    for (const x of this.players.values()) {
      if (!x.bot && x.sessionCoins > 0 && (!best || x.sessionCoins > best.sessionCoins)) best = x;
    }
    this.king = best ? best.id : null;
    out.push({ t: 'king', king: this.kingView(), changed: false });
  }

  // ---------------------------------------------------------------- bot balıklar
  // İzleyici azken akvaryumu canlı tutarlar. Adlarında 🤖 ve ekranda BOT rozeti vardır; hediye atmazlar,
  // beğeni yapmazlar; sıralamaya, krallığa, beğeni hedefine ve kayda girmezler, ödül almazlar.
  // Gerçek balıkları ekrandan itmezler (ekran dolarsa önce botlar gider).

  /** Panelden: botları aç/kapat ve hızlarını ayarla. */
  setBots(on, speed, now = Date.now()) {
    const out = [];
    if (BOT_SPEED_MS[speed]) this.botSpeed = speed;
    this.botsOn = !!on;
    this.nextBotActAt = 0;
    if (this.botsOn) this.nextBotSpawnAt = now;
    else for (const b of this.botList()) this.removeBot(b, out);
    return out;
  }

  /** TikTok'taki anlık izleyici sayısı: izleyici arttıkça bot azalır. */
  setAudience(n) {
    this.audience = Math.max(0, Math.floor(Number(n) || 0));
  }

  botList() {
    return [...this.players.values()].filter((p) => p.bot);
  }

  botsWanted() {
    const max = clampInt(this.BOT.enFazlaBot, 0, 30);
    const limit = Math.max(1, Number(this.BOT.izleyiciEsigi) || 30);
    return Math.round(max * Math.max(0, 1 - this.audience / limit));
  }

  manageBots(now, out) {
    let bots = 0;
    let onScreen = 0;
    let oldest = null;
    for (const p of [...this.players.values()]) {
      if (p.bot && !p.onScreen) { this.players.delete(p.id); continue; } // ekrandan çıkan bot tamamen gider
      if (p.onScreen) onScreen += 1;
      if (p.bot) {
        bots += 1;
        if (!oldest || p.firstSeen < oldest.firstSeen) oldest = p;
      }
    }
    if (now >= this.nextBotSpawnAt) { // botlar tek tek gelir / gider, hepsi birden değil
      const wanted = this.botsWanted();
      if (bots < wanted && onScreen < this.R.ekrandakiMaksimumBalik) {
        this.spawnBot(now, out);
        bots += 1;
        this.nextBotSpawnAt = now + 2500 + this.random() * 2500;
      } else if (bots > wanted && oldest) {
        this.removeBot(oldest, out);
        bots -= 1;
        this.nextBotSpawnAt = now + 2000;
      } else {
        this.nextBotSpawnAt = now + 2000;
      }
    }
    // dekor balıklar konuşmaz: izleyici taklidi yapmazlar (oyun ekranı da üstlerine isim yazmaz)
  }

  spawnBot(now, out) {
    const used = new Set(this.botList().map((b) => b.botName));
    const free = BOT_NAMES.filter((n) => !used.has(n));
    const base = free.length ? free[Math.floor(this.random() * free.length)] : `Bot ${this.botSeq + 1}`;
    const id = `bot:${++this.botSeq}`; // ":" TikTok kullanıcı adlarında olamaz: gerçek biriyle karışmaz
    const p = this.blankPlayer(id, now);
    Object.assign(p, { bot: true, botName: base, name: `${base} 🤖`, points: 3 + Math.floor(this.random() * 38) }); // 0,3–4 kg
    p.dekorTur = DEKOR_TURLER[this.botSeq % DEKOR_TURLER.length]; // dekor balıklar karışık küçük türler (hepsi hamsi olmasın)
    this.players.set(id, p);
    this.show(p, now, out, 'bot');
    return p;
  }

  removeBot(b, out) {
    if (b.onScreen) out.push({ t: 'despawn', id: b.id });
    this.players.delete(b.id);
  }

  botOuch() { /* dekor balıklar konuşmaz */ }

  // ---------------------------------------------------------------- köpek balığı avı

  /** owner = hediyeyi atan oyuncu; null ise panelden salınan "vahşi" köpek balığı (kimse kilo kazanmaz). */
  startHunt(owner, count, now, out, { neutral = false } = {}) {
    const n = Math.max(1, count || 1);
    const h = {
      id: ++this.seq,
      neutral, // destekle gelen av: "X saldı" denmez, "X için avlanıyor" denir
      ownerId: owner ? owner.id : null,
      ownerName: owner ? owner.name : null,
      bitesLeft: Math.min(this.K.isirmaSayisi * n, 15),
      bitten: new Set(),
      nextAt: now + HUNT_FIRST_BITE_MS,
      endsAt: now + Math.min(this.K.sureSaniye * 1000 * n, 45_000),
      count: 0,
      lostPts: 0,
      gainPts: 0,
    };
    this.hunts.push(h);
    out.push({ t: 'hunt', id: h.id, owner: owner ? { id: owner.id, name: owner.name } : null, until: h.endsAt });
    let text = 'Vahşi köpek balığı geldi! Kalkanı olmayan kaçsın!';
    if (owner) text = neutral ? `Köpek balığı ${owner.name} için avlanıyor! Kalkanı olmayan kaçsın!` : `${owner.name} köpek balığını saldı! Kalkanı olmayan kaçsın!`;
    out.push({ t: 'toast', key: `hunt-${h.id}`, icon: '🦈', kind: 'hunt', text });
    return out;
  }

  huntBite(h, now, out) {
    const candidates = [...this.players.values()].filter((x) =>
      x.onScreen && x.id !== h.ownerId && !h.bitten.has(x.id)
      && now >= x.shieldUntil && now >= x.safeUntil && x.points >= 5);
    if (!candidates.length) { h.bitesLeft = 0; return; } // ısıracak kimse kalmadı: av hemen biter
    h.nextAt = now + HUNT_BITE_EVERY_MS;
    const target = this.pickWeighted(candidates, (x) => Math.sqrt(x.points));
    const loss = Math.min(target.points * this.K.kayipOrani, this.K.isirmaBasinaMaxKg * 10);
    const owner = h.ownerId ? this.players.get(h.ownerId) : null;
    const gain = owner ? loss * this.K.sahibininPayi : 0;

    h.bitten.add(target.id);
    h.bitesLeft -= 1;
    h.count += 1;
    h.lostPts += loss;
    h.gainPts += gain;
    target.safeUntil = now + this.E.yenilenKorunmaSaniye * 1000;
    target.lastActive = now;

    out.push({ t: 'bite', hunt: h.id, target: target.id, lostKg: round1(loss / 10), gainKg: round1(gain / 10) });
    this.addPoints(target, -loss, out, { quiet: true });
    if (owner) this.addPoints(owner, gain, out, { quiet: true });
    this.botOuch(target, out);
    const who = h.ownerName && !h.neutral ? h.ownerName : 'Köpek balığı';
    out.push({
      t: 'toast', key: `hunt-${h.id}`, icon: '🦈', kind: 'hunt',
      text: `${who} ${h.count} balık ısırdı! (${target.name} -${fmtKg(loss / 10)} kg)`,
    });
  }

  endHunt(h, out) {
    const i = this.hunts.indexOf(h);
    if (i < 0) return;
    this.hunts.splice(i, 1);
    out.push({ t: 'huntEnd', id: h.id, count: h.count, gainKg: round1(h.gainPts / 10) });
    if (h.count > 0 && h.ownerName) {
      const text = h.neutral
        ? `Av bitti: ${h.count} balık ısırıldı, ${h.ownerName} +${fmtKg(h.gainPts / 10)} kg aldı!`
        : `Av bitti: ${h.ownerName} ${h.count} balık ısırıp +${fmtKg(h.gainPts / 10)} kg topladı!`;
      out.push({ t: 'toast', key: `hunt-${h.id}`, icon: '🦈', kind: 'hunt', text });
    }
  }

  pickWeighted(list, weight) {
    const ws = list.map(weight);
    let r = this.random() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) {
      r -= ws[i];
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  // ---------------------------------------------------------------- Dev Ahtapot (herkes birlikte)

  startBoss(now = Date.now(), hp) {
    if (this.boss) return [];
    const maxHp = Math.max(50, Math.floor(Number(hp) || this.B.can));
    this.boss = { id: ++this.seq, hp: maxHp, maxHp, endsAt: now + this.B.sureSaniye * 1000, dmg: new Map() };
    this.nextAutoBossAt = 0;
    return [
      { t: 'boss', boss: this.bossView() },
      { t: 'toast', icon: '🐙', kind: 'boss', text: `DEV AHTAPOT GELDİ! Beğeniyle ${this.B.begeniHasari}, her jetonla ${nf0.format(this.B.jetonHasari)} hasar!` },
    ];
  }

  stopBoss(now = Date.now()) {
    if (!this.boss) return [];
    const out = [];
    this.endBoss('cancel', now, out);
    return out;
  }

  bossView() {
    const b = this.boss;
    return b ? { id: b.id, hp: b.hp, maxHp: b.maxHp, endsAt: b.endsAt } : null;
  }

  damageBoss(p, dmg, kind, now, out) {
    const b = this.boss;
    if (!b || !(dmg > 0)) return;
    const real = Math.min(Math.round(dmg), b.hp);
    b.hp -= real;
    b.dmg.set(p.id, (b.dmg.get(p.id) || 0) + real);
    out.push({ t: 'bossHit', id: b.id, hp: b.hp, maxHp: b.maxHp, dmg: real, kind, by: { id: p.id, name: p.name } });
    if (b.hp <= 0) this.endBoss('win', now, out);
  }

  endBoss(result, now, out) {
    const b = this.boss;
    if (!b) return;
    this.boss = null;
    const top = [...b.dmg.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([id, dmg]) => {
        const p = this.players.get(id);
        return { id, name: p ? p.name : id, avatar: p ? p.avatar : '', dmg };
      });
    const bonus = result === 'win' ? Number(this.B.kazanincaHerkeseKg) || 0 : 0;
    if (bonus) this.everyone(bonus, null, out);
    out.push({ t: 'bossEnd', id: b.id, result, top, bonusKg: bonus });
    if (result === 'win') out.push({ t: 'toast', icon: '🐙', kind: 'boss', text: `Dev Ahtapot yenildi! Herkese +${fmtKg(bonus)} kg` });
    else if (result === 'escape') out.push({ t: 'toast', icon: '🐙', kind: 'boss', text: 'Dev Ahtapot kaçtı! Bir dahaki sefere daha hızlı!' });
    const auto = Number(this.B.otomatikDakika) || 0;
    this.nextAutoBossAt = auto > 0 ? now + auto * 60_000 : 0;
  }

  // ---------------------------------------------------------------- oyuncular

  getPlayer(user, now) {
    if (!user || !user.id) return null;
    const id = String(user.id).slice(0, 64);
    let p = this.players.get(id);
    if (!p) {
      p = this.blankPlayer(id, now);
      this.players.set(id, p);
      this.dirty = true;
    }
    const name = cleanText(user.name, MAX_NAME_CHARS);
    if (name && name !== p.name) { p.name = name; this.dirty = true; }
    if (user.avatar && user.avatar !== p.avatar) { p.avatar = String(user.avatar); this.dirty = true; }
    return p;
  }

  blankPlayer(id, now) {
    return {
      id, name: id, avatar: '',
      points: 0, coins: 0, likes: 0,
      hasFish: false, follows: false,
      firstSeen: now, lastActive: now,
      // oturumluk (kaydedilmez)
      onScreen: false, sessionShares: 0, sessionCoins: 0, shieldUntil: 0, safeUntil: 0, eatReadyAt: 0, lastDenyToast: 0,
    };
  }

  show(p, now, out, reason) {
    p.lastActive = now;
    if (p.onScreen) return false;
    const yeni = !p.hasFish; // ilk kez balığı geliyor (sesli: "Ece hamsi oldu!"); geri dönen değil
    p.onScreen = true;
    p.hasFish = true;
    this.dirty = true;
    out.push({ t: 'spawn', p: this.view(p), reason, yeni });
    this.enforceScreenLimit(p, out);
    return true;
  }

  /** Uzun süredir etkileşmeyenlerin balıkları ekrandan yüzüp çıkar: akvaryum kalabalıklaşmasın. */
  sendIdleAway(now, out) {
    const idleMs = (Number(this.R.sessizBalikDakika) || 0) * 60_000;
    if (idleMs <= 0) return;
    for (const p of this.players.values()) {
      if (!p.onScreen || p.bot || p.id === this.king || now < p.shieldUntil) continue;
      if (now - p.lastActive < idleMs) continue;
      p.onScreen = false;
      this.dirty = true;
      out.push({ t: 'despawn', id: p.id });
    }
  }

  enforceScreenLimit(keep, out) {
    const max = this.R.ekrandakiMaksimumBalik;
    const on = [...this.players.values()].filter((x) => x.onScreen);
    let extra = on.length - max;
    if (extra <= 0) return;
    // önce botlar, sonra en uzun süredir sessiz olan gider
    on.sort((a, b) => (Number(!!b.bot) - Number(!!a.bot)) || (a.lastActive - b.lastActive));
    for (const x of on) {
      if (extra <= 0) break;
      if (x === keep || x.id === this.king) continue; // kral ekrandan atılmaz
      x.onScreen = false;
      out.push({ t: 'despawn', id: x.id });
      extra -= 1;
    }
  }

  addPoints(p, pts, out, { quiet = false } = {}) {
    if (!pts) return;
    const before = this.tierIndex(p.points);
    p.points = Math.max(0, p.points + pts);
    this.dirty = true;
    const after = this.tierIndex(p.points);
    if (p.onScreen) {
      out.push({ t: 'update', p: this.view(p), gainKg: round1(pts / 10), quiet, tierUp: after > before });
    }
    if (after > before && p.onScreen) {
      // ad + tur: sesli okunur ("Efe balina oldu!")
      out.push({ t: 'toast', icon: '🎉', text: `${p.name} artık bir ${this.tiers[after].ad}!`, kind: 'tier', tier: after, id: p.id, ad: p.name, tur: this.tiers[after].ad });
    }
  }

  // Tür merdiveni kiloya göre: config'teki eşikler (eski adıyla "jeton") kilo olarak okunur.
  // Böylece jeton başına kilo artınca kimsenin türü düşmez; hediye atan türleri daha hızlı atlar.
  tierIndex(points) {
    const kg = points / 10;
    let idx = 0;
    for (let i = 0; i < this.tiers.length; i++) if (kg >= this.tiers[i].jeton) idx = i;
    return idx;
  }

  view(p) {
    const tier = this.tierIndex(p.points);
    const v = {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      kg: round1(p.points / 10),
      tier,
      sp: this.tiers[tier].tur,
      spName: this.tiers[tier].ad,
      shieldUntil: p.shieldUntil || 0,
      vip: this.vipLevel(p.sessionCoins),
    };
    if (p.bot) {
      v.bot = true;
      const dekor = this.tiers.find((x) => x.tur === p.dekorTur);
      if (dekor) { v.sp = dekor.tur; v.spName = dekor.ad; }
    }
    if (p.cins) v.cins = p.cins; // isim etiketinin rengi: erkek camgöbeği, kız pembe
    if (p.es && this.players.has(p.es)) { // sevgilisi: ekranda birbirinin etrafında döner, adının yanında çiftin kalbi
      const k = (p.kalp || 0) % KALPLER.length;
      v.es = p.es; v.kalp = KALPLER[k]; v.kalpRenk = KALP_RENK[k];
    }
    return v;
  }

  board(n = 5) {
    return [...this.players.values()]
      .filter((p) => p.hasFish && p.points > 0 && !p.bot)
      .sort((a, b) => b.points - a.points)
      .slice(0, n)
      .map((p) => {
        const v = this.view(p);
        return { id: v.id, name: v.name, avatar: v.avatar, kg: v.kg, sp: v.sp, spName: v.spName };
      });
  }

  boardIfChanged(out) {
    const top = this.board(EKRAN_SIRALAMA);
    const sig = top.map((x) => `${x.id}:${x.kg}:${x.name}:${x.avatar}`).join('|');
    if (sig !== this.lastBoardSig) {
      this.lastBoardSig = sig;
      out.push({ t: 'board', top });
    }
  }

  snapshot() {
    return {
      fish: [...this.players.values()].filter((p) => p.onScreen).map((p) => this.view(p)),
      board: this.board(EKRAN_SIRALAMA),
      ciftler: this.C.acik ? this.ciftler(EKRAN_SIRALAMA) : [],
      goal: { ...this.goal },
      king: this.kingView(),
      boss: this.bossView(),
      hunts: this.hunts.map((h) => ({ id: h.id, owner: h.ownerId ? { id: h.ownerId, name: h.ownerName } : null, until: h.endsAt })),
    };
  }

  stats() {
    let onScreen = 0;
    let withFish = 0;
    let bots = 0;
    for (const p of this.players.values()) {
      if (p.bot) { bots += 1; continue; } // botlar gerçek balık sayısına girmez
      if (p.onScreen) onScreen += 1;
      if (p.hasFish) withFish += 1;
    }
    return { onScreen, withFish, bots };
  }

  /** Ekrandaki balıkları kaldırır (kayıtlar durur, kişi tekrar etkileşince balığı geri gelir). */
  clearScreen() {
    for (const p of [...this.players.values()]) {
      if (p.bot) { this.players.delete(p.id); continue; } // botlar açıksa yavaş yavaş yeniden gelir
      p.onScreen = false;
      p.sessionShares = 0;
    }
    return [{ t: 'clear' }];
  }

  /** Her şeyi sıfırlar: tüm balıklar, sıralama, kral, av ve ahtapot silinir. */
  reset() {
    this.players.clear();
    this.giftAgg.clear();
    this.hunts = [];
    this.boss = null;
    this.king = null;
    this.goal = { progress: 0, target: this.R.begeniHedefi, level: 1 };
    this.lastBoardSig = '';
    this.teklifler.clear();
    this.ciftSayac = 0;
    this.lastCiftSig = '';
    this.dirty = true;
    return [
      { t: 'clear' }, { t: 'board', top: [] }, { t: 'ciftler', top: [] }, { t: 'goal', goal: { ...this.goal } },
      { t: 'king', king: null, changed: false }, { t: 'bossEnd', result: 'cancel', top: [] },
    ];
  }

  // ---------------------------------------------------------------- kayıt

  toJSON() {
    const players = [];
    for (const p of this.players.values()) {
      if (p.bot || !(p.hasFish || p.coins > 0 || p.likes > 0 || p.follows || p.cins)) continue; // botlar kaydedilmez
      players.push({
        id: p.id, name: p.name, avatar: p.avatar,
        points: Math.round(p.points * 100) / 100, coins: p.coins, likes: p.likes,
        hasFish: p.hasFish, follows: p.follows, firstSeen: p.firstSeen, lastActive: p.lastActive,
        ...(p.test ? { test: true } : {}), // panelin sahte test izleyicisi
        ...(p.cins ? { cins: p.cins } : {}),
        ...(p.es ? { es: p.es, kalp: p.kalp || 0 } : {}),
      });
    }
    // Oturum (kral, VIP jetonları, ekrandaki balıklar, kalkanlar): program yayın ortasında kapanıp açılırsa geri gelir
    const now = Date.now();
    const session = { at: now, king: this.king, coins: {}, onScreen: [], shields: {} };
    for (const p of this.players.values()) {
      if (p.bot) continue;
      if (p.sessionCoins > 0) session.coins[p.id] = p.sessionCoins;
      if (p.onScreen) session.onScreen.push(p.id);
      if (p.shieldUntil > now) session.shields[p.id] = p.shieldUntil;
    }
    return { surum: 1, kaydedildi: new Date(now).toISOString(), goal: this.goal, players, session, giftStats: this.giftStats };
  }

  load(data) {
    if (!data || !Array.isArray(data.players)) return;
    for (const s of data.players) {
      if (!s || !s.id) continue;
      const p = this.blankPlayer(String(s.id), Number(s.firstSeen) || Date.now());
      Object.assign(p, {
        name: cleanText(s.name, MAX_NAME_CHARS) || p.id,
        avatar: String(s.avatar || ''),
        points: Math.max(0, Number(s.points) || 0),
        coins: Math.max(0, Number(s.coins) || 0),
        likes: Math.max(0, Number(s.likes) || 0),
        hasFish: !!s.hasFish,
        follows: !!s.follows,
        lastActive: Number(s.lastActive) || p.firstSeen,
      });
      if (s.test) p.test = true;
      if (s.cins === 'erkek' || s.cins === 'kiz') p.cins = s.cins;
      if (s.es) { p.es = String(s.es); p.kalp = clampInt(s.kalp, 0, KALPLER.length - 1); }
      this.players.set(p.id, p);
    }
    // Çiftler iki taraflı olmalı: eşi kayıtta yoksa ya da başkasının eşiyse çift bozulur
    let enBuyukKalp = -1;
    for (const p of this.players.values()) {
      if (!p.es) continue;
      const q = this.players.get(p.es);
      if (!q || q.es !== p.id) { delete p.es; delete p.kalp; continue; }
      enBuyukKalp = Math.max(enBuyukKalp, p.kalp || 0);
    }
    this.ciftSayac = enBuyukKalp + 1;
    if (data.giftStats && typeof data.giftStats === 'object') {
      for (const [name, n] of Object.entries(data.giftStats)) {
        const v = Math.floor(Number(n));
        if (v > 0) this.giftStats[String(name).slice(0, 40)] = v;
      }
    }
    const g = data.goal;
    if (g && Number.isFinite(Number(g.target)) && Number(g.target) > 0) {
      this.goal = { progress: Math.max(0, Number(g.progress) || 0), target: Number(g.target), level: Number(g.level) || 1 };
    }
    // Son 20 dakika içinde kaydedilmiş oturum varsa aynı yayın devam ediyor demektir
    const s = data.session;
    const now = Date.now();
    if (s && Number(s.at) > 0 && now - Number(s.at) < SESSION_RESUME_MS) {
      for (const [id, coins] of Object.entries(s.coins || {})) {
        const p = this.players.get(id);
        if (p) p.sessionCoins = Math.max(0, Number(coins) || 0);
      }
      for (const id of s.onScreen || []) {
        const p = this.players.get(id);
        if (p && p.hasFish) p.onScreen = true;
      }
      for (const [id, until] of Object.entries(s.shields || {})) {
        const p = this.players.get(id);
        if (p && Number(until) > now) p.shieldUntil = Number(until);
      }
      if (s.king && this.players.get(s.king)?.sessionCoins > 0) this.king = s.king;
    }
  }
}

module.exports = { GameLogic, fmtKg, withDefaults, DEFAULTS, VIP_NAMES };
