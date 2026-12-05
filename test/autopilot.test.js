'use strict';

// Yapay zeka modu (otomatik pilot): duyurular, sessizlik dürtmesi, Dev Ahtapot ve festival zamanlaması
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');
const { AutoPilot, NUDGES, MODLAR } = require('../src/autopilot');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = '';
  c.eulerApiAnahtari = '';
  return c;
};
const user = (id) => ({ id, name: id.toUpperCase(), avatar: '' });
const T0 = 6_000_000;

test('Yapay zeka modu kapalıyken hiçbir şey yapmaz', () => {
  const a = new AutoPilot(new GameLogic(cfg()), {}, T0);
  assert.equal(a.on, false);
  for (let t = T0; t < T0 + 30 * 60_000; t += 1000) assert.deepEqual(a.tick(t), []);
});

test('Arada bir duyuru yazar, ipuçları sırayla döner, hediye istemez', () => {
  const a = new AutoPilot(new GameLogic(cfg()), { acik: true }, T0);
  a.random = () => 0.5;
  const texts = [];
  for (let t = T0; t < T0 + 20 * 60_000; t += 1000) {
    a.note({ type: 'like', count: 5 }, t); // yayın hareketli: dürtme gerekmez
    for (const o of a.tick(t)) if (o.t === 'announce') texts.push(o.text);
  }
  assert.ok(texts.length >= 7 && texts.length <= 9, `20 dakikada ~8 duyuru (${texts.length})`);
  assert.match(texts[0], /30 beğeni/);
  assert.ok(new Set(texts).size >= 4, 'hep aynı şeyi yazmaz');
  for (const s of texts) assert.doesNotMatch(s, /hediye|jeton|gül at/i, `hediye istemez: ${s}`);
  assert.ok(a.drainNotes().length >= 7, 'panele de yazar');
});

test('Yayın sessizleşince dürter, en fazla 3 dakikada bir', () => {
  const a = new AutoPilot(new GameLogic(cfg()), { acik: true, duyuruSaniye: 100_000 }, T0);
  a.random = () => 0;
  const nudgeAt = [];
  for (let t = T0; t < T0 + 10 * 60_000; t += 1000) {
    for (const o of a.tick(t)) if (o.t === 'announce' && NUDGES.includes(o.text)) nudgeAt.push(t - T0);
  }
  assert.deepEqual(nudgeAt, [180_000, 360_000, 540_000]);

  const b = new AutoPilot(new GameLogic(cfg()), { acik: true, duyuruSaniye: 100_000 }, T0);
  let nudges = 0;
  for (let t = T0; t < T0 + 10 * 60_000; t += 1000) {
    if (t % 30_000 === 0) b.note({ type: 'chat' }, t); // 30 sn'de bir yorum: sessiz sayılmaz
    nudges += b.tick(t).filter((o) => o.t === 'announce' && NUDGES.includes(o.text)).length;
  }
  assert.equal(nudges, 0);
});

test('Gece Neon: ahtapot ve festival varsayılan kapalı; 25 dakikada hiç başlatmaz, ipuçlarında festival geçmez', () => {
  const c = cfg();
  c.kurallar.festival = false;
  const g = new GameLogic(c);
  const a = new AutoPilot(g, { acik: true }, T0);
  a.random = () => 0.5;
  const out = [];
  for (let t = T0; t < T0 + 25 * 60_000; t += 1000) {
    if ((t - T0) % 6000 === 0) for (const id of ['ece', 'can']) { const ev = { type: 'like', user: user(id), count: 6 }; g.handle(ev, t); a.note(ev, t); }
    g.tick(t);
    out.push(...a.tick(t));
  }
  assert.equal(out.some((o) => o.t === 'boss'), false, 'ahtapot yok');
  assert.equal(out.some((o) => o.t === 'fx' && o.kind === 'festival'), false, 'festival yok');
  for (const s of a.tips()) assert.doesNotMatch(s, /festival|hedef/i, s);
});

test('Dev Ahtapotu beğeni hızına göre canla başlatır, festivali zamanında yapar (ayardan açılırsa)', () => {
  const c = cfg();
  c.kurallar.festival = true;
  const g = new GameLogic(c);
  const a = new AutoPilot(g, { acik: true, ahtapot: true, festival: true, ahtapotDakika: 12, festivalDakika: 20 }, T0);
  a.random = () => 0.5;
  let boss = null;
  let festivalAt = null;
  for (let t = T0; t < T0 + 21 * 60_000; t += 1000) {
    if ((t - T0) % 6000 === 0) { // iki izleyici dakikada toplam 120 beğeni atıyor
      for (const id of ['ece', 'can']) {
        const ev = { type: 'like', user: user(id), count: 6 };
        g.handle(ev, t);
        a.note(ev, t);
      }
    }
    g.tick(t);
    for (const o of a.tick(t)) {
      if (o.t === 'boss') boss = { at: t - T0, hp: o.boss.maxHp };
      if (o.t === 'fx' && o.kind === 'festival') festivalAt = t - T0;
    }
  }
  assert.deepEqual(boss, { at: 12 * 60_000, hp: 250 }, '120 beğeni/dk × 3 dk × %70 ≈ 250 can');
  assert.equal(festivalAt, 20 * 60_000);
});

