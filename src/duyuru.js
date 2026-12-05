'use strict';

/**
 * Sürekli duyuru (panelde 🎛️ Yayın kontrolü → 🔁 Sürekli duyuru): kendi kendine, sırayla izleyicilere ne yapacaklarını söyler.
 *  - 📰 Kayan yazı: üstte, başlığın yerinde haber bandı gibi bütün bilgiler sürekli akar.
 *  - 📝 Ortaya yazar (kendi sıklığıyla; kayan yazı varken seyrek, varsayılan 2 dk) ve/veya 🗣️ sesli okur (kendi sıklığıyla;
 *    ücretsiz Edge sesi, varsayılan erkek sesi). Kayan yazı kapalıysa okunan duyuru ortada altyazı gibi de görünür.
 *  - Oyun bilgileri kuralların o anki sayılarıyla yazılır: kalp → balık, takip / paylaşım kilosu, !ye, !balık, beğeni hedefi,
 *    kral, en büyük balık, sessiz balık. Her bilginin okunmak için ayrı yazılmış hali var (emoji, "!ye @isim" okunmaz).
 *    En önemlisi (kalp → balık) her üç duyurudan birinde tekrar gelir.
 *    HEDİYE İSTEMEZ: TikTok sürekli hediye isteyen yayınları kısıtlayabiliyor; hediyelerin ne verdiği zaten ekrandaki kartlarda.
 *  - Yayıncının kendi mesajları (her satır bir duyuru) oyun bilgileriyle dönüşümlü gelir; okunurken emoji ve işaretler atılır.
 *  - Dev Ahtapot savaşında susar (ekran zaten dolu).
 * Oyun ekranı yazıyı ~9 sn gösterir; hediye / hoş geldin kartı ya da büyük an ekrandayken otomatik yazıyı biraz bekletir.
 * Sesler (hoş geldin + duyuru) oyun ekranında sırayla okunur, üst üste binmez.
 */

const { speakableName } = require('./voice');

// kayan: üstte haber bandı gibi sürekli akan bilgi yazısı · ekran/saniye: ortadaki büyük yazı (kayan yazı varken seyrek)
const DUYURU_DEFAULTS = { acik: true, kayan: false, saniye: 120, ekran: true, sesli: true, sesliSaniye: 60, sesAdi: '', bilgi: true, mesajlar: [] };
const KAYAN_KONTROL_MS = 10_000; // kayan yazının içeriği (kral, hedef...) en fazla 10 sn'de bir yenilenir
const KAYAN_KARSILAMA = "🐠 Mutlu Akvaryum'a hoş geldin!";
const SANIYE_MIN = 15;
const SANIYE_MAX = 600;
const SESLI_MIN = 20;
const SESLI_MAX = 900;
const MAX_MESAJ = 30;
const MAX_UZUNLUK = 120;
const ILK_GECIKME_MS = 5000;      // açılınca ilk yazı kısa süre sonra gelsin
const ILK_SES_GECIKME_MS = 15_000; // ilk sesli okuma biraz sonra (açılışta üst üste olmasın)

const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('tr-TR');
const kisalt = (s, n) => { const a = [...String(s || '')]; return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join(''); };
const sayi = (x) => String(Math.round(Number(x) || 0)); // okunacak sayı: ayraçsız ("2300" → "iki bin üç yüz")
const ondalik = (x) => nf1.format(Number(x) || 0);     // "2,5" → "iki virgül beş"

/** Kendi mesajları: dizi ya da satır satır metin → boşlukları toplanmış, tekrarsız, en fazla 30 × 120 karakter. */
function temizMesajlar(list) {
  const arr = Array.isArray(list) ? list : String(list ?? '').split(/\r?\n/);
  const out = [];
  for (const s of arr) {
    const t = kisalt(String(s ?? '').replace(/\s+/g, ' ').trim(), MAX_UZUNLUK);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= MAX_MESAJ) break;
  }
  return out;
}

const sinirla = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

