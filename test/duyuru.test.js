'use strict';

// 🔁 Sürekli duyuru: üstte kayan yazı, ortaya seyrek yazı ve sesli okuma (oyun bilgileri + yayıncının kendi mesajları)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');
const { AutoPilot } = require('../src/autopilot');
const { Duyurucu, duyuruAyari, bilgiler, bilgiMesajlari, bilgiDongusu, sesliHali } = require('../src/duyuru');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = '';
  c.eulerApiAnahtari = '';
  Object.assign(c.kurallar, { baliginGelmesiIcinBegeni: 30, takipPuani: 50, paylasimPuani: 20, sessizBalikDakika: 10 });
  c.yeme = { ...c.yeme, acik: true };
  return c;
};
const user = (id) => ({ id, name: id.toUpperCase(), avatar: '' });
const gift = (uid, name, coins, count = 1) => ({ type: 'gift', user: user(uid), gift: { id: name, name, coins, image: '' }, count });
const T0 = 9_000_000;
const EMOJI = /\p{Extended_Pictographic}/u;

/** Duyurucuyu saniye saniye çalıştırır; ortaya yazılanları, okunanları ve kayan yazı güncellemelerini döndürür. */
function run(d, from, ms) {
  const out = [];
  for (let t = from; t < from + ms; t += 1000) {
    for (const o of d.tick(t)) {
      if (o.t === 'announce') out.push({ at: t - from, text: o.text, auto: o.auto });
      if (o.t === 'voice') out.push({ at: t - from, ses: o.text, o });
      if (o.t === 'kayan') out.push({ at: t - from, kayan: o });
    }
  }
  return out;
}
const yazilar = (list) => list.filter((x) => 'text' in x);
const sesler = (list) => list.filter((x) => 'ses' in x);
const kayanlar = (list) => list.filter((x) => 'kayan' in x);
const tipler = (out) => out.filter((o) => o.t !== 'kayan').map((o) => o.t);

test('Varsayılanlar: kayan yazı kapalı (Gece Neon), orta 2 dk, sesli 1 dk; panelden gelen ayarlar güvenli hale gelir', () => {
  assert.deepEqual(duyuruAyari(undefined), { acik: true, kayan: false, saniye: 120, ekran: true, sesli: true, sesliSaniye: 60, sesAdi: '', bilgi: true, mesajlar: [] });
  assert.equal(duyuruAyari({ saniye: 3 }).saniye, 15, 'çok sık olmaz');
  assert.equal(duyuruAyari({ saniye: 99_999 }).saniye, 600);
  assert.equal(duyuruAyari({ saniye: 'abc' }).saniye, 120);
  assert.equal(duyuruAyari({ sesliSaniye: 5 }).sesliSaniye, 20);
  for (const k of ['acik', 'kayan', 'ekran', 'sesli', 'bilgi']) assert.equal(duyuruAyari({ [k]: false })[k], false, k);
  assert.deepEqual(duyuruAyari({ mesajlar: '  Merhaba   dünya \r\n\n Merhaba dünya\nİkinci ' }).mesajlar, ['Merhaba dünya', 'İkinci']);
  const cok = duyuruAyari({ mesajlar: ['x'.repeat(500), ...Array.from({ length: 50 }, (_, i) => `m${i}`)] }).mesajlar;
  assert.equal(cok.length, 30, 'en fazla 30 mesaj');
  assert.equal([...cok[0]].length, 120, 'mesaj en fazla 120 karakter');
});

test('Kayan yazı: açılışta yollanır, içerik değişince yenilenir (en fazla 10 sn\'de bir), kapatınca kapanır', () => {
  const g = new GameLogic(cfg());
  let c = duyuruAyari({ kayan: true, sesli: false, ekran: false, mesajlar: ['Balina gelene kadar yayındayım! 🐋'] });
  const d = new Duyurucu(g, () => c, T0);
  const ilk = kayanlar(run(d, T0, 9000));
  assert.equal(ilk.length, 1, 'açılışta bir kez');
  const k = ilk[0].kayan;
  assert.equal(k.acik, true);
  assert.equal(k.items[0], "🐠 Mutlu Akvaryum'a hoş geldin!");
  assert.ok(k.items.includes('❤️ 30 kalp at, balığın akvaryuma düşsün! 🐠'));
  assert.equal(k.items.at(-1), 'Balina gelene kadar yayındayım! 🐋', 'kendi mesajın da akar');
  assert.equal(kayanlar(run(d, T0 + 9000, 30_000)).length, 0, 'değişmediyse tekrar yollanmaz');

  for (const id of ['ece', 'can', 'ali']) g.handle({ type: 'like', user: user(id), count: 30 }, T0 + 39_000);
  g.handle(gift('ece', 'Rose', 1), T0 + 39_500);
  const yeni = kayanlar(run(d, T0 + 40_000, 11_000));
  assert.equal(yeni.length, 1);
  assert.ok(yeni[0].kayan.items.includes('👑 Akvaryumun kralı: ECE!'), 'kral gelince kayan yazıya girer');

  c = { ...c, kayan: false };
  assert.deepEqual(d.kayanGuncelle(T0 + 60_000, true), [{ t: 'kayan', acik: false, items: [] }]);
  c = { ...c, kayan: true, acik: false };
  assert.equal(d.kayanDurum().acik, false, 'sürekli duyuru kapalıysa kayan yazı da yok');
});

