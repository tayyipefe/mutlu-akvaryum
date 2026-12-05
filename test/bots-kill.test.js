'use strict';

// Yayıncının öldürme yetkisi ve BOT etiketli bot balıklar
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
  delete c.botlar; // testler varsayılan bot ayarlarıyla çalışsın
  // klasik kurallar (1 jeton = 1 kg, ısırıkta %30, hediye kalkanı yok); yeni denge: balance.test.js
  c.kurallar.jetonBasinaPuan = 10;
  c.yeme = { ...c.yeme, hedefinKaybettigiOran: 0.3, yiyeninAldigiPay: 0.5, enFazlaKayipKg: 0, korunanKucukKg: 0 };
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 0 };
  return c;
};
const user = (id) => ({ id, name: id.toUpperCase(), avatar: '' });
const gift = (uid, name, coins, count = 1) => ({ type: 'gift', user: user(uid), gift: { id: name, name, coins, image: '' }, count });
const likes = (uid, count) => ({ type: 'like', user: user(uid), count });
const T0 = 5_000_000;

/** tick'i ms boyunca 250 ms adımlarla çalıştırır, çıkan mesajları döndürür */
function run(g, from, ms) {
  const out = [];
  let t = from;
  for (; t < from + ms; t += 250) out.push(...g.tick(t));
  return { out, t };
}

test('Öldürme: balık ölür, kilo ve beğeni sıfırlanır; jeton ve krallık durur', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('ali', 'Doughnut', 30), T0);
  const p = g.players.get('ali');
  assert.ok(p.onScreen && p.hasFish && p.points > 0);

  const r = g.kill('ali', T0 + 10);
  assert.equal(r.ok, true);
  assert.equal(r.name, 'ALI');
  assert.deepEqual(r.out.slice(0, 2).map((o) => o.t), ['kill', 'despawn'], 'yeni ekran ölüm animasyonu, eski ekran despawn');
  assert.ok(r.out.some((o) => o.t === 'toast' && o.kind === 'kill' && /balığın öldü/.test(o.text)));
  const board = r.out.find((o) => o.t === 'board');
  assert.ok(board && !board.top.some((x) => x.id === 'ali'), 'sıralamadan çıkar');
  assert.equal(p.hasFish, false);
  assert.equal(p.onScreen, false);
  assert.equal(p.points, 0);
  assert.equal(p.likes, 0);
  assert.equal(p.coins, 30, 'jetonlar silinmez');
  assert.equal(g.king, 'ali', 'kral kral olarak kalır');
  assert.equal(g.toJSON().players.find((x) => x.id === 'ali').hasFish, false, 'kayda da ölü yazılır');

  assert.equal(g.kill('ali', T0 + 20).ok, false, 'ölü balık tekrar öldürülemez');
  assert.equal(g.kill('kimseyok', T0 + 20).ok, false);
});

test('Öldürülen izleyici yorumla geri gelmez, yeniden beğeni sınırını doldurunca gelir', () => {
  const g = new GameLogic(cfg());
  const need = g.R.baliginGelmesiIcinBegeni;
  g.handle(likes('ece', need + 20), T0);
  assert.ok(g.players.get('ece').onScreen);
  g.kill('ece', T0 + 1);

  let out = g.handle({ type: 'chat', user: user('ece'), text: 'balığım nerede' }, T0 + 2);
  assert.equal(out.some((o) => o.t === 'spawn'), false);
  out = g.handle(likes('ece', need - 1), T0 + 3);
  assert.equal(out.some((o) => o.t === 'spawn'), false, 'sınırın bir eksiği yetmez');
  out = g.handle(likes('ece', 1), T0 + 4);
  assert.ok(out.some((o) => o.t === 'spawn' && o.p.id === 'ece'));
});

test('Öldürülen kişinin köpek balığı avı da biter', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('ali', 'Money Gun', 500), T0);
  assert.equal(g.hunts.length, 1);
  const r = g.kill('ali', T0 + 100);
  assert.ok(r.out.some((o) => o.t === 'huntEnd'));
  assert.equal(g.hunts.length, 0);
});