// ---------------------------------------------------------------- modlar: Kapalı · Sakin · Normal · Şov

test('modlar: eski ayar (acik: true) Normal sayılır; mod yoksa Kapalı; geçersiz mod Kapalı', () => {
  assert.equal(new AutoPilot(new GameLogic(cfg()), { acik: true }, T0).mod, 'normal');
  assert.equal(new AutoPilot(new GameLogic(cfg()), {}, T0).mod, 'kapali');
  assert.equal(new AutoPilot(new GameLogic(cfg()), { mod: 'sov' }, T0).mod, 'sov');
  const a = new AutoPilot(new GameLogic(cfg()), {}, T0);
  a.setMod('saçma', T0);
  assert.equal(a.mod, 'kapali');
  a.setOn(true, T0); // panelin eski düğmesi
  assert.equal(a.mod, 'normal');
  a.setOn(false, T0);
  assert.equal(a.mod, 'kapali');
  assert.deepEqual(Object.keys(MODLAR), ['kapali', 'sakin', 'normal', 'sov']);
});

test('Sakin mod: sadece yorum okur — ipucu ve dürtme yok', () => {
  const a = new AutoPilot(new GameLogic(cfg()), { mod: 'sakin' }, T0);
  assert.equal(a.on, true);
  assert.equal(a.yorumOku(), true);
  for (let t = T0; t < T0 + 15 * 60_000; t += 1000) assert.deepEqual(a.tick(t), []);
  const k = new AutoPilot(new GameLogic(cfg()), { mod: 'kapali' }, T0);
  assert.equal(k.yorumOku(), false);
});

test('Normal mod: sessizlikte dürtme hem yazılır hem Ahmet\'e okunur (emojisiz); ipuçları sadece yazılır', () => {
  const a = new AutoPilot(new GameLogic(cfg()), { mod: 'normal', duyuruSaniye: 100_000 }, T0);
  a.random = () => 0;
  const out = [];
  for (let t = T0; t < T0 + 4 * 60_000; t += 1000) out.push(...a.tick(t));
  const durt = out.find((o) => o.t === 'announce' && NUDGES.includes(o.text));
  assert.ok(durt, 'dürttü');
  assert.ok(durt.sesli && !/\p{Extended_Pictographic}/u.test(durt.sesli), `sesli: ${durt.sesli}`);
  const b = new AutoPilot(new GameLogic(cfg()), { mod: 'normal' }, T0);
  b.random = () => 0.5;
  const ipucu = [];
  for (let t = T0; t < T0 + 5 * 60_000; t += 1000) { b.note({ type: 'like', count: 5 }, t); ipucu.push(...b.tick(t)); }
  assert.ok(ipucu.some((o) => o.t === 'announce'), 'ipucu yazdı');
  assert.ok(ipucu.every((o) => !o.sesli), 'ipuçları okunmaz (Sürekli duyuru zaten okuyor)');
});

// ---------------------------------------------------------------- Şov anları

const sahteYakala = () => ({
  aktifMi: false, baslatma: [],
  aktif() { return this.aktifMi; },
  baslat(now) { this.baslatma.push(now); this.aktifMi = true; return [{ t: 'yakala', durum: 'basla', odulKg: 30 }]; },
});
/** n gerçek balıklı akvaryum: fi'nin kilosu i ile artar (en büyüğü son) */
function akvaryum(n) {
  const g = new GameLogic(cfg());
  for (let i = 0; i < n; i++) {
    g.handle({ type: 'gift', user: user(`f${i}`), gift: { id: 'Rose', name: 'Rose', coins: 1, image: '' }, count: (i + 1) * 10 }, T0);
  }
  return g;
}
/** Şov modunda dk dakika çalıştırır; Şov anlarını zamanlarıyla toplar */
function sovCalistir(g, dk, ayar = {}) {
  const y = sahteYakala();
  const a = new AutoPilot(g, { mod: 'sov', duyuruSaniye: 100_000, sessizSaniye: 100_000 }, T0, { yakala: y });
  a.random = () => 0.5;
  a.setMod('sov', T0);
  const anlar = [];
  for (let t = T0; t < T0 + dk * 60_000; t += 1000) {
    if (ayar.her) ayar.her(t, a, y);
    a.note({ type: 'like', count: 3 }, t); // yayın hareketli: dürtme olmasın
    for (const o of a.tick(t)) {
      const dkk = (t - T0) / 60_000;
      if (o.t === 'spotlight') anlar.push({ ne: 'yildiz', dk: dkk, o });
      if (o.t === 'announce' && /!@/.test(o.text)) anlar.push({ ne: 'cift', dk: dkk, o });
      if (o.t === 'yakala') anlar.push({ ne: 'yakala', dk: dkk, o });
    }
  }
  return { anlar, a, y };
}