test('Kayan yazı varken orta seyrek: 2 dk\'da bir yazar, sesli okunan ortaya yazılmaz', () => {
  const d = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ kayan: true }), T0);
  const hepsi = run(d, T0, 5 * 60_000);
  assert.deepEqual(yazilar(hepsi).map((x) => x.at), [5000, 125_000, 245_000]);
  assert.deepEqual(sesler(hepsi).map((x) => x.at), [15_000, 75_000, 135_000, 195_000, 255_000]);
});

test('Sadece ortaya yazma: ilki 5 sn sonra, sonra seçilen aralıkla; kapatınca susar', () => {
  let c = duyuruAyari({ sesli: false, saniye: 30 });
  const d = new Duyurucu(new GameLogic(cfg()), () => c, T0);
  const yazilan = yazilar(run(d, T0, 10 * 60_000));
  assert.equal(yazilan[0].at, 5000);
  assert.equal(yazilan.length, 20);
  for (let i = 1; i < yazilan.length; i++) assert.equal(yazilan[i].at - yazilan[i - 1].at, 30_000);
  assert.ok(yazilan.every((x) => x.auto === true), 'oyun ekranı otomatik olduğunu bilsin (sessiz çıkar, kartları bekler)');
  assert.ok(new Set(yazilan.map((x) => x.text)).size >= 5, 'hep aynı şeyi yazmaz');

  c = { ...c, acik: false };
  const sonra = run(d, T0 + 10 * 60_000, 5 * 60_000);
  assert.equal(yazilar(sonra).length + sesler(sonra).length, 0);
});

test('Sesli okuma: dakikada bir erkek sesiyle okur; kayan yazı kapalıysa ortada altyazı da çıkar', () => {
  const d = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ kayan: false, saniye: 30, sesliSaniye: 60 }), T0);
  const hepsi = run(d, T0, 5 * 60_000);
  const okunan = sesler(hepsi);
  assert.deepEqual(okunan.map((x) => x.at), [15_000, 75_000, 135_000, 195_000, 255_000]);
  for (const x of okunan) {
    assert.deepEqual({ ...x.o, text: '' }, { t: 'voice', text: '', tts: true, erkek: true, ses: '', music: false, duyuru: true });
    assert.doesNotMatch(x.ses, EMOJI, `emoji okunmaz: ${x.ses}`);
    assert.doesNotMatch(x.ses, /[!@]\p{L}/u, `"!ye @isim" gibi işaretler okunmaz: ${x.ses}`);
    assert.ok(yazilar(hepsi).some((y) => y.at === x.at), 'okunurken ortada da yazar');
  }
  assert.match(okunan[0].ses, /^30 kalp at, balığın akvaryuma düşsün!$/, 'ilk okunan en önemlisi');
  assert.match(okunan[3].ses, /^30 kalp at/, 'her üç okumadan birinde tekrar');
  assert.notEqual(okunan[1].ses, okunan[0].ses);
  const sesAdi = 'Microsoft Tolga - Turkish (Turkey)';
  const d2 = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ sesAdi }), T0);
  assert.equal(sesler(run(d2, T0, 20_000))[0].o.ses, sesAdi, 'panelde seçilen ses');
});

test('Ortaya yazma kapalıysa sadece sesli okur', () => {
  const d = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ ekran: false, sesliSaniye: 60 }), T0);
  const hepsi = run(d, T0, 3 * 60_000);
  assert.equal(yazilar(hepsi).length, 0);
  assert.equal(sesler(hepsi).length, 3);
});

