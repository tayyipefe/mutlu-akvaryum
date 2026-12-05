'use strict';

// Kral, büyük hediye teşekkürü, VIP, köpek balığı avı ve Dev Ahtapot kuralları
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
  // klasik kurallar (1 jeton = 1 kg, ısırıkta %30, hediye kalkanı yok); yeni denge: balance.test.js
  c.kurallar.jetonBasinaPuan = 10;
  c.yeme = { ...c.yeme, hedefinKaybettigiOran: 0.3, yiyeninAldigiPay: 0.5, enFazlaKayipKg: 0, korunanKucukKg: 0 };
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 0 };
  return c;
};
const user = (id) => ({ id, name: id.toUpperCase(), avatar: '' });
const gift = (uid, name, coins, count = 1) => ({ type: 'gift', user: user(uid), gift: { id: name, name, coins, image: '' }, count });
const T0 = 5_000_000;

test('Kral: ilk hediyeyi atan kral olur, onu geçen tahtı alır', () => {
  const g = new GameLogic(cfg());
  let out = g.handle(gift('ali', 'Doughnut', 30), T0);
  let k = out.find((o) => o.t === 'king');
  assert.equal(k.changed, true);
  assert.equal(k.prev, null);
  assert.deepEqual(k.king, { id: 'ali', name: 'ALI', avatar: '', coins: 30 });

  out = g.handle(gift('veli', 'Finger Heart', 5, 4), T0 + 1); // 20 jeton < 30
  assert.equal(out.find((o) => o.t === 'king'), undefined);

  out = g.handle(gift('veli', 'Finger Heart', 5, 3), T0 + 2); // toplam 35 > 30
  k = out.find((o) => o.t === 'king');
  assert.equal(k.changed, true);
  assert.equal(k.king.id, 'veli');
  assert.deepEqual(k.prev, { id: 'ali', name: 'ALI' });
  assert.ok(out.some((o) => o.t === 'toast' && /Taht değişti/.test(o.text)));

  out = g.handle(gift('veli', 'Rose', 1), T0 + 3);
  k = out.find((o) => o.t === 'king');
  assert.equal(k.changed, false);
  assert.equal(k.king.coins, 36);
});

test('Büyük hediye teşekkürü: 99+ jetonda bir kez, kombo eşiği geçince bir kez', () => {
  const g = new GameLogic(cfg());
  let out = g.handle(gift('zeynep', 'Hand Hearts', 100), T0);
  assert.equal(out.filter((o) => o.t === 'thanks').length, 1);
  assert.equal(out.find((o) => o.t === 'thanks').coins, 100);

  let thanks = 0;
  for (let i = 0; i < 120; i++) {
    out = g.handle(gift('can', 'Rose', 1), T0 + i * 100);
    thanks += out.filter((o) => o.t === 'thanks').length;
  }
  assert.equal(thanks, 1, '120 güllük kombo tek teşekkür');
  assert.equal(g.handle(gift('ece', 'Doughnut', 30), T0).filter((o) => o.t === 'thanks').length, 0, 'küçük hediyede yok');
});

test('VIP seviyeleri oturum jetonuna göre artar ve bildirilir', () => {
  const g = new GameLogic(cfg());
  let out = g.handle(gift('ada', 'Finger Heart', 5, 2), T0); // 10 jeton
  assert.equal(out.filter((o) => o.t === 'update').pop().p.vip, 1);
  assert.ok(out.some((o) => o.t === 'toast' && /Bronz VIP/.test(o.text)));
  out = g.handle(gift('ada', 'Galaxy', 1000), T0 + 1);
  assert.equal(out.filter((o) => o.t === 'update').pop().p.vip, 4);
  assert.ok(out.some((o) => o.t === 'toast' && /Elmas VIP/.test(o.text)));
});

