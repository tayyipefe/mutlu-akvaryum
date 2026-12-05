'use strict';
// Kamera: yeni düşen balığa, türü büyüyen balığa ve arada bir rastgele balığa yakınlaşır
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../public/kamera.js');

const W = 1080; const H = 1920; const FX = 540; const FY = 1150;
const ekranda = (d, x, y) => [d.a * x + d.e, d.a * y + d.f];

test('yakınlaşınca hedef balık ekranın görünür ortasına gelir', () => {
  const d = K.donusum(420, 1000, 1.6, FX, FY, W, H);
  assert.equal(d.a, 1.6);
  assert.deepEqual(ekranda(d, 420, 1000).map(Math.round), [FX, FY]);
});

test('yakınlaşmada akvaryumun dışı (boşluk) asla görünmez; z=1 iken görüntü kaymaz', () => {
  for (const [x, y] of [[0, 0], [1080, 1920], [40, 1900], [1050, 700]]) {
    const d = K.donusum(x, y, 1.8, FX, FY, W, H);
    const [sx0, sy0] = ekranda(d, 0, 0); const [sx1, sy1] = ekranda(d, W, H);
    assert.ok(sx0 <= 0.001 && sy0 <= 0.001 && sx1 >= W - 0.001 && sy1 >= H - 0.001, `${x},${y}`);
  }
  assert.deepEqual(K.donusum(200, 300, 1, FX, FY, W, H), { a: 1, e: 0, f: 0 });
});

test('yeni balık gelince ona, türü büyüyünce daha yakına gider; büyüyen yeni geleni keser', () => {
  const y = new K.Yonetmen({ rnd: () => 0.5 });
  assert.equal(y.istek('yeni', 'ece', 10), true);
  let h = y.kare(10.1, { acik: true, varMi: () => true });
  assert.deepEqual(h, { id: 'ece', zoom: K.AYAR.yeni.zoom });
  assert.equal(y.istek('buyudu', 'efe', 11), true, 'daha önemli');
  h = y.kare(11.1, { acik: true, varMi: () => true });
  assert.equal(h.id, 'efe');
  assert.ok(K.AYAR.buyudu.zoom > K.AYAR.yeni.zoom);
  assert.equal(y.istek('yeni', 'can', 12), false, 'büyüme sürerken yeni gelen beklemez, atlanır');
});

test('yakınlaşma birkaç saniye sürer, sonra geri çekilir; arka arkaya yeni gelenler kamerayı sürekli oynatmaz', () => {
  const y = new K.Yonetmen({ rnd: () => 0.5 });
  y.istek('yeni', 'a', 0);
  assert.ok(y.kare(K.AYAR.yeni.sure - 0.1, { acik: true, varMi: () => true }));
  assert.equal(y.kare(K.AYAR.yeni.sure + 0.1, { acik: true, varMi: () => true }), null, 'süre bitti');
  assert.equal(y.istek('yeni', 'b', K.AYAR.yeni.sure + 0.5), false, 'yeni gelenler arasında bekleme');
  assert.equal(y.istek('yeni', 'c', 9), true);
});

test('balık ekrandan çıkarsa ya da kamera kapalıysa / büyük an sürüyorsa yakınlaşma biter', () => {
  const y = new K.Yonetmen({ rnd: () => 0.5 });
  y.istek('buyudu', 'a', 0);
  assert.equal(y.kare(1, { acik: true, varMi: () => false }), null, 'balık gitti');
  y.istek('buyudu', 'b', 10);
  assert.equal(y.kare(10.5, { acik: false, varMi: () => true }), null, 'panelden kapatıldı');
  y.istek('buyudu', 'c', 20);
  assert.equal(y.kare(20.5, { acik: true, mesgul: true, varMi: () => true }), null, 'admini yakala / ahtapot / av sürüyor');
});

test('büyük hediye balina/köpek balığı çağırınca büyüyen balığa yakınlaşma o an bitince yapılır (15 sn içinde)', () => {
  const y = new K.Yonetmen({ rnd: () => 0.5 });
  y.istek('buyudu', 'efe', 0);
  assert.equal(y.kare(0.5, { acik: true, mesgul: true, varMi: () => true }), null, 'balina geçerken geniş');
  assert.equal(y.kare(6, { acik: true, mesgul: true, varMi: () => true }), null);
  assert.deepEqual(y.kare(8, { acik: true, varMi: () => true }), { id: 'efe', zoom: K.AYAR.buyudu.zoom }, 'balina geçti');
  assert.ok(y.kare(8 + K.AYAR.buyudu.sure - 0.1, { acik: true, varMi: () => true }), 'tam süre yakın kalır');
  y.istek('buyudu', 'can', 30);
  y.kare(30.5, { acik: true, mesgul: true, varMi: () => true });
  assert.equal(y.kare(50, { acik: true, varMi: () => true }), null, '15 sn geçti: artık yakınlaşmaz');
  y.istek('buyudu', 'nur', 60);
  y.kare(60.5, { acik: false, varMi: () => true });
  assert.equal(y.kare(61, { acik: true, varMi: () => true }), null, 'kamera kapatıldıysa bekletilmez');
});

test('arada bir (45-75 sn) rastgele bir balığa yakınlaşır; büyük an sürerken yapmaz', () => {
  const y = new K.Yonetmen({ rnd: () => 0 }); // her seferinde en kısa süre: 45 sn
  const ortam = { acik: true, varMi: () => true, rastgele: () => 'deniz' };
  assert.equal(y.kare(10, ortam), null);
  assert.deepEqual(y.kare(45.5, ortam), { id: 'deniz', zoom: K.AYAR.rastgele.zoom });
  assert.equal(y.kare(45.5 + K.AYAR.rastgele.sure + 0.1, ortam), null);
  assert.equal(y.kare(95, { ...ortam, mesgul: true }), null, 'meşgulken sırası geçer');
  assert.equal(y.kare(96, { ...ortam, rastgele: () => null }), null, 'balık yoksa yakınlaşmaz');
});