test('Okunacak hal: emoji, işaret ve kısaltmalar doğal Türkçeye döner', () => {
  assert.equal(sesliHali('😋 Yoruma "!ye @ali_23" yaz!'), 'Yoruma ünlem ye ali 23 yaz!');
  assert.equal(sesliHali('💙 Takip +5 kg · 🔁 Paylaş +2 kg!'), 'Takip artı 5 kilo, Paylaş artı 2 kilo!');
  assert.equal(sesliHali('🐋 Balina gelene kadar yayındayım! 🐋'), 'Balina gelene kadar yayındayım!');
  for (const b of bilgiler(new GameLogic(cfg()))) {
    assert.ok(b.yazi && b.ses);
    assert.doesNotMatch(b.ses, EMOJI, b.ses);
    assert.doesNotMatch(b.ses, /[!@]\p{L}|kg\b|·/u, b.ses);
  }
});

test('Oyun bilgileri kuralların sayılarıyla yazılır ve hediye istemez', () => {
  const list = bilgiMesajlari(new GameLogic(cfg()));
  assert.match(list[0], /30 kalp at/, 'ilk ve en önemlisi: balık nasıl gelir');
  assert.ok(list.some((s) => s.includes('Takip et +5 kg · 🔁 Paylaş +2 kg')));
  assert.ok(list.some((s) => s.includes('!ye @isim')));
  assert.ok(list.some((s) => s.includes('!balık')));
  assert.ok(list.some((s) => s.includes('10 dk sessiz')));
  for (const b of bilgiler(new GameLogic(cfg()))) {
    assert.doesNotMatch(b.yazi, /hediye|jeton|gül at/i, `hediye istemez: ${b.yazi}`);
    assert.doesNotMatch(b.ses, /hediye|jeton|gül at/i, `hediye istemez: ${b.ses}`);
  }
  const c2 = cfg();
  c2.yeme.acik = false;
  c2.kurallar.sessizBalikDakika = 0;
  const kapali = bilgiMesajlari(new GameLogic(c2));
  assert.ok(!kapali.some((s) => s.includes('!ye')), 'yeme kapalıysa !ye yazmaz');
  assert.ok(!kapali.some((s) => s.includes('sessiz')), 'sessiz balık kapalıysa yazmaz');
});

test('Festival kapalıyken (Gece Neon) beğeni hedefi ne yazılır ne okunur; açılırsa geri gelir', () => {
  const c = cfg();
  c.kurallar.festival = false;
  const kapali = bilgiler(new GameLogic(c));
  assert.ok(!kapali.some((b) => /Beğeni hedefine|festival/i.test(b.yazi) || /hedef|festival/i.test(b.ses)), 'hedef satırı yok');
  c.kurallar.festival = true;
  assert.ok(bilgiler(new GameLogic(c)).some((b) => /Beğeni hedefine/.test(b.yazi)), 'festival açıkken hedef satırı var');
});

test('Kral, en büyük balık ve akvaryumdaki balık sayısı o anki duruma göre yazılır ve okunur', () => {
  const g = new GameLogic(cfg());
  assert.ok(!bilgiMesajlari(g).some((s) => /kralı|En büyük balık|balık yüzüyor/.test(s)), 'henüz yoksa yazmaz');
  for (const id of ['ece', 'can', 'ali']) g.handle({ type: 'like', user: user(id), count: 30 }, T0);
  g.handle(gift('ece', 'Rose', 1), T0 + 100);
  const list = bilgiMesajlari(g);
  assert.ok(list.includes('👑 Akvaryumun kralı: ECE!'), list.join(' | '));
  assert.ok(list.some((s) => s.startsWith('🏆 En büyük balık: ECE')), list.join(' | '));
  assert.ok(list.some((s) => s.startsWith('🐟 Akvaryumda 3 balık yüzüyor')), list.join(' | '));
  const sesli = bilgiler(g).map((b) => b.ses);
  assert.ok(sesli.includes('Akvaryumun kralı ECE!'), sesli.join(' | '));
  assert.ok(sesli.some((s) => /^En büyük balık ECE, \d+ kilo!$/.test(s)), sesli.join(' | '));
});

