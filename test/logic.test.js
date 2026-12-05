'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');
const { GiftStreakTracker } = require('../src/streak');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
// Bu dosyadaki testler klasik kurallarla (1 jeton = 1 kg, ısırıkta %30, hediye kalkanı yok) yazıldı;
// config.json'daki denge ayarları değişse de bozulmasınlar diye sabitlenir. Yeni denge: balance.test.js
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.kurallar.jetonBasinaPuan = 10;
  c.yeme = { ...c.yeme, hedefinKaybettigiOran: 0.3, yiyeninAldigiPay: 0.5, enFazlaKayipKg: 0, korunanKucukKg: 0 };
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 0 };
  return c;
};

const user = (id, name = id) => ({ id, name, avatar: '' });
const gift = (name, coins, extra = {}) => ({ type: 'gift', user: user(extra.uid || 'ali'), gift: { id: name, name, coins, image: '' }, count: extra.count || 1 });
const types = (out) => out.map((o) => o.t);
const T0 = 1_000_000;

test('29 beğenide balık gelmez, 30. beğenide gelir', () => {
  const g = new GameLogic(cfg());
  let out = g.handle({ type: 'like', user: user('ayse'), count: 29 }, T0);
  assert.ok(!types(out).includes('spawn'));
  out = g.handle({ type: 'like', user: user('ayse'), count: 1 }, T0 + 1);
  const spawn = out.find((o) => o.t === 'spawn');
  assert.ok(spawn, 'spawn bekleniyordu');
  assert.equal(spawn.p.id, 'ayse');
  assert.equal(spawn.p.sp, 'anchovy'); // ilk tür: Hamsi
  assert.equal(spawn.p.kg, 0.6); // 30 beğeni * 0.2 puan = 6 puan = 0.6 kg
  assert.ok(out.some((o) => o.t === 'toast' && o.kind === 'join'));
});

test('Gül: balık doğar, 1 jeton = 1 kg, yem yağmuru efekti', () => {
  const g = new GameLogic(cfg());
  const out = g.handle(gift('Rose', 1, { count: 5 }), T0);
  assert.ok(types(out).includes('spawn'));
  const fx = out.find((o) => o.t === 'fx');
  assert.equal(fx.kind, 'yem');
  assert.equal(fx.count, 5);
  assert.equal(g.view(g.players.get('ali')).kg, 5);
});

test('100 jeton Palamut yapar, El Kalpleri kalkan verir', () => {
  const g = new GameLogic(cfg());
  const out = g.handle(gift('Hand Hearts', 100), T0);
  const up = out.filter((o) => o.t === 'update').pop();
  assert.equal(up.p.sp, 'bonito');
  assert.ok(out.some((o) => o.t === 'toast' && o.kind === 'tier'));
  assert.equal(out.find((o) => o.t === 'fx').kind, 'kalkan');
  assert.equal(g.players.get('ali').shieldUntil, T0 + 5 * 60_000);
});

test('Listede olmayan pahalı hediye yedek efekti seçer', () => {
  const g = new GameLogic(cfg());
  const out = g.handle(gift('Bilinmeyen Roket', 600), T0);
  assert.equal(out.find((o) => o.t === 'fx').kind, 'kopekbaligi');
  const cheap = g.handle(gift('Kalpçik', 2, { uid: 'veli' }), T0);
  assert.equal(cheap.find((o) => o.t === 'fx').kind, 'buyu');
});

test('!ye: büyük küçüğü yer, küçük büyüğü yiyemez, kalkan ve bekleme korur', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('Doughnut', 30, { uid: 'buyuk' }), T0);   // 30 kg
  g.handle(gift('Finger Heart', 5, { uid: 'kucuk' }), T0); // 5 kg

  let out = g.handle({ type: 'chat', user: user('kucuk'), text: '!ye @buyuk' }, T0 + 10);
  assert.ok(out.some((o) => o.t === 'say' && o.deny), 'küçük yiyememeli');
  assert.ok(!types(out).includes('eat'));

  out = g.handle({ type: 'chat', user: user('buyuk'), text: '!ye @kucuk' }, T0 + 20);
  const eat = out.find((o) => o.t === 'eat');
  assert.ok(eat, 'büyük yiyebilmeli');
  assert.equal(eat.lostKg, 1.5);  // 5 kg'nin %30'u
  assert.equal(eat.gainKg, 0.8);  // kaybın yarısı (0.75 -> 0.8 yuvarlanır)
  assert.equal(Math.round(g.players.get('kucuk').points), 35);

  out = g.handle({ type: 'chat', user: user('buyuk'), text: '!ye kucuk' }, T0 + 30);
  assert.ok(out.some((o) => o.t === 'say' && o.deny && /bekle/.test(o.text)), 'bekleme süresi');

  g.handle(gift('Hand Hearts', 100, { uid: 'kalkanli' }), T0);
  g.handle(gift('Galaxy', 1000, { uid: 'dev' }), T0);
  out = g.handle({ type: 'chat', user: user('dev'), text: '!ye @kalkanli' }, T0 + 40);
  assert.ok(out.some((o) => o.t === 'say' && /kalkanlı/.test(o.text)));
});

