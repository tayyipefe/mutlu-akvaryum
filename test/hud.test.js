'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { GameLogic } = require('../src/game-logic');
const { ekranKutusu } = require('../src/hud');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8').replace(/^﻿/, ''));
// Ekranda yazan değerler config.json'daki dengeyle değil, bu sabit kurallarla denenir
const cfg = (degis = {}) => {
  const c = structuredClone(baseConfig);
  c.kurallar.jetonBasinaPuan = 30;
  c.kurallar.baliginGelmesiIcinBegeni = 30;
  c.yeme.acik = true;
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 120, kalkanDakika: 5 };
  c.cift = { acik: true };
  delete c.ekranHediyeleri;
  return Object.assign(c, degis);
};
const kutu = (c, durum) => ekranKutusu(c, new GameLogic(c), durum);

test('komut tahtasında sadece çalışan komutlar yazar, tasarımdaki sırayla (2 sütun)', () => {
  assert.deepEqual(kutu(cfg()).komutlar.map((x) => x.k), [
    '❤️ 30 kalp at', 'erkek ya da kız',
    '💌 !@ece', '💞 ikiniz de yazarsanız',
    '😋 !ye @ece', '💔 !ayrıl',
    '🐟 !balık', '🛡️ hediye atan',
  ]);
  assert.equal(kutu(cfg()).komutlar[1].a, 'cinsiyet seç');
});

test('yeme kapalıyken !ye yok; hediye kalkanı yoksa kalkan satırı yok; çift kapalıysa aşk satırları yok', () => {
  const c = cfg();
  c.yeme.acik = false;
  c.efektler.hediyeKalkaniSaniye = 0;
  c.cift.acik = false;
  assert.deepEqual(kutu(c).komutlar.map((x) => x.k), ['❤️ 30 kalp at', 'erkek ya da kız', '🐟 !balık']);
});

test('admini yakala turu sürerken !yakala satırı en üstte çıkar; kutu büyümesin diye iki açıklama satırı çekilir', () => {
  const k = kutu(cfg(), { yakala: true }).komutlar;
  // ne yazılacağı ve ne kazanılacağı açıkça yazar
  assert.deepEqual(k[0], { k: '🎯 Yoruma !yakala yaz', a: 'yakalayan +30 kg', vurgu: true });
  assert.equal(kutu(cfg({ yakala: { odulKg: 50 } }), { yakala: true }).komutlar[0].a, 'yakalayan +50 kg', 'ödül ayardan');
  assert.equal(k.length, 7, '1 tam satır + 6 komut = 4 satır (normalde 8 komut = 4 satır)');
  assert.ok(!k.some((x) => x.k === '💞 ikiniz de yazarsanız' || x.k === '🛡️ hediye atan'));
  assert.equal(kutu(cfg()).komutlar.some((x) => x.k.includes('!yakala')), false);
});

test('kalp sayısı ayardan gelir', () => {
  const c = cfg();
  c.kurallar.baliginGelmesiIcinBegeni = 50;
  assert.equal(kutu(c).komutlar[0].k, '❤️ 50 kalp at');
});

test('hediye kartı: resim, ad, ne işe yaradığı ve kazandırdığı kilo (jeton sayısı yazmaz)', () => {
  const h = kutu(cfg()).hediyeler;
  assert.deepEqual(h[0], { emoji: '🌹', ad: 'Gül', hediye: 'Rose', yazi: 'yem yağmuru', kg: '+3 kg', altin: false });
  assert.equal(h[4].yazi, '🛡️ 5 dk kalkan');
  assert.ok(h.every((x) => !('jeton' in x)), 'kartta jeton yok');
});

test('8 kart: 5 hediye, 2 büyük ödül, sonda altın çerçeveli en büyük balık', () => {
  const h = kutu(cfg()).hediyeler;
  assert.equal(h.length, 8);
  assert.deepEqual(h.map((x) => x.ad), ['Gül', 'Parmak Kalp', 'Parfüm', 'Donut', 'El Kalpleri', 'Para Tabancası', 'Galaksi', 'Ejderha Balığı']);
  assert.deepEqual(h[5], { emoji: '💸', ad: 'Para Tabancası', hediye: 'Money Gun', yazi: 'köpek balığı avı', kg: '+1.500 kg', altin: true });
  assert.equal(h[6].yazi, 'balina');
  assert.deepEqual(h[7], { emoji: '🐉', ad: 'Ejderha Balığı', hediye: '', yazi: 'en büyük balık', kg: '', altin: true });
});

test('ekrandaki hediyeler ayardan seçilebilir; bilinmeyen ad atlanır', () => {
  const h = kutu(cfg({ ekranHediyeleri: ['Doughnut', 'Yok Böyle', 'Rose'] })).hediyeler;
  assert.deepEqual(h.map((x) => x.ad), ['Donut', 'Gül', 'Para Tabancası', 'Galaksi', 'Ejderha Balığı']);
});

test('1 jeton kaç kg: ayardan', () => {
  assert.equal(kutu(cfg()).kgJeton, 3);
});

test('sıralama ekranda yatay 4 kişi: olay ve açılış bilgisi en fazla 4 kişi taşır', () => {
  const g = new GameLogic(cfg());
  let son = null;
  ['ali', 'ece', 'can', 'nur', 'efe', 'su'].forEach((id, i) => {
    const out = g.handle({ type: 'gift', user: { id, name: id, avatar: '' }, gift: { id: 'Rose', name: 'Rose', coins: 1, image: '' }, count: 10 + i }, 1_000_000 + i);
    son = out.filter((o) => o.t === 'board').pop() || son;
  });
  assert.equal(son.top.length, 4);
  assert.equal(son.top[0].id, 'su');
  assert.equal(g.snapshot().board.length, 4);
});

test('kutudaki hiçbir yazı hediye istemez', () => {
  const k = kutu(cfg(), { yakala: true });
  const yazilar = [...k.komutlar.flatMap((x) => [x.k, x.a]), ...k.hediyeler.flatMap((x) => [x.ad, x.yazi])];
  for (const y of yazilar) assert.doesNotMatch(y, /hediye at(ın)?!|gönder(in)?!/i, y);
});
