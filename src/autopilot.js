'use strict';

/**
 * Yapay zeka modu (otomatik pilot): basit kurallarla yayını canlı tutar.
 *  - ~2,5 dakikada bir ekrana kısa duyuru yazar: beğeni / yorum / takip / paylaşım ipuçları, kral, en büyük balık.
 *    HEDİYE İSTEMEZ (TikTok mekanik hediye istemeyi cezalandırıyor).
 *  - Belli aralıklarla Dev Ahtapot (canı o anki beğeni hızına göre, yenilebilsin diye) ve festival başlatır.
 *  - Yayın sessizleşince izleyicileri dürten bir duyuru atar (en fazla 3 dakikada bir).
 * Yayıncının yerine geçmez: TikTok başında kimsenin olmadığı yayınları kısıtlayabilir.
 */

// Gece Neon: Dev Ahtapot ve festival kaldırıldı; ayardan (otomatik.ahtapot / otomatik.festival: true) yeniden açılabilir
const AUTO_DEFAULTS = { acik: false, duyuruSaniye: 150, ahtapot: false, ahtapotDakika: 12, festival: false, festivalDakika: 20, sessizSaniye: 90 };

// Panelde 4 mod (otomatik.mod). Sakin: sadece yorum okur · Normal: + ipucu ve sessizlikte dürtme · Şov: + kendiliğinden oyun anları
const MODLAR = { kapali: 'Kapalı', sakin: 'Sakin', normal: 'Normal', sov: 'Şov' };
const SOV_ARA_MS = 3 * 60_000;   // iki Şov anı arası en az
const CIFT_YAZI = '💞 Yoruma !@isim yaz, ikiniz de yazarsanız çift olursunuz!';
const CIFT_SES = 'Sevdiğin birinin adını yoruma yaz, o da senin adını yazarsa çift olursunuz!';
const emojisiz = (s) => String(s || '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim();
const FIRST_ANNOUNCE_MS = 20_000;
const NUDGE_GAP_MS = 3 * 60_000;
const LIKE_WINDOW_MS = 5 * 60_000;

const NUDGES = [
  '😴 Akvaryum çok sessiz... Beğenilerle balıkları uyandır! ❤️',
  '🐟 Balıklar seni bekliyor! Bir yorum yaz, balığın konuşsun 💬',
  '❤️ Ekrana dokun: her beğeni balığını büyütür!',
];

const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('tr-TR');

class AutoPilot {
  /** deps.yakala: { aktif(), baslat(now) } — Şov modu Admini yakala turunu başlatabilsin */
  constructor(logic, cfg = {}, now = Date.now(), deps = {}) {
    this.logic = logic;
    this.deps = deps || {};
    this.buyukAnBitis = 0;    // balina geçişi gibi büyük anlar bitene kadar Şov anı yok
    this.cfg = { ...AUTO_DEFAULTS, ...(cfg || {}) };
    this.random = Math.random;
    this.likes = [];          // [zaman, adet]: son 5 dakikanın gerçek beğenileri (beğeni hızı için)
    this.lastInteractAt = now;
    this.notes = [];          // panele yazılacak satırlar
    this.tipsPaused = false;  // 🔁 sürekli duyuru açıkken ipuçlarını o yazar (üst üste binmesin); dürtme sürer
    this.on = false;
    this.mod = 'kapali';
    // eski ayar dosyası: mod yok, acik: true → Normal
    this.setMod(MODLAR[this.cfg.mod] ? this.cfg.mod : (this.cfg.acik ? 'normal' : 'kapali'), now);
  }

  /** Panelin eski "Yayını yapay zekaya bırak" düğmesi: açık = Normal */
  setOn(on, now = Date.now()) {
    this.setMod(on ? 'normal' : 'kapali', now);
  }

  setMod(mod, now = Date.now()) {
    this.mod = Object.prototype.hasOwnProperty.call(MODLAR, mod) ? mod : 'kapali';
    this.on = this.mod !== 'kapali';
    // Şov anlarının zamanları: yıldız ~6 dk, çift teşviki ~8 dk, Admini yakala 10-12 dk
    this.sov = this.mod === 'sov'
      ? { yildiz: now + this.aralik(6), cift: now + this.aralik(8), yakala: now + (10 + this.random() * 2) * 60_000, son: -Infinity }
      : null;
    if (!this.on) return;
    const c = this.cfg;
    this.nextAnnounceAt = now + FIRST_ANNOUNCE_MS;
    this.nextBossAt = now + c.ahtapotDakika * 60_000;
    this.nextFestivalAt = now + c.festivalDakika * 60_000;
    this.lastNudgeAt = now;
    this.tip = 0;
  }

  /** Gerçek TikTok olayları (test olayları buraya gelmez). */
  note(ev, now = Date.now()) {
    if (!ev || !ev.type) return;
    if (ev.type === 'like') {
      this.likes.push([now, Math.max(0, Number(ev.count) || 0)]);
      if (this.likes.length > 5000) this.likes.splice(0, this.likes.length - 5000);
    }
    if (ev.type !== 'join') this.lastInteractAt = now;
  }

  likesPerMin(now) {
    while (this.likes.length && this.likes[0][0] < now - LIKE_WINDOW_MS) this.likes.shift();
    if (!this.likes.length) return 0;
    const total = this.likes.reduce((a, x) => a + x[1], 0);
    return total / Math.max(1, (now - this.likes[0][0]) / 60_000);
  }

  /** Ahtapotun canı: süresi boyunca gelecek beğenilerin ~%70'i kadar (yenilebilsin ama kolay olmasın). */
  bossHp(now) {
    const B = this.logic.B;
    const hp = this.likesPerMin(now) * ((Number(B.sureSaniye) || 180) / 60) * (Number(B.begeniHasari) || 1) * 0.7;
    return Math.max(200, Math.min(20_000, Math.round(hp / 50) * 50));
  }

  tips() {
    const L = this.logic;
    const R = L.R;
    const list = [`❤️ ${R.baliginGelmesiIcinBegeni} beğeni = kendi balığın! Akvaryuma katıl 🐠`];
    if (L.E.acik) list.push('😋 Yoruma "!ye @isim" yaz, senden küçük balığı ısır!');
    list.push(`💙 Takip et +${nf1.format(R.takipPuani / 10)} kg · 🔁 Paylaş +${nf1.format(R.paylasimPuani / 10)} kg!`);
    if (R.festival !== false) list.push(`🎯 Beğeni hedefine ${nf0.format(Math.max(0, L.goal.target - L.goal.progress))} kaldı! Dolunca festival 🎉`);
    const king = L.kingView();
    if (king) list.push(`👑 Akvaryumun kralı: ${king.name}!`);
    const top = L.board(1)[0];
    if (top) list.push(`🏆 En büyük balık: ${top.name} (${nf1.format(top.kg)} kg)`);
    list.push('💬 "!balık" yaz, balığının türünü ve kilosunu gör!');
    return list;
  }

  /** Yorumlar sesli okunsun mu (Sakin, Normal, Şov) */
  yorumOku() { return this.on; }

  tick(now = Date.now()) {
    if (!this.on || this.mod === 'sakin') return [];
    const L = this.logic;
    const c = this.cfg;
    const out = [];
    const realFish = L.stats().onScreen;

    if (c.ahtapot && now >= this.nextBossAt) {
      this.nextBossAt = now + c.ahtapotDakika * 60_000;
      if (!L.boss && !L.hunts.length && realFish >= 2) {
        const hp = this.bossHp(now);
        out.push(...L.startBoss(now, hp));
        this.notes.push(`🧠 Yapay zeka: Dev Ahtapot başlatıldı (can ${nf0.format(hp)}, beğeni hızına göre)`);
        return out;
      }
    }
    if (c.festival && L.R.festival !== false && now >= this.nextFestivalAt) {
      this.nextFestivalAt = now + c.festivalDakika * 60_000;
      if (!L.boss && realFish >= 1) {
        out.push(...L.festival());
        this.notes.push('🧠 Yapay zeka: festival yapıldı');
        return out;
      }
    }
    if (L.boss) return out; // ahtapot savaşı sürerken ekranı duyuruyla doldurma

    if (this.mod === 'sov') {
      const an = this.sovAni(now);
      if (an.length) return an;
    }

    if (now - this.lastInteractAt >= c.sessizSaniye * 1000 && now - this.lastNudgeAt >= NUDGE_GAP_MS) {
      this.lastNudgeAt = now;
      this.nextAnnounceAt = Math.max(this.nextAnnounceAt, now + 60_000);
      const durt = NUDGES[Math.floor(this.random() * NUDGES.length)];
      return this.announce(durt, out, emojisiz(durt)); // dürtme Ahmet'in sesiyle de okunur
    }
    if (now >= this.nextAnnounceAt) {
      this.nextAnnounceAt = now + c.duyuruSaniye * 1000 * (0.8 + this.random() * 0.4);
      if (this.tipsPaused) return out;
      const list = this.tips();
      return this.announce(list[this.tip++ % list.length], out);
    }
    return out;
  }

  aralik(dk) { return dk * 60_000 * (0.9 + this.random() * 0.2); }

  /** Balina geçişi gibi büyük bir an: bitene kadar Şov anı başlatılmaz (sunucu çağırır) */
  buyukAn(now = Date.now(), ms = 15_000) {
    this.buyukAnBitis = Math.max(this.buyukAnBitis, now + ms);
  }

  mesgul(now) {
    const L = this.logic;
    return !!L.boss || L.hunts.length > 0 || !!(this.deps.yakala && this.deps.yakala.aktif()) || now < this.buyukAnBitis;
  }

  /** Şov modu: zamanı gelen oyun anı (en çok geciken önce). Şartı tutmayan 1 dk sonra yeniden denenir. */
  sovAni(now) {
    const s = this.sov;
    if (!s || this.mesgul(now) || now - s.son < SOV_ARA_MS) return [];
    const balik = [...this.logic.players.values()].filter((p) => p.onScreen && !p.bot);
    const sirada = ['yakala', 'yildiz', 'cift'].filter((k) => now >= s[k]).sort((a, b) => s[a] - s[b]);
    for (const k of sirada) {
      const out = k === 'yakala' ? this.sovYakala(now, balik) : k === 'yildiz' ? this.sovYildiz(balik) : this.sovCift(balik);
      if (out && out.length) {
        s.son = now;
        s[k] = now + (k === 'yakala' ? (10 + this.random() * 2) * 60_000 : this.aralik(k === 'yildiz' ? 6 : 8));
        return out;
      }
      s[k] = now + 60_000;
    }
    return [];
  }

  sovYildiz(balik) {
    if (!balik.length) return null;
    const p = balik.reduce((a, b) => (b.points > a.points ? b : a));
    const v = this.logic.view(p);
    const kg = v.kg >= 10 ? nf0.format(Math.round(v.kg)) : nf1.format(v.kg);
    const sesli = `Akvaryumun yıldızı ${v.name}: ${kg} kiloluk ${String(v.spName).toLocaleLowerCase('tr-TR')}!`;
    this.notes.push(`🧠 Şov: ⭐ günün yıldızı → ${v.name}`);
    return [{ t: 'spotlight', p: v, sesli }];
  }

  sovCift(balik) {
    const C = this.logic.C;
    if ((C && C.acik === false) || balik.length < 4 || this.logic.ciftler(99).length >= 2) return null;
    const out = [];
    this.announce(CIFT_YAZI, out, CIFT_SES);
    this.notes.push('🧠 Şov: 💞 çift olmaya teşvik');
    return out;
  }

  sovYakala(now, balik) {
    if (balik.length < 3 || !this.deps.yakala) return null;
    const out = this.deps.yakala.baslat(now) || [];
    if (out.length) this.notes.push('🧠 Şov: 🎯 Admini yakala başlatıldı');
    return out;
  }

  /** sesli: verilirse sunucu bunu Ahmet'in sesiyle de okutur */
  announce(text, out, sesli = '') {
    out.push(sesli ? { t: 'announce', text, auto: true, sesli } : { t: 'announce', text, auto: true });
    this.notes.push(`🧠 Yapay zeka duyurusu: ${text}`);
    return out;
  }

  drainNotes() {
    const n = this.notes;
    this.notes = [];
    return n;
  }
}

module.exports = { AutoPilot, AUTO_DEFAULTS, NUDGES, MODLAR };
