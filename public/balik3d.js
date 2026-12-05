// 3D balık katmanı: balıklar kod içinde üretilen 3D modellerle çizilir (hazır resim yok).
// Her (model, deri) çifti tek seferde çizilir (instancing): 40 balık ≈ 39 çizim komutu.
// Hareket game.js'te kalır; burası her karede balıkların konum/yön/boy bilgisini alıp çizer.
// WebGL açılamazsa init() false döner, oyun eski 2D çizime düşer.
import * as THREE from 'three';
import { RoomEnvironment } from '/vendor/three/RoomEnvironment.js';

const H = window.Balik3DHesap;

// ------------------------------------------------------------------ yardımcılar
const cr = (vals, u) => { // Catmull-Rom: eşit aralıklı değerlerden yumuşak eğri
  const n = vals.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f), t = f - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[i + 1], p3 = vals[Math.min(n, i + 2)];
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
};
const tuval = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const doku = (c, tekrar) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  if (tekrar) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(tekrar[0], tekrar[1]); t.colorSpace = THREE.NoColorSpace; }
  return t;
};
// Doku satırları: v=0 karın, .25 sağ yan, .5 sırt, .75 sol yan, 1 karın
function golgele(x, w, h, sirt, karin) {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, karin); g.addColorStop(0.22, 'rgba(0,0,0,0)'); g.addColorStop(0.5, sirt); g.addColorStop(0.78, 'rgba(0,0,0,0)'); g.addColorStop(1, karin);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
}
const yan = (v) => (1 - Math.cos(v * Math.PI * 4)) / 2; // yanlarda 1, sırt ve karında 0
function bant(x, u0, u1, egri, renk = '#fbfbf6', cizgi = '#0d0d10') { // gövdeyi saran bant (yanlarda başa doğru kavisli)
  const W = x.canvas.width, Hh = x.canvas.height;
  x.beginPath();
  for (let y = 0; y <= Hh; y += 8) { const v = y / Hh; x.lineTo((u0 - egri * yan(v)) * W, y); }
  for (let y = Hh; y >= 0; y -= 8) { const v = y / Hh; x.lineTo((u1 - egri * yan(v)) * W, y); }
  x.closePath(); x.fillStyle = renk; x.fill();
  if (cizgi) { x.lineWidth = 9; x.strokeStyle = cizgi; x.stroke(); }
}
function pullar(x, u0, renk, isik, boy = 26) {
  const W = x.canvas.width, Hh = x.canvas.height;
  for (let r = 0; r * boy * 0.7 < Hh + boy; r++) {
    for (let c = 0; c * boy < W + boy; c++) {
      const px = c * boy + (r % 2 ? boy / 2 : 0), py = r * boy * 0.7;
      if (px < u0 * W) continue;
      x.beginPath(); x.arc(px, py, boy * 0.55, Math.PI * 0.1, Math.PI * 0.9); x.strokeStyle = renk; x.lineWidth = 2.2; x.stroke();
      x.beginPath(); x.arc(px, py - 3, boy * 0.42, Math.PI * 0.25, Math.PI * 0.75); x.strokeStyle = isik; x.lineWidth = 1.6; x.stroke();
    }
  }
}
let pulKabartmaDoku = null;
function pulKabartma() { // pul kabartması (ışık pulların üstünde kırılsın)
  if (pulKabartmaDoku) return pulKabartmaDoku;
  const [c, x] = tuval(128, 128);
  x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
  for (let r = -1; r < 6; r++) for (let k = -1; k < 6; k++) {
    const px = k * 32 + (r % 2 ? 16 : 0), py = r * 24;
    const g = x.createRadialGradient(px, py - 6, 2, px, py, 22);
    g.addColorStop(0, '#c8c8c8'); g.addColorStop(0.75, '#8a8a8a'); g.addColorStop(1, '#4a4a4a');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, 20, 0, Math.PI); x.fill();
  }
  pulKabartmaDoku = doku(c, [22, 8]);
  return pulKabartmaDoku;
}