test('Şov: ~6. dakikada günün yıldızı — en büyük gerçek balık, Ahmet "… kiloluk …" der', () => {
  const { anlar } = sovCalistir(akvaryum(2), 7);
  assert.equal(anlar.length, 1);
  assert.equal(anlar[0].ne, 'yildiz');
  assert.equal(anlar[0].dk, 6);
  assert.equal(anlar[0].o.p.id, 'f1');
  assert.match(anlar[0].o.sesli, /^Akvaryumun yıldızı F1: [\d.,]+ kiloluk [a-zçğıöşü ]+!$/);
});

test('Şov: yıldız, çift teşviki ve Admini yakala kendiliğinden gelir; iki an arası en az 3 dk', () => {
  const { anlar, y } = sovCalistir(akvaryum(4), 13);
  assert.deepEqual(anlar.map((x) => [x.ne, x.dk]), [['yildiz', 6], ['cift', 9], ['yakala', 12]]);
  assert.deepEqual(y.baslatma, [T0 + 12 * 60_000]);
  const cift = anlar[1].o;
  assert.doesNotMatch(cift.sesli, /[!@]{2}|@/, 'okunan halinde !@ yok');
  assert.match(cift.sesli, /çift olursunuz/);
  for (const x of anlar) assert.doesNotMatch(JSON.stringify(x.o), /hediye|jeton|yapay zeka|bot/i, 'hediye istemez, yapay zeka demez');
});

test('Şov: balık azsa — 3\'ten az balıkla Admini yakala, 4\'ten az balıkla çift teşviki yok', () => {
  const { anlar } = sovCalistir(akvaryum(2), 20);
  assert.ok(anlar.length >= 2, 'yıldız yine gelir');
  assert.ok(anlar.every((x) => x.ne === 'yildiz'), JSON.stringify(anlar.map((x) => x.ne)));
});

test('Şov: büyük an sürerken (balina, Admini yakala) bekler, bitince yapar', () => {
  const { anlar } = sovCalistir(akvaryum(2), 9, {
    her(t, a) { if (t === T0 + 5 * 60_000) a.buyukAn(t, 3 * 60_000); }, // 5. dk'da balina geçti: 8. dk'ya kadar büyük an
  });
  assert.equal(anlar[0].ne, 'yildiz');
  assert.equal(anlar[0].dk, 8, 'büyük an bitince');
  const r = sovCalistir(akvaryum(4), 13, { her(t, a, y) { if (t === T0 + 60_000) y.aktifMi = true; } }); // tur 1. dk'dan beri sürüyor
  assert.equal(r.anlar.length, 0, 'yakala turu sürerken hiçbir Şov anı yok');
});

test('Normal modda ve Şov\'dan çıkınca Şov anı olmaz', () => {
  const g = akvaryum(4);
  const a = new AutoPilot(g, { mod: 'normal', duyuruSaniye: 100_000 }, T0, { yakala: sahteYakala() });
  for (let t = T0; t < T0 + 15 * 60_000; t += 1000) {
    a.note({ type: 'like', count: 3 }, t);
    assert.ok(!a.tick(t).some((o) => o.t === 'spotlight' || o.t === 'yakala'));
  }
  const r = sovCalistir(akvaryum(4), 13, { her(t, b) { if (t === T0 + 60_000) b.setMod('kapali', t); } });
  assert.equal(r.anlar.length, 0);
});

test('Ahtapot için en az iki gerçek balık gerekir; beğeni yoksa can 200', () => {
  const g = new GameLogic(cfg());
  const a = new AutoPilot(g, { acik: true, ahtapot: true, ahtapotDakika: 1 }, T0);
  assert.equal(a.bossHp(T0), 200);
  for (let t = T0; t < T0 + 3 * 60_000; t += 1000) assert.equal(a.tick(t).some((o) => o.t === 'boss'), false);
});