test('Kendi mesajları oyun bilgileriyle dönüşümlü gelir; "kalp at" her üç bilgiden birinde tekrar eder', () => {
  const c = duyuruAyari({ sesli: false, saniye: 30, mesajlar: ['A mesajı', 'B mesajı'] });
  const d = new Duyurucu(new GameLogic(cfg()), () => c, T0);
  const texts = yazilar(run(d, T0, 10 * 60_000)).map((x) => x.text);
  for (let i = 1; i < texts.length; i += 2) assert.equal(texts[i], i % 4 === 1 ? 'A mesajı' : 'B mesajı');
  const bilgi = texts.filter((_, i) => i % 2 === 0);
  assert.match(bilgi[0], /30 kalp at/);
  assert.match(bilgi[3], /30 kalp at/);
  assert.match(bilgi[6], /30 kalp at/);
  assert.deepEqual(bilgiDongusu(['a', 'b', 'c', 'd', 'e']), ['a', 'b', 'c', 'a', 'd', 'e']);
  assert.deepEqual(bilgiDongusu(['a', 'b']), ['a', 'b']);
  assert.deepEqual(bilgiDongusu([]), []);
});

test('Kendi mesajın sesli okunurken emoji atılır', () => {
  const d = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ bilgi: false, mesajlar: ['🐋 Balina gelene kadar yayındayım!'] }), T0);
  const okunan = sesler(run(d, T0, 20_000));
  assert.equal(okunan[0].ses, 'Balina gelene kadar yayındayım!');
});

test('Oyun bilgileri kapalıysa sadece kendi mesajlarını yazar; ikisi de yoksa susar', () => {
  let c = duyuruAyari({ bilgi: false });
  const d = new Duyurucu(new GameLogic(cfg()), () => c, T0);
  const bos = run(d, T0, 3 * 60_000);
  assert.equal(yazilar(bos).length + sesler(bos).length, 0);
  assert.ok(kayanlar(bos).every((x) => x.kayan.acik === false), 'söyleyecek bir şey yoksa kayan yazı da kapalı');
  c = duyuruAyari({ bilgi: false, sesli: false, saniye: 30, mesajlar: ['Tek mesaj'] });
  d.restart(T0 + 3 * 60_000); // panelden sıklık değişince program sayaçları baştan başlatır
  const texts = yazilar(run(d, T0 + 3 * 60_000, 2 * 60_000)).map((x) => x.text);
  assert.ok(texts.length >= 3);
  assert.ok(texts.every((s) => s === 'Tek mesaj'));
});

test('Dev Ahtapot savaşında orta ve ses susar, bitince devam eder', () => {
  const g = new GameLogic(cfg());
  const d = new Duyurucu(g, () => duyuruAyari({}), T0);
  g.startBoss(T0, 500);
  assert.ok(g.boss);
  const savas = run(d, T0, 2 * 60_000);
  assert.equal(yazilar(savas).length + sesler(savas).length, 0);
  g.boss = null;
  const sonra = run(d, T0 + 2 * 60_000, 60_000);
  assert.ok(yazilar(sonra).length + sesler(sonra).length >= 1);
});

test('"Sıradakini şimdi göster" hemen yazar ve okur, sayaçları baştan başlatır', () => {
  const d = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ kayan: false, saniye: 30 }), T0);
  const out = d.simdi(T0 + 1000);
  assert.deepEqual(tipler(out), ['announce', 'voice']);
  assert.equal(out[0].auto, true);
  assert.equal(out[1].erkek, true);
  assert.equal(d.son.text, out[0].text);
  assert.equal(d.son.sesli, true);
  assert.deepEqual(tipler(d.tick(T0 + 5000)), [], 'az önce yazıldı: 5. saniyedeki ilk duyuru atlanır');
  assert.deepEqual(tipler(d.tick(T0 + 31_000)), ['announce'], '30 sn sonra yazı; ses 1 dk dolmadan gelmez');
  assert.deepEqual(tipler(d.tick(T0 + 61_000)), ['announce', 'voice']);

  const sessiz = new Duyurucu(new GameLogic(cfg()), () => duyuruAyari({ sesli: false }), T0);
  assert.deepEqual(tipler(sessiz.simdi(T0)), ['announce'], 'sesli okuma kapalıysa sadece yazar');
});

test('Sürekli duyuru açıkken yapay zeka kendi ipuçlarını yazmaz', () => {
  const a = new AutoPilot(new GameLogic(cfg()), { acik: true }, T0);
  a.random = () => 0.5;
  a.tipsPaused = true;
  let n = 0;
  for (let t = T0; t < T0 + 20 * 60_000; t += 1000) {
    a.note({ type: 'like', count: 5 }, t); // yayın hareketli: dürtme de gerekmez
    n += a.tick(t).filter((o) => o.t === 'announce').length;
  }
  assert.equal(n, 0);
});
