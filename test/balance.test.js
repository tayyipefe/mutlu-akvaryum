'use strict';

// Yeni denge: !ye yumuşadı, yavru balıklar korunur, hediye atan öne geçer (3 kg/jeton + 2 dk kalkan),
// en çok atılan hediyeler kartlarda öne çıkar.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = '';
  c.eulerApiAnahtari = '';
  c.kurallar.jetonBasinaPuan = 30; // 1 jeton = 3 kg
  c.yeme = { ...c.yeme, acik: true, gerekenBuyuklukOrani: 1.25, hedefinKaybettigiOran: 0.1, yiyeninAldigiPay: 0.5, enFazlaKayipKg: 20, korunanKucukKg: 5, beklemeSaniye: 60, yenilenKorunmaSaniye: 120 };
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 120, kalkanDakika: 5 };
  return c;
};
const user = (id) => ({ id, name: id.toUpperCase(), avatar: '' });
const gift = (uid, name, coins, count = 1) => ({ type: 'gift', user: user(uid), gift: { id: name, name, coins, image: '' }, count });
const likes = (uid, count) => ({ type: 'like', user: user(uid), count });
const eat = (uid, target) => ({ type: 'chat', user: user(uid), text: `!ye @${target}` });
const T0 = 7_000_000;
const MIN = 60_000;
/** Beğeniyle gelmiş (kalkansız) bir balık; kilosu doğrudan ayarlanır (tek seferde en fazla 1000 beğeni sayılıyor). */
function fish(g, id, kg) {
  g.handle(likes(id, 30), T0);
  g.players.get(id).points = kg * 10;
}

test('!ye yumuşadı: ısırılan %10 kaybeder, bir ısırıkta en fazla 20 kg; ısıran yarısını alır', () => {
  const g = new GameLogic(cfg());
  fish(g, 'buyuk', 500);
  fish(g, 'orta', 100);
  fish(g, 'iri', 350);

  let out = g.handle(eat('buyuk', 'orta'), T0 + 10);
  let e = out.find((o) => o.t === 'eat');
  assert.equal(e.lostKg, 10, "100 kg'nin %10'u");
  assert.equal(e.gainKg, 5, 'kaybın yarısı');

  out = g.handle(eat('buyuk', 'iri'), T0 + 10 + MIN);
  e = out.find((o) => o.t === 'eat');
  assert.equal(e.lostKg, 20, "350 kg'nin %10'u 35 olurdu, tavan 20 kg");
  assert.equal(e.gainKg, 10);
});

test('Tür merdiveni kiloya göre: jeton başına kilo artınca kimsenin türü düşmez', () => {
  const g = new GameLogic(cfg());
  fish(g, 'eski', 100); // eskiden 100 jetonla gelinen 100 kg
  assert.equal(g.view(g.players.get('eski')).sp, 'bonito', '100 kg Palamut (eski Koi basamağı)');
  g.handle(gift('yeni', 'Doughnut', 30, 2), T0); // 60 jeton = 180 kg
  assert.equal(g.view(g.players.get('yeni')).sp, 'bonito', 'hediye atan türleri hızlı atlar');
});

test('Yavru balık (5 kg altı) yenmez', () => {
  const g = new GameLogic(cfg());
  fish(g, 'buyuk', 500);
  g.handle(likes('yavru', 30), T0); // 0,6 kg
  const out = g.handle(eat('buyuk', 'yavru'), T0 + 10);
  assert.equal(out.some((o) => o.t === 'eat'), false);
  assert.ok(out.some((o) => o.t === 'say' && o.deny && /yavru/.test(o.text)));
});

test('Hediye atan öne geçer: jeton başına 3 kg ve 2 dk yenmez; süre bitince yenebilir', () => {
  const g = new GameLogic(cfg());
  fish(g, 'buyuk', 500);
  g.handle(gift('hediyeci', 'Doughnut', 30), T0); // 30 jeton = 90 kg
  const h = g.players.get('hediyeci');
  assert.equal(g.view(h).kg, 90);
  assert.equal(h.shieldUntil, T0 + 2 * MIN);

  let out = g.handle(eat('buyuk', 'hediyeci'), T0 + MIN);
  assert.equal(out.some((o) => o.t === 'eat'), false, 'kalkanlıyken yenmez');
  assert.ok(out.some((o) => o.t === 'say' && /kalkanlı/.test(o.text)));

  out = g.handle(eat('buyuk', 'hediyeci'), T0 + 2 * MIN + 1);
  assert.ok(out.some((o) => o.t === 'eat'), 'kalkan bitince yenebilir');
});

test('El Kalpleri kalkanı 5 dk; genel hediye kalkanı üstüne eklenmez', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('ali', 'Hand Hearts', 100), T0);
  assert.equal(g.players.get('ali').shieldUntil, T0 + 5 * MIN);
});

test('Hediye kartı bilgisi: kazanılan kilo, kalkan, efekt adı ve gönderen', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('ali', 'Rose', 1), T0);
  const out = g.handle(gift('ali', 'Rose', 1), T0 + 500); // kombo devam ediyor
  const fx = out.find((o) => o.t === 'fx' && o.gift);
  assert.equal(fx.gift.total, 2);
  assert.equal(fx.gift.kg, 6, 'serinin toplamı: 2 jeton × 3 kg');
  assert.equal(fx.gift.shieldSec, 120);
  assert.equal(fx.gift.desc, 'Yem yağmuru');
  assert.equal(fx.p.id, 'ali');
  assert.ok(fx.p.shieldUntil > T0);
});

test('En çok atılan hediyeler kartlarda öne çıkar; test hediyeleri sayılmaz; kayıtta kalır', () => {
  const g = new GameLogic(cfg());
  let guide = g.giftGuide();
  assert.equal(guide.length, 8);
  assert.ok(guide.every((c) => !c.top), 'henüz hediye yok: hiçbiri öne çıkmaz');
  assert.deepEqual(guide.map((c) => c.jeton), [...guide.map((c) => c.jeton)].sort((a, b) => a - b), 'ucuzdan pahalıya');
  assert.equal(guide.find((c) => c.ad === 'Rose').kg, 3);
  assert.equal(guide.find((c) => c.ad === 'Hand Hearts').shieldMin, 5);

  g.handle(gift('a', 'Doughnut', 30, 4), T0, 'tiktok');
  g.handle(gift('b', 'Finger Heart', 5, 9), T0, 'tiktok');
  g.handle(gift('c', 'Rose', 1, 2), T0, 'tiktok');
  g.handle(gift('d', 'Galaxy', 1000, 50), T0, 'test'); // panelden deneme: sayılmaz

  guide = g.giftGuide();
  assert.deepEqual(guide.slice(0, 3).map((c) => [c.ad, c.top, c.sent]), [['Finger Heart', 1, 9], ['Doughnut', 2, 4], ['Rose', 3, 2]]);
  assert.equal(guide.find((c) => c.ad === 'Galaxy').sent, 0);
  assert.ok(guide.slice(3).every((c) => !c.top));

  const g2 = new GameLogic(cfg(), g.toJSON());
  assert.deepEqual(g2.giftGuide().slice(0, 3).map((c) => c.ad), ['Finger Heart', 'Doughnut', 'Rose']);
});