test('Botlar: tek tek gelir, BOT etiketlidir; sıralamaya, kayda, sayıma ve ödüllere girmez', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0.5;
  assert.equal(g.botsOn, false, 'varsayılan kapalı');
  g.handle(likes('ece', 30), T0);
  g.setBots(true, 'yavas', T0);

  const first = g.tick(T0);
  assert.equal(first.filter((o) => o.t === 'spawn').length, 1, 'hepsi birden gelmez');
  const { out } = run(g, T0 + 250, 100_000);
  const bots = g.botList();
  assert.equal(bots.length, 5, 'izleyici yokken en fazla bot');
  assert.ok(bots.every((b) => b.onScreen && b.id.startsWith('bot:') && /🤖$/.test(b.name)));
  assert.equal(new Set(bots.map((b) => b.botName)).size, 5, 'isimler farklı');
  const spawn = out.find((o) => o.t === 'spawn' && o.p.bot === true);
  assert.equal(spawn.reason, 'bot');
  // dekor balık: izleyici taklidi yapmaz — konuşmaz (oyun ekranı da üstüne isim yazmaz)
  assert.ok(!out.some((o) => o.t === 'say' && o.id.startsWith('bot:')), 'dekor balıklar konuşmaz');
  const turler = new Set(bots.map((b) => g.view(b).sp));
  assert.ok(turler.size >= 3, `dekor balıklar karışık küçük türler: ${[...turler]}`);
  for (const sp of turler) assert.ok(['anchovy', 'scad', 'clown', 'mullet', 'bluefish'].includes(sp), sp);

  assert.ok(g.board(50).every((x) => !x.id.startsWith('bot:')), 'sıralamada bot yok');
  const saved = g.toJSON();
  assert.ok(saved.players.every((x) => !x.id.startsWith('bot:')), 'kayıtta bot yok');
  assert.ok(saved.session.onScreen.every((id) => !id.startsWith('bot:')));
  assert.deepEqual(g.stats(), { onScreen: 1, withFish: 1, bots: 5 }, 'balık sayısına girmez');

  const before = bots.map((b) => b.points);
  g.festival();
  g.everyone(5, null, []);
  assert.deepEqual(bots.map((b) => b.points), before, 'festival / balina ödülü botlara gitmez');
});

test('Botlar izleyici arttıkça azalır, kapatınca hepsi gider', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0.5;
  g.setBots(true, 'orta', T0);
  let { t } = run(g, T0, 60_000);
  assert.equal(g.botList().length, 5);

  g.setAudience(15); // eşiğin yarısı → yarısı kalır (5 × 0,5 = 2,5 → 3)
  ({ t } = run(g, t, 60_000));
  assert.equal(g.botList().length, 3);

  g.setAudience(45); // eşiğin üstü → hiç bot yok
  ({ t } = run(g, t, 60_000));
  assert.equal(g.botList().length, 0);

  g.setAudience(0);
  ({ t } = run(g, t, 60_000));
  const off = g.setBots(false, 'orta', t);
  assert.equal(off.filter((o) => o.t === 'despawn').length, 5);
  assert.equal(g.botList().length, 0);
  assert.equal(run(g, t, 20_000).out.some((o) => o.t === 'spawn'), false, 'kapalıyken gelmez');
});

test('Botlar gerçek balıkları ekrandan itmez; ekran dolarsa önce bot gider', () => {
  const c = cfg();
  c.kurallar.ekrandakiMaksimumBalik = 4;
  const g = new GameLogic(c);
  g.random = () => 0.5;
  g.setBots(true, 'yavas', T0);
  let { t } = run(g, T0, 60_000);
  assert.equal(g.botList().length, 4, 'ekran sınırı kadar (5 istenir ama ekrana 4 sığar)');

  for (const id of ['a', 'b', 'c']) g.handle(likes(id, 30), (t += 10));
  ({ t } = run(g, t, 30_000));
  const on = [...g.players.values()].filter((p) => p.onScreen);
  assert.equal(on.length, 4);
  assert.equal(on.filter((p) => !p.bot).length, 3, 'üç gerçek balık da ekranda');
});

