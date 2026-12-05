'use strict';
// Sesli anlar: balık tür değiştirince ya da yeni balık gelince yapay zeka sesiyle (Edge'in doğal Türkçe sesi)
// "Efe balina oldu!" der. Yayın gürültüye boğulmasın diye en fazla 6 sn'de bir konuşur; Ahtapot ve üstü
// türler nadir ve büyük an olduğu için beklemeden söylenir.

const BEKLEME_MS = 6000;
const BUYUK_TUR = 8; // tür merdiveninde Ahtapot ve üstü

const kucuk = (s) => String(s || '').toLocaleLowerCase('tr-TR');

class SesliAnlar {
  constructor({ bekleme = BEKLEME_MS, buyukTur = BUYUK_TUR } = {}) {
    this.bekleme = bekleme;
    this.buyukTur = buyukTur;
    this.son = -Infinity;
  }

  /** Oyun mesajı söylenecek bir an mı? Söylenecekse metni, değilse null döner. */
  metin(o, now = Date.now()) {
    if (!o) return null;
    let ad = ''; let tur = ''; let buyuk = false;
    if (o.t === 'toast' && o.kind === 'tier' && o.ad && o.tur) {
      ad = o.ad; tur = o.tur; buyuk = Number(o.tier) >= this.buyukTur;
    } else if (o.t === 'spawn' && o.yeni && o.p && !o.p.bot && o.p.name && o.p.spName) {
      ad = o.p.name; tur = o.p.spName;
    } else {
      return null;
    }
    if (!buyuk && now - this.son < this.bekleme) return null;
    this.son = now;
    return `${ad} ${kucuk(tur)} oldu!`;
  }
}

function yakalaBaslaSesi(odulKg) {
  return `Admini yakala başladı! Yorumlara yakala yaz, yakalayan ${odulKg} kilo kazanır!`;
}

module.exports = { SesliAnlar, yakalaBaslaSesi, BEKLEME_MS };
