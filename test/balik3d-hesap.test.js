'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../public/balik3d-hesap.js');

const yakin = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);

test('oyun koordinatı 3D dünyaya çevrilir (merkez 0,0; y yukarı)', () => {
  assert.deepEqual(H.dunya(540, 960), { x: 0, y: 0 });
  assert.deepEqual(H.dunya(0, 0), { x: -540, y: 960 });
  assert.deepEqual(H.dunya(1080, 1920), { x: 540, y: -960 });
});

test('yön açısı: sağa, sola ve dönüş ortasında kameraya bakar', () => {
  yakin(H.yawFlip(1), -0.35, 'sağ');
  yakin(H.yawFlip(-1), -(Math.PI - 0.35), 'sol');
  yakin(H.yawFlip(0), -Math.PI / 2, 'orta');
});

test('türler 4 modelden birine ve kendi derisine eşlenir', () => {
  assert.deepEqual(H.modelSec('clown'), { model: 'palyaco', deri: 'palyaco' });
  assert.deepEqual(H.modelSec('goldfish'), { model: 'japon', deri: 'japon' });
  assert.deepEqual(H.modelSec('guppy'), { model: 'japon', deri: 'lepistes' });
  assert.deepEqual(H.modelSec('shark'), { model: 'kopek', deri: 'kopek' });
  assert.deepEqual(H.modelSec('dragonfish'), { model: 'koi', deri: 'ejderha' });
  assert.deepEqual(H.modelSec('yok'), { model: 'japon', deri: 'japon' });
  assert.deepEqual(H.modelSec('admin'), { model: 'koi', deri: 'altin' }, 'admini yakala: altın balık');
});

test('balık boyu 77 ile 180 px arasında kalır ve kiloyla büyür', () => {
  assert.ok(H.balikBoyu('goldfish', 0) >= 77);
  assert.ok(H.balikBoyu('guppy', 0) >= 77);
  assert.ok(H.balikBoyu('whale', 100000) <= 180);
  assert.ok(H.balikBoyu('koi', 100) > H.balikBoyu('koi', 10));
  assert.ok(H.balikBoyu('bilinmeyen', 5) >= 77);
});

// Oyundaki düşüşün aynısı: her karede hız yerçekimiyle artar, balık hedefe varınca durur (144 FPS)
function dus(d, hedef, kutuAlti) {
  const dt = 1 / 144;
  let y = d.y; let vy = d.vy; let gorunen = 0; let toplam = 0;
  while (y < hedef && toplam < 10) {
    vy += d.g * dt;
    y += vy * dt;
    toplam += dt;
    if (y > kutuAlti) gorunen += dt;
  }
  return { gorunen, sonHiz: vy };
}

test('beğeniyle gelen balık üst kutunun hemen altından düşer ve düşüşü gözle görülür', () => {
  for (const kutuAlti of [760, 806]) {
    for (const hedef of [1080, 1190, 1300]) {
      const d = H.dususBaslat(kutuAlti, hedef);
      assert.ok(d.y >= kutuAlti - 40 && d.y < hedef, `kutunun kenarından başlar (kutu ${kutuAlti}, başlangıç ${d.y})`);
      const s = dus(d, hedef, kutuAlti);
      assert.ok(s.gorunen >= 0.7 && s.gorunen <= 1.6, `düşüş ${s.gorunen.toFixed(2)} sn görünür (kutu ${kutuAlti}, hedef ${hedef})`);
      assert.ok(s.sonHiz < 1000, `yumuşak iner: ${Math.round(s.sonHiz)} px/sn`);
    }
  }
});

test('kutu çok uzunsa bile balık en az 150 px düşer', () => {
  const d = H.dususBaslat(1000, 1080);
  assert.ok(d.y <= 930, `başlangıç ${d.y}`);
});

test('kamera, z=0 düzleminde 1080x1920 alanı tam gösterecek açıda', () => {
  assert.equal(H.KAMERA.z, 2600);
  const yariYukseklik = Math.tan((H.KAMERA.fov * Math.PI / 180) / 2) * H.KAMERA.z;
  yakin(yariYukseklik, 960, 'yarı yükseklik');
});