test('Dekor balık isimsizdir: !ye ile hedef alınmaz; köpek balığı onları da ısırır; temizle ve öldür siler', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0.5;
  g.setBots(true, 'yavas', T0);
  let { t } = run(g, T0, 20_000);
  const b = g.botList()[0];
  g.handle(gift('ali', 'Doughnut', 30), t);
  const out = g.handle({ type: 'chat', user: user('ali'), text: `!ye @${b.botName}` }, t + 10);
  assert.ok(!out.some((o) => o.t === 'eat' && o.target === b.id), 'isimle bulunmaz (ekranda adı yok)');
  assert.ok(!out.some((o) => o.t === 'say' && o.id === b.id), 'konuşmaz');

  g.handle(gift('veli', 'Money Gun', 500), t + 20);
  const hunt = run(g, t + 20, 30_000);
  t = hunt.t;
  assert.ok(hunt.out.some((o) => o.t === 'bite' && o.target.startsWith('bot:')));

  const victim = g.botList()[0];
  const r = g.kill(victim.id, t);
  assert.equal(r.ok, true);
  assert.equal(g.players.has(victim.id), false);
  assert.equal(r.out.some((o) => o.t === 'toast'), false, 'bot için duyuru yok');

  g.clearScreen();
  assert.equal(g.botList().length, 0);
});

test('Sahte test izleyicisi tamamen silinir: jetonu ve krallığı gider, taht gerçek izleyiciye geçer', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('talha', 'Rose', 1, 70), T0);                 // gerçek izleyici, 70 jeton
  g.handle(gift('selin_20', 'Galaxy', 1000), T0 + 1, 'test'); // panelden sahte izleyici
  assert.equal(g.king, 'selin_20');
  assert.equal(g.players.get('selin_20').test, true, 'panelden gelen yeni kişi test olarak işaretlenir');
  assert.equal(g.players.get('talha').test, undefined);
  g.startBoss(T0 + 2, 100_000);
  g.handle(gift('selin_20', 'Rose', 1), T0 + 3, 'test');      // ahtapota da vurdu

  const r = g.removeFake('selin_20');
  assert.equal(r.ok, true);
  assert.equal(r.name, 'SELIN_20');
  assert.equal(g.players.has('selin_20'), false);
  assert.equal(g.king, 'talha', 'taht bu yayında en çok jeton atan gerçek izleyiciye geçer');
  const k = r.out.find((o) => o.t === 'king');
  assert.equal(k.king.id, 'talha');
  assert.equal(k.changed, false, 'sessizce geçer, TAHT DEĞİŞTİ kutlaması olmaz');
  assert.deepEqual(r.out.slice(0, 2).map((o) => o.t), ['kill', 'despawn'], 'ekranda ölerek çıkar');
  assert.ok(r.out.some((o) => o.t === 'board' && !o.top.some((x) => x.id === 'selin_20')), 'sıralamadan çıkar');
  assert.equal(g.boss.dmg.has('selin_20'), false, 'ahtapot listesinden de çıkar');
  assert.ok(g.toJSON().players.every((x) => x.id !== 'selin_20'), 'kayıttan silinir');
  assert.equal(g.removeFake('selin_20').ok, false);
});

test('Tek kral sahteyse silinince taht boş kalır', () => {
  const g = new GameLogic(cfg());
  g.handle(gift('selin_20', 'Galaxy', 1000), T0, 'test');
  const r = g.removeFake('selin_20');
  assert.equal(g.king, null);
  assert.deepEqual(r.out.find((o) => o.t === 'king'), { t: 'king', king: null, changed: false });
});

