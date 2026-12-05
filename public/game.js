/*
 * Mutlu Akvaryum CANLI — oyun ekranı
 * Sunucudan gelen mesajlarla (spawn / update / fx / say / eat ...) akvaryumu canlandırır.
 * Kurallar sunucudadır; burası sadece görüntü, hareket ve efektlerdir.
 */
(() => {
  'use strict';

  const W = 1080;
  const H = 1920;
  const FLOOR = 1785;                                   // kumun başladığı yer
  const SWIM = { left: 60, right: W - 60, top: 900, bottom: 1700 };
  const PRIME = { top: 1040, bottom: 1300 };            // bildirimlerin altı, TikTok sohbetinin üstü: en görünür bölge
  let HUD_BOTTOM = 760;                                 // üst alanın bittiği yer (sayfa açılınca ölçülür: hudOlc)
  const topLimit = (size) => HUD_BOTTOM + 40 + size * 0.8; // isim etiketi panelin altında kalsın
  const FONT = 'Fredoka, "Segoe UI", system-ui, sans-serif';

  const $ = (s) => document.querySelector(s);
  const stage = $('#stage');
  const cv = $('#cv');
  const onCtx = cv.getContext('2d');             // ön katman: isimler, efektler, ön bitkiler
  const arkaCtx = $('#arka').getContext('2d');   // arka katman: deniz, ışık, bitkiler, yem (3D balıkların arkası)
  const glCanvas = $('#gl');                      // 3D balıklar (balik3d.js)
  let ctx = arkaCtx;                              // çizim fonksiyonları o an hangi katmana çizecekse
  let b3Denendi = new URLSearchParams(location.search).get('3d') === '0'; // ?3d=0 → acil durumda eski 2D balıklar
  const CINS_RENK = { erkek: '#50dcff', kiz: '#ff4fd8', yok: '#b46cff' }; // isim etiketinin halkası
  let adminC = null;     // 🎯 admini yakala turundaki altın balık
  let ciftlerTop = [];   // 💞 en tatlı çiftler (sıralamayla 10 sn'de bir yer değiştirir)
  let sonBoard = [];
  const b3Acik = () => !!(window.Balik3D && window.Balik3D.hazir);

  // ------------------------------------------------------------------ yardımcılar
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
  const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
  const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat('tr-TR');
  const fmtKg = (kg) => nf1.format(kg >= 100 ? Math.round(kg) : Math.round(kg * 10) / 10);
  const fmtInt = (n) => nf0.format(Math.round(n));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const proxied = (u) => (!u ? '' : /^https?:/i.test(u) ? '/img?u=' + encodeURIComponent(u) : u);
  const clock = () => performance.now() / 1000;
  const shorten = (s, n) => { const a = Array.from(String(s)); return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };

  // Yan mod (adreste ?yan): sahne 90° sola yatık çizilir, yatay 1920×1080 tam ekran pencereye birebir sığar.
  // LIVE Studio'da "Pencere yakalama" kaynağı saat yönünde 90° döndürülünce düz ve net görünür.
  // (LIVE Studio'nun Bağlantı kaynağı oyunu gizli bir pencerede açıyor; tarayıcı onu saniyede ~8 kareye kısıyor.)
  const SIDEWAYS = new URLSearchParams(location.search).has('yan');
  function fit() {
    let k = SIDEWAYS ? Math.min(innerWidth / H, innerHeight / W) : Math.min(innerWidth / W, innerHeight / H);
    // Pencere 1-2 piksel küçükse (ör. 1920×1079) ölçekleme yerine kenardan kırp: %99,9'luk ölçek her pikseli
    // komşusuyla karıştırıp görüntüyü bulanıklaştırır. Merkez de tam piksele oturur ki yarım piksel kayma olmasın.
    if (Math.abs(k - 1) < 0.03) k = 1;
    stage.style.left = `${Math.round(innerWidth / 2)}px`;
    stage.style.top = `${Math.round(innerHeight / 2)}px`;
    stage.style.transform = `translate(-50%, -50%)${SIDEWAYS ? ' rotate(-90deg)' : ''} scale(${k})`;
  }
  addEventListener('resize', fit);
  fit();

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ------------------------------------------------------------------ profil fotoğrafları
  const avatarCache = new Map();
  function hueOf(str) { let h = 0; for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; }
  function initialsCanvas(id, name) {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    const h = hueOf(id);
    const grd = g.createLinearGradient(0, 0, 96, 96);
    grd.addColorStop(0, `hsl(${h},78%,62%)`);
    grd.addColorStop(1, `hsl(${(h + 40) % 360},70%,42%)`);
    g.fillStyle = grd;
    g.beginPath(); g.arc(48, 48, 48, 0, 7); g.fill();
    const ch = (Array.from(String(name || id).replace(/^[^\p{L}\p{N}]+/u, ''))[0] || '?').toLocaleUpperCase('tr-TR');
    g.fillStyle = '#fff';
    g.font = `700 54px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 48, 52);
    return c;
  }
  function circleCanvas(img) {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    g.beginPath(); g.arc(48, 48, 48, 0, 7); g.clip();
    g.drawImage(img, 0, 0, 96, 96);
    return c;
  }
  function avatarFor(id, name, url) {
    const key = url || `#${id}`;
    let a = avatarCache.get(key);
    if (!a) {
      a = { canvas: initialsCanvas(id, name), dataUrl: '' };
      avatarCache.set(key, a);
      if (url) {
        const img = new Image();
        img.onload = () => { a.canvas = circleCanvas(img); };
        img.src = proxied(url);
      }
      if (avatarCache.size > 900) avatarCache.delete(avatarCache.keys().next().value);
    }
    return a;
  }
  function initialsUrl(id, name) {
    const a = avatarFor(id, name, '');
    if (!a.dataUrl) a.dataUrl = a.canvas.toDataURL();
    return a.dataUrl;
  }

  const imageCache = new Map();
  function imageFor(url) {
    if (!url) return null;
    let im = imageCache.get(url);
    if (!im) { im = new Image(); im.src = proxied(url); imageCache.set(url, im); }
    return im.complete && im.naturalWidth ? im : null;
  }

  // ------------------------------------------------------------------ sesler (dosya gerekmez)
  const Sound = (() => {
    let ac = null;
    let master = null;
    let enabled = true;
    function ensure() {
      if (!enabled) return null;
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = 0.2;
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac.state === 'running' ? ac : null;
    }
    function tone(f0, f1, dur, type = 'sine', vol = 0.4, delay = 0) {
      const a = ensure(); if (!a) return;
      const t0 = a.currentTime + delay;
      const o = a.createOscillator(); const g = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    function noise(dur, vol, from, to) {
      const a = ensure(); if (!a) return;
      const len = Math.floor(a.sampleRate * dur);
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      const src = a.createBufferSource(); src.buffer = buf;
      const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
      f.frequency.setValueAtTime(from, a.currentTime);
      f.frequency.exponentialRampToValueAtTime(to, a.currentTime + dur);
      const g = a.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(master); src.start();
    }
    let lastNom = 0;
    return {
      set(v) { enabled = !!v; if (!enabled && ac) ac.suspend().catch(() => {}); else ensure(); },
      unlock() { ensure(); },
      pop() { tone(380, 900, 0.16, 'sine', 0.45); },
      plop() { tone(760, 240, 0.14, 'sine', 0.35); tone(620, 200, 0.12, 'sine', 0.25, 0.12); },
      nom() { const t = clock(); if (t - lastNom < 0.12) return; lastNom = t; tone(rand(500, 700), 260, 0.07, 'sine', 0.12); },
      chime() { tone(880, 0, 0.25, 'triangle', 0.32); tone(1320, 0, 0.35, 'triangle', 0.28, 0.09); },
      fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0, 0.32, 'triangle', 0.3, i * 0.11)); },
      whoosh() { noise(1.6, 0.5, 180, 1400); },
      chomp() { tone(240, 90, 0.12, 'square', 0.22); tone(190, 70, 0.1, 'square', 0.18, 0.13); },
      dead() { tone(520, 160, 0.55, 'triangle', 0.3); tone(390, 110, 0.7, 'triangle', 0.22, 0.2); },
      bubbles() { for (let i = 0; i < 7; i++) tone(rand(500, 900), rand(1000, 1600), 0.08, 'sine', 0.18, i * 0.06); },
      isOn() { return enabled; },
      welcome() { // hoş geldin müziği (~2,4 sn): neşeli arpej, altta yumuşak akor
        [523, 659, 784, 1046, 880, 1046, 1318].forEach((f, i) => tone(f, 0, 0.45, 'triangle', 0.24, i * 0.15));
        [262, 330, 392].forEach((f) => tone(f, 0, 2.3, 'sine', 0.1, 0.05));
      },
    };
  })();
  addEventListener('pointerdown', () => Sound.unlock());

  // ------------------------------------------------------------------ dünya
  const fishes = new Map();
  let ranks = new Map();
  const pellets = [];
  const parts = [];
  const floats = [];
  const creatures = [];
  const eats = [];
  const ambient = [];
  let discoUntil = 0;
  let discoStart = 0;
  let chestUntil = 0;
  let chestLid = 0;
  let hud = null;
  let giftImages = {};
  let kingId = null;          // bu yayının kralı (en çok jeton atan)
  const hunters = new Map();  // avlanan köpek balıkları
  let bossC = null;           // Dev Ahtapot
  // 🎥 kamera: yeni düşen / türü büyüyen / arada bir rastgele balığa birkaç saniye yakınlaşır (kamera.js)
  const yonetmen = new Kamera.Yonetmen();
  const kam = { x: 540, y: 960, z: 1 };
  let kameraAcik = true;
  const VIP_STYLE = [
    null,
    { name: 'BRONZ', color: '#f3b57d', bg: '#7a4316' },
    { name: 'GÜMÜŞ', color: '#eef5fa', bg: '#4d6578' },
    { name: 'ALTIN', color: '#ffe066', bg: '#8a6200' },
    { name: 'ELMAS', color: '#a5f9ff', bg: '#0f6a88' },
  ];

  // Bot balıklar açıkça belli olsun: robot fotoğraf + BOT rozeti + mavi-gri konuşma balonu
  const BOT_BADGE = { name: 'BOT', color: '#d6ecff', bg: '#2e4d6b' };
  let botAvatarCv = null;
  function botAvatar() {
    if (botAvatarCv) return botAvatarCv;
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 96, 96);
    grd.addColorStop(0, '#9fc3dc');
    grd.addColorStop(1, '#3d5f7d');
    g.fillStyle = grd;
    g.beginPath(); g.arc(48, 48, 48, 0, 7); g.fill();
    g.font = '56px "Segoe UI Emoji", "Noto Color Emoji", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🤖', 48, 54);
    botAvatarCv = c;
    return c;
  }

  function fishSize(sp, kg) {
    return Balik3DHesap.balikBoyu(sp, kg); // küçük balıklar: 40 balık rahat sığsın (77–180 px)
  }

  class Fish {
    constructor(p, drop) {
      this.id = p.id;
      this.phase = rand(0, Math.PI * 2);
      this.x = rand(SWIM.left + 80, SWIM.right - 80);
      this.dropTarget = rand(PRIME.top + 40, PRIME.bottom);
      // Yeni gelen balık üst kutunun hemen altından suya düşer (düşüşün tamamı görünsün)
      const dus = drop ? Balik3DHesap.dususBaslat(HUD_BOTTOM, this.dropTarget) : null;
      this.y = dus ? dus.y : rand(SWIM.top + 60, SWIM.bottom - 40);
      this.dropping = drop;
      this.dropG = dus ? dus.g : 0;
      this.vx = 0;
      this.vy = dus ? dus.vy : 0;
      this.dir = Math.random() < 0.5 ? -1 : 1;
      this.flip = this.dir;
      this.tx = this.x; this.ty = this.y; this.nextPick = 0;
      this.pop = drop ? 0.2 : 1;
      this.glow = 0; this.mouthT = 0; this.boostT = 0; this.focusUntil = 0;
      this.say = null; this.forced = null; this.food = null; this.leaving = 0;
      this.apply(p);
      this.sizeNow = this.sizeTarget;
    }

    apply(p) {
      this.name = p.name;
      this.avatar = p.avatar;
      this.kg = p.kg;
      this.tier = p.tier;
      this.sp = p.sp;
      this.spName = p.spName;
      this.shieldUntil = p.shieldUntil || 0;
      this.vip = p.vip || 0;
      this.bot = !!p.bot;
      this.cins = p.cins || '';       // erkek / kiz: etiket rengi
      this.es = p.es || '';           // sevgilisi: birbirinin etrafında döner
      this.kalp = p.kalp || '';       // çiftin kalbi (adının yanında)
      this.kalpRenk = p.kalpRenk || '';
      if (this.es) this.teklif = null;
      this.sizeTarget = fishSize(this.sp, this.kg);
    }

    focus(t, secs) {
      this.focusUntil = Math.max(this.focusUntil, t + secs);
      this.nextPick = 0;
    }

    hop() { this.vy -= rand(220, 340); this.glow = 1; }

    talk(text, kind, t) {
      ctx.font = `600 30px ${FONT}`;
      const words = String(text).split(' ');
      const lines = [];
      let cur = '';
      for (const word of words) {
        const test = cur ? `${cur} ${word}` : word;
        if (ctx.measureText(test).width > 420 && cur) {
          lines.push(cur);
          cur = word;
          if (lines.length === 3) break;
        } else {
          cur = test;
        }
      }
      if (lines.length < 3) { if (cur) lines.push(cur); } else lines[2] += '…'; // devamı var
      for (let k = 0; k < lines.length; k++) {
        while (ctx.measureText(lines[k]).width > 440 && lines[k].length > 2) lines[k] = lines[k].slice(0, -2) + '…';
      }
      const w = Math.min(460, Math.max(...lines.map((l) => ctx.measureText(l).width)));
      this.say = { lines, w, kind, at: t, until: t + clamp(3.5 + text.length * 0.05, 3.5, 7) };
      this.focus(t, 5);
    }

    update(dt, t) {
      this.sizeNow = damp(this.sizeNow, this.sizeTarget, 3, dt);
      this.pop = Math.min(1, this.pop + dt * 2.2);
      this.glow = Math.max(0, this.glow - dt * 0.6);
      this.mouthT = Math.max(0, this.mouthT - dt);
      this.boostT = Math.max(0, this.boostT - dt);
      if (this.say && t > this.say.until) this.say = null;
      if (this.pendingBite && t - this.pendingAt > 3) releaseBite(this); // ısırık animasyonu kaybolduysa

      if (this.dying) { // ölü balık: ters döner, yavaşça yüzeye doğru süzülür
        this.vx = damp(this.vx, 0, 2, dt);
        this.vy = damp(this.vy, -70, 1.5, dt);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        return;
      }

      if (this.dropping) {
        this.vy += (this.dropG || 600) * dt;
        this.y += this.vy * dt;
        if (this.y >= this.dropTarget) {
          this.y = this.dropTarget;
          this.vy *= 0.12;
          this.dropping = false;
          splash(this.x, this.y, this.sizeNow);
        }
        return;
      }

      const es = this.es && fishes.get(this.es);
      if (es && !es.dying && !es.dropping && !es.leaving && !this.leaving && !this.forced && !es.forced && !this.kovala) {
        this.ciftteYuz(es, dt, t);
        return;
      }
      this.orbitZ = undefined; this.orbitYaw = undefined;

      // hedef seçimi: zorunlu hedef (ısırma) > admini kovala > teklif ettiğine yüz > yem > gezinme
      let tx; let ty;
      this.food = null;
      const charging = this.chargeUntil > t && bossC && bossC.state === 'fight';
      const teklifEdilen = this.teklif && this.teklif.until > t && fishes.get(this.teklif.to);
      if (this.forced) {
        tx = this.forced.x(); ty = this.forced.y();
      } else if (this.kovala && adminC) { // 🎯 admini kovalıyor: adımı arttıkça admine yaklaşır
        const kalan = 1 - this.kovala.oran / 100;
        tx = adminC.x + this.kovala.ox * (60 + kalan * 420);
        ty = adminC.y + this.kovala.oy * (40 + kalan * 260);
      } else if (charging) { // sahibi ahtapota vurdu: balık da saldırır
        tx = bossC.x + this.chargeOff; ty = bossC.y + 30;
      } else if (teklifEdilen && !teklifEdilen.dying) { // 💌 teklif ettiğine doğru yüzer, etrafında kalpler
        tx = teklifEdilen.x - Math.sign(teklifEdilen.x - this.x || 1) * (teklifEdilen.sizeNow * 0.6 + 40);
        ty = teklifEdilen.y;
        if (Math.random() < dt * 3) kalpCikar(this.x, this.y - this.sizeNow * 0.3, '#ff7aa8', 0.7);
      } else {
        const food = nearestPellet(this);
        if (food) {
          this.food = food; tx = food.x; ty = food.y;
        } else {
          const reached = (this.tx - this.x) ** 2 + (this.ty - this.y) ** 2 < 1600;
          if (t > this.nextPick || reached) {
            const focused = t < this.focusUntil;
            const top = topLimit(this.sizeNow);
            this.tx = rand(SWIM.left, SWIM.right);
            this.ty = focused
              ? rand(Math.max(PRIME.top, top), Math.max(PRIME.bottom, top + 60))
              : rand(Math.max(SWIM.top, top), SWIM.bottom);
            this.nextPick = t + rand(3, 8);
          }
          tx = this.tx; ty = this.ty;
        }
      }

      const dx = tx - this.x;
      const dy = ty - this.y;
      const d = Math.hypot(dx, dy) || 1;
      const sizeK = Math.sqrt(50 / Math.max(30, this.sizeNow));
      const maxV = (60 + 80 * sizeK) * (this.food ? 1.7 : 1) * (this.boostT > 0 ? 3.2 : 1) * (charging ? 2.4 : 1) * (this.kovala ? 2.6 : 1);
      const arrive = Math.min(1, d / 110);
      const k = 1 - Math.exp(-dt * (this.boostT > 0 ? 6 : 1.8));
      this.vx += ((dx / d) * maxV * arrive - this.vx) * k;
      this.vy += ((dy / d) * maxV * arrive * 0.75 - this.vy) * k;

      this.x += this.vx * dt;
      this.y += this.vy * dt + Math.sin(t * 1.3 + this.phase) * 6 * dt;
      const m = this.sizeNow * 0.5;
      this.x = clamp(this.x, 20 + m * 0.4, W - 20 - m * 0.4);
      this.y = clamp(this.y, Math.min(topLimit(this.sizeNow), FLOOR - 200), FLOOR - m * 0.6);

      if (Math.abs(this.vx) > 8) this.dir = Math.sign(this.vx);
      this.flip = damp(this.flip, this.dir, 7, dt);

      if (this.food && d < this.sizeNow * 0.45 + 8) eatPellet(this.food, this);
      this.parilti(dt);
    }

    // Elmas VIP ve kral balıklarının etrafında pırıltı
    parilti(dt) {
      const sparkleColor = this.id === kingId ? '#ffe066' : this.vip >= 4 ? '#a5f9ff' : null;
      if (sparkleColor && Math.random() < dt * 5) {
        const s = this.sizeNow;
        parts.push({ kind: 'star', x: this.x + rand(-s * 0.6, s * 0.6), y: this.y + rand(-s * 0.4, s * 0.4), vx: rand(-20, 20), vy: rand(-70, -25), g: 0, life: 0.9, max: 0.9, r: rand(5, 9), color: sparkleColor, rot: rand(0, 6), vr: 3 });
      }
    }

    // Sevgililer: ortak bir merkezin etrafında 3D döner (biri önden biri arkadan), merkez yavaşça gezer
    ciftteYuz(es, dt, t) {
      const c = ciftMerkezi(this, es, t);
      const th = c.aci + (this.id < es.id ? 0 : Math.PI);
      const R = Math.max(this.sizeNow, es.sizeNow) * 0.5 + 26;
      const nx = c.x + Math.cos(th) * R;
      const ny = c.y + Math.sin(t * 2 + (this.id < es.id ? 0 : 2)) * 8;
      const k = 1 - Math.exp(-dt * 5); // ilk anda zıplamasın: yumuşakça yerine otursun
      const ox = this.x; const oy = this.y;
      this.x += (nx - this.x) * k;
      this.y += (ny - this.y) * k;
      this.vx = (this.x - ox) / Math.max(dt, 1e-3);
      this.vy = (this.y - oy) / Math.max(dt, 1e-3);
      this.orbitZ = Math.sin(th) * R;
      this.orbitYaw = Math.atan2(-Math.cos(th), -Math.sin(th)); // dairenin yönüne bakar
      this.dir = -Math.sin(th) >= 0 ? 1 : -1;
      this.flip = damp(this.flip, this.dir, 7, dt);
      this.parilti(dt);
    }

    gorunenBoy() {
      return this.sizeNow * (0.25 + 0.75 * easeOutBack(this.pop)) * (1 - this.leaving);
    }

    // 3D katmana gidecek bilgi (balik3d.js BalikCizim)
    cizimBilgisi(t) {
      if (this.y < -300) return null;
      let s = this.gorunenBoy();
      if (s <= 1) return null;
      const speed = Math.hypot(this.vx, this.vy);
      let ters = 0;
      if (this.dying) {
        ters = clamp((t - this.dying) / 0.7, 0, 1);          // karnı üste döner
        s *= 1 - 0.9 * clamp((t - this.dying - 1.3) / 1.2, 0, 1); // sonra küçülüp kaybolur
      }
      return {
        id: this.id, x: this.x, y: this.y, flip: this.flip, sp: this.sp, boy: s,
        z: this.orbitZ, yaw: this.orbitYaw,                   // sevgilisinin etrafında dönerken
        egim: this.orbitYaw !== undefined ? 0 : clamp(-this.vy * 0.0016, -0.35, 0.35), // yukarı yüzerken burnu yukarı
        faz: this.dying ? 0 : t * (4 + speed / 35) + this.phase,
        genlik: this.dying ? 0 : 0.03 + Math.min(0.05, speed * 0.0002),
        gri: this.dying ? 1 : 0, ters,
      };
    }

    drawKalkan(t) { // 3D açıkken kalkan ön katmanda balığın üstüne çizilir
      if (Date.now() < this.shieldUntil && !this.dying && this.y >= -300) {
        const s = this.gorunenBoy();
        if (s > 1) drawShield(this.x, this.y, s, t + this.phase);
      }
    }

    // govde=false: sadece arkadaki ışıltılar (gövdeyi 3D katman çizer)
    drawBody(t, govde = true) {
      if (this.y < -300) return;
      const s = this.gorunenBoy();
      if (s <= 1) return;
      const flipK = this.dying ? clamp((t - this.dying) / 0.7, 0, 1) : 0; // 0 → 1: karnı üste döner
      ctx.save();
      ctx.translate(this.x, this.y);
      if (this.dying) {
        ctx.globalAlpha = 1 - clamp((t - this.dying - 1.3) / 1.2, 0, 1);
        ctx.filter = 'grayscale(1) brightness(0.85)';
      } else if (this.id === kingId) { // kralın altın ışığı
        const r = s * (1.45 + Math.sin(t * 3) * 0.08);
        const kg = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, r);
        kg.addColorStop(0, 'rgba(255,215,80,0.45)');
        kg.addColorStop(1, 'rgba(255,215,80,0)');
        ctx.fillStyle = kg;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      }
      if (this.glow > 0 && !this.dying) {
        const r = s * 1.3;
        const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        gg.addColorStop(0, `rgba(255,226,120,${0.55 * Math.min(1, this.glow)})`);
        gg.addColorStop(1, 'rgba(255,226,120,0)');
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      }
      if (govde) {
        ctx.rotate(clamp(this.vy * 0.0016, -0.35, 0.35) * (this.flip >= 0 ? 1 : -1));
        ctx.scale(this.flip, 1 - 2 * flipK);
        const speed = Math.hypot(this.vx, this.vy);
        const wag = this.dying ? 0 : Math.sin(t * (4 + speed / 35) + this.phase);
        FishArt.drawBody(ctx, this.sp, s, wag, this.mouthT > 0 ? this.mouthT / 0.3 : 0, this, t);
      }
      ctx.restore();

      if (govde && Date.now() < this.shieldUntil && !this.dying) drawShield(this.x, this.y, s, t + this.phase);
    }

    drawLabel(t) {
      if (this.bot) return; // dekor balık (kalabalık modu): isimsiz, etiketsiz — izleyici taklidi yapmaz
      if (this.y < -60 || this.leaving > 0.5) return;
      if (this.dying) { // ölen balığın üstünde kafatası
        const age = t - this.dying;
        ctx.save();
        ctx.globalAlpha = 1 - clamp((age - 1.3) / 1.2, 0, 1);
        ctx.font = '64px "Segoe UI Emoji", "Noto Color Emoji", serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('💀', this.x, this.y - this.sizeNow * 0.55 - 14 - Math.min(1, age * 2) * 24);
        ctx.restore();
        return;
      }
      const s = this.sizeNow * this.pop;
      const rank = ranks.get(this.id);
      const isKing = this.id === kingId;
      const vip = VIP_STYLE[this.vip] || null;
      const badge = vip || (this.bot ? BOT_BADGE : null);
      // botların etiketi biraz küçük ve soluk: gerçek izleyiciler öne çıksın
      const r = clamp(s * 0.2, 18, 30) * (isKing ? 1.25 : this.bot ? 0.85 : 1);
      const fs = Math.round(clamp(22 + s * 0.05, 24, 32) * (isKing ? 1.15 : 1)) - (this.bot ? 4 : 0);
      const sig = `${fs}|${this.name}|${this.vip}|${this.bot ? 1 : 0}|${this.kalp}`;
      if (this._sig !== sig) {
        this._sig = sig;
        this._label = shorten(this.name, 16) + (this.kalp ? ` ${this.kalp}` : ''); // sevgilisi varsa çiftin kalbi
        ctx.font = `700 ${fs}px ${FONT}`;
        this._tw = ctx.measureText(this._label).width;
        ctx.font = `700 15px ${FONT}`;
        this._bw = badge ? ctx.measureText(badge.name).width + 14 : 0;
      }
      const gap = 8;
      const totalW = r * 2 + gap + this._tw + (badge ? this._bw + 8 : 0);
      const cy = this.y - s * 0.62 - r - 4;
      const x0 = clamp(this.x - totalW / 2, 6, W - totalW - 6);
      const av = this.bot ? botAvatar() : avatarFor(this.id, this.name, this.avatar).canvas;

      ctx.save();
      if (this.bot) ctx.globalAlpha = 0.8;
      // profil fotoğrafı çerçevesi: kral altın, bot gri-mavi, diğerleri cinsiyet rengi (erkek camgöbeği, kız pembe, seçmemiş mor)
      ctx.beginPath(); ctx.arc(x0 + r, cy, r + (isKing ? 5 : 4), 0, 7);
      ctx.fillStyle = isKing ? '#ffd34d' : this.bot ? '#9fc3dc' : CINS_RENK[this.cins] || CINS_RENK.yok;
      ctx.fill();
      ctx.drawImage(av, x0, cy - r, r * 2, r * 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (isKing) {
        ctx.font = `${Math.round(r * 1.5)}px "Segoe UI Emoji", serif`;
        ctx.fillText('👑', x0 + r, cy - r - 4 + Math.sin(t * 3) * 3);
      } else if (rank !== undefined && rank < 3) {
        ctx.font = `${Math.round(r * 1.05)}px "Segoe UI Emoji", serif`;
        ctx.fillText(['🥇', '🥈', '🥉'][rank], x0 + r, cy - r - 2);
      }
      const nx = x0 + r * 2 + gap;
      ctx.font = `700 ${fs}px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(3,26,46,.88)';
      ctx.strokeText(this._label, nx, cy);
      ctx.fillStyle = isKing ? '#ffe066' : vip ? vip.color : this.bot ? BOT_BADGE.color : '#ffffff';
      ctx.fillText(this._label, nx, cy);
      if (badge) { // VIP ya da BOT rozeti
        const bx = nx + this._tw + 8;
        ctx.fillStyle = badge.bg;
        roundRect(bx, cy - 12, this._bw, 24, 12); ctx.fill();
        ctx.strokeStyle = badge.color; ctx.lineWidth = 2; ctx.stroke();
        ctx.font = `700 15px ${FONT}`;
        ctx.fillStyle = badge.color;
        ctx.fillText(badge.name, bx + 7, cy + 1);
      }
      if (t < this.focusUntil) {
        const info = `${fmtKg(this.kg)} kg · ${this.spName}`;
        ctx.font = `600 ${fs - 5}px ${FONT}`;
        ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(3,26,46,.88)';
        ctx.strokeText(info, x0 + r * 2 + gap, cy + fs * 0.95);
        ctx.fillStyle = '#9ff3ff';
        ctx.fillText(info, x0 + r * 2 + gap, cy + fs * 0.95);
      }
      ctx.restore();
    }

    drawSay(t) {
      if (!this.say) return;
      const b = this.say;
      const s = this.sizeNow * this.pop;
      const a = clamp(Math.min((t - b.at) / 0.18, (b.until - t) / 0.4), 0, 1);
      const lh = 36;
      const w = b.w + 36;
      const h = b.lines.length * lh + 18;
      const x = clamp(this.x - w / 2, 10, W - w - 10);
      // Normalde balığın üstünde; üst panele çarpacaksa balığın altına geçer
      const above = this.y - s * 0.62 - 64 - h >= HUD_BOTTOM;
      const y = above ? this.y - s * 0.62 - 64 - h : this.y + s * 0.55 + 22;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = b.kind === 'deny' ? '#ffe1e1' : b.kind === 'info' ? '#fff4c4' : b.kind === 'bot' ? '#dcebf7' : '#ffffff';
      roundRect(x, y, w, h, 20);
      ctx.fill();
      const tx = clamp(this.x, x + 26, x + w - 26);
      ctx.beginPath();
      if (above) { ctx.moveTo(tx - 13, y + h - 1); ctx.lineTo(tx, y + h + 16); ctx.lineTo(tx + 13, y + h - 1); }
      else { ctx.moveTo(tx - 13, y + 1); ctx.lineTo(tx, y - 16); ctx.lineTo(tx + 13, y + 1); }
      ctx.fill();
      ctx.fillStyle = b.kind === 'deny' ? '#8a1020' : b.kind === 'bot' ? '#2e4d6b' : '#0d2c44';
      ctx.font = `600 30px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      b.lines.forEach((l, i) => ctx.fillText(l, x + 18, y + 10 + i * lh));
      ctx.restore();
    }
  }

  function drawShield(x, y, s, t) {
    const R = (s * 0.8 + 14) * (1 + Math.sin(t * 3) * 0.03);
    ctx.save();
    const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R);
    g.addColorStop(0, 'rgba(200,255,255,0.05)');
    g.addColorStop(0.75, 'rgba(110,230,255,0.13)');
    g.addColorStop(1, 'rgba(110,230,255,0.42)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,255,.85)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, R * 0.8, -2.5 + Math.sin(t) * 0.25, -1.8 + Math.sin(t) * 0.25); ctx.stroke();
    ctx.restore();
  }

  // ------------------------------------------------------------------ yem
  function addPellets(n) {
    for (let i = 0; i < n; i++) {
      pellets.push({ // panelin hemen altından yağar (üstü TikTok yazılarıyla kapalı)
        x: rand(50, W - 50), y: rand(560, 800) - i * 5, vy: rand(90, 160),
        ph: rand(0, 6.28), life: 18, r: rand(6, 9), settled: 0,
      });
    }
    if (pellets.length > 260) pellets.splice(0, pellets.length - 260);
  }
  function nearestPellet(f) {
    if (!pellets.length) return null;
    let best = null; let bd = 430 * 430;
    for (const p of pellets) {
      if (p.y < SWIM.top - 120) continue;
      const d = (p.x - f.x) ** 2 + (p.y - f.y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function eatPellet(p, f) {
    const i = pellets.indexOf(p);
    if (i >= 0) pellets.splice(i, 1);
    f.mouthT = 0.3;
    for (let k = 0; k < 4; k++) parts.push({ kind: 'dot', x: p.x, y: p.y, vx: rand(-60, 60), vy: rand(-60, 20), g: 60, life: 0.5, max: 0.5, r: rand(2, 4), color: '#f6b25c' });
    Sound.nom();
  }

  // ------------------------------------------------------------------ parçacıklar & efektler
  function sparkle(x, y, n, color = '#fff3a8') {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2); const sp = rand(80, 320);
      parts.push({ kind: 'star', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, g: 120, life: rand(0.6, 1.2), max: 1.2, r: rand(5, 11), color, rot: rand(0, 6), vr: rand(-6, 6) });
    }
  }
  function splash(x, y, s) {
    for (let i = 0; i < 16; i++) {
      parts.push({ kind: 'bubble', x: x + rand(-s * 0.5, s * 0.5), y: y + rand(-10, 20), vx: rand(-40, 40), vy: rand(-180, -60), g: -40, life: rand(0.8, 1.6), max: 1.6, r: rand(4, 10) });
    }
    parts.push({ kind: 'ring', x, y, r: s * 0.4, vr: 260, life: 0.6, max: 0.6, color: 'rgba(220,250,255,' });
    Sound.pop();
  }
  function ringPulse(f, color) {
    for (let i = 0; i < 3; i++) parts.push({ kind: 'ring', x: f.x, y: f.y, r: f.sizeNow * 0.4 + i * 30, vr: 220, life: 0.9, max: 0.9, color, follow: f });
  }
  function bubbleBurst(n, f) {
    for (let i = 0; i < n; i++) {
      parts.push({ kind: 'bubble', x: rand(20, W - 20), y: FLOOR + rand(-20, 60), vx: rand(-20, 20), vy: rand(-420, -180), g: -30, life: rand(2.2, 4), max: 4, r: rand(6, 20), ph: rand(0, 6) });
    }
    if (f) ringPulse(f, 'rgba(180,240,255,');
  }
  function heartRain(n) {
    const colors = ['#ff4d7d', '#ff7aa8', '#ff9fc1', '#ff2d55', '#ffc2d6'];
    for (let i = 0; i < n; i++) {
      parts.push({ kind: 'heart', x: rand(30, W - 30), y: rand(-200, 800), vx: rand(-20, 20), vy: rand(220, 360), g: 0, life: 9, max: 9, r: rand(22, 46), color: colors[i % colors.length], ph: rand(0, 6), rot: rand(-0.4, 0.4) });
    }
  }
  // Tek bir kalp yükselir (sevgililerin üstünden, teklif edenin etrafından)
  function kalpCikar(x, y, color = '#ff7aa8', olcek = 1) {
    parts.push({ kind: 'heart', x: x + rand(-18, 18), y, vx: rand(-15, 15), vy: rand(-95, -60), g: 0, life: 1.7, max: 1.7, r: rand(14, 22) * olcek, color, ph: rand(0, 6), rot: rand(-0.3, 0.3) });
  }
  // Kalpler bir balıktan sevgilisine uçar (hediye ve beğeni manitaya gider)
  function kalpYolla(from, to, n, color = '#ff7aa8') {
    for (let i = 0; i < n; i++) {
      const life = rand(0.9, 1.3);
      parts.push({
        kind: 'heart', x: from.x + rand(-12, 12), y: from.y - from.sizeNow * 0.2, g: 0, life, max: life,
        vx: (to.x - from.x) / life + rand(-30, 30), vy: (to.y - from.y) / life - rand(20, 60),
        r: rand(16, 26), color, ph: rand(0, 6), rot: rand(-0.3, 0.3), delay: i * 0.08,
      });
    }
  }
  // Her çiftin ortak merkezi: yavaşça gezer, iki balık onun etrafında döner, üstünden ara sıra kalp yükselir
  const ciftMerkezleri = new Map();
  function ciftMerkezi(a, b, t) {
    const [s, l] = a.id < b.id ? [a, b] : [b, a];
    const key = `${s.id}|${l.id}`;
    let c = ciftMerkezleri.get(key);
    if (!c) {
      if (ciftMerkezleri.size > 40) for (const [k, v] of ciftMerkezleri) if (t - v.sonT > 5) ciftMerkezleri.delete(k);
      const x = (a.x + b.x) / 2; const y = (a.y + b.y) / 2;
      c = { x, y, tx: x, ty: y, next: 0, aci: s.x >= x ? 0 : Math.PI, sonT: t, kalpT: t + 0.5 };
      ciftMerkezleri.set(key, c);
    }
    if (c.sonT !== t) { // her karede bir kez ilerler
      const dt = clamp(t - c.sonT, 0, 0.05);
      c.sonT = t;
      const boy = Math.max(a.sizeNow, b.sizeNow);
      if (t > c.next) {
        c.tx = rand(SWIM.left + 120, SWIM.right - 120);
        c.ty = rand(Math.max(SWIM.top, topLimit(boy) + 30), SWIM.bottom - 60);
        c.next = t + rand(6, 10);
      }
      const dx = c.tx - c.x; const dy = c.ty - c.y; const m = Math.hypot(dx, dy) || 1; const v = Math.min(m, 45 * dt);
      c.x += (dx / m) * v; c.y += (dy / m) * v;
      c.aci += dt * 1.5;
      if (t > c.kalpT) { kalpCikar(c.x, c.y - boy * 0.45 - 16, a.kalpRenk || '#ff7aa8'); c.kalpT = t + 0.6; }
    }
    return c;
  }
  function chestBurst(n) {
    chestUntil = clock() + 5;
    const cx = CHEST.x; const cy = CHEST.y - 60;
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
      const sp = rand(380, 900);
      parts.push({ kind: Math.random() < 0.8 ? 'coin' : 'gem', x: cx + rand(-30, 30), y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 900, life: rand(1.6, 2.6), max: 2.6, r: rand(12, 20), rot: rand(0, 6), vr: rand(4, 12), color: ['#ff5d8f', '#5ee7ff', '#7dff9b', '#c879ff'][i % 4], delay: rand(0, 0.8) });
    }
  }
  function confetti(n) { // iki köşeden konfeti topu
    const colors = ['#ffd34d', '#ff7aa8', '#6ff0ff', '#7dff9b', '#c879ff', '#ff8a3d'];
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      parts.push({
        kind: 'confetti', x: left ? 40 : W - 40, y: 1700,
        vx: (left ? 1 : -1) * rand(150, 620), vy: rand(-1500, -850), g: 700,
        life: 6, max: 6, r: rand(12, 20), color: colors[i % colors.length],
        rot: rand(0, 6), vr: rand(-9, 9), ph: rand(0, 6), delay: rand(0, 0.5),
      });
    }
  }
  function floatText(x, y, text, color, size = 42) {
    floats.push({ x, y, text, color, size, life: 1.8, max: 1.8 });
  }
  function floatGain(f, kg) { // art arda gelen büyümeler tek yazıda toplanır
    const old = floats.find((fl) => fl.owner === f && fl.life > fl.max - 0.9);
    if (old) { old.gain += kg; old.text = `+${fmtKg(old.gain)} kg`; old.life = old.max; return; }
    floats.push({ owner: f, gain: kg, x: f.x, y: f.y - f.sizeNow * 0.9, text: `+${fmtKg(kg)} kg`, color: '#ffe066', size: 46, life: 1.8, max: 1.8 });
  }
  function giftPop(f, gift) {
    const count = gift.total || gift.count;
    const old = parts.find((p) => p.kind === 'gift' && p.follow === f && p.name === gift.name && p.life > 0.4);
    if (old) { old.count = count; old.life = old.max * 0.85; return; } // kombo: sayıyı büyüt
    parts.push({ kind: 'gift', name: gift.name, follow: f, dy: -f.sizeNow * 0.6 - 120, x: f.x, y: f.y, vx: 0, vy: 0, g: 0, life: 2.4, max: 2.4, image: gift.image, emoji: gift.emoji, count });
  }

  const creatureQueue = [];
  function spawnCreature(sp, s, title) {
    if (creatures.length >= 2) { // aynı anda en fazla 2 dev; fazlası sıraya girer
      if (creatureQueue.length < 6) creatureQueue.push([sp, s, title]);
      return;
    }
    const fromLeft = Math.random() < 0.5;
    creatures.push({
      sp, s, title, dir: fromLeft ? 1 : -1,
      x: fromLeft ? -s * 1.5 : W + s * 1.5, y: rand(1150, 1380),
      speed: (W + s * 3) / 9.5, phase: rand(0, 6), vx: 0, vy: 0,
    });
    Sound.whoosh();
  }

  function startEat(m) {
    const a = fishes.get(m.attacker);
    const b = fishes.get(m.target);
    if (!a || !b) return;
    const t = clock();
    a.forced = { x: () => b.x, y: () => b.y };
    a.boostT = 2.4;
    a.focus(t, 6); b.focus(t, 6);
    markBite(b);
    eats.push({ a, b, t0: t, lostKg: m.lostKg, gainKg: m.gainKg });
  }
  // Isırılan balık, ısırık ekranda gerçekleşene kadar küçülmesin
  function markBite(f) { f.pendingBite = true; f.pendingAt = clock(); }
  function releaseBite(f) {
    if (!f) return;
    f.pendingBite = false;
    if (f.deferred) { f.apply(f.deferred); f.deferred = null; }
  }
  function updateEats(t) {
    for (let i = eats.length - 1; i >= 0; i--) {
      const e = eats[i];
      const { a, b } = e;
      if (!fishes.has(a.id) || !fishes.has(b.id)) { a.forced = null; releaseBite(b); eats.splice(i, 1); continue; }
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < a.sizeNow * 0.55 + b.sizeNow * 0.25 || t - e.t0 > 2.4) {
        releaseBite(b);
        a.forced = null; a.mouthT = 0.3; a.glow = 1;
        b.boostT = 1.4; b.tx = clamp(b.x + (b.x - a.x) * 3, SWIM.left, SWIM.right); b.ty = clamp(b.y + (b.y - a.y) * 3, SWIM.top, SWIM.bottom); b.nextPick = t + 3;
        for (let k = 0; k < 18; k++) parts.push({ kind: 'dot', x: b.x, y: b.y, vx: rand(-260, 260), vy: rand(-260, 160), g: 200, life: 0.7, max: 0.7, r: rand(3, 7), color: k % 2 ? '#ffffff' : '#ff8a8a' });
        floatText(a.x, a.y - a.sizeNow * 0.9, 'HAM! 😋', '#ffe066', 52);
        floatText(b.x, b.y - b.sizeNow * 0.8, `-${fmtKg(e.lostKg)} kg`, '#ff8a8a', 40);
        Sound.chomp();
        eats.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ köpek balığı avı
  function startHuntC(m, instant) {
    const fromLeft = Math.random() < 0.5;
    hunters.set(m.id, {
      id: m.id, ownerId: m.owner ? m.owner.id : null, name: m.owner ? m.owner.name : null,
      x: instant ? rand(200, W - 200) : fromLeft ? -320 : W + 320, y: rand(1100, 1400),
      vx: 0, vy: 0, dir: fromLeft ? 1 : -1, flip: fromLeft ? 1 : -1, s: 230, phase: rand(0, 6),
      state: 'hunt', tx: W / 2, ty: 1250, nextPick: 0, bite: null, mouthT: 0, leaveX: 0,
    });
    if (!instant) Sound.whoosh();
  }
  function huntBiteC(m) {
    const h = hunters.get(m.hunt);
    const f = fishes.get(m.target);
    const t = clock();
    if (f) { markBite(f); f.focus(t, 6); }
    if (!h) { // sayfa av ortasında yenilendiyse köpek balığı görünmeyebilir
      if (f) { releaseBite(f); floatText(f.x, f.y - f.sizeNow * 0.8, `-${fmtKg(m.lostKg)} kg`, '#ff8a8a', 40); }
      return;
    }
    if (h.bite) chompHunter(h, fishes.get(h.bite.targetId), t); // öncekini bitir
    h.bite = { targetId: m.target, lostKg: m.lostKg, t0: t };
  }
  function huntEndC(m) {
    const h = hunters.get(m.id);
    if (!h) return;
    if (h.bite) chompHunter(h, fishes.get(h.bite.targetId), clock());
    h.state = 'leave';
    h.leaveX = h.x < W / 2 ? -500 : W + 500;
  }
  function chompHunter(h, f, t) {
    const lostKg = h.bite ? h.bite.lostKg : 0;
    h.mouthT = 0.35;
    h.bite = null;
    h.nextPick = 0;
    Sound.chomp();
    const bx = f ? f.x : h.x + h.dir * h.s * 0.6;
    const by = f ? f.y : h.y;
    for (let k = 0; k < 22; k++) parts.push({ kind: 'dot', x: bx, y: by, vx: rand(-300, 300), vy: rand(-300, 180), g: 220, life: 0.8, max: 0.8, r: rand(3, 8), color: k % 2 ? '#ffffff' : '#ff7a7a' });
    floatText(h.x, h.y - h.s * 0.55, 'HAM! 🦈', '#ffe066', 56);
    if (!f) return;
    releaseBite(f);
    if (lostKg > 0) floatText(f.x, f.y - f.sizeNow * 0.8, `-${fmtKg(lostKg)} kg`, '#ff8a8a', 42);
    f.boostT = 1.4;
    f.tx = clamp(f.x + (f.x - h.x) * 3, SWIM.left, SWIM.right);
    f.ty = clamp(f.y + (f.y - h.y) * 3, SWIM.top, SWIM.bottom);
    f.nextPick = t + 3;
  }
  function updateHunters(dt, t) {
    for (const [id, h] of hunters) {
      h.mouthT = Math.max(0, h.mouthT - dt);
      let tx; let ty; let maxV = 240;
      if (h.state === 'leave') {
        tx = h.leaveX; ty = h.y; maxV = 460;
        if ((h.leaveX < 0 && h.x < -h.s * 1.4) || (h.leaveX > W && h.x > W + h.s * 1.4)) { hunters.delete(id); continue; }
      } else if (h.bite) {
        const f = fishes.get(h.bite.targetId);
        tx = f ? f.x : h.x; ty = f ? f.y : h.y; maxV = 680;
        if (!f || Math.hypot(tx - h.x, ty - h.y) < h.s * 0.55 || t - h.bite.t0 > 1.8) { chompHunter(h, f, t); continue; }
      } else {
        if (t > h.nextPick || (h.tx - h.x) ** 2 + (h.ty - h.y) ** 2 < 4000) {
          h.tx = rand(150, W - 150); h.ty = rand(1000, 1560); h.nextPick = t + rand(1.5, 3);
        }
        tx = h.tx; ty = h.ty;
      }
      const dx = tx - h.x; const dy = ty - h.y; const d = Math.hypot(dx, dy) || 1;
      const k = 1 - Math.exp(-dt * (h.bite ? 5 : 2));
      h.vx += ((dx / d) * maxV * Math.min(1, d / 80) - h.vx) * k;
      h.vy += ((dy / d) * maxV * Math.min(1, d / 80) * 0.8 - h.vy) * k;
      h.x += h.vx * dt; h.y += h.vy * dt;
      if (h.state !== 'leave') h.y = clamp(h.y, HUD_BOTTOM + 120, FLOOR - 90);
      if (Math.abs(h.vx) > 10) h.dir = Math.sign(h.vx);
      h.flip = damp(h.flip, h.dir, 6, dt);
      // yakındaki balıklar kaçışır
      const targetId = h.bite ? h.bite.targetId : null;
      for (const f of fishes.values()) {
        if (f.id === targetId || f.dropping || f.boostT > 0) continue;
        const fx = f.x - h.x; const fy = f.y - h.y;
        if (fx * fx + fy * fy < (h.s * 1.15) ** 2) {
          f.boostT = 0.6; f.tx = clamp(f.x + fx * 2, SWIM.left, SWIM.right); f.ty = clamp(f.y + (fy || 1) * 2.5, SWIM.top, SWIM.bottom); f.nextPick = t + 2;
        }
      }
    }
  }
  function drawHunters(t) {
    for (const h of hunters.values()) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(clamp(h.vy * 0.0012, -0.3, 0.3) * (h.flip >= 0 ? 1 : -1));
      ctx.scale(h.flip, 1);
      FishArt.drawBody(ctx, 'shark', h.s, Math.sin(t * (5 + Math.hypot(h.vx, h.vy) / 60) + h.phase), h.mouthT > 0 ? h.mouthT / 0.35 : 0, h, t);
      ctx.restore();
    }
  }
  function drawHunterLabels() {
    for (const h of hunters.values()) {
      const text = h.name ? `🦈 ${shorten(h.name, 14)}` : '🦈 VAHŞİ KÖPEK BALIĞI';
      ctx.save();
      ctx.font = `700 30px ${FONT}`;
      const w = ctx.measureText(text).width + 36;
      const x = clamp(h.x - w / 2, 8, W - w - 8);
      const y = h.y - h.s * 0.6 - 52;
      ctx.fillStyle = 'rgba(60,0,10,.82)'; roundRect(x, y, w, 46, 23); ctx.fill();
      ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + 24);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ Dev Ahtapot
  const BOSS_Y = 1290;
  function bossStartC(b, instant) {
    bossC = {
      id: b.id, hp: b.hp, maxHp: b.maxHp, endsAt: b.endsAt, shownHp: b.hp,
      x: W / 2, y: instant ? BOSS_Y : -420, s: 250, phase: 0,
      state: instant ? 'fight' : 'enter', flash: 0, shake: 0, deadAt: 0,
    };
    if (!instant) {
      Sound.whoosh();
      bigMessage('<div class="m-title">🐙 DEV AHTAPOT GELDİ!</div><div class="m-sub">Beğeni at, hediye at, hep birlikte yenelim!</div>', 2800, 3);
    }
  }
  function bossHitC(m) {
    if (!bossC || bossC.id !== m.id) return;
    bossC.hp = m.hp;
    bossC.flash = Math.min(0.35, bossC.flash + 0.12);
    bossC.shake = Math.max(bossC.shake, m.kind === 'gift' ? 0.6 : 0.2);
    if (m.kind === 'gift' || m.dmg >= 50) {
      floatText(bossC.x + rand(-170, 170), bossC.y - 140 + rand(-40, 40), `-${fmtInt(m.dmg)} ${shorten(m.by.name, 10)}`, '#ffb3b3', 46);
      sparkle(bossC.x + rand(-110, 110), bossC.y + rand(-70, 70), 16, '#ffd34d');
      Sound.chomp();
    } else if (Math.random() < 0.35) {
      floatText(bossC.x + rand(-220, 220), bossC.y + rand(-150, 40), `-${fmtInt(m.dmg)}`, '#ffd6d6', 30);
    }
    const f = fishes.get(m.by.id);
    if (f && !f.dropping) { f.chargeUntil = clock() + 1.0; f.chargeOff = rand(-130, 130); }
  }
  function bossEndC(m) {
    if (!bossC) return;
    if (m.result === 'win') {
      bossC.state = 'dead';
      bossC.deadAt = clock();
      sparkle(bossC.x, bossC.y, 80, '#ffd34d');
      bubbleBurst(90, null);
      confetti(160);
      Sound.fanfare();
      const medals = ['🥇', '🥈', '🥉'];
      const rows = (m.top || []).map((p, i) => `<div class="m-row"><span>${medals[i]}</span>`
        + `<img src="${esc(p.avatar ? proxied(p.avatar) : initialsUrl(p.id, p.name))}" alt="">`
        + `<b>${esc(shorten(p.name, 14))}</b><i>${fmtInt(p.dmg)} hasar</i></div>`).join('');
      bigMessage(`<div class="m-title">🐙 DEV AHTAPOT YENİLDİ!</div><div class="m-sub">Herkese +${fmtKg(m.bonusKg || 0)} kg</div><div class="m-rows">${rows}</div>`, 4500, 3);
    } else if (m.result === 'escape') {
      bossC.state = 'escape';
    } else {
      bossC = null;
    }
  }
  function updateBoss(dt, t) {
    if (!bossC) return;
    bossC.flash = Math.max(0, bossC.flash - dt);
    bossC.shake = Math.max(0, bossC.shake - dt * 1.5);
    bossC.shownHp = damp(bossC.shownHp, bossC.hp, 8, dt);
    if (bossC.state === 'enter') {
      bossC.y = damp(bossC.y, BOSS_Y, 2.2, dt);
      if (Math.abs(bossC.y - BOSS_Y) < 8) bossC.state = 'fight';
    } else if (bossC.state === 'fight') {
      bossC.y = BOSS_Y + Math.sin(t * 1.1) * 22;
      bossC.x = W / 2 + Math.sin(t * 0.45) * 140;
    } else if (bossC.state === 'escape') {
      bossC.y -= 380 * dt;
      bossC.x += Math.sin(t * 2) * 60 * dt;
      if (bossC.y < -500) bossC = null;
    } else if (bossC.state === 'dead' && t - bossC.deadAt > 1.2) {
      bossC = null;
    }
  }
  function drawBoss(t) {
    if (!bossC) return;
    const sx = bossC.shake > 0 ? Math.sin(t * 60) * 14 * bossC.shake : 0;
    const k = bossC.state === 'dead' ? clamp(1 - (clock() - bossC.deadAt) / 1.2, 0, 1) : 1;
    ctx.save();
    ctx.translate(bossC.x + sx, bossC.y);
    ctx.globalAlpha = k;
    ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    if (bossC.flash > 0) {
      const g = ctx.createRadialGradient(0, 0, bossC.s * 0.2, 0, 0, bossC.s * 1.3);
      g.addColorStop(0, `rgba(255,60,60,${bossC.flash})`);
      g.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, bossC.s * 1.3, 0, 7); ctx.fill();
    }
    FishArt.drawBody(ctx, 'octopus', bossC.s, 0, 0, bossC, t);
    ctx.restore();
  }
  function drawBossBar() {
    if (!bossC || bossC.state === 'dead') return;
    const w = 660; const h = 40;
    const x = W / 2 - w / 2;
    const y = Math.max(HUD_BOTTOM + 200, bossC.y - bossC.s * 0.72 - 72);
    const ratio = clamp(bossC.shownHp / bossC.maxHp, 0, 1);
    const left = Math.max(0, Math.ceil((bossC.endsAt - Date.now()) / 1000));
    ctx.save();
    ctx.fillStyle = 'rgba(30,0,12,.8)'; roundRect(x - 6, y - 6, w + 12, h + 12, 26); ctx.fill();
    ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 3; ctx.stroke();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#ff3b5c'); g.addColorStop(1, '#ff9a3d');
    ctx.fillStyle = g; roundRect(x, y, Math.max(h, w * ratio), h, 20); ctx.fill();
    ctx.font = `700 26px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(40,0,10,.9)';
    const label = `🐙 DEV AHTAPOT  ${fmtInt(Math.max(0, bossC.hp))} / ${fmtInt(bossC.maxHp)}`;
    const timer = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    ctx.textAlign = 'left'; ctx.strokeText(label, x + 16, y + h / 2 + 1); ctx.fillStyle = '#fff'; ctx.fillText(label, x + 16, y + h / 2 + 1);
    ctx.textAlign = 'right'; ctx.strokeText(timer, x + w - 16, y + h / 2 + 1); ctx.fillText(timer, x + w - 16, y + h / 2 + 1);
    ctx.restore();
  }

  // ------------------------------------------------------------------ arka plan (bir kez çizilir)
  const CHEST = { x: 700, y: FLOOR + 8 };
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  // Gece Neon: koyu lacivert su, koyu taban ve tabanın üstünde ince camgöbeği parıltı (sabit kısımlar bir kez çizilir)
  const tabanY = (x) => { // tabanın üst çizgisi (iki yumuşak tepe)
    if (x <= 540) { const u = x / 540; return (1 - u) * (1 - u) * 1760 + 2 * (1 - u) * u * 1700 + u * u * 1745; }
    const u = (x - 540) / 540; return (1 - u) * (1 - u) * 1745 + 2 * (1 - u) * u * 1790 + u * u * 1730;
  };
  (function paintBackground() {
    const g = bg.getContext('2d');
    const water = g.createRadialGradient(W / 2, -200, 100, W / 2, 300, 1900);
    water.addColorStop(0, '#2a3f92'); water.addColorStop(0.4, '#0d1645'); water.addColorStop(1, '#03050d');
    g.fillStyle = water; g.fillRect(0, 0, W, H);
    g.fillStyle = '#070b24';
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) g.lineTo(x, tabanY(x));
    g.lineTo(W, H); g.closePath(); g.fill();
    g.save();
    g.strokeStyle = 'rgba(80,220,255,.35)'; g.lineWidth = 3; g.shadowColor = '#50dcff'; g.shadowBlur = 18;
    g.beginPath();
    for (let x = 0; x <= W; x += 20) g.lineTo(x, tabanY(x));
    g.stroke();
    g.restore();
  })();

  // 4 neon bitki öbeği; kenardakiler balıkların önünde (derinlik hissi)
  const plants = [[80, '#3ff2c1', true], [300, '#ff4fd8', false], [760, '#50dcff', false], [990, '#3ff2c1', true]].map(([x, color, front], k) => ({
    x, color, front, k, h: rand(190, 260),
  }));
  function drawPlants(t, front) {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineWidth = 7; ctx.shadowBlur = 24;
    for (const p of plants) {
      if (p.front !== front) continue;
      ctx.strokeStyle = p.color; ctx.shadowColor = p.color;
      for (let j = 0; j < 3; j++) {
        const bx = p.x + j * 18, by = tabanY(bx) + 6;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + Math.sin(t * 1.2 + j + p.k) * 26, by - p.h * 0.5, bx + Math.sin(t + j) * 14, by - p.h - j * 30);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Işık hüzmeleri + yıldız gibi parıldayan plankton
  const yildizlar = Array.from({ length: 90 }, () => ({ x: rand(0, W), y: rand(0, H * 0.8), r: rand(0.2, 2.2), f: rand(0, 6) }));
  function drawRays(t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = 120 + i * 220 + Math.sin(t * 0.3 + i) * 30;
      const lg = ctx.createLinearGradient(x, 0, x + 160, H * 0.7);
      lg.addColorStop(0, 'rgba(120,170,255,.10)'); lg.addColorStop(1, 'rgba(120,170,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.moveTo(x - 40, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x + 260, H * 0.7); ctx.lineTo(x + 100, H * 0.7); ctx.fill();
    }
    for (const s of yildizlar) {
      ctx.fillStyle = `rgba(190,230,255,${0.25 + 0.35 * Math.sin(t * 2 + s.f)})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // İki denizanası: pembe sağ üstte, camgöbeği solda; yavaşça süzülür
  function denizanasi(x, y, s, renk, t) {
    const yy = y + Math.sin(t * 0.8 + x) * 18;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, yy, 0, x, yy, s * 1.6); g.addColorStop(0, renk + 'aa'); g.addColorStop(1, renk + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, yy, s * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = renk + '88'; ctx.beginPath(); ctx.ellipse(x, yy, s, s * 0.7, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = renk + '99'; ctx.lineWidth = 3;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(x + k * s * 0.32, yy);
      for (let j = 1; j <= 6; j++) ctx.lineTo(x + k * s * 0.32 + Math.sin(t * 2 + j + k) * 6, yy + j * s * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawDenizanalari(t) {
    denizanasi(880, 560, 70, '#ff4fd8', t);
    denizanasi(150, 1000, 52, '#50dcff', t + 2);
  }

  function drawAmbient(dt, t) {
    if (ambient.length < 45 && Math.random() < dt * 6) {
      const p = plants[Math.floor(Math.random() * plants.length)];
      ambient.push({ x: p.x + rand(-20, 20), y: FLOOR - rand(0, 60), r: rand(2.5, 6), s: rand(40, 90), ph: rand(0, 6) });
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(170,235,255,.55)'; ctx.lineWidth = 2;
    for (let i = ambient.length - 1; i >= 0; i--) {
      const b = ambient[i];
      b.y -= b.s * dt; b.x += Math.sin(t * 2 + b.ph) * 12 * dt;
      if (b.y < SWIM.top - 200) { ambient.splice(i, 1); continue; }
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }

  function drawChest(dt) {
    const open = clock() < chestUntil ? 1 : 0;
    chestLid = damp(chestLid, open, 6, dt);
    const { x, y } = CHEST;
    const w = 150; const h = 84;
    ctx.save();
    if (chestLid > 0.05) {
      const gl = ctx.createRadialGradient(x, y - h, 10, x, y - h, 260);
      gl.addColorStop(0, `rgba(255,230,120,${0.75 * chestLid})`);
      gl.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y - h, 260, 0, 7); ctx.fill();
    }
    // gövde
    ctx.fillStyle = '#8a4b1f'; roundRect(x - w / 2, y - h, w, h, 12); ctx.fill();
    ctx.fillStyle = '#6b3814'; ctx.fillRect(x - w / 2, y - h * 0.55, w, 10);
    ctx.fillStyle = '#ffc94a'; ctx.fillRect(x - w / 2 + 16, y - h, 14, h); ctx.fillRect(x + w / 2 - 30, y - h, 14, h);
    ctx.fillStyle = '#ffdf7a'; roundRect(x - 14, y - h + 18, 28, 30, 6); ctx.fill();
    // kapak
    ctx.translate(x - w / 2, y - h);
    ctx.rotate(-chestLid * 1.15);
    ctx.fillStyle = '#9c5726'; roundRect(0, -46, w, 48, 22); ctx.fill();
    ctx.fillStyle = '#ffc94a'; ctx.fillRect(16, -46, 14, 48); ctx.fillRect(w - 30, -46, 14, 48);
    ctx.restore();
  }

  function drawDisco(t) {
    const left = discoUntil - t;
    if (left <= 0) return;
    const a = Math.min(1, left / 1.5, (t - discoStart) / 0.8);
    ctx.save();
    ctx.globalAlpha = 0.3 * a; ctx.fillStyle = '#14002e'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    const bx = W / 2; const by = 860;
    for (let i = 0; i < 10; i++) {
      const ang = t * 0.8 + i * (Math.PI * 2 / 10);
      const hue = (t * 80 + i * 36) % 360;
      ctx.fillStyle = `hsla(${hue},100%,60%,${0.17 * a})`;
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ang - 0.07) * 1700, by + Math.sin(ang - 0.07) * 1700);
      ctx.lineTo(bx + Math.cos(ang + 0.07) * 1700, by + Math.sin(ang + 0.07) * 1700);
      ctx.closePath(); ctx.fill();
    }
    for (let i = 0; i < 6; i++) {
      const sx = W / 2 + Math.sin(t * 0.7 + i * 1.3) * 420;
      const sy = 1300 + Math.cos(t * 0.9 + i * 2.1) * 330;
      const hue = (t * 120 + i * 60) % 360;
      const gg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 180);
      gg.addColorStop(0, `hsla(${hue},100%,65%,${0.35 * a})`);
      gg.addColorStop(1, `hsla(${hue},100%,65%,0)`);
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(sx, sy, 180, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  function drawDiscoBall(t) {
    const left = discoUntil - t;
    if (left <= 0) return;
    const a = Math.min(1, left / 1.5, (t - discoStart) / 0.8);
    const x = W / 2; const y = 860 + (1 - a) * -80; const r = 46;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, 812); ctx.lineTo(x, y - r); ctx.stroke();
    const g = ctx.createRadialGradient(x - 14, y - 14, 4, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#7d8aa0');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
    for (let i = -5; i <= 5; i++) {
      for (let j = -5; j <= 5; j++) {
        const on = Math.sin(t * 9 + i * 1.7 + j * 2.3) > 0.6;
        ctx.fillStyle = on ? `hsl(${(t * 200 + (i + j) * 30) % 360},100%,80%)` : 'rgba(40,50,70,.25)';
        ctx.fillRect(x + i * 10 - 4, y + j * 10 - 4, 8, 8);
      }
    }
    ctx.restore();
    ctx.restore();
  }

  function heartPath(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  }

  function updateParts(dt, t) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      if (p.follow) { p.x = p.follow.x; p.y = p.follow.y + (p.dy || 0); }
      else {
        p.vy += (p.g || 0) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.kind === 'heart' || p.kind === 'confetti' || p.kind === 'bubble') p.x += Math.sin(t * 2 + (p.ph || 0)) * 40 * dt;
        if (p.kind === 'confetti') { p.vx *= 1 - 1.2 * dt; if (p.vy > 240) p.vy = 240; } // havada süzülsün
        if ((p.kind === 'coin' || p.kind === 'gem') && p.y > FLOOR + 10) { p.y = FLOOR + 10; p.vy *= -0.35; p.vx *= 0.6; }
        if (p.kind === 'heart' && p.y > FLOOR) p.life = Math.min(p.life, 0.4);
      }
      if (p.kind === 'ring') p.r += p.vr * dt;
      if (p.vr && p.kind !== 'ring') p.rot += p.vr * dt;
    }
    if (parts.length > 1800) parts.splice(0, parts.length - 1800);
  }

  function drawParts() {
    for (const p of parts) {
      if (p.delay > 0) continue;
      const a = clamp(p.life / Math.min(p.max, 0.6), 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      switch (p.kind) {
        case 'dot':
          ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); break;
        case 'star': {
          ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.beginPath();
          for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.moveTo(0, 0); ctx.quadraticCurveTo(p.r * 0.2, p.r * 0.2, 0, p.r); ctx.quadraticCurveTo(-p.r * 0.2, p.r * 0.2, 0, 0); }
          ctx.fill(); break;
        }
        case 'bubble':
          ctx.strokeStyle = 'rgba(235,252,255,.85)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.25, 0, 7); ctx.fill();
          break;
        case 'ring':
          ctx.strokeStyle = p.color.endsWith(',') ? `${p.color}0.85)` : p.color;
          ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke(); break;
        case 'heart': {
          ctx.translate(p.x, p.y); ctx.rotate(p.rot + Math.sin(p.life * 3 + p.ph) * 0.2);
          ctx.fillStyle = p.color; heartPath(0, -p.r / 2, p.r); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.arc(-p.r * 0.2, -p.r * 0.12, p.r * 0.1, 0, 7); ctx.fill();
          break;
        }
        case 'confetti':
          ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2 * Math.abs(Math.cos(p.rot * 1.3)) + 2); break;
        case 'coin': {
          ctx.translate(p.x, p.y);
          const sx = Math.max(0.15, Math.abs(Math.cos(p.rot)));
          ctx.fillStyle = '#e8a417'; ctx.beginPath(); ctx.ellipse(0, 0, p.r * sx, p.r, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffd94a'; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.75 * sx, p.r * 0.75, 0, 0, 7); ctx.fill();
          break;
        }
        case 'gem':
          ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.moveTo(0, -p.r); ctx.lineTo(p.r * 0.8, 0); ctx.lineTo(0, p.r); ctx.lineTo(-p.r * 0.8, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(0, -p.r); ctx.lineTo(p.r * 0.35, -p.r * 0.2); ctx.lineTo(-p.r * 0.35, -p.r * 0.2); ctx.fill();
          break;
        case 'gift': {
          const k = 1 - p.life / p.max;
          const sc = k < 0.15 ? easeOutBack(k / 0.15) : 1;
          const y = p.y - k * 60;
          ctx.translate(p.x, y); ctx.scale(sc, sc);
          ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.beginPath(); ctx.arc(0, 0, 52, 0, 7); ctx.fill();
          ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 5; ctx.stroke();
          const im = imageFor(p.image);
          if (im) ctx.drawImage(im, -40, -40, 80, 80);
          else { ctx.font = '58px "Segoe UI Emoji", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.emoji || '🎁', 0, 4); }
          if (p.count > 1) {
            ctx.font = `700 40px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.lineWidth = 7; ctx.strokeStyle = '#3a1d00'; ctx.strokeText(`×${p.count}`, 46, 26);
            ctx.fillStyle = '#ffd34d'; ctx.fillText(`×${p.count}`, 46, 26);
          }
          break;
        }
        default: break;
      }
      ctx.restore();
    }
  }

  function updatePellets(dt, t) {
    for (let i = pellets.length - 1; i >= 0; i--) {
      const p = pellets[i];
      p.life -= dt;
      if (p.y < FLOOR - 8) {
        p.vy = damp(p.vy, 70, 1.2, dt);
        p.y += p.vy * dt;
        p.x += Math.sin(t * 2 + p.ph) * 20 * dt;
      } else {
        p.settled += dt;
      }
      if (p.life <= 0 || p.settled > 4) pellets.splice(i, 1);
    }
  }
  function drawPellets() {
    ctx.save();
    for (const p of pellets) {
      ctx.fillStyle = '#b8642a'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      ctx.fillStyle = '#f2a65a'; ctx.beginPath(); ctx.arc(p.x - p.r * 0.25, p.y - p.r * 0.25, p.r * 0.55, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function updateCreatures(dt, t) {
    for (let i = creatures.length - 1; i >= 0; i--) {
      const c = creatures[i];
      c.x += c.dir * c.speed * dt;
      c.y += Math.sin(t * 0.8 + c.phase) * 18 * dt;
      if ((c.dir > 0 && c.x > W + c.s * 1.6) || (c.dir < 0 && c.x < -c.s * 1.6)) {
        creatures.splice(i, 1);
        if (creatureQueue.length) spawnCreature(...creatureQueue.shift());
        continue;
      }
      for (const f of fishes.values()) {
        const dx = f.x - c.x; const dy = f.y - c.y;
        if (dx * dx + dy * dy < (c.s * 1.25) ** 2 && f.boostT <= 0) {
          f.boostT = 0.7;
          f.tx = clamp(f.x + dx * 2, SWIM.left, SWIM.right);
          f.ty = clamp(f.y + (dy || 1) * 2.5, SWIM.top, SWIM.bottom);
          f.nextPick = t + 2;
        }
      }
    }
  }
  function drawCreatures(t) {
    for (const c of creatures) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.dir, 1);
      FishArt.drawBody(ctx, c.sp, c.s, Math.sin(t * 3 + c.phase), 0.2, c, t);
      ctx.restore();
    }
  }
  function drawCreatureTitles() {
    for (const c of creatures) {
      ctx.save();
      ctx.font = `700 34px ${FONT}`;
      const w = ctx.measureText(c.title).width + 44;
      const x = clamp(c.x - w / 2, 10, W - w - 10);
      const y = Math.min(FLOOR - 70, c.y + c.s * 0.5 + 18); // yaratığın altında: bildirimlerle çakışmasın
      ctx.fillStyle = 'rgba(3,24,44,.82)'; roundRect(x, y, w, 54, 27); ctx.fill();
      ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.title, x + w / 2, y + 28);
      ctx.restore();
    }
  }

  function updateFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.y -= 50 * dt; f.life -= dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }
  function drawFloats() {
    for (const f of floats) {
      const k = 1 - f.life / f.max;
      ctx.save();
      ctx.globalAlpha = clamp(f.life / 0.5, 0, 1);
      ctx.font = `700 ${f.size}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const sc = k < 0.12 ? easeOutBack(k / 0.12) : 1;
      ctx.translate(f.x, f.y); ctx.scale(sc, sc);
      ctx.lineJoin = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(40,20,0,.85)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ üst alan (HTML): tek kutu + fotoğraflı ilk 4
  // Kutuyu sunucu üretir (src/hud.js): sadece çalışan komutlar, ekrandaki 5 hediye ve altın çerçeveli büyük ödüller.
  const trAdi = (ad) => { // TikTok'un hediye adı (Rose) → kartta yazan Türkçe ad (Gül)
    const r = hud && (hud.gifts || []).find((g) => String(g.ad).toLowerCase() === String(ad || '').toLowerCase());
    return r ? r.tr : String(ad || '');
  };
  function renderGiftCards() {
    if (!hud || !hud.kutu) return;
    const k = hud.kutu;
    $('#komutlar').innerHTML = k.komutlar.map((c) => {
      const [ilk, ...kalan] = c.k.split(' ');
      const ikonlu = /\p{Extended_Pictographic}/u.test(ilk); // "❤️ 30 kalp at" ikonlu, "erkek ya da kız" ikonsuz
      return `<li${c.vurgu ? ' class="vurgu" id="yakalaSatir"' : ''}>${ikonlu ? `${esc(ilk)} <b>${esc(kalan.join(' '))}</b>` : `<b>${esc(c.k)}</b>`} → ${esc(c.a)}${c.vurgu ? '<em></em>' : ''}</li>`;
    }).join('');
    $('#kgJeton').textContent = `1 jeton = ${fmtKg(k.kgJeton)} kg`;
    // Kart: hediyenin resmi büyük ve arkada (TikTok'un gerçek resmi; yoksa büyük emoji), üstünde adı ve ne işe yaradığı
    $('#hediyeKartlari').innerHTML = k.hediyeler.map((g) => {
      const img = g.hediye && giftImages[g.hediye];
      const resim = img ? `<img src="${esc(proxied(img))}" alt="">` : `<span>${esc(g.emoji)}</span>`;
      return `<div class="kart${g.altin ? ' altin' : ''}" data-ad="${esc(g.ad)}"><div class="resim">${resim}</div>`
        + (g.kg ? `<em>${esc(g.kg)}</em>` : '')
        + `<b>${esc(g.ad)}</b><span>${esc(g.yazi)}</span></div>`;
    }).join('');
    hudOlc();
  }
  function flashGiftCard(name) {
    const tr = trAdi(name).toLowerCase();
    for (const el of document.querySelectorAll('#hediyeKartlari .kart')) {
      if (el.dataset.ad && el.dataset.ad.toLowerCase() === tr) {
        el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
      }
    }
  }
  function buildHud(h) {
    hud = h;
    renderGiftCards();
  }
  // Üst alanın bittiği yer: balıklar ve isimleri bunun altında yüzer, bildirimler hemen altında çıkar
  function hudOlc() {
    const el = $('#ustAlan');
    const alt = el.offsetTop + el.offsetHeight;
    if (!(alt > 200)) return;
    HUD_BOTTOM = alt;
    SWIM.top = Math.min(SWIM.bottom - 300, alt + 70);
    $('#hud').style.setProperty('--hudAlt', `${alt}px`);
  }
  if (document.fonts) document.fonts.ready.then(hudOlc).catch(() => {});
  function setBoard(top) {
    sonBoard = top.slice(0, 4);
    ranks = new Map(sonBoard.map((p, i) => [p.id, i]));
    renderSira();
  }
  // Sıralama ile "💞 En tatlı çiftler" 10 sn'de bir yer değiştirir (hiç çift yoksa hep sıralama)
  let siraCift = false;
  setInterval(() => {
    const yeni = !siraCift && ciftlerTop.length > 0;
    if (yeni !== siraCift) { siraCift = yeni; renderSira(); }
  }, 10_000);
  function renderSira() {
    if (siraCift && ciftlerTop.length) return renderCiftSira();
    const top = sonBoard;
    const rozet = ['<i>🥇</i>', '<i>🥈</i>', '<i>🥉</i>', '<i class="no">4</i>'];
    const el = $('#siralama');
    el.classList.remove('ciftler');
    el.innerHTML = top.length
      ? top.map((p, i) => `<div class="r r${i + 1}"><div class="av">`
        + `<img data-i="${i}" src="${esc(p.avatar ? proxied(p.avatar) : initialsUrl(p.id, p.name))}" alt="">${rozet[i]}</div>`
        + `<div class="tx"><b>${esc(shorten(p.name, 12))}</b><span>${fmtKg(p.kg)} kg</span></div></div>`).join('')
      : '<div class="bos">🏆 Sıralama boş · ilk balık senin olsun! 🐠</div>';
    el.querySelectorAll('img[data-i]').forEach((img) => {
      const p = top[Number(img.dataset.i)];
      img.onerror = () => { img.onerror = null; img.src = initialsUrl(p.id, p.name); };
    });
    hudOlc();
  }
  function renderCiftSira() {
    const el = $('#siralama');
    el.classList.add('ciftler');
    const foto = (p) => `<img data-id="${esc(p.id)}" data-name="${esc(p.name)}" src="${esc(p.avatar ? proxied(p.avatar) : initialsUrl(p.id, p.name))}" alt="">`;
    el.innerHTML = ciftlerTop.slice(0, 4).map((c) => `<div class="r cift" style="border-color:${esc(c.renk)}">`
      + `<div class="av iki">${foto(c.a)}${foto(c.b)}<i>${esc(c.kalp)}</i></div>`
      + `<div class="tx"><b>${esc(shorten(c.a.name, 10))}</b><b>${esc(shorten(c.b.name, 10))}</b></div></div>`).join('');
    el.querySelectorAll('img[data-id]').forEach((img) => {
      img.onerror = () => { img.onerror = null; img.src = initialsUrl(img.dataset.id, img.dataset.name); };
    });
    hudOlc();
  }
  function setCiftler(top) {
    ciftlerTop = Array.isArray(top) ? top : [];
    if (!ciftlerTop.length && siraCift) siraCift = false;
    renderSira();
  }
  function setGoal() { /* beğeni hedefi çubuğu kaldırıldı (Gece Neon) */ }
  function updateFishCount() { /* üstteki balık sayısı kaldırıldı (Gece Neon) */ }

  function armToast(el) {
    clearTimeout(el._t1); clearTimeout(el._t2);
    el._t1 = setTimeout(() => el.classList.add('out'), 4200);
    el._t2 = setTimeout(() => el.remove(), 4700);
  }
  // ------------------------------------------------------------------ hediye anı kartı
  // Her hediyede ekranın ortasında: gönderenin fotoğrafı ve adı, hediyenin resmi ve sayısı, kazandığı kilo ve kalkan.
  // Aynı kişinin aynı hediyesi (kombo) aynı kartta sayıyı büyütür; farklı hediyeler sırayla gösterilir.
  const giftQ = [];
  let giftCur = null;
  let giftTimer = null;
  function giftAlert(m) {
    const g = m.gift;
    if (!g || m.support || !m.by) return;
    const key = `${m.by.id}|${g.name}`;
    if (giftCur && giftCur.key === key) { giftCur.m = m; renderGiftAlert(true); armGiftAlert(); return; }
    const waiting = giftQ.find((x) => x.key === key);
    if (waiting) { waiting.m = m; return; }
    giftQ.push({ key, m, kind: 'gift' });
    const gifts = giftQ.filter((x) => x.kind === 'gift');
    if (gifts.length > 6) { // çok yoğun anda en ucuz bekleyen hediyeyi at
      const low = gifts.reduce((a, b) => ((b.m.gift.coinsTotal || 0) < (a.m.gift.coinsTotal || 0) ? b : a));
      giftQ.splice(giftQ.indexOf(low), 1);
    }
    if (!giftCur) nextGiftAlert();
  }
  // Yayına girenler: aynı kart yerinde yeşil "Hoş geldin" kartı (hediyeler her zaman önce gösterilir)
  function welcomeCard(m) {
    if (!m.people || !m.people.length) return;
    giftQ.push({ key: `hosgeldin:${clock()}`, m, kind: 'welcome' });
    const waiting = giftQ.filter((x) => x.kind === 'welcome');
    if (waiting.length > 2) giftQ.splice(giftQ.indexOf(waiting[0]), 1); // çok birikirse en eskisini at
    if (!giftCur) nextGiftAlert();
  }
  function nextGiftAlert() {
    const el = $('#giftAlert');
    const gi = giftQ.findIndex((x) => x.kind !== 'welcome');
    giftCur = (gi >= 0 ? giftQ.splice(gi, 1)[0] : giftQ.shift()) || null;
    if (!giftCur) { el.classList.remove('show'); $('#hud').classList.remove('gifting'); return; }
    renderGiftAlert(false);
    el.classList.add('show');
    $('#hud').classList.add('gifting');
    armGiftAlert();
  }
  function armGiftAlert() {
    clearTimeout(giftTimer);
    const welcome = giftCur.kind === 'welcome';
    const big = !welcome && (giftCur.m.gift.coinsTotal || 0) >= 99;
    const ms = (welcome ? 3600 : big ? 3800 : 2400) - Math.min(1000, giftQ.length * 250); // sıra uzunsa biraz hızlan
    giftTimer = setTimeout(() => {
      $('#giftAlert').classList.remove('show');
      giftTimer = setTimeout(nextGiftAlert, 320);
    }, ms);
  }
  function renderWelcome() {
    const { m } = giftCur;
    const el = $('#giftAlert');
    const ppl = m.people;
    const first = ppl[0];
    const one = ppl.length === 1 && !m.more;
    const names = ppl.map((p) => shorten(p.name, 12)).join(', ') + (m.more ? ` +${m.more}` : '');
    const back = one && first.back;
    const av = first.avatar ? proxied(first.avatar) : initialsUrl(first.id, first.name);
    el.classList.remove('big', 'bump');
    el.classList.add('welcome');
    el.innerHTML = `<img class="ga-av" src="${esc(av)}" alt="">`
      + `<div class="ga-body"><div class="ga-name">👋 ${back ? 'Tekrar hoş geldin' : one ? 'Hoş geldin' : 'Hoş geldiniz'} ${esc(names)}!</div>`
      + `<div class="ga-what">${back ? '🐟 Balığın seni bekliyordu, akvaryumda!' : `❤️ Kalp at: ${fmtInt(m.need || 30)} kalpte balığın akvaryuma düşer!`}</div>`
      + '<div class="ga-gain">💬 Yorum yaz · 🎁 Hediye = dev balık</div></div>'
      + '<div class="ga-gift"><span class="emo">🐠</span></div>';
    const avEl = el.querySelector('.ga-av');
    avEl.onerror = () => { avEl.onerror = null; avEl.src = initialsUrl(first.id, first.name); };
  }
  // Sesli karşılama: önce kısa müzik, sonra ses ("Hoş geldin Ayşe!"); sesler üst üste binmez.
  //  - m.url: ElevenLabs'in ürettiği mp3
  //  - m.tts: ücretsiz — Edge cümleyi kendi Türkçe sesiyle okur (Microsoft Emel / Ahmet Online (Natural), Tolga).
  //    Yayın penceresi --autoplay-policy=no-user-gesture-required ile açıldığı için tıklama gerekmeden konuşur.
  const TTS = window.speechSynthesis || null;
  const trSesleri = () => (TTS ? TTS.getVoices().filter((v) => /^tr([-_]|$)/i.test(v.lang)) : []);
  // Ses seçimi: panelde seçilen ad; yoksa hoş geldin için kadın (Emel), duyurular için erkek (Ahmet, yoksa Tolga)
  function trSesSec(name, erkek = false) {
    const list = trSesleri();
    const dogal = (re) => list.find((v) => /Natural/i.test(v.name) && re.test(v.name));
    return list.find((v) => v.name === name)
      || (erkek ? dogal(/Ahmet/i) || list.find((v) => /Ahmet|Tolga/i.test(v.name)) : dogal(/Emel/i))
      || list.find((v) => /Natural|Neural|Online/i.test(v.name))
      || list[0] || null;
  }
  // Bulunan Türkçe sesleri programa bildir (panelde seçilsin). Sesler geç yüklenir: yüklenince ya da 6 sn sonra.
  function seslerBildir(force = false) {
    if (!TTS || !ws || ws.readyState !== 1) return;
    if (!force && !TTS.getVoices().length) return;
    ws.send(JSON.stringify({ t: 'sesler', list: trSesleri().map((v) => ({ name: v.name, local: v.localService })) }));
  }
  if (TTS) TTS.addEventListener('voiceschanged', () => seslerBildir());
  // Okundu mu: panele bildirilir (▶️ Dene sonucu, hata olursa sebebi)
  function sesRapor(m, ok, hata, v) {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ t: 'sesDurum', ok, hata: hata || '', ses: v ? v.name : '', deneme: !!m.deneme }));
  }
  function konus(m, done) {
    if (!TTS) { sesRapor(m, false, 'bu tarayıcıda konuşma yok', null); done(); return; }
    const u = new SpeechSynthesisUtterance(m.text);
    u.lang = 'tr-TR';
    const v = trSesSec(m.ses, !!m.erkek);
    if (v) u.voice = v;
    u.rate = 1;
    u.volume = m.sessiz ? 0 : 1; // sessiz deneme: çalıştığı görülür, duyulmaz
    u.onstart = () => sesRapor(m, true, '', v);
    u.onend = done;
    u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') sesRapor(m, false, e.error, v); done(); };
    TTS.cancel(); // takılı kalmış eski okuma varsa temizle
    TTS.speak(u);
  }
  const voiceQ = [];
  let voiceBusy = false;
  function playVoice(m) {
    if ((!m.url && !(m.tts && m.text)) || !Sound.isOn()) return;
    voiceQ.push(m);
    if (voiceQ.length > 3) { // sıra doluysa önce okunacak yorumlar atılır; karşılama, duyuru, "balina oldu" kalır
      const y = voiceQ.findIndex((v) => v.yorum);
      voiceQ.splice(y >= 0 ? y : 0, 1);
    }
    if (!voiceBusy) nextVoice();
  }
  function nextVoice() {
    const m = voiceQ.shift();
    if (!m) { voiceBusy = false; return; }
    voiceBusy = true;
    if (m.music !== false) Sound.welcome();
    let finished = false;
    const done = () => { if (finished) return; finished = true; setTimeout(nextVoice, 500); };
    const wait = m.music !== false ? 700 : 0;
    if (m.tts) setTimeout(() => konus(m, done), wait);
    else {
      const audio = new Audio(m.url);
      audio.volume = m.sessiz ? 0 : 1;
      audio.onended = done;
      audio.onerror = done;
      setTimeout(() => audio.play().catch(done), wait);
    }
    setTimeout(done, 15_000); // takılırsa sıradakine geç
  }
  function renderGiftAlert(bump) {
    if (giftCur.kind === 'welcome') { renderWelcome(); return; }
    $('#giftAlert').classList.remove('welcome');
    const { m } = giftCur;
    const g = m.gift;
    const p = m.p || m.by;
    const el = $('#giftAlert');
    const img = g.image || giftImages[g.name];
    const icon = img ? `<img src="${esc(proxied(img))}" alt="">` : `<span class="emo">${esc(g.emoji || '🎁')}</span>`;
    const n = g.total || g.count || 1;
    const shield = g.shieldSec >= 60 ? ` · 🛡️ ${fmtKg(g.shieldSec / 60)} dk yenilmez` : '';
    const av = p.avatar ? proxied(p.avatar) : initialsUrl(p.id, p.name);
    el.classList.toggle('big', (g.coinsTotal || 0) >= 99);
    el.innerHTML = `<img class="ga-av" src="${esc(av)}" alt="">`
      + `<div class="ga-body"><div class="ga-name">${esc(shorten(p.name, 18))}</div>`
      + `<div class="ga-what">${esc(g.tr)} gönderdi · ${esc(g.desc || 'Büyüme')}!</div>`
      + `<div class="ga-gain">+${fmtKg(g.kg || 0)} kg${shield}</div></div>`
      + `<div class="ga-gift">${icon}${n > 1 ? `<b class="ga-count">×${fmtInt(n)}</b>` : ''}</div>`;
    const avEl = el.querySelector('.ga-av');
    avEl.onerror = () => { avEl.onerror = null; avEl.src = initialsUrl(p.id, p.name); };
    if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  }

  function showToast(m) {
    if (m.kind === 'gift') return; // hediyeleri artık büyük hediye kartı gösteriyor
    const box = $('#toasts');
    if (m.key) { // kombo devam ediyor: aynı bildirimi güncelle (×2, ×3 ...)
      const old = [...box.children].find((el) => el.dataset.key === m.key && !el.classList.contains('out'));
      if (old) {
        old.querySelector('.tt').textContent = m.text;
        old.classList.remove('bump'); void old.offsetWidth; old.classList.add('bump');
        armToast(old);
        return;
      }
    }
    const el = document.createElement('div');
    el.className = `toast ${m.kind || ''}`;
    el.dataset.key = m.key || '';
    const icon = m.image ? `<img src="${esc(proxied(m.image))}" alt="">` : `<span>${esc(m.icon || '✨')}</span>`;
    el.innerHTML = `<div class="ti">${icon}</div><div class="tt">${esc(m.text)}</div>`;
    box.prepend(el);
    while (box.children.length > 3) box.lastElementChild.remove();
    armToast(el);
  }

  // Büyük anlar sırayla gösterilir; önemli olan (teşekkür, taht, ahtapot) önce gelir
  const bigQueue = [];
  let bigBusy = false;
  function bigMessage(html, ms = 2600, prio = 1) {
    bigQueue.push({ html, ms, prio });
    if (bigQueue.length > 4) {
      let low = 0;
      for (let i = 1; i < bigQueue.length; i++) if (bigQueue[i].prio < bigQueue[low].prio) low = i;
      bigQueue.splice(low, 1);
    }
    if (!bigBusy) nextBig();
  }
  function nextBig() {
    if (!bigQueue.length) { bigBusy = false; return; }
    let best = 0;
    for (let i = 1; i < bigQueue.length; i++) if (bigQueue[i].prio > bigQueue[best].prio) best = i;
    const it = bigQueue.splice(best, 1)[0];
    bigBusy = true;
    const el = $('#bigmsg');
    el.innerHTML = it.html;
    el.querySelectorAll('img[data-id]').forEach((img) => {
      img.onerror = () => { img.onerror = null; img.src = initialsUrl(img.dataset.id, img.dataset.name || ''); };
    });
    el.style.animationDuration = `${it.ms}ms`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    setTimeout(() => { el.classList.remove('show'); setTimeout(nextBig, 250); }, it.ms);
  }
  const avatarImg = (p, cls = '') => `<img class="m-av ${cls}" data-id="${esc(p.id)}" data-name="${esc(p.name)}" src="${esc(p.avatar ? proxied(p.avatar) : initialsUrl(p.id, p.name))}" alt="">`;

  function setTicker() { /* kayan yazı kaldırıldı (Gece Neon); sesli okuma sürer */ }
  function renderKingPill() { /* kral artık sıralamada 1. ve balığında taç; üstteki kral hapı kaldırıldı */ }
  function onKing(m) {
    kingId = m.king ? m.king.id : null;
    if (!m.changed || !m.king) return;
    const f = fishes.get(m.king.id);
    if (f) { f.glow = 2; f.focus(clock(), 10); sparkle(f.x, f.y, 50, '#ffe066'); }
    if (m.prev) {
      bigMessage(`<div class="m-title">👑 TAHT DEĞİŞTİ!</div>${avatarImg(m.king, 'king')}`
        + `<div class="m-name">${esc(shorten(m.king.name, 16))}</div><div class="m-sub">yeni kral · ${fmtInt(m.king.coins)} jeton</div>`, 3000, 2);
      Sound.fanfare();
    } else {
      Sound.chime();
    }
  }
  function showKingMoment(k) {
    if (!k) return;
    bigMessage(`<div class="m-title">👑 AKVARYUMUN KRALI</div>${avatarImg(k, 'king')}`
      + `<div class="m-name">${esc(shorten(k.name, 16))}</div><div class="m-sub">${fmtInt(k.coins)} jeton</div>`, 3500, 3);
    const f = fishes.get(k.id);
    if (f) { f.glow = 2; f.focus(clock(), 8); sparkle(f.x, f.y, 40, '#ffe066'); }
    Sound.fanfare();
  }
  function showThanks(m) {
    const g = m.gift || {};
    const icon = g.image ? `<img src="${esc(proxied(g.image))}" alt="">` : `<span>${esc(g.emoji || '🎁')}</span>`;
    bigMessage(`<div class="m-title">TEŞEKKÜRLER</div>${avatarImg(m.p, 'gold')}`
      + `<div class="m-name">${esc(shorten(m.p.name, 16))}</div>`
      + `<div class="m-sub">${icon} ${esc(g.tr || '')}${g.total > 1 ? ` ×${fmtInt(g.total)}` : ''} · ${fmtInt(m.coins)} jeton</div>`, 3400, 2);
    confetti(120);
    Sound.fanfare();
    const f = fishes.get(m.p.id);
    if (f) { f.glow = 2; f.focus(clock(), 10); sparkle(f.x, f.y, 40, '#ffd34d'); }
  }

  // Duyurular: panelden elle yazılan hemen çıkar (zil sesiyle). Otomatik olanlar (🔁 sürekli duyuru, 🧠 yapay zeka)
  // sessiz çıkar; ekranda hediye / hoş geldin kartı, büyük an ya da başka bir duyuru varken en fazla 15 sn bekler.
  const ANNOUNCE_MS = 9000;
  let announceTimer = 0;
  let announceUntil = 0;
  let autoWait = null;
  let autoWaitTimer = 0;
  const announceBusy = () => Date.now() < announceUntil || !!giftCur || bigBusy;
  function showAnnounce(text, auto = false) {
    if (auto && announceBusy()) {
      autoWait = { text, until: Date.now() + 15_000 }; // bekleyen eskisinin yerine yenisi geçer
      if (!autoWaitTimer) autoWaitTimer = setInterval(tryAutoAnnounce, 700);
      return;
    }
    const el = $('#announce');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(announceTimer);
    announceUntil = Date.now() + ANNOUNCE_MS;
    announceTimer = setTimeout(() => el.classList.remove('show'), ANNOUNCE_MS);
    if (!auto) Sound.chime();
  }
  function tryAutoAnnounce() {
    if (autoWait && Date.now() <= autoWait.until && announceBusy()) return;
    clearInterval(autoWaitTimer);
    autoWaitTimer = 0;
    const w = autoWait;
    autoWait = null;
    if (w && Date.now() <= w.until) showAnnounce(w.text, true);
  }

  // ------------------------------------------------------------------ sunucu mesajları
  function addFish(p, reason) {
    let f = fishes.get(p.id);
    if (f && !f.dying) { f.leaving = 0; f.apply(p); return f; }
    f = new Fish(p, reason !== 'init'); // ölmekte olan varsa yenisi yerini alır
    fishes.set(p.id, f);
    updateFishCount();
    if (reason !== 'init') f.focus(clock(), 7);
    return f;
  }

  // Yayıncı balığı öldürdü: karnı üste döner, griye döner, yüzeye süzülüp kaybolur
  function killFish(f) {
    if (f.dying) return;
    f.dying = clock();
    f.say = null; f.forced = null; f.glow = 0; f.leaving = 0;
    releaseBite(f);
    for (let i = eats.length - 1; i >= 0; i--) {
      const e = eats[i];
      if (e.a === f || e.b === f) { e.a.forced = null; releaseBite(e.b); eats.splice(i, 1); }
    }
    for (const h of hunters.values()) if (h.bite && h.bite.targetId === f.id) h.bite = null;
    for (let k = 0; k < 14; k++) {
      parts.push({ kind: 'bubble', x: f.x + rand(-20, 20), y: f.y + rand(-10, 10), vx: rand(-30, 30), vy: rand(-140, -50), g: -30, life: rand(0.8, 1.4), max: 1.4, r: rand(3, 7) });
    }
    Sound.dead();
    updateFishCount();
  }

  function onUpdate(m) {
    const f = fishes.get(m.p.id);
    if (!f || f.dying) return;
    const t = clock();
    if (f.pendingBite && m.gainKg < 0) { f.deferred = m.p; return; } // ısırık anında küçülecek
    f.apply(m.p);
    if (m.gainKg > 0 && !m.quiet) {
      floatGain(f, m.gainKg);
      f.glow = 1;
      f.focus(t, 7);
      sparkle(f.x, f.y, 14);
    } else if (m.gainKg > 0 && Math.random() < 0.3) {
      sparkle(f.x, f.y, 2, '#ff9fc1');
    }
    if (m.gainKg > 0 && f.es && t - (f.sonKalpYolT || 0) > 1.5) { // beğeni atanın sevgilisine küçük kalpler
      f.sonKalpYolT = t;
      maniteyaKalp(f, 2);
    }
    if (m.tierUp) {
      f.glow = 1.8;
      f.pop = 0.45;
      f.focus(t, 9);
      yonetmen.istek('buyudu', f.id, t); // kamera büyüyen balığa yakınlaşır
      sparkle(f.x, f.y, 40, '#ffd34d');
      Sound.fanfare();
      if (m.p.tier >= 4) {
        bigMessage(`${avatarImg(m.p, 'small')}<div class="m-name">${esc(shorten(m.p.name, 16))}</div><div class="m-sub">artık bir ${esc(m.p.spName)}! 🎉</div>`, 2600, 1);
      }
    }
  }

  function runFx(m) {
    const t = clock();
    const f = m.by && fishes.get(m.by.id);
    const n = Math.max(1, m.count || 1);
    if (f) { f.focus(t, 8); if (m.gift) giftPop(f, m.gift); }
    if (f && m.gift) maniteyaKalp(f, Math.min(18, 6 + n * 2)); // hediye atanın sevgilisine kalpler uçar
    if (m.gift) {
      flashGiftCard(m.gift.name);
      giftAlert(m);
      if (f) { f.glow = 1.8; ringPulse(f, 'rgba(255,211,77,'); sparkle(f.x, f.y, 26, '#ffd34d'); } // gönderenin balığı parlar
    }
    switch (m.kind) {
      case 'yem': addPellets(Math.min(160, 14 + n * 10)); Sound.plop(); break;
      case 'kabarcik': bubbleBurst(Math.min(240, 50 + n * 25), f); Sound.bubbles(); break;
      case 'kalp': heartRain(Math.min(260, 30 + n * 16)); Sound.chime(); break;
      case 'disko':
        if (t > discoUntil) discoStart = t;
        discoUntil = Math.min(t + 90, Math.max(discoUntil, t) + 12 + (n - 1) * 4);
        Sound.fanfare();
        break;
      case 'sandik': chestBurst(Math.min(150, 40 + n * 12)); Sound.chime(); break;
      case 'kalkan': if (f) ringPulse(f, 'rgba(125,249,255,'); Sound.chime(); break;
      case 'kopekbaligi': break; // avlanan köpek balığı 'hunt' mesajıyla gelir
      case 'balina':
        spawnCreature('whale', 430, m.support ? '🐋 Balina geçiyor!' : `🐋 ${shorten(m.by.name, 14)} balinayı çağırdı!`);
        if (f) { f.glow = 1.6; sparkle(f.x, f.y, 30, '#9fe8ff'); } // sadece gönderenin balığı parlar
        break;
      case 'paylasim': { // yayını paylaşana büyük teşekkür
        const who = m.p || m.by;
        bigMessage(`<div class="m-title">🔁 YAYINI PAYLAŞTI!</div>${avatarImg(who, 'gold')}`
          + `<div class="m-name">${esc(shorten(who.name, 16))}</div><div class="m-sub">teşekkürler! 💙${m.kg ? ` +${fmtKg(m.kg)} kg` : ''}</div>`, 2800, 2);
        confetti(90);
        if (f) { f.glow = 1.6; sparkle(f.x, f.y, 30, '#9fe8ff'); ringPulse(f, 'rgba(125,249,255,'); }
        Sound.chime();
        break;
      }
      case 'festival':
        confetti(280);
        for (const x of fishes.values()) x.hop();
        bigMessage(`<div class="m-title">🎉 FESTİVAL!</div><div class="m-sub">Herkese +${fmtKg(m.bonusKg || 1)} kg</div>`, 3200, 3);
        Sound.fanfare();
        break;
      default:
        if (f) sparkle(f.x, f.y, 24);
        Sound.chime();
        break;
    }
  }

  // ------------------------------------------------------------------ 💞 aşk balıkları
  function teklifC(m) {
    const f = fishes.get(m.from.id);
    const hedef = fishes.get(m.to.id);
    const t = clock();
    if (f) {
      f.teklif = { to: m.to.id, until: t + Math.max(5, (m.until - Date.now()) / 1000) };
      f.focus(t, 10);
      for (let i = 0; i < 5; i++) kalpCikar(f.x, f.y - f.sizeNow * 0.3, '#ff7aa8', 0.9);
    }
    if (hedef) { hedef.glow = 1.2; hedef.focus(t, 10); ringPulse(hedef, 'rgba(255,120,200,'); }
    Sound.chime();
  }
  function ciftC(m) {
    const t = clock();
    for (const p of [m.a, m.b]) {
      const f = fishes.get(p.id);
      if (!f || f.dying) continue;
      f.apply(p);
      f.teklif = null;
      f.glow = 2;
      f.focus(t, 12);
      ringPulse(f, 'rgba(255,120,200,');
      for (let i = 0; i < 10; i++) kalpCikar(f.x, f.y, m.renk || '#ff7aa8', 1.2);
    }
    bigMessage(`<div class="m-title">💞 ÇİFT OLDULAR!</div><div class="m-cift">${avatarImg(m.a, 'small')}<span>${esc(m.kalp)}</span>${avatarImg(m.b, 'small')}</div>`
      + `<div class="m-name">${esc(shorten(m.a.name, 12))} & ${esc(shorten(m.b.name, 12))}</div><div class="m-sub">artık birbirlerinin etrafında yüzüyorlar ${esc(m.kalp)}</div>`, 3400, 2);
    heartRain(70);
    Sound.fanfare();
  }
  function ayrildiC(m) {
    const a = fishes.get(m.a); const b = m.b && fishes.get(m.b);
    for (const f of [a, b]) if (f) { f.teklif = null; f.orbitZ = undefined; f.orbitYaw = undefined; f.nextPick = 0; }
    if (a && b) floatText((a.x + b.x) / 2, Math.min(a.y, b.y) - 60, '💔', '#ff7aa8', 64);
  }
  // Hediye / beğeni atanın sevgilisi ekrandaysa kalpler ona uçar
  function maniteyaKalp(f, n) {
    if (!f || !f.es) return;
    const es = fishes.get(f.es);
    if (!es || es.dying) return;
    kalpYolla(f, es, n, f.kalpRenk || '#ff7aa8');
    es.glow = Math.max(es.glow, 1);
  }

  // ------------------------------------------------------------------ 🎯 admini yakala
  // Yayıncının adıyla altın, taçlı bir balık kaçar; izleyicilerin balıkları adımlarına göre yaklaşır.
  function yakalaC(m) {
    const t = clock();
    if (m.durum === 'basla') {
      adminC = {
        name: (m.admin && m.admin.name) || 'Admin', bitis: t + Math.max(1, (m.until - Date.now()) / 1000),
        odulKg: m.odulKg || 30, x: W / 2, y: m.devam ? (SWIM.top + SWIM.bottom) / 2 : -120, vx: 0, vy: 0,
        tx: W / 2, ty: (SWIM.top + SWIM.bottom) / 2, next: 0, flip: 1, dir: 1, phase: rand(0, 6), liste: m.liste || [],
        son: null, giris: !m.devam,
      };
      if (!m.devam) {
        bigMessage(`<div class="m-title">🎯 ADMİNİ YAKALA!</div><div class="m-name">👑 ${esc(shorten(adminC.name, 16))}</div>`
          + `<div class="m-sub">Yoruma <b>!yakala</b> yaz ya da kalp at · yakalayan +${fmtKg(adminC.odulKg)} kg</div>`, 3600, 3);
        Sound.fanfare();
      }
      if (m.liste) kovalayanlar(m.liste);
    } else if (m.durum === 'ilerle' && adminC) {
      adminC.liste = m.liste || [];
      kovalayanlar(adminC.liste);
    } else if (m.durum === 'yakalandi') {
      const f = fishes.get(m.kazanan.id);
      for (const x of fishes.values()) if (x !== f) x.kovala = null;
      if (f) { f.kovala = { oran: 100, ox: 0, oy: 0 }; f.glow = 2; f.focus(t, 10); }
      if (adminC) adminC.son = { tip: 'yakalandi', t, by: f };
      bigMessage(`<div class="m-title">🏆 ADMİN YAKALANDI!</div>${avatarImg(m.kazanan, 'gold')}`
        + `<div class="m-name">${esc(shorten(m.kazanan.name, 16))}</div><div class="m-sub">+${fmtKg(m.odulKg)} kg kazandı 🎯</div>`, 3400, 3);
      confetti(160);
      Sound.fanfare();
    } else if (m.durum === 'kacti') {
      for (const x of fishes.values()) x.kovala = null;
      if (adminC) adminC.son = { tip: 'kacti', t };
      bigMessage('<div class="m-title">💨 ADMİN KAÇTI!</div><div class="m-sub">bir dahaki sefere 😄</div>', 2600, 2);
    }
  }
  function kovalayanlar(liste) {
    const ids = new Set(liste.map((x) => x.id));
    for (const f of fishes.values()) if (f.kovala && !ids.has(f.id)) f.kovala = null;
    for (const k of liste) {
      const f = fishes.get(k.id);
      if (!f || f.dying) continue;
      if (!f.kovala) { const a = rand(0, Math.PI * 2); f.kovala = { oran: 0, ox: Math.cos(a), oy: Math.sin(a) }; }
      f.kovala.oran = k.oran;
    }
  }
  function updateAdmin(dt, t) {
    const a = adminC;
    if (!a) return;
    if (a.son && t - a.son.t > (a.son.tip === 'yakalandi' ? 1.6 : 3)) {
      adminC = null;
      for (const f of fishes.values()) f.kovala = null; // kazanan dahil herkes normal yüzmeye döner
      return;
    }
    yakalaSatiri(a, t);
    let tx; let ty; let hiz = 170;
    if (a.son && a.son.tip === 'kacti') { // yan taraftan hızla kaçar
      tx = a.x < W / 2 ? -300 : W + 300; ty = a.y - 120; hiz = 520;
    } else if (a.son && a.son.tip === 'yakalandi') {
      tx = a.x; ty = a.y; hiz = 0;
    } else {
      // en yakın kovalayandan uzaklaşan bir hedef seç
      let yakin = null; let yd = Infinity;
      for (const f of fishes.values()) {
        if (!f.kovala) continue;
        const d = Math.hypot(f.x - a.x, f.y - a.y);
        if (d < yd) { yd = d; yakin = f; }
      }
      if (t > a.next || (yakin && yd < 140 && t > a.next - 2.5)) {
        const top = topLimit(150) + 20;
        let best = null; let bestD = -1;
        for (let i = 0; i < 6; i++) {
          const cx = rand(SWIM.left + 90, SWIM.right - 90); const cy = rand(Math.max(SWIM.top, top), SWIM.bottom - 40);
          const d = yakin ? Math.hypot(cx - yakin.x, cy - yakin.y) : rand(0, 1);
          if (d > bestD) { bestD = d; best = [cx, cy]; }
        }
        [a.tx, a.ty] = best;
        a.next = t + rand(1.8, 3.2);
      }
      tx = a.tx; ty = a.ty;
      if (a.giris && a.y < SWIM.top) hiz = 420; // yukarıdan dalarak gelir
      else a.giris = false;
    }
    const dx = tx - a.x; const dy = ty - a.y; const d = Math.hypot(dx, dy) || 1;
    const k = 1 - Math.exp(-dt * 2.5);
    a.vx += ((dx / d) * hiz * Math.min(1, d / 90) - a.vx) * k;
    a.vy += ((dy / d) * hiz * Math.min(1, d / 90) * 0.8 - a.vy) * k;
    a.x += a.vx * dt; a.y += a.vy * dt;
    if (Math.abs(a.vx) > 8) a.dir = Math.sign(a.vx);
    a.flip = damp(a.flip, a.dir, 7, dt);
    if (Math.random() < dt * 6) parts.push({ kind: 'star', x: a.x + rand(-60, 60), y: a.y + rand(-30, 30), vx: rand(-20, 20), vy: rand(-70, -25), g: 0, life: 0.9, max: 0.9, r: rand(5, 9), color: '#ffe066', rot: rand(0, 6), vr: 3 });
    if (a.son && a.son.tip === 'yakalandi' && !a.son.patladi && t - a.son.t > 0.5) { a.son.patladi = true; sparkle(a.x, a.y, 60, '#ffd34d'); }
  }
  // Komut tahtasındaki "🎯 !yakala" satırının sonuna geri sayım ve önde olan (yazı değişince güncellenir)
  function yakalaSatiri(a, t) {
    const el = document.getElementById('yakalaSatir');
    const em = el && el.querySelector('em');
    if (!em) return;
    // satır "Yoruma !yakala yaz → yakalayan +30 kg" + geri sayım; kim önde olduğu kovalayan balıkların üstünde yazar
    const metin = a.son ? '' : ` · ${Math.max(0, Math.ceil(a.bitis - t))} sn`;
    if (em.textContent !== metin) em.textContent = metin;
  }
  function adminBoy() {
    const a = adminC;
    if (!a) return 0;
    if (a.son && a.son.tip === 'yakalandi') return 150 * Math.max(0, 1 - Math.max(0, clock() - a.son.t - 0.6) / 0.8);
    return 150;
  }
  function adminCizim(t) {
    const a = adminC;
    const boy = adminBoy();
    if (!a || boy <= 1) return null;
    const v = Math.hypot(a.vx, a.vy);
    return { id: '__admin', x: a.x, y: a.y, flip: a.flip, sp: 'admin', boy, egim: clamp(-a.vy * 0.0016, -0.35, 0.35), faz: t * (5 + v / 35) + a.phase, genlik: 0.04 + Math.min(0.05, v * 0.0002), gri: 0, ters: 0 };
  }
  function drawAdmin2D(t) { // 3D yokken
    const a = adminC; const boy = adminBoy();
    if (!a || boy <= 1) return;
    ctx.save(); ctx.translate(a.x, a.y); ctx.scale(a.flip, 1);
    FishArt.drawBody(ctx, 'admin', boy * 0.8, Math.sin(t * 8 + a.phase), 0, a, t); // taçlı altın balık
    ctx.restore();
  }
  function drawAdminEtiket(t) {
    const a = adminC;
    if (!a || adminBoy() <= 1) return;
    const kalan = Math.max(0, Math.ceil(a.bitis - t));
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${44}px "Segoe UI Emoji", serif`;
    ctx.fillText('👑', a.x, a.y - 120 + Math.sin(t * 4) * 4);
    const yazi = `ADMİN · ${shorten(a.name, 14)}`;
    ctx.font = `700 30px ${FONT}`;
    const w = ctx.measureText(yazi).width + 34;
    const x0 = clamp(a.x - w / 2, 8, W - w - 8);
    ctx.fillStyle = 'rgba(40,24,0,.82)'; roundRect(x0, a.y - 92, w, 44, 22); ctx.fill();
    ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffe066'; ctx.fillText(yazi, x0 + w / 2, a.y - 70);
    if (!a.son) { // admin balığının altında: ne yazılacağı, kalan süre ve ödül (geri sayım ve önde olan üstteki kutuda da yazar)
      const satirlar = [[`💬 Yoruma !yakala yaz`, 32, '#ffffff'], [`⏱ ${kalan} sn · yakalayan +${fmtKg(a.odulKg)} kg`, 26, '#ffe066']];
      let y = a.y + 82;
      ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(40,24,0,.88)';
      for (const [yazi, boy, renk] of satirlar) {
        ctx.font = `700 ${boy}px ${FONT}`;
        const x = clamp(a.x, ctx.measureText(yazi).width / 2 + 12, W - ctx.measureText(yazi).width / 2 - 12);
        ctx.strokeText(yazi, x, y);
        ctx.fillStyle = renk; ctx.fillText(yazi, x, y);
        y += boy + 8;
      }
    }
    ctx.restore();
  }

  function onMessage(m) {
    switch (m.t) {
      case 'init':
        // Program yeni sürümle açıldıysa sayfayı yenile (LIVE Studio kaynağını elle yenilemek gerekmesin)
        if (m.build && build && m.build !== build) { location.reload(); return; }
        if (m.build) build = m.build;
        fishes.clear();
        if (m.hud) buildHud(m.hud);
        giftImages = m.giftImages || {};
        renderGiftCards();
        for (const p of m.fish || []) addFish(p, 'init');
        setBoard(m.board || []);
        setGoal(m.goal);
        Sound.set(m.sound !== false);
        kameraAcik = m.kamera !== false;
        updateFishCount();
        kingId = m.king ? m.king.id : null;
        renderKingPill(m.king);
        setTicker(m.kayan);
        hunters.clear();
        for (const h of m.hunts || []) startHuntC(h, true);
        bossC = null;
        if (m.boss) bossStartC(m.boss, true);
        setCiftler(m.ciftler);
        adminC = null;
        if (m.yakala) yakalaC({ ...m.yakala, durum: 'basla', devam: true });
        break;
      case 'king': onKing(m); break;
      case 'kingShow': showKingMoment(m.king); break;
      case 'spotlight': {
        bigMessage(`<div class="m-title">⭐ GÜNÜN YILDIZI</div>${avatarImg(m.p, 'gold')}`
          + `<div class="m-name">${esc(shorten(m.p.name, 16))}</div><div class="m-sub">${esc(m.p.spName)} · ${fmtKg(m.p.kg)} kg</div>`, 3200, 2);
        const f = fishes.get(m.p.id);
        if (f) { f.glow = 2; f.focus(clock(), 10); sparkle(f.x, f.y, 40, '#ffe066'); }
        yonetmen.istek('buyudu', m.p.id, clock()); // 🎥 kamera günün yıldızına yakınlaşır
        Sound.fanfare();
        break;
      }
      case 'thanks': showThanks(m); break;
      case 'hunt': startHuntC(m, false); break;
      case 'bite': huntBiteC(m); break;
      case 'huntEnd': huntEndC(m); break;
      case 'boss': bossStartC(m.boss, false); break;
      case 'bossHit': bossHitC(m); break;
      case 'bossEnd': bossEndC(m); break;
      case 'spawn': { // balık düştü: kamera ona yakınlaşır. Dekor balık düşmez, olduğu yerde belirir (dikkat çekmez)
        const yeni = addFish(m.p, m.p.bot ? 'init' : m.reason);
        if (m.p.bot && yeni) yeni.pop = 0.2;
        if (m.reason !== 'init' && !m.p.bot) yonetmen.istek('yeni', m.p.id, clock());
        break;
      }
      case 'despawn': {
        const f = fishes.get(m.id);
        if (f && !f.dying) f.leaving = 0.001; // ölen balığı ölüm animasyonu kaldırır
        break;
      }
      case 'kill': {
        const f = fishes.get(m.id);
        if (f) killFish(f);
        break;
      }
      case 'update': onUpdate(m); break;
      case 'fx': runFx(m); break;
      case 'toast': showToast(m); break;
      case 'say': {
        const f = fishes.get(m.id);
        if (!f || f.dying || f.bot) break; // dekor balıklar konuşmaz
        f.talk(m.text, m.deny ? 'deny' : m.highlight ? 'info' : f.bot ? 'bot' : 'say', clock());
        if (m.highlight) { f.glow = 1.2; ringPulse(f, 'rgba(255,230,120,'); }
        break;
      }
      case 'eat': startEat(m); break;
      case 'goal': setGoal(m.goal); break;
      case 'board': setBoard(m.top || []); break;
      case 'ciftler': setCiftler(m.top); break;   // 💞 en tatlı çiftler
      case 'teklif': teklifC(m); break;           // 💌 aşk teklifi
      case 'cift': ciftC(m); break;               // 💞 çift oldular
      case 'ayrildi': ayrildiC(m); break;         // 💔
      case 'yakala': yakalaC(m); break;           // 🎯 admini yakala
      case 'kutu': if (hud) { hud.kutu = m.kutu; renderGiftCards(); } break; // komut tahtası değişti (!yakala satırı)
      case 'announce': showAnnounce(m.text, !!m.auto); break;
      case 'clear': fishes.clear(); eats.length = 0; updateFishCount(); break;
      case 'sound': Sound.set(m.on); break;
      case 'kamera': kameraAcik = !!m.on; break; // 🎥 panelden aç/kapat
      case 'giftImages': giftImages = m.images || {}; renderGiftCards(); break;
      case 'gifts': if (hud) { hud.gifts = m.gifts || []; renderGiftCards(); } break; // en çok atılanlar değişti
      case 'welcome': welcomeCard(m); break;   // yayına girenleri karşıla
      case 'voice': playVoice(m); break;       // sesli karşılama (ücretsiz Edge sesi ya da ElevenLabs)
      case 'kayan': setTicker(m); break;       // üstteki kayan yazı
      default: break;
    }
  }

  let ws = null;
  let build = null; // sunucudaki ekran dosyalarının sürümü
  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', role: 'game', mode: SIDEWAYS ? 'yan' : '' }));
      seslerBildir();
      setTimeout(() => seslerBildir(true), 6000); // hiç ses yoksa da "yok" diye bildirilsin
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      try { onMessage(m); } catch (err) { console.error('Mesaj işlenemedi', m && m.t, err); }
    };
    ws.onclose = () => setTimeout(connect, 1500);
    ws.onerror = () => {};
  }

  // ------------------------------------------------------------------ akıcılık ölçümü (panelde FPS olarak görünür)
  // 5 sn'de bir programa bildirir: kaç kare çizildi, kaç kez gözle görülür takıldı, bir kareyi çizmek kaç ms sürdü.
  const perf = { frames: 0, slow: 0, worst: 0, drawMs: 0, since: performance.now(), ticks: 0, hist: [0, 0, 0, 0, 0] };
  setInterval(() => { perf.ticks += 1; }, 50); // zamanlayıcılar da kısılıyor mu? (normalde saniyede ~20)
  // Oyun bir çerçevenin (iframe) içinde mi, tarayıcı onu görünür sayıyor mu? (kısılmanın sebebini ayırt etmek için)
  const host = { frame: window.top !== window ? 'iframe' : 'top', seen: -1, ua: (navigator.userAgent.match(/(Electron|Chrome|CEF)\/[\d.]+/g) || []).join(' ') };
  try {
    new IntersectionObserver((es) => { for (const e of es) host.seen = Math.round(e.intersectionRatio * 100); }).observe(document.querySelector('canvas'));
  } catch { /* eski tarayıcı */ }
  function notePerf(ms, gap, drawMs) {
    perf.frames += 1;
    if (gap > 40) perf.slow += 1; // 40 ms'den uzun ara: gözle görülür takılma
    if (gap > perf.worst) perf.worst = gap;
    perf.hist[gap <= 20 ? 0 : gap <= 40 ? 1 : gap <= 100 ? 2 : gap <= 300 ? 3 : 4] += 1;
    perf.drawMs += drawMs;
    const span = ms - perf.since;
    if (span < 5000) return;
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({
        t: 'perf', fps: perf.frames * 1000 / span, slow: perf.slow, worst: perf.worst, draw: perf.drawMs / perf.frames,
        parts: parts.length, w: innerWidth, h: innerHeight,
        vis: document.visibilityState, tick: perf.ticks * 1000 / span, hist: perf.hist,
        frame: host.frame, seen: host.seen, ua: host.ua, mode: SIDEWAYS ? 'yan' : '',
      }));
    }
    Object.assign(perf, { frames: 0, slow: 0, worst: 0, drawMs: 0, since: ms, ticks: 0, hist: [0, 0, 0, 0, 0] });
  }

  // ------------------------------------------------------------------ ana döngü
  let last = performance.now();
  function frame(ms) {
    const started = performance.now();
    const gap = ms - last;
    const dt = Math.min(0.05, gap / 1000);
    last = ms;
    const t = ms / 1000;

    for (const [id, f] of fishes) {
      f.update(dt, t);
      if (f.dying && t - f.dying > 2.6) { fishes.delete(id); continue; }
      if (f.leaving > 0) {
        f.leaving += dt * 1.8;
        if (f.leaving >= 1) { fishes.delete(id); updateFishCount(); }
      }
    }
    updateEats(t);
    updateHunters(dt, t);
    updateBoss(dt, t);
    updatePellets(dt, t);
    updateParts(dt, t);
    updateCreatures(dt, t);
    updateFloats(dt);
    updateAdmin(dt, t);

    if (!b3Denendi && window.Balik3D) { // 3D modülü yüklenince bir kez açmayı dene; olmazsa 2D çizim sürer
      b3Denendi = true;
      try {
        if (window.Balik3D.init(glCanvas)) window.Balik3D.boyutla(W, H);
      } catch (err) { b3Birak('3D açılırken hata', err); }
    }
    const uc = b3Acik();
    const kd = kameraGuncelle(dt, t); // 🎥 iki katman da aynı kamerayla çizilir (üst kutu HTML: sabit kalır)

    // arka katman
    ctx = arkaCtx;
    ctx.setTransform(kd.a, 0, 0, kd.a, kd.e, kd.f);
    ctx.drawImage(bg, 0, 0);
    drawRays(t);
    drawDenizanalari(t);
    drawPlants(t, false);
    drawChest(dt);
    drawAmbient(dt, t);
    drawDisco(t);
    drawPellets();
    drawBoss(t);
    const list = [...fishes.values()].sort((a, b) => b.sizeNow - a.sizeNow);
    for (const f of list) f.drawBody(t, !uc); // 3D açıkken burada sadece kral/hediye ışıltısı
    if (!uc) drawAdmin2D(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 3D balıklar
    if (uc) {
      const cizim = [];
      for (const f of list) { const c = f.cizimBilgisi(t); if (c) cizim.push(c); }
      const ad = adminCizim(t);
      if (ad) cizim.push(ad);
      try { window.Balik3D.ciz(cizim, t); } catch (err) { b3Birak('3D çizimde hata', err); }
    } else if (b3Denendi) {
      glCanvas.style.visibility = 'hidden'; // 3D kapandıysa son karesi ekranda kalmasın
    }

    // ön katman
    ctx = onCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(kd.a, 0, 0, kd.a, kd.e, kd.f);
    if (uc) for (const f of list) f.drawKalkan(t);
    drawCreatures(t);
    drawHunters(t);
    drawPlants(t, true);
    drawParts();
    for (const f of list) f.drawLabel(t);
    drawAdminEtiket(t);
    for (const f of list) f.drawSay(t);
    drawCreatureTitles();
    drawHunterLabels();
    drawBossBar();
    drawFloats();
    drawDiscoBall(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    notePerf(ms, gap, performance.now() - started);
  }

  // 🎥 Kamera: yönetmen hangi balığa ne kadar yakınlaşılacağını söyler; kamera yumuşakça oraya kayar
  function kameraGuncelle(dt, t) {
    const mesgul = !!adminC || !!bossC || hunters.size > 0 || creatures.length > 0; // büyük anlarda geniş görüntü
    const hedef = yonetmen.kare(t, {
      acik: kameraAcik,
      mesgul,
      varMi: (id) => { const f = fishes.get(id); return !!f && !f.dying && !(f.leaving > 0); },
      rastgele: () => {
        const aday = [...fishes.values()].filter((f) => !f.dying && !(f.leaving > 0) && !f.bot && !f.dropping && f.y > HUD_BOTTOM);
        return aday.length ? aday[Math.floor(Math.random() * aday.length)].id : null;
      },
    });
    const f = hedef && fishes.get(hedef.id);
    if (f) {
      if (kam.z < 1.02) { kam.x = f.x; kam.y = f.y; } // geniş görüntüden başlarken doğrudan balıktan başla
      kam.x = damp(kam.x, f.x, 4, dt);
      kam.y = damp(kam.y, f.y, 4, dt);
    }
    kam.z = damp(kam.z, f ? hedef.zoom : 1, 2.4, dt);
    if (!f && kam.z < 1.002) kam.z = 1;
    return Kamera.donusum(kam.x, kam.y, kam.z, W / 2, (HUD_BOTTOM + 1520) / 2, W, H);
  }
  // Döngü hiç durmasın: bir karede hata olsa da sonraki kare çizilir (yayın donmaz)
  let sonKareHatasi = 0;
  function dongu(ms) {
    try { frame(ms); } catch (err) {
      if (ms - sonKareHatasi > 5000) { sonKareHatasi = ms; console.error('Kare çizilemedi', err); }
    }
    requestAnimationFrame(dongu);
  }
  // 3D bir hata verirse kapatılır, balıklar 2D çizilir
  function b3Birak(neden, err) {
    console.error(`${neden}, 2D çizime dönülüyor`, err);
    if (window.Balik3D) window.Balik3D.hazir = false;
    glCanvas.style.visibility = 'hidden';
  }

  (document.fonts ? document.fonts.load(`700 30px ${FONT}`).catch(() => {}) : Promise.resolve()).then(() => {
    connect();
    requestAnimationFrame(dongu);
  });
})();