/** config.json / panelden gelen ayarı güvenli hale getirir (eksikler varsayılanla dolar). */
function duyuruAyari(c) {
  const x = { ...DUYURU_DEFAULTS, ...(c && typeof c === 'object' ? c : {}) };
  return {
    acik: !!x.acik,
    kayan: x.kayan !== false,
    saniye: sinirla(x.saniye, SANIYE_MIN, SANIYE_MAX, DUYURU_DEFAULTS.saniye),
    ekran: x.ekran !== false,
    sesli: x.sesli !== false,
    sesliSaniye: sinirla(x.sesliSaniye, SESLI_MIN, SESLI_MAX, DUYURU_DEFAULTS.sesliSaniye),
    sesAdi: String(x.sesAdi || '').slice(0, 120),
    bilgi: x.bilgi !== false,
    mesajlar: temizMesajlar(x.mesajlar),
  };
}

/** Yazıyı okunacak hale getirir: emoji ve işaretler atılır, "!ye" → "ünlem ye", "@ali" → "ali", "+5 kg" → "artı 5 kilo". */
function sesliHali(text) {
  return String(text || '')
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, ' ')
    .replace(/(^|[\s"'(])!(\p{L}+)/gu, '$1ünlem $2')
    .replace(/@(\p{L}[\p{L}\p{N}_.]*)/gu, '$1')
    .replace(/\+\s?(\d)/g, 'artı $1')
    .replace(/(\d)\s*kg\b/gi, '$1 kilo')
    .replace(/\s*[·•|]\s*/g, ', ')
    .replace(/[#*_~<>[\]{}"]/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Oyunun o anki kurallarından ve durumundan bilgi mesajları: { yazi (ekran), ses (okunacak) }; ilki en önemlisi. */
function bilgiler(L) {
  const R = L.R;
  const need = Number(R.baliginGelmesiIcinBegeni) || 0;
  const list = [{ yazi: `❤️ ${nf0.format(need)} kalp at, balığın akvaryuma düşsün! 🐠`, ses: `${sayi(need)} kalp at, balığın akvaryuma düşsün!` }];
  const takip = (Number(R.takipPuani) || 0) / 10;
  const paylas = (Number(R.paylasimPuani) || 0) / 10;
  if (takip > 0 && paylas > 0) {
    list.push({ yazi: `💙 Takip et +${nf1.format(takip)} kg · 🔁 Paylaş +${nf1.format(paylas)} kg!`, ses: `Takip eden ${ondalik(takip)} kilo, yayını paylaşan ${ondalik(paylas)} kilo kazanır!` });
  } else if (takip > 0) {
    list.push({ yazi: `💙 Takip edenin balığına +${nf1.format(takip)} kg!`, ses: `Takip edenin balığı ${ondalik(takip)} kilo büyür!` });
  } else if (paylas > 0) {
    list.push({ yazi: `🔁 Yayını paylaşana +${nf1.format(paylas)} kg!`, ses: `Yayını paylaşan ${ondalik(paylas)} kilo kazanır!` });
  }
  if (L.E.acik) list.push({ yazi: '😋 Yoruma "!ye @isim" yaz, senden küçük balığı ısır!', ses: 'Yoruma ünlem ye ve birinin adını yaz, senden küçük balığı ısır!' });
  if (!L.C || L.C.acik !== false) {
    list.push({ yazi: '💌 Yoruma "!@isim" yaz, aşk teklif et! İkiniz de yazarsanız çift olursunuz 💞', ses: 'Yoruma ünlem, et işareti ve birinin adını yaz, aşk teklif et. İkiniz de yazarsanız çift olursunuz!' });
  }
  list.push({ yazi: '🎀 Yoruma sadece "erkek" ya da "kız" yaz, balığının etiketi renklensin!', ses: 'Yoruma sadece erkek ya da kız yaz, balığının etiketi renklensin!' });
  const fish = L.stats().onScreen;
  if (fish >= 3) {
    list.push({ yazi: `🐟 Akvaryumda ${nf0.format(fish)} balık yüzüyor. Seninki nerede? ${nf0.format(need)} kalp yeter!`, ses: `Akvaryumda ${sayi(fish)} balık yüzüyor. Seninki nerede? ${sayi(need)} kalp yeter!` });
  }
  const kalan = Math.max(0, (Number(L.goal.target) || 0) - (Number(L.goal.progress) || 0));
  if (kalan > 0 && L.R.festival !== false) list.push({ yazi: `🎯 Beğeni hedefine ${nf0.format(kalan)} kaldı! Dolunca festival 🎉`, ses: `Beğeni hedefine ${sayi(kalan)} kaldı, dolunca festival var!` });
  const king = L.kingView();
  if (king) {
    const n = speakableName(king.name);
    list.push({ yazi: `👑 Akvaryumun kralı: ${kisalt(king.name, 20)}!`, ses: n ? `Akvaryumun kralı ${n}!` : 'Akvaryumun bir kralı var, ekranda!' });
  }
  const top = L.board(1)[0];
  if (top) {
    const n = speakableName(top.name);
    list.push({ yazi: `🏆 En büyük balık: ${kisalt(top.name, 20)} (${nf1.format(top.kg)} kg)`, ses: n ? `En büyük balık ${n}, ${sayi(top.kg)} kilo!` : `En büyük balık ${sayi(top.kg)} kilo!` });
  }
  list.push({ yazi: '💬 "!balık" yaz, balığının türünü ve kilosunu gör!', ses: 'Yoruma ünlem balık yaz, balığının türünü ve kilosunu gör!' });
  const idle = Number(R.sessizBalikDakika) || 0;
  if (idle > 0) list.push({ yazi: `⏳ ${nf0.format(idle)} dk sessiz kalan balık yüzüp gider. Yorum yaz ya da beğen, geri gelsin!`, ses: `${sayi(idle)} dakika sessiz kalan balık yüzüp gider. Yorum yaz ya da beğen, geri gelsin!` });
  return list;
}

/** Ekranda görünen bilgi mesajları (panel önizlemesi). */
function bilgiMesajlari(L) {
  return bilgiler(L).map((x) => x.yazi);
}

/** Bilgi döngüsü: en önemli mesaj her üç duyurudan birinde tekrar gelir (yeni gelenler hemen öğrensin). */
function bilgiDongusu(list) {
  if (list.length <= 2) return list.slice();
  const [ana, ...rest] = list;
  const out = [];
  for (let i = 0; i < rest.length; i += 2) out.push(ana, ...rest.slice(i, i + 2));
  return out;
}

class Duyurucu {
  /** getCfg: () => config.duyuru (duyuruAyari'ndan geçmiş); panelden değişince hemen geçerli olur. */
  constructor(logic, getCfg, now = Date.now()) {
    this.logic = logic;
    this.getCfg = getCfg;
    // Yazı ve ses ayrı sırayla döner: sesli okunanlar da "kalp at" ile başlar ve her üç okumadan birinde tekrar eder
    this.kanallar = { yazi: { sira: 0, iBilgi: 0, iKendi: 0 }, ses: { sira: 0, iBilgi: 0, iKendi: 0 } };
    this.nextKayanAt = now;
    this.kayanSig = '';
    this.restart(now);
    this.son = null;    // { text, at, sesli }: panelde "son otomatik duyuru"
  }

  /** Açılınca ya da sıklık değişince sayaçlar baştan başlar. */
  restart(now = Date.now()) {
    this.nextAt = now + ILK_GECIKME_MS;
    this.nextSesAt = now + ILK_SES_GECIKME_MS;
  }

  /** Panelde önizleme: sırayla ne yazılacak. */
  onizleme() {
    const c = this.getCfg();
    return { bilgi: c.bilgi ? bilgiMesajlari(this.logic) : [], kendi: c.mesajlar };
  }

  /** Sıradaki duyuru: { yazi, ses } (oyun bilgileri ve kendi mesajları dönüşümlü). kanal: 'yazi' | 'ses' (ayrı sıralar). */
  siradaki(kanal = 'yazi') {
    const k = this.kanallar[kanal];
    const c = this.getCfg();
    const dongu = bilgiDongusu(c.bilgi ? bilgiler(this.logic) : []);
    const kendi = c.mesajlar;
    if (!dongu.length && !kendi.length) return null;
    const kendiSirasi = kendi.length > 0 && (!dongu.length || k.sira % 2 === 1);
    k.sira++;
    if (kendiSirasi) { const yazi = kendi[k.iKendi++ % kendi.length]; return { yazi, ses: sesliHali(yazi) }; }
    return dongu[k.iBilgi++ % dongu.length];
  }

  /** Üstteki kayan yazı: açık mı, hangi yazılar akacak (karşılama + oyun bilgileri + kendi mesajları). */
  kayanDurum() {
    const c = this.getCfg();
    const acik = !!(c.acik && c.kayan);
    const items = acik ? [...(c.bilgi ? bilgiMesajlari(this.logic) : []), ...c.mesajlar] : [];
    return { acik: acik && items.length > 0, items: items.length ? [KAYAN_KARSILAMA, ...items] : [] };
  }

  /** Kayan yazı değiştiyse (en fazla 10 sn'de bir bakılır) oyun ekranlarına yeni hali; zorla: panelden ayar değişince hemen. */
  kayanGuncelle(now = Date.now(), zorla = false) {
    if (!zorla && now < this.nextKayanAt) return [];
    this.nextKayanAt = now + KAYAN_KONTROL_MS;
    const d = this.kayanDurum();
    const sig = JSON.stringify(d);
    if (!zorla && sig === this.kayanSig) return [];
    this.kayanSig = sig;
    return [{ t: 'kayan', ...d }];
  }

  tick(now = Date.now()) {
    const c = this.getCfg();
    const out = this.kayanGuncelle(now);
    if (!c.acik) return out;
    const yaziZamani = c.ekran && now >= this.nextAt;
    const sesZamani = c.sesli && now >= this.nextSesAt;
    if (!yaziZamani && !sesZamani) return out;
    // Kayan yazı yoksa okunan duyuru ortada altyazı gibi de görünür; kayan yazı varken orta seyrek kalsın diye görünmez
    const altyazi = c.ekran && !c.kayan;
    const yaz = yaziZamani || (sesZamani && altyazi);
    if (sesZamani) this.nextSesAt = now + c.sesliSaniye * 1000;
    if (yaz) this.nextAt = now + c.saniye * 1000;
    if (this.logic.boss) return out; // ahtapot savaşında orta ve ses zaten dolu
    out.push(...this.goster(now, { ekran: yaz, ses: sesZamani }));
    return out;
  }

  /** Paneldeki "⏭️ Sıradakini şimdi göster": hemen yazar (sesli okuma açıksa okur da), sayaçlar baştan başlar. */
  simdi(now = Date.now()) {
    const c = this.getCfg();
    this.nextAt = now + c.saniye * 1000;
    if (c.sesli) this.nextSesAt = now + c.sesliSaniye * 1000;
    return this.goster(now, { ekran: c.ekran || !c.sesli, ses: c.sesli });
  }

  goster(now, { ekran = true, ses = false } = {}) {
    const m = this.siradaki(ses ? 'ses' : 'yazi');
    if (!m) return [];
    const c = this.getCfg();
    const out = [];
    if (ekran) out.push({ t: 'announce', text: m.yazi, auto: true });
    if (ses && m.ses) out.push({ t: 'voice', text: m.ses, tts: true, erkek: true, ses: c.sesAdi || '', music: false, duyuru: true });
    if (out.length) this.son = { text: m.yazi, at: now, sesli: !!(ses && m.ses) };
    return out;
  }
}

module.exports = {
  Duyurucu, DUYURU_DEFAULTS, duyuruAyari, bilgiler, bilgiMesajlari, bilgiDongusu, temizMesajlar, sesliHali, SANIYE_MIN, SANIYE_MAX,
};