test('Bütün sahte izleyicileri sil: listedekiler ve test işaretliler gider, gerçekler ve botlar kalır', () => {
  const g = new GameLogic(cfg());
  g.random = () => 0.5;
  g.handle(likes('mahmtt_41', 30), T0);        // gerçek
  g.handle(likes('ayse_10', 30), T0);          // eski kayıttan kalma sahte (işaretsiz, panelin listesinde)
  g.handle(likes('misafir', 30), T0, 'test');  // özel isimli sahte (işaretli)
  g.handle(likes('can_89', 30), T0);           // listede ama bu yayında gerçek izleyici olarak görüldü
  g.setBots(true, 'yavas', T0);
  run(g, T0, 20_000);
  const bots = g.botList().length;
  assert.ok(bots > 0);

  const r = g.removeFakes(['ayse_10', 'can_89', 'yok_11'], (id) => id === 'can_89');
  assert.deepEqual(r.names.sort(), ['AYSE_10', 'MISAFIR']);
  assert.ok(g.players.has('mahmtt_41') && g.players.has('can_89'), 'gerçekler kalır');
  assert.equal(g.players.has('ayse_10') || g.players.has('misafir'), false);
  assert.equal(g.botList().length, bots, 'botlara dokunmaz');
  assert.ok(r.out.some((o) => o.t === 'despawn' && o.id === 'ayse_10'), 'ekrandan da çıkar');
  assert.deepEqual(g.removeFakes(['ayse_10']).names, [], 'ikinci kez silinecek kimse yok');
});

test('Test işareti kayda yazılır; önceden var olan gerçek izleyici işaretlenmez', () => {
  const g = new GameLogic(cfg());
  g.handle(likes('ece', 30), T0);
  g.handle(likes('misafir', 30), T0, 'test');
  g.handle(likes('ece', 5), T0 + 1, 'test');
  const saved = g.toJSON();
  assert.equal(saved.players.find((x) => x.id === 'misafir').test, true);
  assert.equal('test' in saved.players.find((x) => x.id === 'ece'), false);
  const g2 = new GameLogic(cfg(), saved);
  assert.equal(g2.players.get('misafir').test, true);
  assert.equal(g2.players.get('ece').test, undefined);
});

test('Sessiz kalan balık ekrandan çıkar; kral, kalkanlı ve botlar kalır; etkileşince geri gelir', () => {
  assert.equal(new GameLogic(cfg()).R.sessizBalikDakika, 10, 'varsayılan 10 dakika');
  const c = cfg();
  c.kurallar.sessizBalikDakika = 1;
  const g = new GameLogic(c);
  g.random = () => 0.5;
  g.handle(likes('ece', 30), T0);              // sessiz kalacak
  g.handle(gift('ali', 'Doughnut', 30), T0);   // kral
  g.support(user('can'), 'shield', {}, T0);    // 5 dk kalkan
  g.setBots(true, 'yavas', T0);

  const { out } = run(g, T0 + 1000, 90_000);
  assert.deepEqual(out.filter((o) => o.t === 'despawn').map((o) => o.id), ['ece']);
  const ece = g.players.get('ece');
  assert.equal(ece.onScreen, false);
  assert.ok(ece.hasFish && ece.points > 0, 'balığı ve kilosu durur');
  assert.ok(g.players.get('ali').onScreen, 'kral kalır');
  assert.ok(g.players.get('can').onScreen, 'kalkanlı kalır');
  assert.ok(g.botList().length > 0, 'botlar sessizlikten etkilenmez');

  const back = g.handle(likes('ece', 1), T0 + 100_000);
  assert.ok(back.some((o) => o.t === 'spawn' && o.p.id === 'ece' && o.reason === 'return'), 'beğenince geri gelir');
});

test('Paylaşım kutlaması gelir; kişi başı oturum sınırı kadar', () => {
  const g = new GameLogic(cfg());
  const limit = g.R.oturumBasinaPaylasimLimiti;
  let fx = 0;
  for (let i = 0; i < limit + 2; i++) {
    const out = g.handle({ type: 'share', user: user('ece') }, T0 + i);
    const f = out.find((o) => o.t === 'fx' && o.kind === 'paylasim');
    if (f) {
      fx += 1;
      assert.equal(f.p.id, 'ece');
      assert.equal(f.kg, g.R.paylasimPuani / 10);
    }
  }
  assert.equal(fx, limit);
});

test('Bot ayarı config\'ten gelir', () => {
  const c = cfg();
  c.botlar = { acik: true, hiz: 'hizli' };
  const g = new GameLogic(c);
  assert.equal(g.botsOn, true);
  assert.equal(g.botSpeed, 'hizli');
  assert.equal(g.BOT.enFazlaBot, 5, 'eksik ayarlar varsayılandan tamamlanır');
});
