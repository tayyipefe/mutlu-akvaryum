'use strict';

// 🎯 Admini yakala: yayıncı başlatır, izleyiciler beğeni ve !yakala ile kovalar, ilk 50 adıma ulaşan yakalar
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');
const { Yakala, YAKALA_DEFAULTS } = require('../src/yakala');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8').replace(/^﻿/, ''));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = 'pperspektif';
  c.eulerApiAnahtari = '';
  c.kurallar.baliginGelmesiIcinBegeni = 30;
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 0 };
  delete c.yakala;
  return c;
};
const user = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), avatar: '' });
const T0 = 70_000_000;

function kur() {
  const c = cfg();
  const g = new GameLogic(c);
  const y = new Yakala(g, () => c.yakala || {}, () => c.tiktokKullaniciAdi);
  const olay = (ev, t) => { const out = g.handle(ev, t); out.push(...y.note(ev, t)); return out; };
  const begen = (id, n, t) => olay({ type: 'like', user: user(id), count: n }, t);
  const yaz = (id, text, t) => olay({ type: 'chat', user: user(id), text }, t);
  return { c, g, y, begen, yaz };
}
const yakalaOlay = (out, durum) => out.find((o) => o.t === 'yakala' && o.durum === durum);

test('Varsayılanlar: 60 sn, 50 adım, yorum 10 adım (5 sn arayla), ödül 30 kg', () => {
  assert.deepEqual(YAKALA_DEFAULTS, { saniye: 60, adim: 50, yorumAdim: 10, yorumBekleme: 5, odulKg: 30 });
});

test('Başlatınca admin balığı yayıncının adıyla gelir; tur sürerken ikinci kez başlamaz', () => {
  const { y } = kur();
  const r = y.baslat(T0);
  assert.equal(r.ok, true);
  const b = yakalaOlay(r.out, 'basla');
  assert.ok(b, 'başla olayı');
  assert.equal(b.until, T0 + 60_000);
  assert.equal(b.admin.name, 'pperspektif');
  assert.equal(b.adim, 50);
  assert.equal(y.baslat(T0 + 1000).ok, false);
  assert.deepEqual(y.durum(T0 + 15_000), { kalan: 45, onde: null });
});

test('Beğeniler adım sayılır; 50 adıma ilk ulaşan yakalar ve +30 kg kazanır', () => {
  const { g, y, begen } = kur();
  begen('ece', 30, T0 - 5000); begen('can', 30, T0 - 5000); // ikisinin de balığı var
  y.baslat(T0);
  begen('ece', 30, T0 + 1000);
  begen('can', 15, T0 + 2000);
  assert.deepEqual(y.durum(T0 + 2000), { kalan: 58, onde: { id: 'ece', name: 'Ece', oran: 60 } });
  const once = g.players.get('ece').points;
  const out = begen('ece', 20, T0 + 3000);
  const yk = yakalaOlay(out, 'yakalandi');
  assert.ok(yk, 'yakalandı');
  assert.equal(yk.kazanan.id, 'ece');
  assert.equal(yk.odulKg, 30);
  assert.ok(g.players.get('ece').points - once >= 300 - 1e-9 + 20 * g.R.begeniBasinaPuan - 1e-9, '+30 kg ödül');
  assert.equal(y.durum(T0 + 3000), null, 'tur bitti');
  assert.equal(y.note({ type: 'like', user: user('can'), count: 50 }, T0 + 4000).length, 0, 'bitince sayılmaz');
});

test('!yakala yorumu 10 adım; 5 sn içinde ikinci yorum sayılmaz', () => {
  const { y, begen, yaz } = kur();
  begen('efe', 30, T0 - 1000);
  y.baslat(T0);
  yaz('efe', '!yakala', T0 + 1000);
  yaz('efe', '!yakala', T0 + 3000);
  assert.equal(y.durum(T0 + 3000).onde.oran, 20);
  yaz('efe', '!YAKALA', T0 + 6500);
  assert.equal(y.durum(T0 + 6500).onde.oran, 40);
});

test('Botlar ve balığı olmayanlar kovalayamaz', () => {
  const { g, y } = kur();
  const bot = g.spawnBot(T0, []);
  y.baslat(T0);
  assert.equal(y.note({ type: 'like', user: { id: bot.id, name: bot.name }, count: 50 }, T0 + 100).length, 0);
  assert.equal(y.note({ type: 'chat', user: user('misafir'), text: '!yakala' }, T0 + 200).length, 0);
  assert.equal(y.durum(T0 + 300).onde, null);
});

test('Süre dolunca admin kaçar; ilerleme ekrana en fazla 4 kez/sn, ilk 5 kişiyle gider', () => {
  const { y, begen } = kur();
  for (const id of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) begen(id, 30, T0 - 1000);
  y.baslat(T0);
  ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].forEach((id, i) => begen(id, i + 1, T0 + 100));
  const ilerleme = [];
  for (let t = T0 + 100; t < T0 + 1100; t += 50) ilerleme.push(...y.tick(t).filter((o) => o.durum === 'ilerle'));
  assert.ok(ilerleme.length >= 1 && ilerleme.length <= 4, `${ilerleme.length} ilerleme`);
  assert.deepEqual(ilerleme[0].liste.map((x) => x.id), ['a6', 'a5', 'a4', 'a3', 'a2']);
  const kac = y.tick(T0 + 60_000);
  assert.ok(yakalaOlay(kac, 'kacti'), 'kaçtı');
  assert.equal(y.durum(T0 + 60_001), null);
});