test('Köpek balığı avı: kalkanlıya ve sahibine dokunmaz, ısırılan küçülür, sahibi kazanır', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0; // aday listesindeki ilk balığı seç
  g.handle(gift('kucuk', 'Doughnut', 30), T0);        // 30 kg
  g.handle(gift('kalkanli', 'Hand Hearts', 100), T0); // 100 kg + 5 dk kalkan
  g.handle(gift('orta', 'Perfume', 20), T0);          // 20 kg
  let out = g.handle(gift('avci', 'Money Gun', 500), T0);
  const hunt = out.find((o) => o.t === 'hunt');
  assert.ok(hunt, 'av başlamalı');
  assert.deepEqual(hunt.owner, { id: 'avci', name: 'AVCI' });

  assert.deepEqual(g.tick(T0 + 1000).filter((o) => o.t === 'bite'), [], 'ilk ısırık 2,5 sn sonra');
  out = g.tick(T0 + 2500);
  const bite1 = out.find((o) => o.t === 'bite');
  assert.equal(bite1.target, 'kucuk');
  assert.equal(bite1.lostKg, 9);     // 30 kg'nin %30'u
  assert.equal(bite1.gainKg, 4.5);   // kaybın yarısı
  assert.equal(Math.round(g.players.get('kucuk').points), 210);
  assert.equal(Math.round(g.players.get('avci').points), 5045);

  out = g.tick(T0 + 4700);
  assert.equal(out.find((o) => o.t === 'bite').target, 'orta');
  out = g.tick(T0 + 6900); // kalkanlı dışında aday kalmadı → av biter
  assert.equal(out.filter((o) => o.t === 'bite').length, 0);
  assert.ok(out.some((o) => o.t === 'huntEnd' && o.count === 2));
  assert.equal(g.hunts.length, 0);
  assert.equal(Math.round(g.players.get('kalkanli').points), 1000, 'kalkanlı hiç ısırılmadı');
});

test('Köpek balığı ısırığı en fazla 100 kg alır; panelden salınan vahşi köpek balığında kimse kazanmaz', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0;
  g.handle(gift('dev', 'Galaxy', 1000, 3), T0); // 3000 kg
  const out = g.startHunt(null, 1, T0, []);
  assert.equal(out.find((o) => o.t === 'hunt').owner, null);
  const bite = g.tick(T0 + 2500).find((o) => o.t === 'bite');
  assert.equal(bite.lostKg, 100);
  assert.equal(bite.gainKg, 0);
});

test('Dev Ahtapot: beğeni ve hediye hasar verir, yenilince herkes kazanır', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('a', 'Rose', 1), T0);
  g.handle({ type: 'like', user: user('b'), count: 30 }, T0);
  let out = g.startBoss(T0, 300);
  assert.equal(out.find((o) => o.t === 'boss').boss.hp, 300);

  out = g.handle({ type: 'like', user: user('b'), count: 15 }, T0 + 10);
  assert.equal(out.find((o) => o.t === 'bossHit').hp, 285);

  out = g.handle(gift('a', 'Rose', 1), T0 + 20); // 1 jeton = 100 hasar
  assert.equal(out.find((o) => o.t === 'bossHit').hp, 185);

  const kgBefore = g.view(g.players.get('b')).kg;
  out = g.handle(gift('a', 'Rose', 1, 2), T0 + 30); // 200 hasar → yenildi
  const end = out.find((o) => o.t === 'bossEnd');
  assert.equal(end.result, 'win');
  assert.equal(end.top[0].id, 'a');
  assert.equal(end.top[0].dmg, 285);
  assert.equal(g.boss, null);
  assert.equal(g.view(g.players.get('b')).kg, kgBefore + 2, 'herkese +2 kg');
});

test('Dev Ahtapot süre dolunca kaçar', () => {
  const g = new GameLogic(cfg());
  g.startBoss(T0, 1000);
  assert.deepEqual(g.tick(T0 + 60_000).filter((o) => o.t === 'bossEnd'), []);
  const end = g.tick(T0 + 180_000).find((o) => o.t === 'bossEnd');
  assert.equal(end.result, 'escape');
  assert.equal(g.boss, null);
});

