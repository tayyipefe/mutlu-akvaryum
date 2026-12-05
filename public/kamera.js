// Kamera: akvaryumda bir balığa yumuşakça yakınlaşır, birkaç saniye takip eder, sonra geri çekilir.
//  - yeni düşen balık (ilk balığını alan izleyici)  - türü büyüyen balık ("Efe balina oldu!")
//  - arada bir (45-75 sn'de bir) rastgele bir balık
// Admini yakala, Dev Ahtapot ya da köpek balığı avı sürerken kamera geniş kalır (oyun görünsün).
// Hem tarayıcıda (window.Kamera) hem Node testlerinde (module.exports) çalışır.
(function (g) {
  'use strict';

  // oncelik: daha önemli yakınlaşma süreni keser; bekleme: aynı türden iki yakınlaşma arası en az (sn)
  const AYAR = {
    rastgele: { zoom: 1.45, sure: 4, oncelik: 1, bekleme: 0 },
    yeni: { zoom: 1.6, sure: 3.5, oncelik: 2, bekleme: 8 },
    buyudu: { zoom: 1.8, sure: 4, oncelik: 3, bekleme: 5 },
  };

  const BEKLET_SN = 15; // büyük an sürerken büyüyen balığa yakınlaşma en fazla bu kadar bekletilir

  /**
   * Dünya noktası (cx, cy) z kat büyütülünce ekranda (fx, fy) noktasına gelsin.
   * Akvaryumun dışı görünmesin diye merkez sınırlanır; z=1'de dönüşüm hiç kaydırmaz.
   * Dönüş: ctx.setTransform(a, 0, 0, a, e, f) için değerler.
   */
  function donusum(cx, cy, z, fx, fy, W, H) {
    const k = Math.max(1, Number(z) || 1);
    const x = Math.min(W - (W - fx) / k, Math.max(fx / k, cx));
    const y = Math.min(H - (H - fy) / k, Math.max(fy / k, cy));
    return { a: k, e: fx - x * k || 0, f: fy - y * k || 0 };
  }

  class Yonetmen {
    constructor({ rastgeleMin = 45, rastgeleMax = 75, ara = 1.5, rnd = Math.random } = {}) {
      this.rastgeleMin = rastgeleMin;
      this.rastgeleMax = rastgeleMax;
      this.ara = ara;            // iki yakınlaşma arasında geniş görüntü (sn)
      this.rnd = rnd;
      this.aktif = null;         // { tip, id, bit, zoom }
      this.bekleyen = null;      // { id, son }: büyük an bitince yakınlaşılacak büyüyen balık
      this.sonBitis = -Infinity;
      this.sonIstek = {};
      this.sonrakiRastgele = this.aralik();
    }

    aralik() { return this.rastgeleMin + this.rnd() * (this.rastgeleMax - this.rastgeleMin); }

    /** Bir balığa yakınlaşma isteği; yapılacaksa true. t: saniye */
    istek(tip, id, t) {
      const a = AYAR[tip];
      if (!a || !id) return false;
      const suren = this.aktif && this.aktif.bit > t ? this.aktif : null;
      if (suren && AYAR[suren.tip].oncelik >= a.oncelik) return false;
      const once = this.sonIstek[tip];
      if (once !== undefined && t - once < a.bekleme) return false;
      if (!suren && tip !== 'buyudu' && t - this.sonBitis < this.ara) return false;
      this.sonIstek[tip] = t;
      this.aktif = { tip, id, bit: t + a.sure, zoom: a.zoom };
      return true;
    }

    /**
     * Her karede: o an hangi balığa ne kadar yakınlaşılacağı ({ id, zoom }) ya da null (geniş görüntü).
     * o: { acik, mesgul, varMi(id), rastgele() → id | null }
     */
    kare(t, o = {}) {
      if (!o.acik || o.mesgul) {
        if (this.aktif) {
          // büyük an (balina, av, admini yakala) sürerken büyüyen balık bekletilir: o an bitince yakınlaşılır
          if (o.acik && this.aktif.tip === 'buyudu' && !this.bekleyen) this.bekleyen = { id: this.aktif.id, son: t + BEKLET_SN };
          this.aktif = null; this.sonBitis = t;
        }
        if (!o.acik) this.bekleyen = null;
        if (t >= this.sonrakiRastgele) this.sonrakiRastgele = t + this.aralik();
        return null;
      }
      const varMi = o.varMi || (() => true);
      if (this.bekleyen && !this.aktif) {
        const b = this.bekleyen; this.bekleyen = null;
        if (t <= b.son && varMi(b.id)) this.aktif = { tip: 'buyudu', id: b.id, bit: t + AYAR.buyudu.sure, zoom: AYAR.buyudu.zoom };
      }
      if (this.aktif && (t >= this.aktif.bit || !varMi(this.aktif.id))) { this.aktif = null; this.sonBitis = t; }
      if (!this.aktif && t >= this.sonrakiRastgele) {
        this.sonrakiRastgele = t + this.aralik();
        const id = o.rastgele ? o.rastgele() : null;
        if (id && t - this.sonBitis >= this.ara) {
          this.aktif = { tip: 'rastgele', id, bit: t + AYAR.rastgele.sure, zoom: AYAR.rastgele.zoom };
        }
      }
      return this.aktif ? { id: this.aktif.id, zoom: this.aktif.zoom } : null;
    }
  }

  const api = { AYAR, donusum, Yonetmen };
  g.Kamera = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