// ------------------------------------------------------------------ deriler
const deriler = {
  palyaco() {
    const [c, x] = tuval(1024, 512);
    x.fillStyle = '#ff7410'; x.fillRect(0, 0, 1024, 512);
    golgele(x, 1024, 512, 'rgba(150,40,0,.5)', 'rgba(255,205,150,.6)');
    bant(x, 0.17, 0.245, 0.02);
    bant(x, 0.44, 0.545, 0.055);
    bant(x, 0.855, 0.925, 0.012);
    x.strokeStyle = 'rgba(120,30,0,.35)'; x.lineWidth = 6; x.beginPath(); x.moveTo(0.155 * 1024, 40); x.quadraticCurveTo(0.14 * 1024, 256, 0.155 * 1024, 472); x.stroke();
    return doku(c);
  },
  japon() {
    const [c, x] = tuval(1024, 512);
    const g = x.createLinearGradient(0, 0, 1024, 0);
    g.addColorStop(0, '#ff4a12'); g.addColorStop(0.22, '#ff8a1c'); g.addColorStop(0.5, '#ffb22e'); g.addColorStop(1, '#ff7a14');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    golgele(x, 1024, 512, 'rgba(160,50,0,.45)', 'rgba(255,240,200,.7)');
    pullar(x, 0.2, 'rgba(130,50,0,.38)', 'rgba(255,245,170,.55)', 30);
    return doku(c);
  },
  koi() {
    const [c, x] = tuval(1024, 512);
    x.fillStyle = '#f7f4ee'; x.fillRect(0, 0, 1024, 512);
    golgele(x, 1024, 512, 'rgba(200,190,170,.35)', 'rgba(255,255,255,.6)');
    x.save(); x.shadowColor = '#d42a10'; x.shadowBlur = 18; x.fillStyle = '#e2361c';
    const leke = (u, v, rx, ry) => { x.beginPath(); x.ellipse(u * 1024, v * 512, rx, ry, 0, 0, Math.PI * 2); x.fill(); };
    leke(0.1, 0.5, 90, 70);
    leke(0.36, 0.42, 110, 60); leke(0.36, 0.58, 100, 55); leke(0.36, 0.3, 70, 40); leke(0.36, 0.7, 70, 40);
    leke(0.62, 0.48, 90, 50); leke(0.6, 0.62, 60, 30); leke(0.6, 0.36, 60, 30);
    x.restore();
    x.fillStyle = 'rgba(25,25,25,.85)';
    [[0.5, 0.28, 10], [0.54, 0.72, 9], [0.76, 0.5, 8]].forEach(([u, v, r]) => { x.beginPath(); x.arc(u * 1024, v * 512, r, 0, 7); x.fill(); });
    pullar(x, 0.18, 'rgba(120,100,80,.22)', 'rgba(255,255,255,.5)', 28);
    return doku(c);
  },
  kopek() {
    const [c, x] = tuval(1024, 512);
    x.fillStyle = '#6a84a0'; x.fillRect(0, 0, 1024, 512);
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, 'rgba(246,249,252,1)'); g.addColorStop(0.17, 'rgba(246,249,252,.95)'); g.addColorStop(0.27, 'rgba(246,249,252,0)');
    g.addColorStop(0.5, 'rgba(40,55,75,.45)');
    g.addColorStop(0.73, 'rgba(246,249,252,0)'); g.addColorStop(0.83, 'rgba(246,249,252,.95)'); g.addColorStop(1, 'rgba(246,249,252,1)');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    x.strokeStyle = 'rgba(30,40,55,.55)'; x.lineWidth = 5;
    for (let k = 0; k < 5; k++) { const u = (0.17 + k * 0.018) * 1024; [0.25, 0.75].forEach((v) => { x.beginPath(); x.moveTo(u, (v - 0.07) * 512); x.quadraticCurveTo(u - 8, v * 512, u, (v + 0.07) * 512); x.stroke(); }); }
    return doku(c);
  },
};
// Aşama 2'de kendi modelleri gelene kadar diğer türler: 4 modelden biri + kendi renkleri
const RENKLI = {
  lepistes: { sirt: '#1d5fb8', yan: '#63d4ff', karin: '#effbff', desen: 'benek', desenRenk: 'rgba(255,95,176,.85)', yzg: ['rgba(110,210,255,.92)', 'rgba(255,110,190,.4)'] },
  cerrah: { sirt: '#0b2a80', yan: '#1f63e8', karin: '#6fb0ff', desen: 'bant', desenRenk: '#0a1030', yzg: ['rgba(40,100,235,.95)', 'rgba(255,214,40,.92)'] },
  melek: { sirt: '#2f5fd8', yan: '#ffd84a', karin: '#fff4b8', desen: 'bant', desenRenk: '#2a56c8', yzg: ['rgba(255,214,70,.95)', 'rgba(60,110,230,.6)', 'rgba(30,70,200,.95)'] },
  balon: { sirt: '#7c6a2c', yan: '#e6cf72', karin: '#fffbea', desen: 'benek', desenRenk: 'rgba(74,56,20,.85)', yzg: ['rgba(230,205,110,.88)', 'rgba(255,245,200,.25)'] },
  mor: { sirt: '#4c1696', yan: '#a95cff', karin: '#f1dcff', desen: 'pul', desenRenk: 'rgba(255,215,255,.5)', yzg: ['rgba(175,100,255,.92)', 'rgba(255,170,240,.35)'] },
  kirmizi: { sirt: '#7c1006', yan: '#e8402a', karin: '#ffcab8', desen: 'benek', desenRenk: 'rgba(255,226,210,.85)', yzg: ['rgba(232,70,45,.92)', 'rgba(255,190,170,.3)'] },
  yunus: { sirt: '#43658a', yan: '#86a6c8', karin: '#f4f8fc', desen: 'duz', yzg: ['rgba(110,140,175,1)', 'rgba(95,125,160,1)'] },
  balina: { sirt: '#132648', yan: '#2b4c80', karin: '#d6e2f0', desen: 'duz', yzg: ['rgba(40,70,115,1)', 'rgba(30,55,95,1)'] },
  ejderha: { sirt: '#06584a', yan: '#22d3a0', karin: '#dcfff2', desen: 'pul', desenRenk: 'rgba(255,224,90,.6)', yzg: ['rgba(40,220,170,.92)', 'rgba(255,220,90,.4)'] },
  altin: { sirt: '#9a6400', yan: '#ffd34d', karin: '#fff6cf', desen: 'pul', desenRenk: 'rgba(255,255,255,.55)', yzg: ['rgba(255,211,77,.96)', 'rgba(255,240,180,.4)'] },
};
function renkliDeri(o) {
  const [c, x] = tuval(1024, 512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, o.karin); g.addColorStop(0.25, o.yan); g.addColorStop(0.5, o.sirt); g.addColorStop(0.75, o.yan); g.addColorStop(1, o.karin);
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
  const bas = x.createLinearGradient(0, 0, 1024, 0); // baş biraz koyu, kuyruk sapı biraz açık
  bas.addColorStop(0, 'rgba(0,0,0,.18)'); bas.addColorStop(0.25, 'rgba(0,0,0,0)'); bas.addColorStop(1, 'rgba(255,255,255,.08)');
  x.fillStyle = bas; x.fillRect(0, 0, 1024, 512);
  if (o.desen === 'pul') pullar(x, 0.18, o.desenRenk, 'rgba(255,255,255,.4)', 28);
  else if (o.desen === 'benek') {
    x.fillStyle = o.desenRenk;
    for (let i = 0; i < 150; i++) {
      const u = 0.16 + Math.random() * 0.78, v = Math.random();
      if (Math.abs(v - 0.5) < 0.06 || v < 0.08 || v > 0.92) continue; // sırt çizgisi ve karın düz kalsın
      x.beginPath(); x.arc(u * 1024, v * 512, 5 + Math.random() * 9, 0, 7); x.fill();
    }
  } else if (o.desen === 'bant') {
    bant(x, 0.2, 0.27, 0.03, o.desenRenk, null);
    bant(x, 0.52, 0.6, 0.05, o.desenRenk, null);
  }
  return doku(c);
}
function deriYap(ad) { return deriler[ad] ? deriler[ad]() : renkliDeri(RENKLI[ad] || RENKLI.lepistes); }