test('Normal yorum konuşma balonu olur, balığı olmayanın yorumu görünmez', () => {
  const g = new GameLogic(cfg());
  let out = g.handle({ type: 'chat', user: user('yeni'), text: 'merhaba' }, T0);
  assert.equal(out.filter((o) => o.t === 'say').length, 0);
  g.handle(gift('Rose', 1, { uid: 'yeni' }), T0);
  out = g.handle({ type: 'chat', user: user('yeni'), text: 'selam   millet' }, T0 + 1);
  assert.equal(out.find((o) => o.t === 'say').text, 'selam millet');
});

test('Festival kapalıyken (Gece Neon) hedef dolunca kimseye kilo gitmez, festival / hedef olayı çıkmaz', () => {
  const c = cfg();
  c.kurallar.festival = false;
  c.kurallar.begeniHedefi = 50;
  c.kurallar.festivalHediyesiPuan = 100;
  const g = new GameLogic(c);
  g.handle(gift('Rose', 1, { uid: 'a' }), T0);
  g.handle(gift('Rose', 1, { uid: 'b' }), T0);
  const once = g.players.get('b').points;
  const out = g.handle({ type: 'like', user: user('a'), count: 60 }, T0 + 1);
  assert.ok(!out.some((o) => o.t === 'fx' && o.kind === 'festival'), 'festival yok');
  assert.ok(!out.some((o) => o.t === 'goal'), 'hedef çubuğu olayı yok');
  assert.ok(!out.some((o) => o.t === 'toast' && o.kind === 'festival'));
  assert.equal(g.players.get('b').points, once, 'diğer oyuncu kilo almadı');
  assert.equal(g.goal.level, 1);
});

test('Beğeni hedefi dolunca festival olur ve hedef büyür', () => {
  const c = cfg();
  c.kurallar.festival = true;
  c.kurallar.begeniHedefi = 1000;
  const g = new GameLogic(c);
  g.handle(gift('Rose', 1, { uid: 'a' }), T0);
  const out = g.handle({ type: 'like', user: user('a'), count: 1000 }, T0 + 1);
  assert.ok(out.some((o) => o.t === 'fx' && o.kind === 'festival'));
  assert.equal(g.goal.level, 2);
  assert.equal(g.goal.target, 1300); // 1000 * 1.25 = 1250 -> yüzlüğe yuvarlanır
});

test('Kayıt: kaydedip yükleyince balıklar korunur, ekran boş başlar', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('Money Gun', 500, { uid: 'zengin' }), T0);
  const saved = JSON.parse(JSON.stringify(g.toJSON()));
  delete saved.session; // eski bir kayıt gibi: yeni yayın, ekran boş başlar
  const g2 = new GameLogic(cfg(), saved);
  const p = g2.players.get('zengin');
  assert.equal(p.hasFish, true);
  assert.equal(p.onScreen, false);
  assert.equal(g2.view(p).sp, 'octopus');
  const out = g2.handle({ type: 'join', user: user('zengin') }, T0 + 5);
  assert.equal(out.find((o) => o.t === 'spawn').reason, 'return');
});

test('Ekran sınırı: en eski sessiz balık ekrandan çıkar, kral çıkmaz', () => {
  const c = cfg();
  c.kurallar.ekrandakiMaksimumBalik = 2;
  const g = new GameLogic(c);
  g.handle({ type: 'like', user: user('u1'), count: 30 }, T0);
  g.handle({ type: 'like', user: user('u2'), count: 30 }, T0 + 1);
  let out = g.handle({ type: 'like', user: user('u3'), count: 30 }, T0 + 2);
  assert.deepEqual(out.filter((o) => o.t === 'despawn').map((o) => o.id), ['u1']);

  g.handle(gift('Rose', 1, { uid: 'u2' }), T0 + 3);            // u2 kral oldu (en eski aktif)
  g.handle({ type: 'like', user: user('u3'), count: 1 }, T0 + 4);
  out = g.handle({ type: 'like', user: user('u4'), count: 30 }, T0 + 5);
  assert.deepEqual(out.filter((o) => o.t === 'despawn').map((o) => o.id), ['u3'], 'kral yerine bir sonraki en eski çıkar');
});

test('Kombo bildirimleri tek satırda toplanır (×5)', () => {
  const g = new GameLogic(cfg());
  let last;
  for (let i = 0; i < 5; i++) last = g.handle(gift('Rose', 1, { uid: 'kombo' }), T0 + i * 200);
  const toast = last.find((o) => o.t === 'toast' && o.kind === 'gift');
  assert.equal(toast.key, 'kombo|Rose');
  assert.match(toast.text, /×5\)$/);
  const later = g.handle(gift('Rose', 1, { uid: 'kombo' }), T0 + 10_000);
  assert.doesNotMatch(later.find((o) => o.kind === 'gift').text, /×/, '3 sn sonra yeni seri');
});

test('Kombo hediye: artan repeatCount sadece farkı sayar, bitiş olayı çift saymaz', () => {
  const s = new GiftStreakTracker();
  const base = { userId: 'a', giftId: '5655', groupId: 'g1', streakable: true };
  assert.equal(s.push({ ...base, repeatCount: 1 }), 1);
  assert.equal(s.push({ ...base, repeatCount: 2 }), 1);
  assert.equal(s.push({ ...base, repeatCount: 5 }), 3);
  assert.equal(s.push({ ...base, repeatCount: 5, repeatEnd: true }), 0);
  assert.equal(s.push({ ...base, repeatCount: 1 }), 1, 'yeni seri sıfırdan başlar');
  assert.equal(s.push({ userId: 'a', giftId: 'x', streakable: false, repeatCount: 3 }), 3, 'kombosuz hediye direkt sayılır');
});
