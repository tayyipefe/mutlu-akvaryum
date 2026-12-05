// 3D balık katmanının saf hesapları: koordinat çevirme, yön açısı, tür → model eşlemesi, balık boyu.
// Hem tarayıcıda (window.Balik3DHesap) hem Node testlerinde (module.exports) çalışır.
(function (g) {
  'use strict';

  const SAHNE_G = 1080;
  const SAHNE_Y = 1920;
  const KAMERA_Z = 2600;
  const KAMERA = { z: KAMERA_Z, fov: 2 * Math.atan((SAHNE_Y / 2) / KAMERA_Z) * 180 / Math.PI };

  const YAN_ACI = 0.35; // balık tam yandan değil, hafif kameraya dönük durur (3/4 görünüş)

  // Aşama 2'de her tür kendi modelini alana kadar 4 model + renkli deri
  const MODELLER = {
    goldfish: ['japon', 'japon'],
    guppy: ['japon', 'lepistes'],
    clown: ['palyaco', 'palyaco'],
    tang: ['palyaco', 'cerrah'],
    angel: ['palyaco', 'melek'],
    koi: ['koi', 'koi'],
    pufferfish: ['japon', 'balon'],
    seahorse: ['palyaco', 'mor'],
    octopus: ['koi', 'kirmizi'],
    dolphin: ['kopek', 'yunus'],
    shark: ['kopek', 'kopek'],
    whale: ['kopek', 'balina'],
    dragonfish: ['koi', 'ejderha'],
    admin: ['koi', 'altin'], // 🎯 admini yakala: yayıncının altın balığı
  };

  // Türün taban boyu (px, yarım boy): küçük balıktan balinaya doğru büyür
  const TABAN = {
    anchovy: 78, scad: 82, clown: 80, mullet: 86, bluefish: 92, bonito: 100, pufferfish: 92,
    ray: 104, octopus: 108, dolphin: 128, shark: 146, whale: 168, dragonfish: 162,
    // eski tür adları (eski kayıt/ayar kalırsa)
    goldfish: 80, guppy: 77, tang: 86, angel: 90, koi: 110, seahorse: 100,
  };
  const BOY_MIN = 77;
  const BOY_MAX = 180;

  function dunya(x, y) {
    return { x: x - SAHNE_G / 2, y: SAHNE_Y / 2 - y };
  }

  // flip: 1 sağa, -1 sola; arada (dönerken) yüzü kameraya gelir
  function yawFlip(flip) {
    const f = Math.max(-1, Math.min(1, Number(flip) || 0));
    return -YAN_ACI - (1 - f) / 2 * (Math.PI - 2 * YAN_ACI);
  }

  function modelSec(sp) {
    const m = Object.prototype.hasOwnProperty.call(MODELLER, sp) ? MODELLER[sp] : MODELLER.goldfish;
    return { model: m[0], deri: m[1] };
  }

  function balikBoyu(sp, kg) {
    const taban = Object.prototype.hasOwnProperty.call(TABAN, sp) ? TABAN[sp] : TABAN.goldfish;
    const boy = taban * (0.82 + 0.16 * Math.log10(1 + Math.max(0, Number(kg) || 0)));
    return Math.max(BOY_MIN, Math.min(BOY_MAX, boy));
  }

  // Beğeniyle / hediyeyle gelen balık üst kutunun hemen altından suya düşer.
  // Eskiden ekranın en tepesinden (kutunun arkasından) düşüyordu: 1,2 sn'lik düşüşün sadece son 0,2 sn'si görünüyordu.
  // Bu ayarla düşüş ~0,8-1,2 sn sürer ve tamamı görünür; balık yumuşakça iner.
  const DUSUS_G = 600;   // px/sn² (yerçekimi)
  const DUSUS_VY = 60;   // px/sn (ilk hız)
  function dususBaslat(kutuAlti, hedef) {
    const y = Math.min((Number(kutuAlti) || 0) + 10, hedef - 150);
    return { y, vy: DUSUS_VY, g: DUSUS_G };
  }

  const api = { dunya, yawFlip, modelSec, balikBoyu, dususBaslat, KAMERA, SAHNE_G, SAHNE_Y, BOY_MIN, BOY_MAX };
  g.Balik3DHesap = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