// Yüzgeç dokusu: soldan (gövdeye bağlandığı yer) sağa (uç) doğru renk ve saydamlık; yatay çizgiler = yüzgeç ışınları
function yuzgecDoku(r1, r2, kenarRenk) {
  const [c, x] = tuval(256, 256);
  const g = x.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, r1); g.addColorStop(1, r2);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i++) {
    const y = ((i + 0.5) / 28) * 256;
    x.strokeStyle = 'rgba(255,255,255,.32)'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, y + 3.5); x.lineTo(256, y + 3.5); x.stroke();
  }
  if (kenarRenk) {
    const k = x.createLinearGradient(180, 0, 208, 0); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(1, kenarRenk);
    x.fillStyle = k; x.fillRect(180, 0, 28, 256); x.fillStyle = kenarRenk; x.fillRect(208, 0, 48, 256);
  }
  return doku(c);
}

// ------------------------------------------------------------------ modeller (ölçüler boy = 1'e göre)
// h: gövde yüksekliği (burun→kuyruk sapı), yo: gövde ortasının yüksekliği, H: en büyük yarı yükseklik, w: kalınlık oranı
const TURLER = {
  palyaco: {
    h: [0.62, 0.86, 0.98, 1.0, 0.96, 0.82, 0.6, 0.4, 0.32], yo: [-0.12, -0.04, 0, 0.02, 0.02, 0.01, 0, 0, 0], H: 0.27, w: 0.5, alt: 0.92, burun: 0.09,
    parlak: 0.32, metal: 0, yanar: 0, pul: 0.4,
    yzg: ['rgba(255,118,18,.97)', 'rgba(255,150,60,.92)', 'rgba(12,12,14,.95)'],
    kuyruk: [[0, 0.075], [0.05, 0.13], [0.13, 0.165], [0.2, 0.12], [0.23, 0.04], [0.23, -0.04], [0.2, -0.12], [0.13, -0.165], [0.05, -0.13], [0, -0.075]],
    sirt: [[0.8, 0], [0.78, 0.07], [0.72, 0.12], [0.62, 0.13], [0.55, 0.08], [0.5, 0.1], [0.42, 0.09], [0.34, 0.07], [0.28, 0]],
    anal: [[0.82, 0], [0.8, 0.07], [0.74, 0.11], [0.66, 0.08], [0.62, 0]],
    karin: [[0.42, 0], [0.41, 0.06], [0.36, 0.09], [0.32, 0]],
    gogus: [[0.01, 0.028], [0.06, 0.06], [0.12, 0.06], [0.16, 0.02], [0.15, -0.03], [0.09, -0.055], [0.01, -0.028]],
    goz: { u: 0.1, y: 0.32, r: 0.045, iris: 0xd06010 },
  },
  japon: {
    h: [0.7, 0.9, 1.0, 1.0, 0.94, 0.78, 0.52, 0.32, 0.26], yo: [-0.1, -0.03, 0.02, 0.04, 0.03, 0.02, 0.01, 0, 0], H: 0.3, w: 0.62, alt: 0.95, burun: 0.1,
    parlak: 0.25, metal: 0.25, yanar: 0.6, pul: 0.7,
    yzg: ['rgba(255,128,24,.95)', 'rgba(255,220,170,.18)'],
    kuyruk: [[0, 0.07], [0.1, 0.2], [0.25, 0.32], [0.42, 0.37], [0.38, 0.15], [0.31, 0.02], [0.31, -0.02], [0.38, -0.15], [0.42, -0.37], [0.25, -0.32], [0.1, -0.2], [0, -0.07]],
    sirt: [[0.64, 0], [0.6, 0.12], [0.5, 0.24], [0.38, 0.24], [0.3, 0.12], [0.26, 0]],
    anal: [[0.8, 0], [0.78, 0.1], [0.72, 0.15], [0.67, 0.08], [0.66, 0]],
    karin: [[0.48, 0], [0.47, 0.1], [0.42, 0.14], [0.38, 0]],
    gogus: [[0.01, 0.03], [0.08, 0.07], [0.17, 0.07], [0.22, 0.02], [0.2, -0.04], [0.1, -0.06], [0.01, -0.03]],
    goz: { u: 0.11, y: 0.3, r: 0.05, iris: 0x8a4a00 },
  },
  koi: {
    h: [0.66, 0.82, 0.92, 0.96, 0.92, 0.8, 0.6, 0.4, 0.27], yo: [-0.16, -0.06, 0.02, 0.04, 0.04, 0.03, 0.02, 0.01, 0], H: 0.19, w: 0.78, alt: 0.9, burun: 0.11,
    parlak: 0.3, metal: 0.05, yanar: 0.25, pul: 0.6,
    yzg: ['rgba(255,250,246,.9)', 'rgba(255,236,226,.22)'],
    kuyruk: [[0, 0.05], [0.06, 0.11], [0.15, 0.17], [0.24, 0.22], [0.19, 0.08], [0.16, 0], [0.19, -0.08], [0.24, -0.22], [0.15, -0.17], [0.06, -0.11], [0, -0.05]],
    sirt: [[0.77, 0], [0.74, 0.06], [0.62, 0.075], [0.46, 0.09], [0.38, 0.07], [0.36, 0]],
    anal: [[0.85, 0], [0.83, 0.065], [0.78, 0.075], [0.76, 0]],
    karin: [[0.58, 0], [0.57, 0.07], [0.52, 0.08], [0.5, 0]],
    gogus: [[0.01, 0.025], [0.09, 0.05], [0.2, 0.05], [0.25, 0], [0.2, -0.04], [0.1, -0.05], [0.01, -0.025]],
    goz: { u: 0.09, y: 0.25, r: 0.032, iris: 0xb07a30 },
  },
  kopek: {
    h: [0.35, 0.62, 0.85, 1.0, 0.95, 0.75, 0.5, 0.28, 0.16], yo: [-0.25, -0.1, 0, 0.03, 0.03, 0.02, 0.02, 0.03, 0.05], H: 0.13, w: 0.85, alt: 0.85, burun: 0.16,
    parlak: 0.45, metal: 0, yanar: 0, pul: 0,
    yzg: ['rgba(96,124,152,1)', 'rgba(78,102,128,1)'],
    kuyruk: [[0, 0.05], [0.06, 0.11], [0.14, 0.2], [0.24, 0.32], [0.21, 0.18], [0.15, 0.04], [0.13, -0.02], [0.15, -0.09], [0.11, -0.14], [0.05, -0.09], [0, -0.05]],
    sirt: [[0.53, 0], [0.5, 0.05], [0.46, 0.15], [0.43, 0.2], [0.41, 0.1], [0.37, 0]],
    anal: [[0.83, 0], [0.82, 0.03], [0.79, 0.04], [0.77, 0]],
    karin: [[0.66, 0], [0.65, 0.04], [0.62, 0.05], [0.6, 0]],
    gogus: [[0.01, 0.03], [0.08, -0.01], [0.2, -0.1], [0.27, -0.16], [0.2, -0.15], [0.1, -0.08], [0.01, -0.03]],
    goz: { u: 0.13, y: 0.3, r: 0.016, iris: 0x111418 },
  },
};

