'use strict';
// Yorum okuma (yapay zeka modu): izleyicinin yorumu Emel'in sesiyle "Ece: merhaba" diye okunur.
// Okunmaz: komutlar (!ye, !yakala…), tek başına "kız"/"erkek", link, telefon numarası, emoji/çok kısa yorum, küfür ve hakaret,
// yayıncının kendi yorumu, aynı kişinin aynı yorumu (60 sn). Kalabalıkta en fazla 3 yorum bekler (eskisi atılır),
// 20 sn'den eski yorum okunmaz, aynı kişi en fazla 20 sn'de bir okunur, bir ses bitmeden sıradaki okunmaz.

const SIRA_MAX = 3;
const BAYAT_MS = 20_000;
const KISI_MS = 20_000;
const AYNI_MS = 60_000;
const HARF_SN = 13;      // okuma hızı tahmini: saniyede ~13 harf
const ARA_MS = 800;      // iki ses arası
const KESME = 100;
const ISIM = 20;

const HARF = { ı: 'i', ş: 's', ç: 'c', ğ: 'g', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u' };
const norm = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/[ışçğöüâîû]/g, (c) => HARF[c] || c);
const tekle = (s) => s.replace(/(\p{L})\1+/gu, '$1'); // "siiiktir" → "siktir"

// Küfür ve hakaret kökleri (normalize + tekrar eden harf teklenmiş). Kısa olanlar sadece tam kelime olarak sayılır;
// uzun olanlar kelimenin başında geçince. "sıkıldım", "anana selam", "amca", "piknik" gibi masum kelimeler yakalanmasın diye
// "sik", "got", "anan" gibi çok kısa kökler bilerek yok.
const TAM = ['amk', 'aq', 'amq', 'oc', 'pic', 'ibne', 'anani', 'ananin', 'amcik', 'pust', 'gavat'].map(tekle);
const BAS = ['siktir', 'sikerim', 'sikeyim', 'sikim', 'sikik', 'orospu', 'orosbu', 'yarrak', 'yarak', 'pezevenk', 'kahpe', 'kaltak',
  'serefsiz', 'dalyarak', 'amina', 'amini', 'gotveren', 'ibnelik'].map(tekle);

function kelimeler(text) {
  const parcalar = norm(text).split(/[^\p{L}]+/u).filter(Boolean);
  const out = [];
  let tekliler = '';
  for (const p of parcalar) { // "s.i.k.t.i.r", "S İ K T İ R": tek harfler birleştirilip bir kelime sayılır
    if (p.length === 1) { tekliler += p; continue; }
    if (tekliler.length >= 3) out.push(tekliler);
    tekliler = '';
    out.push(p);
  }
  if (tekliler.length >= 3) out.push(tekliler);
  return out.map(tekle);
}

function kufurMu(text) {
  return kelimeler(text).some((k) => TAM.includes(k) || BAS.some((b) => k.startsWith(b)));
}

const LINK = /(https?:\/\/|www\.)|\b[\w-]+\.(com|net|org|tr|io|ly|gg|me|co|app|link|xyz)\b/i;

/** Okunacak temiz metin; okunmayacaksa null. */
function okunacakMetin(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s || s.startsWith('!')) return null;
  if (/^(kız|kiz|erkek)$/i.test(s)) return null;
  if (LINK.test(s)) return null;
  if ((s.match(/\d/g) || []).length >= 7) return null; // telefon numarası
  if ((s.match(/\p{L}/gu) || []).length < 2) return null; // emoji / tek harf
  if (kufurMu(s)) return null;
  if (s.length <= KESME) return s;
  const kes = s.lastIndexOf(' ', KESME);
  return (kes > 40 ? s.slice(0, kes) : s.slice(0, KESME)).trim();
}

class YorumOkuyucu {
  constructor({ yayinci = '' } = {}) {
    this.yayinciAyarla(yayinci);
    this.sira = [];            // [{ metin, at }]
    this.kisi = new Map();     // id → { at, metinler: Map(metin → at) }
    this.sesBitis = -Infinity; // oyun ekranında çalan son sesin tahmini bitişi
  }

  /** Yayıncının TikTok kullanıcı adı (panelden değişebilir): kendi yorumları okunmaz */
  yayinciAyarla(ad) { this.yayinci = norm(ad).replace(/^@/, ''); }

  /** Yorum sıraya girdiyse true. */
  ekle(ev, now = Date.now()) {
    if (!ev || ev.type !== 'chat' || !ev.user) return false;
    const id = String(ev.user.id || '');
    if (!id) return false;
    if (this.yayinci && norm(id).replace(/^@/, '') === this.yayinci) return false;
    const metin = okunacakMetin(ev.text);
    if (!metin) return false;
    const anahtar = norm(metin);
    const k = this.kisi.get(id) || { at: -Infinity, metinler: new Map() };
    for (const [m, at] of k.metinler) if (now - at >= AYNI_MS) k.metinler.delete(m);
    if (now - k.at < KISI_MS || k.metinler.has(anahtar)) return false;
    k.at = now;
    k.metinler.set(anahtar, now);
    this.kisi.set(id, k);
    if (this.kisi.size > 500) this.kisi.delete(this.kisi.keys().next().value);
    const ad = Array.from(String(ev.user.name || id).trim() || id).slice(0, ISIM).join('');
    this.sira.push({ metin: `${ad}: ${metin}`, at: now });
    while (this.sira.length > SIRA_MAX) this.sira.shift();
    return true;
  }

  /** Oyun ekranına başka bir ses gitti (duyuru, karşılama, "balina oldu"): bitene kadar yorum okunmaz. */
  sesGitti(text, now = Date.now()) {
    const sure = (Array.from(String(text || '')).length / HARF_SN) * 1000 + ARA_MS;
    this.sesBitis = Math.max(this.sesBitis, now) + sure;
  }

  /** Şimdi okunacak yorum ("İsim: yorum") ya da null. */
  siradaki(now = Date.now()) {
    if (now < this.sesBitis) return null;
    while (this.sira.length && now - this.sira[0].at > BAYAT_MS) this.sira.shift();
    const y = this.sira.shift();
    if (!y) return null;
    this.sesGitti(y.metin, now);
    return y.metin;
  }

  temizle() { this.sira = []; }
}

module.exports = { okunacakMetin, kufurMu, YorumOkuyucu };