test('Destek: balık, efekt, kalkan verir; hediye atılmış gibi göstermez, kral / VIP / ahtapot değişmez', () => {
  const g = new GameLogic(cfg());
  g.startBoss(T0, 500);
  const izleyici = { id: 'gercek_ayse', name: 'Ayşe', avatar: '' };
  const texts = [];

  let out = g.support(izleyici, 'fish', {}, T0);
  assert.equal(out.find((o) => o.t === 'spawn').p.id, 'gercek_ayse');
  assert.equal(out.find((o) => o.t === 'toast').text, 'Ayşe akvaryuma katıldı!');
  texts.push(...out.filter((o) => o.t === 'toast').map((o) => o.text));

  out = g.support(izleyici, 'gift', { gift: 'Rose', count: 3 }, T0 + 1);
  const fx = out.find((o) => o.t === 'fx');
  assert.equal(fx.kind, 'yem');
  assert.equal(fx.gift, undefined, 'hediye simgesi / kart parlaması olmamalı');
  assert.equal(out.find((o) => o.t === 'toast' && o.kind === 'support').text, 'Ayşe +3 kg · Yem yağmuru!');
  assert.equal(g.view(g.players.get('gercek_ayse')).kg, 3);
  assert.equal(out.filter((o) => o.t === 'king' || o.t === 'thanks' || o.t === 'bossHit').length, 0, 'kral/teşekkür/ahtapot yok');
  assert.equal(g.players.get('gercek_ayse').sessionCoins, 0);
  assert.equal(g.boss.hp, 500);
  texts.push(...out.filter((o) => o.t === 'toast').map((o) => o.text));

  out = g.support(izleyici, 'shield', {}, T0 + 2);
  assert.ok(g.players.get('gercek_ayse').shieldUntil > T0 + 2);
  texts.push(...out.filter((o) => o.t === 'toast').map((o) => o.text));

  out = g.support(izleyici, 'gift', { gift: 'Money Gun', count: 1 }, T0 + 3);
  texts.push(...out.filter((o) => o.t === 'toast').map((o) => o.text));
  assert.ok(texts.some((t) => t === 'Köpek balığı Ayşe için avlanıyor! Kalkanı olmayan kaçsın!'));

  for (const t of texts) {
    assert.doesNotMatch(t, /Yayıncı|Gül|Para Tabancası|saldı|attı/, `hediye atılmış gibi yazmamalı: ${t}`);
  }
  assert.ok(g.support(izleyici, 'spotlight', {}, T0 + 4).some((o) => o.t === 'spotlight'));
  assert.deepEqual(g.support(izleyici, 'gift', { gift: 'Olmayan Hediye' }, T0 + 5).filter((o) => o.t === 'fx'), []);
});

test('Program yayın ortasında kapanıp açılırsa kral, VIP ve ekrandaki balıklar geri gelir', () => {
  const g = new GameLogic(cfg());
  const now = Date.now();
  g.handle(gift('kral', 'Galaxy', 1000), now);
  g.handle(gift('ece', 'Finger Heart', 5, 2), now);
  const saved = JSON.parse(JSON.stringify(g.toJSON()));

  const g2 = new GameLogic(cfg(), saved);
  assert.equal(g2.kingView().id, 'kral');
  assert.equal(g2.view(g2.players.get('ece')).vip, 1);
  assert.deepEqual(g2.snapshot().fish.map((f) => f.id).sort(), ['ece', 'kral']);

  saved.session.at = now - 25 * 60_000; // 25 dk önce kaydedilmiş: yeni yayın sayılır
  const g3 = new GameLogic(cfg(), saved);
  assert.equal(g3.kingView(), null);
  assert.deepEqual(g3.snapshot().fish, []);
});

test('Yeni yayın: kral ve VIP sıfırlanır, kilolar kalır', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('kral', 'Galaxy', 1000), T0);
  assert.equal(g.kingView().id, 'kral');
  const out = g.newSession();
  assert.equal(g.kingView(), null);
  assert.equal(out.find((o) => o.t === 'update').p.vip, 0);
  assert.equal(g.view(g.players.get('kral')).kg, 1000);
});

test('Hediyenin kilosu sadece gönderene gider: balina ve sandık başkasını büyütmez', () => {
  const g = new GameLogic(cfg());
  g.handle({ type: 'like', user: user('b'), count: 30 }, T0);
  g.handle(gift('a', 'Rose', 1), T0);
  const bKg = g.view(g.players.get('b')).kg;
  const aKg = g.view(g.players.get('a')).kg;

  // Galaksi → balina, Donut → sandık, listede olmayan 1.000+ jetonluk hediye → balina
  const sent = [['Galaxy', 1000, 'balina'], ['Doughnut', 30, 'sandik'], ['Lion', 29999, 'balina']];
  for (const [name, coins, kind] of sent) {
    const out = g.handle(gift('a', name, coins), T0 + 10);
    assert.ok(out.some((o) => o.t === 'fx' && o.kind === kind), `${name}: efekt yine ekranda`);
    assert.equal(out.some((o) => o.t === 'update' && o.p.id === 'b'), false, `${name}: b'ye kilo gitmez`);
  }
  assert.equal(g.view(g.players.get('b')).kg, bKg, 'başkasının balığı büyümez');
  assert.equal(g.view(g.players.get('a')).kg, aKg + 1000 + 30 + 29999, 'gönderen jetonu kadar büyür');

  // Panelden destek de aynı: sadece desteklenen büyür
  g.support(user('a'), 'gift', { gift: 'Galaxy' }, T0 + 20);
  assert.equal(g.view(g.players.get('b')).kg, bKg);
});