// ------------------------------------------------------------------ geometri
function profil(t, uu) {
  const burun = Math.pow(Math.min(1, uu / t.burun), 0.55);
  const hh = Math.max(0, cr(t.h, uu)) * t.H * burun;
  return { h: hh, w: hh * t.w, yo: cr(t.yo, uu) * t.H };
}
function govdeGeo(t) {
  const seg = 64, hal = 32;
  const pos = new Float32Array((seg + 1) * (hal + 1) * 3), uv = new Float32Array((seg + 1) * (hal + 1) * 2), idx = [];
  let k = 0, q = 0;
  for (let i = 0; i <= seg; i++) {
    const uu = i / seg, p = profil(t, uu);
    for (let j = 0; j <= hal; j++) {
      const v = j / hal, a = v * Math.PI * 2 - Math.PI / 2;
      const s = Math.sin(a), c = Math.cos(a);
      const ss = Math.sign(s) * Math.pow(Math.abs(s), 0.9), cc = Math.sign(c) * Math.pow(Math.abs(c), 0.85);
      pos[k++] = 0.5 - uu; pos[k++] = p.yo + (s >= 0 ? p.h : p.h * t.alt) * ss; pos[k++] = p.w * cc;
      uv[q++] = uu; uv[q++] = v;
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < hal; j++) { const a = i * (hal + 1) + j, b = a + hal + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function egriNokta(n, t) {
  const k = n.length, f = t * (k - 1), i = Math.min(k - 2, Math.floor(f)), s = f - i;
  const p0 = n[Math.max(0, i - 1)], p1 = n[i], p2 = n[i + 1], p3 = n[Math.min(k - 1, i + 2)];
  return [0, 1, 2].map((d) => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * s + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * s * s + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * s * s * s));
}
// Yüzgeç: gövdeye bağlandığı çizgiden dış kenara yelpaze gibi açılan ızgara
function yuzgecGeo(taban, kenar, kivrim) {
  const K = 36, R = 10, pos = [], uv = [], idx = [];
  for (let k = 0; k <= K; k++) {
    const t = k / K, b = taban(t), o = egriNokta(kenar, t);
    for (let r = 0; r <= R; r++) {
      const s = r / R;
      pos.push(b[0] + (o[0] - b[0]) * s, b[1] + (o[1] - b[1]) * s, b[2] + (o[2] - b[2]) * s + Math.sin(t * Math.PI * 9) * kivrim * s * s);
      uv.push(s, t);
    }
  }
  for (let k = 0; k < K; k++) for (let r = 0; r < R; r++) { const a = k * (R + 1) + r, c = a + R + 1; idx.push(a, c, a + 1, c, c + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Birden çok geometriyi tek geometride birleştirir (ortak öznitelikler + indeksler)
function birlestir(geos) {
  const adlar = Object.keys(geos[0].attributes).filter((a) => geos.every((g) => g.attributes[a]));
  const out = new THREE.BufferGeometry();
  for (const a of adlar) {
    const boyut = geos[0].attributes[a].itemSize;
    const arr = new Float32Array(geos.reduce((s, g) => s + g.attributes[a].count * boyut, 0));
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[a].array, o); o += g.attributes[a].count * boyut; }
    out.setAttribute(a, new THREE.BufferAttribute(arr, boyut));
  }
  const idx = []; let taban = 0;
  for (const g of geos) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + taban); taban += g.attributes.position.count; }
  out.setIndex(idx);
  return out;
}
function renkVer(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

const modelGeo = {};
function modelParcalari(ad) { // her modelin gövde / yüzgeç / göz geometrisi bir kez üretilir
  if (modelGeo[ad]) return modelGeo[ad];
  const t = TURLER[ad];
  const P = (uu) => profil(t, uu);
  const xAt = (uu) => 0.5 - uu;
  const ustY = (uu) => { const p = P(uu); return p.yo + p.h; };
  const altY = (uu) => { const p = P(uu); return p.yo - p.h * t.alt; };
  const son = P(1), kx = -0.5;
  const sirtYuzgeci = (liste, yukari) => {
    const u0 = liste[0][0], u1 = liste[liste.length - 1][0];
    const y = (uu) => (yukari ? ustY(uu) : altY(uu));
    return yuzgecGeo((tt) => { const uu = u0 + (u1 - u0) * tt; return [xAt(uu), y(uu) + (yukari ? -1 : 1) * 0.02, 0]; },
      liste.map(([uu, yk]) => [xAt(uu), y(uu) + (yukari ? 1 : -1) * yk, 0]), 0.006);
  };
  const gp = P(0.28);
  const gogus = (taraf) => {
    const g = yuzgecGeo((tt) => [0, 0.028 - 0.056 * tt, 0], t.gogus.map(([dx, dy]) => [-dx, dy, 0]), 0.004);
    const o = new THREE.Object3D(); o.position.set(xAt(0.28), gp.yo - gp.h * 0.3, taraf * gp.w * 0.92); o.rotation.set(0, taraf * 0.6, 0.3); o.updateMatrix();
    return g.applyMatrix4(o.matrix);
  };
  const yuzgec = birlestir([
    yuzgecGeo((tt) => [kx + 0.03, son.yo + (1 - 2 * tt) * son.h * 0.9, 0], t.kuyruk.map(([dx, dy]) => [kx - dx, son.yo + dy, 0]), 0.014),
    sirtYuzgeci(t.sirt, true), sirtYuzgeci(t.anal, false), sirtYuzgeci(t.karin, false), gogus(1), gogus(-1),
  ]);
  // gözler: beyaz, renkli iris, siyah göz bebeği (tek geometri, köşe renkleriyle)
  const gz = P(t.goz.u), r = t.goz.r;
  const gx = xAt(t.goz.u), gy = gz.yo + gz.h * t.goz.y, gzz = gz.w * 0.82;
  const kure = (yaricap, hex, sx, sz, x, y, z) => {
    const g = new THREE.SphereGeometry(yaricap, 16, 12);
    g.scale(sx, 1, sz); g.translate(x, y, z);
    return renkVer(g, hex);
  };
  const gozler = [];
  for (const s of [1, -1]) {
    gozler.push(kure(r, 0xf4f1e8, 1, 1, gx, gy, s * gzz));
    gozler.push(kure(r * 0.78, t.goz.iris, 1, 0.55, gx + r * 0.08, gy, s * (gzz + r * 0.5)));
    gozler.push(kure(r * 0.46, 0x050505, 1, 0.5, gx + r * 0.12, gy, s * (gzz + r * 0.78)));
  }
  modelGeo[ad] = { govde: govdeGeo(t), yuzgec, goz: birlestir(gozler) };
  return modelGeo[ad];
}

// ------------------------------------------------------------------ malzemeler (örnek başına kıvrılma + ölünce griye dönme)
function bukulen(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aFaz;\nattribute float aGenlik;\nattribute float aGri;\nvarying float vGri;\n'
      + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float uu = clamp(0.5 - transformed.x, 0.0, 1.7);
        transformed.z += sin(aFaz - uu * 5.2) * aGenlik * pow(uu, 1.6);
        vGri = aGri;`);
    sh.fragmentShader = 'varying float vGri;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float parlaklik = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(parlaklik * 0.85), vGri);`);
  };
  m.customProgramCacheKey = () => 'balik3d-ornek';
  return m;
}
let gozMat = null;
function malzemeler(model, deri) {
  const t = TURLER[model];
  const yzgRenk = RENKLI[deri] ? RENKLI[deri].yzg : t.yzg;
  gozMat ||= bukulen(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1 }));
  return {
    govde: bukulen(new THREE.MeshPhysicalMaterial({
      map: deriYap(deri), bumpMap: t.pul ? pulKabartma() : null, bumpScale: t.pul, roughness: t.parlak, metalness: t.metal,
      clearcoat: 1, clearcoatRoughness: 0.12, iridescence: t.yanar, iridescenceIOR: 1.6, envMapIntensity: 0.9,
    })),
    yuzgec: bukulen(new THREE.MeshPhysicalMaterial({ map: yuzgecDoku(...yzgRenk), transparent: true, side: THREE.DoubleSide, roughness: 0.4, clearcoat: 0.6, depthWrite: false, envMapIntensity: 0.6 })),
    goz: gozMat,
  };
}

