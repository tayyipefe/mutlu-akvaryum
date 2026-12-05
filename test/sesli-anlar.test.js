'use strict';
// Sesli anlar: "Efe balina oldu!", "Ece hamsi oldu!", admini yakala başlarken ne yapılacağı
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { SesliAnlar, yakalaBaslaSesi } = require('../src/sesli-anlar');
const { GameLogic } = require('../src/game-logic');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8').replace(/^﻿/, ''));
const yeniBalik = (name, spName = 'Hamsi', ek = {}) => ({ t: 'spawn', yeni: true, reason: 'likes', p: { id: name, name, spName, ...ek } });
const turAtladi = (ad, tur, tier) => ({ t: 'toast', kind: 'tier', icon: '🎉', ad, tur, tier, text: `${ad} artık bir ${tur}!` });

test('türü değişince "Efe balina oldu!" der (tür adı küçük harfle)', () => {
  const s = new SesliAnlar();
  assert.equal(s.metin(turAtladi('Efe', 'Balina', 11), 1000), 'Efe balina oldu!');
  assert.equal(s.metin(turAtladi('Ece', 'Köpek Balığı', 10), 99_000), 'Ece köpek balığı oldu!');
});

test('yeni balık gelince "Ece hamsi oldu!" der; geri dönen ve bot balık için konuşmaz', () => {
  const s = new SesliAnlar();
  assert.equal(s.metin(yeniBalik('Ece'), 0), 'Ece hamsi oldu!');
  assert.equal(s.metin({ ...yeniBalik('Can', 'Balina'), yeni: false, reason: 'return' }, 99_000), null);
  assert.equal(s.metin(yeniBalik('🤖 Bot', 'Hamsi', { bot: true }), 199_000), null);
});

test('arka arkaya gelince 6 sn içinde tekrar konuşmaz; ahtapot ve üstü her zaman söylenir', () => {
  const s = new SesliAnlar();
  assert.ok(s.metin(yeniBalik('A'), 0));
  assert.equal(s.metin(yeniBalik('B'), 3000), null, 'çok sık');
  assert.equal(s.metin(turAtladi('C', 'Ahtapot', 8), 3500), 'C ahtapot oldu!', 'büyük tür beklemez');
  assert.equal(s.metin(turAtladi('D', 'Lüfer', 4), 6000), null, 'ahtapottan sonra da 6 sn bekler');
  assert.ok(s.metin(yeniBalik('E'), 12_000));
});

test('başka olaylar için konuşmaz', () => {
  const s = new SesliAnlar();
  assert.equal(s.metin({ t: 'toast', kind: 'join', text: 'x' }, 0), null);
  assert.equal(s.metin({ t: 'update', p: {} }, 0), null);
  assert.equal(s.metin(null, 0), null);
});

test('admini yakala başlarken ne yapılacağını söyler', () => {
  assert.equal(yakalaBaslaSesi(30), 'Admini yakala başladı! Yorumlara yakala yaz, yakalayan 30 kilo kazanır!');
});

test('oyun: ilk gelen balık "yeni", geri dönen değil; tür atlayınca kim ve hangi tür olduğu söylenir', () => {
  const g = new GameLogic(structuredClone(config));
  const u = { id: 'efe', name: 'Efe', avatar: '' };
  let out = g.handle({ type: 'like', user: u, count: 30 }, 1_000_000);
  assert.equal(out.find((o) => o.t === 'spawn').yeni, true);
  g.players.get('efe').onScreen = false; // sessiz kalıp akvaryumdan çıktı
  out = g.handle({ type: 'like', user: u, count: 1 }, 1_100_000);
  assert.equal(out.find((o) => o.t === 'spawn').yeni, false);
  out = g.handle({ type: 'gift', user: u, gift: { id: 'Galaxy', name: 'Galaxy', coins: 1000, image: '' }, count: 1 }, 1_200_000);
  const tur = out.find((o) => o.t === 'toast' && o.kind === 'tier');
  assert.equal(tur.ad, 'Efe');
  assert.equal(tur.tur, g.view(g.players.get('efe')).spName);
});