// ------------------------------------------------------------------ sahne
let renderer = null, sahne = null, kameraNesne = null;
const gruplar = new Map(); // "model|deri" → { model, deri, kap, liste, meshler: {govde, yuzgec, goz}, mats }
const kukla = new THREE.Object3D();
const PARCALAR = ['govde', 'yuzgec', 'goz'];

function sarmala(taban, n) { // modelin geometrisinin bu gruba ait kopyası + örnek başına öznitelikler
  // Kopya: grup büyüyünce eski geometri silinir; ortak olsaydı aynı modeli kullanan diğer grupların tamponları da silinirdi.
  const g = taban.clone();
  for (const ad of ['aFaz', 'aGenlik', 'aGri']) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(ad, a);
  }
  return g;
}
function kapasite(gr, n) {
  let kap = Math.max(16, gr.kap); // 16'dan başlar: çoğu tür hiç büyümez
  while (kap < n) kap *= 2;
  if (kap === gr.kap) return;
  const geo = modelParcalari(gr.model);
  for (const p of PARCALAR) {
    const eski = gr.meshler[p];
    if (eski) { sahne.remove(eski); eski.geometry.dispose(); eski.dispose(); }
    const m = new THREE.InstancedMesh(sarmala(geo[p], kap), gr.mats[p], kap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = p === 'yuzgec' ? 2 : 0;
    sahne.add(m);
    gr.meshler[p] = m;
  }
  gr.kap = kap;
}
function grupAl(model, deri) {
  const key = model + '|' + deri;
  let gr = gruplar.get(key);
  if (!gr) {
    gr = { model, deri, kap: 0, liste: [], meshler: {}, mats: malzemeler(model, deri) };
    kapasite(gr, 16);
    gruplar.set(key, gr);
  }
  return gr;
}

// Büyük balıklar biraz öne: üst üste gelince büyük olan önde görünür (2D'deki gibi). Ekrandaki yer ve boy değişmesin diye
// öne alınan balık o oranda ortaya çekilip küçültülür.
const karmaOnbellek = new Map();
function karma(id) {
  let h = karmaOnbellek.get(id);
  if (h === undefined) {
    h = 0; const s = String(id);
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    h = (h % 1000) / 1000;
    if (karmaOnbellek.size > 500) karmaOnbellek.clear();
    karmaOnbellek.set(id, h);
  }
  return h;
}
function derinlik(b) {
  const oran = (b.boy - H.BOY_MIN) / (H.BOY_MAX - H.BOY_MIN);
  return Math.max(0, Math.min(1, oran)) * 50 + karma(b.id) * 16;
}

let kamHedef = null, sonT = 0;
const kamPoz = new THREE.Vector3(0, 0, H.KAMERA.z), kamBakis = new THREE.Vector3(), istenenPoz = new THREE.Vector3(), istenenBakis = new THREE.Vector3();

function init(canvas) {
  if (api.hazir) return true;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    console.warn('3D balıklar açılamadı, 2D çizim kullanılacak:', e && e.message);
    renderer = null;
    return false;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.debug.onShaderError = (gl, program, vs, fs) => { // başka bir ekran kartında gölgelendirici derlenemezse 2D'ye dön
    api.hazir = false;
    console.warn('3D gölgelendirici derlenemedi, 2D çizime dönülüyor', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
  };
  canvas.addEventListener('webglcontextlost', (e) => { // ekran kartı 3D'yi bırakırsa oyun 2D çizime döner
    e.preventDefault();
    api.hazir = false;
    console.warn('3D bağlamı kayboldu, 2D çizime dönülüyor');
  });
  sahne = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  sahne.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  kameraNesne = new THREE.PerspectiveCamera(H.KAMERA.fov, H.SAHNE_G / H.SAHNE_Y, 10, 8000);
  kameraNesne.position.copy(kamPoz);
  sahne.add(new THREE.HemisphereLight(0x9cc4ff, 0x301040, 0.7));
  const ana = new THREE.DirectionalLight(0xfff2e0, 2.4); ana.position.set(-400, 900, 1200); sahne.add(ana);
  const camgobegi = new THREE.DirectionalLight(0x50dcff, 2.2); camgobegi.position.set(900, 200, -700); sahne.add(camgobegi);
  const pembe = new THREE.DirectionalLight(0xff4fd8, 1.8); pembe.position.set(-900, -400, -600); sahne.add(pembe);
  api.hazir = true;
  isit();
  return true;
}

// Bütün türlerin malzemelerini önceden hazırla (ilk kez görünen balık yayında takılma yapmasın)
const TUM_TURLER = ['goldfish', 'clown', 'koi', 'shark', 'guppy', 'tang', 'angel', 'pufferfish', 'seahorse', 'octopus', 'dolphin', 'whale', 'dragonfish', 'admin'];
function isit() {
  let i = 0;
  const adim = () => {
    if (!api.hazir) return;
    if (i < TUM_TURLER.length) {
      const m = H.modelSec(TUM_TURLER[i++]);
      grupAl(m.model, m.deri);
      setTimeout(adim, 40);
    } else {
      try { renderer.compile(sahne, kameraNesne); } catch { /* ilk çizimde derlenir */ }
    }
  };
  setTimeout(adim, 100);
}

function boyutla(genislikPx, yukseklikPx) {
  if (!renderer) return;
  renderer.setSize(Math.max(1, Math.round(genislikPx)), Math.max(1, Math.round(yukseklikPx)), false);
}

function kamera(hedef) {
  kamHedef = hedef && Number.isFinite(hedef.x) && Number.isFinite(hedef.y) ? { x: hedef.x, y: hedef.y, yakinlik: Math.max(1, Number(hedef.yakinlik) || 1.7) } : null;
}

function ciz(liste, t) {
  if (!api.hazir) return;
  const dt = Math.min(0.1, Math.max(0, t - sonT)); sonT = t;
  for (const gr of gruplar.values()) gr.liste.length = 0;
  for (const b of liste) {
    if (!b || !(b.boy > 0)) continue;
    const m = H.modelSec(b.sp);
    grupAl(m.model, m.deri).liste.push(b);
  }
  const kz = H.KAMERA.z;
  for (const gr of gruplar.values()) {
    const n = gr.liste.length;
    if (n > gr.kap) kapasite(gr, n);
    const { govde, yuzgec, goz } = gr.meshler;
    const faz = govde.geometry.attributes.aFaz, gen = govde.geometry.attributes.aGenlik, gri = govde.geometry.attributes.aGri;
    for (let i = 0; i < n; i++) {
      const b = gr.liste[i];
      const w = H.dunya(b.x, b.y);
      const z = Number.isFinite(b.z) ? b.z + 25 : derinlik(b), k = (kz - z) / kz; // b.z: sevgilisinin etrafında dönen balık
      kukla.position.set(w.x * k, w.y * k, z);
      kukla.rotation.set(Math.PI * (b.ters || 0), Number.isFinite(b.yaw) ? b.yaw : H.yawFlip(b.flip), b.egim || 0, 'YZX');
      kukla.scale.setScalar(b.boy * k);
      kukla.updateMatrix();
      govde.setMatrixAt(i, kukla.matrix); yuzgec.setMatrixAt(i, kukla.matrix); goz.setMatrixAt(i, kukla.matrix);
      faz.array[i] = b.faz || 0; gen.array[i] = b.genlik || 0.04; gri.array[i] = b.gri || 0;
    }
    for (const p of PARCALAR) {
      const mesh = gr.meshler[p];
      mesh.count = n;
      mesh.visible = n > 0; // bu türden balık yoksa hiç çizilmez
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }
    if (n) {
      // aynı öznitelik dizileri üç parçada da kullanılsın: yüzgeç ve göz de gövdenin değerlerini alır
      for (const p of ['yuzgec', 'goz']) {
        const at = gr.meshler[p].geometry.attributes;
        at.aFaz.array.set(faz.array.subarray(0, n)); at.aGenlik.array.set(gen.array.subarray(0, n)); at.aGri.array.set(gri.array.subarray(0, n));
      }
      for (const p of PARCALAR) {
        const at = gr.meshler[p].geometry.attributes;
        at.aFaz.needsUpdate = at.aGenlik.needsUpdate = at.aGri.needsUpdate = true;
      }
    }
  }
  // kamera: geniş plan ya da bir noktaya hafif yakınlaşma
  if (kamHedef) {
    const w = H.dunya(kamHedef.x, kamHedef.y);
    istenenPoz.set(w.x * 0.85, w.y * 0.85, kz / kamHedef.yakinlik); istenenBakis.set(w.x * 0.85, w.y * 0.85, 0);
  } else { istenenPoz.set(0, 0, kz); istenenBakis.set(0, 0, 0); }
  kamPoz.lerp(istenenPoz, Math.min(1, dt * 2.4));
  kamBakis.lerp(istenenBakis, Math.min(1, dt * 3));
  kameraNesne.position.copy(kamPoz);
  kameraNesne.lookAt(kamBakis);
  renderer.render(sahne, kameraNesne);
}

const api = { hazir: false, init, boyutla, ciz, kamera };
window.Balik3D = api;
window.dispatchEvent(new Event('balik3d-hazir'));
