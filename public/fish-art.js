/*
 * Balık çizimleri (2D, ayrıntılı): her tür canvas üzerine elle çizilir, resim dosyası gerekmez.
 * Gölgeli gövde (koyu sırt, gümüş yan, açık karın), pul deseni, yüzgeç ışınları, solungaç, parlak göz.
 *
 * Kullanım: FishArt.drawBody(ctx, 'bonito', boyut, kuyrukSallanma, agizAcikligi, balik, zaman)
 * Balık sağa bakacak şekilde (0,0) merkezine çizilir; sola bakması için önce ctx.scale(-1, 1).
 * Boyut (s) yaklaşık yarım boydur: balık burnundan kuyruğuna ~1,7 s uzunluğundadır.
 */
(function (global) {
  'use strict';

  const SPECIES = {
    anchovy:    { name: 'Hamsi',          kind: 'hamsi' },
    scad:       { name: 'İstavrit',       kind: 'istavrit' },
    clown:      { name: 'Palyaço Balığı', kind: 'palyaco' },
    mullet:     { name: 'Barbunya',       kind: 'barbunya' },
    bluefish:   { name: 'Lüfer',          kind: 'lufer' },
    bonito:     { name: 'Palamut',        kind: 'palamut' },
    pufferfish: { name: 'Balon Balığı',   kind: 'balon' },
    ray:        { name: 'Vatoz',          kind: 'vatoz' },
    octopus:    { name: 'Ahtapot',        kind: 'ahtapot' },
    dolphin:    { name: 'Yunus',          kind: 'yunus' },
    shark:      { name: 'Köpek Balığı',   kind: 'kopek' },
    whale:      { name: 'Balina',         kind: 'balina' },
    dragonfish: { name: 'Ejderha Balığı', kind: 'ejderha' },
    admin:      { name: 'Kral Balık',     kind: 'kral' },
  };
  // Eski kayıtlardan / ayarlardan gelebilecek tür adları en yakın yeni türle çizilir
  const ESKI = { goldfish: 'anchovy', guppy: 'scad', tang: 'mullet', angel: 'bluefish', koi: 'bonito', seahorse: 'ray' };

  const TAU = Math.PI * 2;
  let ctx = null;
  let u = 1; // birim: balığın boyutu (s)
  const X = (v) => v * u;
  // İnce çizgiler büyük balıkta da görünsün diye boyutla kalınlaşır
  const lw = (w) => Math.max(w * 0.6, (u * w) / 45);

  // ---------------------------------------------------------------- yardımcılar

  function q(p0, c, p1, k) {
    const a = 1 - k;
    return [a * a * p0[0] + 2 * a * k * c[0] + k * k * p1[0], a * a * p0[1] + 2 * a * k * c[1] + k * k * p1[1]];
  }

  /** Dikey gölge: [[konum, renk], ...] sırttan (−h) karına (+h) */
  function dolgu(h, duraklar) {
    const g = ctx.createLinearGradient(0, X(-h), 0, X(h));
    for (const [k, c] of duraklar) g.addColorStop(k, c);
    return g;
  }

  /**
   * Balık gövdesi yolu (iğ biçimi): burun → sırt → kuyruk sapı → karın → burun
   * n burun x, ny burun y, sx/st sırtın en yüksek yeri, kx/kb karnın en alt yeri, px/ph kuyruk sapı
   */
  function govde(b) {
    const ny = b.ny || 0;
    ctx.beginPath();
    ctx.moveTo(X(b.n), X(ny));
    ctx.bezierCurveTo(X(b.n - 0.03), X(ny - b.st * 0.8), X(b.sx + (b.n - b.sx) * 0.45), X(-b.st), X(b.sx), X(-b.st));
    ctx.bezierCurveTo(X(b.sx - (b.sx - b.px) * 0.5), X(-b.st), X(b.px + 0.14), X(-b.ph * 1.5), X(b.px), X(-b.ph));
    ctx.lineTo(X(b.px), X(b.ph));
    ctx.bezierCurveTo(X(b.px + 0.14), X(b.ph * 1.5), X(b.kx - (b.kx - b.px) * 0.5), X(b.kb), X(b.kx), X(b.kb));
    ctx.bezierCurveTo(X(b.kx + (b.n - b.kx) * 0.45), X(b.kb), X(b.n - 0.03), X(ny + b.kb * 0.8), X(b.n), X(ny));
    ctx.closePath();
  }

  function kontur(renk, w = 1.2) {
    ctx.strokeStyle = renk; ctx.lineWidth = lw(w); ctx.lineJoin = 'round'; ctx.stroke();
  }

  /** Gövde yolu kuruluyken çağrılır: pulları gövdenin içine kırpar */
  function pullar(adim, renk, a, x0 = -0.9, x1 = 0.9, h = 0.6) {
    ctx.save(); ctx.clip();
    ctx.globalAlpha *= a; ctx.strokeStyle = renk; ctx.lineWidth = lw(0.9);
    const d = X(adim); const r = d * 0.62;
    ctx.beginPath();
    let sira = 0;
    for (let y = X(-h); y <= X(h); y += d * 0.5, sira++) {
      for (let x = X(x0) + (sira % 2) * d * 0.5; x <= X(x1); x += d) {
        ctx.moveTo(x, y + r); ctx.arc(x, y, r, Math.PI / 2, Math.PI * 1.5);
      }
    }
    ctx.stroke(); ctx.restore();
  }

  /** Gövde yolu kuruluyken: içine kırpılmış bir çizim yapar */
  function icine(fn) { ctx.save(); ctx.clip(); fn(); ctx.restore(); }

  function parlak(x, y, rx, ry, a = 0.3) {
    const g = ctx.createRadialGradient(X(x), X(y), 0, X(x), X(y), X(rx));
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(X(x), X(y), X(rx), X(ry), 0, 0, TAU); ctx.fill();
  }

  function goz(x, y, r, iris, yatayGozbebegi = false) {
    const R = X(r); const cx = X(x); const cy = X(y);
    ctx.fillStyle = '#f7fbff'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(1, R * 0.14); ctx.stroke();
    const ig = ctx.createRadialGradient(cx + R * 0.14, cy, R * 0.2, cx + R * 0.14, cy, R * 0.76);
    ig.addColorStop(0, iris); ig.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(cx + R * 0.14, cy, R * 0.74, 0, TAU); ctx.fill();
    ctx.fillStyle = ig; ctx.fill();
    ctx.fillStyle = '#05070a'; ctx.beginPath();
    if (yatayGozbebegi) ctx.ellipse(cx + R * 0.14, cy, R * 0.5, R * 0.18, 0, 0, TAU);
    else ctx.arc(cx + R * 0.2, cy, R * 0.42, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(cx + R * 0.4, cy - R * 0.32, R * 0.24, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx - R * 0.05, cy + R * 0.3, R * 0.11, 0, TAU); ctx.fill();
  }

  function solungac(x, y, h, renk) {
    ctx.strokeStyle = renk; ctx.lineWidth = lw(1.5); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(X(x + 0.03), X(y - h)); ctx.quadraticCurveTo(X(x - 0.08), X(y), X(x + 0.03), X(y + h)); ctx.stroke();
  }

  function cizgi(noktalar, renk, w, cap = 'round') {
    ctx.strokeStyle = renk; ctx.lineWidth = X(w); ctx.lineCap = cap; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(X(noktalar[0][0]), X(noktalar[0][1]));
    for (let i = 1; i < noktalar.length; i += 2) {
      const c = noktalar[i]; const p = noktalar[i + 1] || c;
      ctx.quadraticCurveTo(X(c[0]), X(c[1]), X(p[0]), X(p[1]));
    }
    ctx.stroke();
  }

  /** Yüzgeç: taban a → (c1) → uç t → (c2) → taban b; isteğe bağlı ışınlar ve kenar çizgisi */
  function yuzgec(a, c1, t, c2, b, renk, isin = 0, kenar = null, isinRenk = 'rgba(0,0,0,.2)') {
    ctx.fillStyle = renk;
    ctx.beginPath(); ctx.moveTo(X(a[0]), X(a[1]));
    ctx.quadraticCurveTo(X(c1[0]), X(c1[1]), X(t[0]), X(t[1]));
    ctx.quadraticCurveTo(X(c2[0]), X(c2[1]), X(b[0]), X(b[1]));
    ctx.closePath(); ctx.fill();
    if (kenar) { ctx.strokeStyle = kenar; ctx.lineWidth = lw(1.6); ctx.lineJoin = 'round'; ctx.stroke(); }
    if (isin > 1) {
      ctx.strokeStyle = isinRenk; ctx.lineWidth = lw(0.8); ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 1; i < isin; i++) {
        const k = i / isin;
        const bx = a[0] + (b[0] - a[0]) * k; const by = a[1] + (b[1] - a[1]) * k;
        const e = k < 0.5 ? q(a, c1, t, k * 2) : q(t, c2, b, (k - 0.5) * 2);
        ctx.moveTo(X(bx), X(by)); ctx.lineTo(X(bx + (e[0] - bx) * 0.94), X(by + (e[1] - by) * 0.94));
      }
      ctx.stroke();
    }
  }

  /** Çatal kuyruk: kuyruk sapında (px) döner. boy uzunluk, acik uçların yüksekliği, catal 0 (derin) … 1 (düz) */
  function kuyruk(px, ph, boy, acik, catal, renk, wag, isin = 7, egri = 0.3, kenar = null) {
    ctx.save(); ctx.translate(X(px), 0); ctx.rotate(wag * egri);
    ctx.fillStyle = renk;
    ctx.beginPath();
    ctx.moveTo(X(0.05), X(-ph));
    ctx.quadraticCurveTo(X(-boy * 0.45), X(-acik * 0.5), X(-boy), X(-acik));
    ctx.quadraticCurveTo(X(-boy * (0.55 + catal * 0.4)), X(-acik * 0.3), X(-boy * catal), 0);
    ctx.quadraticCurveTo(X(-boy * (0.55 + catal * 0.4)), X(acik * 0.3), X(-boy), X(acik));
    ctx.quadraticCurveTo(X(-boy * 0.45), X(acik * 0.5), X(0.05), X(ph));
    ctx.closePath(); ctx.fill();
    if (kenar) { ctx.strokeStyle = kenar; ctx.lineWidth = lw(1.6); ctx.stroke(); }
    if (isin > 0) {
      ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = lw(0.8); ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= isin; i++) {
        const k = (i / isin) * 2 - 1;
        const uc = catal + (1 - catal) * Math.abs(k);
        ctx.moveTo(0, X(k * ph * 0.7)); ctx.lineTo(X(-boy * uc * 0.92), X(k * acik * 0.9));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Yuvarlak yelpaze kuyruk (palyaço, balon, altın balık) */
  function yelpaze(px, ph, boy, acik, renk, wag, kenar = null, isin = 6, egri = 0.3, dalga = 0) {
    ctx.save(); ctx.translate(X(px), 0); ctx.rotate(wag * egri);
    ctx.fillStyle = renk;
    ctx.beginPath();
    ctx.moveTo(X(0.04), X(-ph));
    ctx.bezierCurveTo(X(-boy * 0.4), X(-acik * 1.15), X(-boy * 1.15), X(-acik * 0.95 + dalga), X(-boy), X(dalga * 0.5));
    ctx.bezierCurveTo(X(-boy * 1.15), X(acik * 0.95 + dalga), X(-boy * 0.4), X(acik * 1.15), X(0.04), X(ph));
    ctx.closePath(); ctx.fill();
    if (kenar) { ctx.strokeStyle = kenar; ctx.lineWidth = lw(2); ctx.stroke(); }
    if (isin > 0) {
      ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = lw(0.8);
      ctx.beginPath();
      for (let i = 0; i <= isin; i++) {
        const a = (i / isin - 0.5) * 2.2;
        ctx.moveTo(0, X(a * ph * 0.5)); ctx.lineTo(X(-boy * 0.92 * Math.cos(a * 0.45)), X(a * acik * 0.55));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- türler

  const DRAW = {
    hamsi(wag, mouth) { // ince, uzun; mavi-yeşil sırt, parlak gümüş şerit, büyük göz, sivri burun
      kuyruk(-0.6, 0.05, 0.34, 0.24, 0.45, 'rgba(118,158,182,.9)', wag, 6, 0.32);
      yuzgec([0.04, -0.15], [0.03, -0.31], [-0.06, -0.31], [-0.1, -0.22], [-0.17, -0.13], 'rgba(128,168,192,.85)', 5);
      yuzgec([-0.22, 0.12], [-0.25, 0.23], [-0.32, 0.22], [-0.37, 0.15], [-0.44, 0.08], 'rgba(150,185,205,.8)', 5);
      const B = { n: 0.9, ny: -0.02, sx: 0.15, st: 0.17, kx: 0.1, kb: 0.17, px: -0.62, ph: 0.05 };
      govde(B);
      ctx.fillStyle = dolgu(0.18, [[0, '#24597a'], [0.4, '#5e95b2'], [0.52, '#d3e6ee'], [1, '#f7fbfc']]); ctx.fill();
      icine(() => {
        cizgi([[0.62, -0.015], [0.05, -0.02], [-0.62, 0.0]], 'rgba(238,248,255,.9)', 0.05);
        cizgi([[0.62, -0.015], [0.05, -0.02], [-0.62, 0.0]], 'rgba(120,200,230,.35)', 0.015);
      });
      govde(B); pullar(0.11, '#ffffff', 0.16, -0.65, 0.7, 0.2);
      govde(B); kontur('rgba(18,48,68,.6)', 1.1);
      parlak(0.15, -0.1, 0.45, 0.05, 0.35);
      solungac(0.52, 0.0, 0.11, 'rgba(30,60,82,.55)');
      yuzgec([0.44, 0.07], [0.34, 0.12], [0.26, 0.12], [0.32, 0.08], [0.42, 0.04], 'rgba(185,210,222,.75)', 4);
      goz(0.68, -0.035, 0.075, '#3d4f59');
      cizgi([[0.88, 0.02], [0.75, 0.06 + mouth * 0.03], [0.6, 0.06]], 'rgba(20,45,60,.75)', 0.016);
    },

    istavrit(wag, mouth) { // iğ gövde, sarımtırak çatal kuyruk, kemik pullu yan çizgi, solungaçta siyah benek
      kuyruk(-0.58, 0.05, 0.4, 0.32, 0.36, 'rgba(212,194,108,.92)', wag, 8, 0.3);
      yuzgec([0.12, -0.25], [0.12, -0.45], [0.02, -0.44], [-0.02, -0.3], [-0.06, -0.24], 'rgba(105,138,148,.9)', 5);
      yuzgec([-0.08, -0.24], [-0.1, -0.37], [-0.18, -0.35], [-0.38, -0.22], [-0.5, -0.1], 'rgba(120,150,150,.88)', 9);
      yuzgec([-0.1, 0.22], [-0.14, 0.34], [-0.22, 0.32], [-0.4, 0.2], [-0.5, 0.09], 'rgba(200,190,140,.85)', 8);
      const B = { n: 0.85, ny: 0, sx: 0.12, st: 0.27, kx: 0.08, kb: 0.25, px: -0.6, ph: 0.05 };
      govde(B);
      ctx.fillStyle = dolgu(0.28, [[0, '#2b5a69'], [0.36, '#6a96a1'], [0.5, '#d4e4e7'], [1, '#f5f8f6']]); ctx.fill();
      govde(B); pullar(0.1, '#ffffff', 0.15, -0.62, 0.62, 0.3);
      icine(() => { // yan çizgi + kemik pullar (istavritin imzası)
        cizgi([[0.5, -0.13], [0.1, -0.15], [-0.05, -0.06], [-0.3, -0.03], [-0.58, -0.01]], 'rgba(235,245,245,.7)', 0.02);
        ctx.strokeStyle = 'rgba(40,62,62,.6)'; ctx.lineWidth = lw(1.1); ctx.beginPath();
        for (let x = -0.06; x > -0.58; x -= 0.045) {
          const y = -0.06 + (x + 0.06) / -0.52 * 0.05;
          ctx.moveTo(X(x + 0.022), X(y - 0.028)); ctx.lineTo(X(x), X(y)); ctx.lineTo(X(x + 0.022), X(y + 0.028));
        }
        ctx.stroke();
      });
      govde(B); kontur('rgba(25,52,58,.6)', 1.1);
      parlak(0.2, -0.16, 0.4, 0.06, 0.32);
      solungac(0.45, 0.02, 0.17, 'rgba(30,58,64,.55)');
      ctx.fillStyle = 'rgba(15,25,28,.75)'; ctx.beginPath(); ctx.ellipse(X(0.43), X(-0.08), X(0.03), X(0.024), 0, 0, TAU); ctx.fill();
      yuzgec([0.38, 0.04], [0.2, -0.01], [0.04, 0.1], [0.22, 0.12], [0.36, 0.09], 'rgba(210,198,140,.78)', 5);
      goz(0.62, -0.05, 0.095, '#7d6a2e');
      cizgi([[0.84, 0.03], [0.76, 0.07 + mouth * 0.04], [0.68, 0.07]], 'rgba(25,45,50,.75)', 0.016);
    },

    palyaco(wag, mouth, f, t) { // turuncu, siyah kenarlı üç beyaz şerit, yuvarlak yüzgeçler
      const kenar = '#1b0c05';
      yelpaze(-0.53, 0.12, 0.34, 0.32, '#ff8a26', wag, kenar, 6, 0.3);
      yuzgec([0.26, -0.36], [0.22, -0.56], [0.1, -0.53], [0.04, -0.43], [-0.02, -0.4], '#ff8a26', 5, kenar);
      yuzgec([-0.02, -0.4], [-0.05, -0.64], [-0.22, -0.56], [-0.4, -0.38], [-0.45, -0.22], '#ff8a26', 7, kenar);
      yuzgec([-0.15, 0.35], [-0.2, 0.56], [-0.32, 0.5], [-0.42, 0.33], [-0.45, 0.2], '#ff8a26', 5, kenar);
      yuzgec([0.2, 0.33], [0.18, 0.52], [0.08, 0.5], [0.08, 0.4], [0.06, 0.34], '#ff8a26', 3, kenar);
      const B = { n: 0.68, ny: 0.02, sx: 0.05, st: 0.4, kx: 0.0, kb: 0.38, px: -0.55, ph: 0.12 };
      govde(B);
      ctx.fillStyle = dolgu(0.42, [[0, '#ff6f0a'], [0.5, '#ff9436'], [1, '#ffb470']]); ctx.fill();
      icine(() => {
        const serit = (pts, w) => { cizgi(pts, kenar, w + 0.05, 'butt'); cizgi(pts, '#fbfdff', w, 'butt'); };
        serit([[0.36, -0.6], [0.24, 0.0], [0.36, 0.6]], 0.12);
        serit([[-0.06, -0.6], [0.06, 0.0], [-0.06, 0.6]], 0.15);
        serit([[-0.5, -0.4], [-0.47, 0.0], [-0.5, 0.4]], 0.07);
      });
      govde(B); pullar(0.12, '#7a2a00', 0.12, -0.6, 0.7, 0.45);
      govde(B); kontur('rgba(70,22,0,.65)', 1.3);
      parlak(0.1, -0.22, 0.4, 0.1, 0.32);
      yuzgec([0.25, 0.06], [0.08, -0.04 + Math.sin(t * 6 + f.phase) * 0.03], [0.0, 0.12], [0.12, 0.22], [0.24, 0.13], '#ff9433', 5, kenar);
      goz(0.48, -0.08, 0.085, '#ff8a1f');
      cizgi([[0.66, 0.06], [0.62, 0.11 + mouth * 0.03], [0.55, 0.1]], 'rgba(60,20,0,.85)', 0.022);
    },

    barbunya(wag, mouth, f, t) { // pembe-kırmızı, sarı şerit, iri pullar, çenede iki bıyık
      kuyruk(-0.58, 0.06, 0.36, 0.3, 0.42, 'rgba(232,116,122,.93)', wag, 7, 0.3);
      yuzgec([0.2, -0.25], [0.2, -0.48], [0.08, -0.47], [0.02, -0.32], [-0.02, -0.25], 'rgba(236,130,128,.9)', 6);
      yuzgec([-0.12, -0.23], [-0.14, -0.38], [-0.24, -0.36], [-0.32, -0.24], [-0.38, -0.16], 'rgba(236,140,136,.88)', 5);
      yuzgec([-0.14, 0.2], [-0.18, 0.32], [-0.26, 0.31], [-0.34, 0.2], [-0.4, 0.13], 'rgba(246,176,170,.88)', 5);
      const B = { n: 0.8, ny: 0.06, sx: 0.18, st: 0.27, kx: 0.1, kb: 0.22, px: -0.6, ph: 0.06 };
      govde(B);
      ctx.fillStyle = dolgu(0.28, [[0, '#c1324a'], [0.42, '#ec7a84'], [0.62, '#f9c0bd'], [1, '#fff3ec']]); ctx.fill();
      icine(() => cizgi([[0.55, 0.03], [0.0, 0.0], [-0.58, 0.0]], 'rgba(255,214,90,.85)', 0.035));
      govde(B); pullar(0.15, '#7a1020', 0.28, -0.62, 0.62, 0.3);
      govde(B); kontur('rgba(110,20,35,.6)', 1.2);
      parlak(0.2, -0.16, 0.4, 0.07, 0.3);
      solungac(0.48, 0.03, 0.17, 'rgba(120,20,32,.5)');
      yuzgec([0.4, 0.06], [0.28, 0.02], [0.17, 0.13], [0.28, 0.17], [0.38, 0.11], 'rgba(244,150,146,.85)', 5);
      const s1 = Math.sin(t * 3 + f.phase) * 0.03;
      cizgi([[0.7, 0.17], [0.74, 0.27], [0.71 + s1, 0.38]], '#f3df98', 0.022);
      cizgi([[0.66, 0.18], [0.66, 0.28], [0.6 - s1, 0.37]], '#f3df98', 0.022);
      goz(0.6, -0.08, 0.08, '#d1473a');
      cizgi([[0.79, 0.1], [0.74, 0.14 + mouth * 0.03], [0.68, 0.13]], 'rgba(100,20,30,.8)', 0.018);
    },

    lufer(wag, mouth) { // mavi-yeşil sırt, iri ağız ve dişler, göğüs yüzgecinin dibinde siyah leke
      kuyruk(-0.6, 0.07, 0.4, 0.33, 0.4, 'rgba(104,146,136,.93)', wag, 8, 0.3);
      yuzgec([0.22, -0.28], [0.2, -0.41], [0.1, -0.39], [0.06, -0.3], [0.02, -0.29], 'rgba(78,118,132,.92)', 4);
      yuzgec([-0.02, -0.29], [-0.04, -0.46], [-0.14, -0.43], [-0.38, -0.28], [-0.52, -0.12], 'rgba(92,132,140,.9)', 9);
      yuzgec([-0.04, 0.27], [-0.06, 0.42], [-0.16, 0.4], [-0.38, 0.25], [-0.52, 0.11], 'rgba(150,180,165,.88)', 8);
      const B = { n: 0.88, ny: 0.03, sx: 0.12, st: 0.3, kx: 0.05, kb: 0.28, px: -0.62, ph: 0.07 };
      govde(B);
      ctx.fillStyle = dolgu(0.3, [[0, '#1f5269'], [0.38, '#4a879d'], [0.55, '#c3d6dc'], [1, '#f3f7f8']]); ctx.fill();
      govde(B); pullar(0.1, '#ffffff', 0.13, -0.64, 0.66, 0.32);
      icine(() => cizgi([[0.52, -0.14], [0.0, -0.16], [-0.6, -0.02]], 'rgba(230,240,245,.5)', 0.012));
      govde(B); kontur('rgba(18,48,60,.62)', 1.2);
      parlak(0.15, -0.18, 0.45, 0.07, 0.3);
      solungac(0.5, 0.03, 0.2, 'rgba(20,50,62,.55)');
      ctx.fillStyle = '#10262f'; ctx.beginPath(); ctx.ellipse(X(0.31), X(0.03), X(0.045), X(0.035), 0, 0, TAU); ctx.fill();
      yuzgec([0.3, 0.03], [0.18, -0.02], [0.08, 0.06], [0.18, 0.1], [0.28, 0.07], 'rgba(160,190,175,.82)', 5);
      // iri ağız: kapalıyken uzun bir çizgi, açılınca içi ve sivri dişler görünür
      const m = mouth * 0.08;
      if (m > 0.005) {
        ctx.fillStyle = '#2a1216';
        ctx.beginPath(); ctx.moveTo(X(0.86), X(0.045)); ctx.lineTo(X(0.63), X(0.075)); ctx.lineTo(X(0.84), X(0.06 + m)); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f4f2ea'; ctx.beginPath();
        for (let i = 0; i < 4; i++) { const x = 0.83 - i * 0.05; const y = 0.048 + i * 0.007; ctx.moveTo(X(x), X(y)); ctx.lineTo(X(x - 0.01), X(y + 0.022)); ctx.lineTo(X(x - 0.02), X(y + 0.003)); }
        ctx.fill();
      }
      cizgi([[0.87, 0.045], [0.75, 0.065], [0.62, 0.075]], 'rgba(15,35,45,.85)', 0.018);
      ctx.fillStyle = 'rgba(244,242,234,.9)'; ctx.beginPath(); // kapalıyken de görünen iki küçük diş
      for (const x of [0.82, 0.76]) { ctx.moveTo(X(x), X(0.05)); ctx.lineTo(X(x - 0.01), X(0.072)); ctx.lineTo(X(x - 0.02), X(0.053)); }
      ctx.fill();
      goz(0.66, -0.07, 0.075, '#e3c44a');
    },

    palamut(wag, mouth) { // torpido gövde, sırtta eğik koyu çizgiler, kuyrukçuklar, hilal kuyruk
      kuyruk(-0.64, 0.045, 0.34, 0.42, 0.22, '#1b4466', wag, 8, 0.25);
      yuzgec([0.3, -0.29], [0.26, -0.49], [0.18, -0.48], [0.0, -0.36], [-0.12, -0.28], '#1f4b70', 7, null, 'rgba(255,255,255,.18)');
      yuzgec([-0.2, -0.24], [-0.22, -0.37], [-0.28, -0.37], [-0.32, -0.25], [-0.34, -0.2], '#24506f', 3);
      yuzgec([-0.22, 0.21], [-0.24, 0.33], [-0.3, 0.33], [-0.34, 0.22], [-0.36, 0.17], '#8fa8b8', 3);
      const B = { n: 0.9, ny: 0.02, sx: 0.05, st: 0.31, kx: 0.0, kb: 0.28, px: -0.66, ph: 0.045 };
      govde(B);
      ctx.fillStyle = dolgu(0.31, [[0, '#123a5e'], [0.4, '#2c678c'], [0.56, '#cad9e3'], [1, '#f5f9fb']]); ctx.fill();
      icine(() => {
        ctx.strokeStyle = 'rgba(10,34,58,.72)'; ctx.lineWidth = X(0.034); ctx.lineCap = 'round'; ctx.beginPath();
        for (let i = 0; i < 8; i++) { const x = 0.48 - i * 0.14; ctx.moveTo(X(x), X(-0.36)); ctx.lineTo(X(x - 0.2), X(-0.03)); }
        ctx.stroke();
      });
      govde(B); pullar(0.09, '#ffffff', 0.1, -0.66, 0.7, 0.32);
      govde(B); kontur('rgba(10,32,52,.65)', 1.2);
      parlak(0.25, -0.2, 0.45, 0.06, 0.28);
      ctx.fillStyle = '#e1c65a'; ctx.beginPath(); // kuyrukçuklar
      for (let i = 0; i < 5; i++) {
        const x = -0.38 - i * 0.055; const yu = -0.17 + i * 0.024; const ya = 0.15 - i * 0.022;
        ctx.moveTo(X(x), X(yu)); ctx.lineTo(X(x - 0.02), X(yu - 0.05)); ctx.lineTo(X(x - 0.042), X(yu + 0.005));
        ctx.moveTo(X(x), X(ya)); ctx.lineTo(X(x - 0.02), X(ya + 0.05)); ctx.lineTo(X(x - 0.042), X(ya - 0.005));
      }
      ctx.fill();
      solungac(0.52, 0.02, 0.2, 'rgba(15,40,60,.55)');
      yuzgec([0.42, 0.02], [0.3, -0.01], [0.21, 0.08], [0.3, 0.1], [0.4, 0.07], 'rgba(40,80,110,.85)', 4);
      goz(0.7, -0.05, 0.07, '#2c3a44');
      cizgi([[0.89, 0.03], [0.8, 0.07 + mouth * 0.04], [0.7, 0.07]], 'rgba(12,30,45,.8)', 0.016);
    },

    balon(wag, mouth, f, t) { // nefes alıp şişen yuvarlak gövde, benekler, dikenler, gaga ağız
      const p = 1 + Math.sin(t * 1.6 + f.phase) * 0.06;
      yelpaze(-0.5 * p, 0.1, 0.24, 0.2, '#e2b93b', wag, 'rgba(120,80,10,.5)', 5, 0.35);
      yuzgec([-0.2, -0.42 * p], [-0.22, -0.6 * p], [-0.33, -0.57 * p], [-0.38, -0.45 * p], [-0.4, -0.33 * p], 'rgba(226,185,59,.9)', 4);
      yuzgec([-0.2, 0.42 * p], [-0.22, 0.6 * p], [-0.33, 0.57 * p], [-0.38, 0.45 * p], [-0.4, 0.33 * p], 'rgba(240,215,120,.9)', 4);
      ctx.strokeStyle = '#8a6a1e'; ctx.lineWidth = lw(1.6); ctx.lineCap = 'round'; ctx.beginPath(); // dikenler
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU; const rx = 0.54 * p; const ry = 0.5 * p;
        ctx.moveTo(X(Math.cos(a) * rx * 0.96), X(Math.sin(a) * ry * 0.96)); ctx.lineTo(X(Math.cos(a) * rx * 1.16), X(Math.sin(a) * ry * 1.16));
      }
      ctx.stroke();
      const yol = () => { ctx.beginPath(); ctx.ellipse(0, 0, X(0.54 * p), X(0.5 * p), 0, 0, TAU); };
      yol();
      ctx.fillStyle = dolgu(0.5 * p, [[0, '#cf9a22'], [0.42, '#f1cd4c'], [0.6, '#fff3c6'], [1, '#ffffff']]); ctx.fill();
      icine(() => {
        ctx.fillStyle = 'rgba(105,70,15,.55)'; ctx.beginPath();
        for (const [x, y, r] of [[-0.3, -0.3, 0.05], [-0.12, -0.36, 0.04], [0.05, -0.38, 0.045], [-0.38, -0.1, 0.045], [-0.2, -0.16, 0.05], [0.0, -0.22, 0.035], [0.18, -0.3, 0.035], [-0.42, 0.08, 0.035], [-0.28, 0.02, 0.03], [0.32, -0.28, 0.03]]) {
          ctx.moveTo(X(x * p + r), X(y * p)); ctx.arc(X(x * p), X(y * p), X(r), 0, TAU);
        }
        ctx.fill();
      });
      yol(); kontur('rgba(110,75,10,.6)', 1.3);
      parlak(-0.08, -0.22, 0.35, 0.2, 0.4);
      ctx.fillStyle = 'rgba(255,140,140,.22)'; ctx.beginPath(); ctx.ellipse(X(0.3), X(0.16), X(0.09), X(0.05), 0, 0, TAU); ctx.fill();
      const ft = Math.sin(t * 7 + f.phase) * 0.05;
      yuzgec([0.1, 0.05], [-0.02, -0.08 + ft], [-0.1, 0.02 + ft], [-0.05, 0.14], [0.08, 0.12], 'rgba(240,200,80,.85)', 5);
      goz(0.26, -0.15, 0.13, '#3f8a5a');
      const ma = 0.035 + mouth * 0.03;
      ctx.fillStyle = '#c27a2a'; ctx.beginPath(); ctx.ellipse(X(0.53 * p), X(0.06), X(0.045), X(ma), 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5a2a08'; ctx.beginPath(); ctx.ellipse(X(0.54 * p), X(0.06), X(0.02), X(ma * 0.55), 0, 0, TAU); ctx.fill();
    },

    vatoz(wag, mouth, f, t) { // yukarıdan bakış: dalgalanan kanatlar, uzun dikenli kuyruk, benekler
      const d1 = Math.sin(t * 3 + f.phase); const d2 = Math.sin(t * 3 + f.phase + 1.2);
      // kuyruk
      ctx.save(); ctx.translate(X(-0.36), 0); ctx.rotate(wag * 0.12);
      ctx.fillStyle = '#7a5634';
      ctx.beginPath(); ctx.moveTo(0, X(-0.05)); ctx.quadraticCurveTo(X(-0.4), X(-0.03), X(-0.82), X(wag * 0.05)); ctx.quadraticCurveTo(X(-0.4), X(0.03), 0, X(0.05)); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8d6b0'; ctx.beginPath();
      for (let i = 0; i < 7; i++) { const x = -0.05 - i * 0.08; ctx.moveTo(X(x), X(-0.012)); ctx.lineTo(X(x - 0.02), X(-0.04)); ctx.lineTo(X(x - 0.035), X(-0.01)); }
      ctx.fill();
      yuzgec([-0.5, -0.02], [-0.54, -0.09], [-0.58, -0.08], [-0.6, -0.03], [-0.62, -0.01], '#6d4c2d');
      ctx.restore();
      // karın yüzgeçleri
      ctx.fillStyle = '#8a6440';
      ctx.beginPath(); ctx.ellipse(X(-0.32), X(-0.12), X(0.09), X(0.06), 0.4, 0, TAU); ctx.ellipse(X(-0.32), X(0.12), X(0.09), X(0.06), -0.4, 0, TAU); ctx.fill();
      const yol = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.62), 0);
        ctx.quadraticCurveTo(X(0.38), X(-0.28), X(0.05 + d1 * 0.03), X(-0.7 + d1 * 0.08));
        ctx.quadraticCurveTo(X(-0.12), X(-0.38 + d1 * 0.04), X(-0.38), X(-0.06));
        ctx.lineTo(X(-0.38), X(0.06));
        ctx.quadraticCurveTo(X(-0.12), X(0.38 + d2 * 0.04), X(0.05 + d2 * 0.03), X(0.7 + d2 * 0.08));
        ctx.quadraticCurveTo(X(0.38), X(0.28), X(0.62), 0);
        ctx.closePath();
      };
      yol();
      const g = ctx.createRadialGradient(X(0.12), 0, X(0.05), X(0.05), 0, X(0.72));
      g.addColorStop(0, '#b99363'); g.addColorStop(0.7, '#8d6640'); g.addColorStop(1, '#6a4a2c');
      ctx.fillStyle = g; ctx.fill();
      icine(() => {
        ctx.fillStyle = 'rgba(245,228,190,.75)'; ctx.beginPath();
        for (const [x, y, r] of [[0.18, -0.3, 0.035], [0.0, -0.45, 0.04], [-0.1, -0.22, 0.03], [0.3, -0.12, 0.025], [0.18, 0.3, 0.035], [0.0, 0.45, 0.04], [-0.1, 0.22, 0.03], [0.3, 0.12, 0.025], [0.05, -0.12, 0.022], [0.05, 0.12, 0.022]]) {
          ctx.moveTo(X(x + r), X(y)); ctx.arc(X(x), X(y), X(r), 0, TAU);
        }
        ctx.fill();
        ctx.fillStyle = 'rgba(60,38,20,.45)'; ctx.beginPath();
        for (const [x, y, r] of [[0.1, -0.36, 0.018], [-0.05, -0.32, 0.015], [0.24, -0.22, 0.014], [0.1, 0.36, 0.018], [-0.05, 0.32, 0.015], [0.24, 0.22, 0.014], [-0.2, -0.1, 0.014], [-0.2, 0.1, 0.014]]) {
          ctx.moveTo(X(x + r), X(y)); ctx.arc(X(x), X(y), X(r), 0, TAU);
        }
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,210,.18)'; ctx.lineWidth = lw(1); ctx.beginPath(); // kanat kasları
        for (let i = -4; i <= 4; i++) { if (!i) continue; ctx.moveTo(X(0.1), 0); ctx.lineTo(X(0.05 - Math.abs(i) * 0.04), X(i * 0.16)); }
        ctx.stroke();
      });
      yol(); kontur('rgba(60,40,20,.6)', 1.3);
      cizgi([[0.45, 0.0], [0.0, 0.0], [-0.38, 0.0]], 'rgba(70,45,22,.45)', 0.03);
      ctx.fillStyle = '#efe0bd'; ctx.beginPath();
      for (let i = 0; i < 8; i++) { const x = 0.36 - i * 0.09; ctx.moveTo(X(x), X(-0.012)); ctx.lineTo(X(x - 0.02), X(-0.035)); ctx.lineTo(X(x - 0.035), X(-0.008)); }
      ctx.fill();
      parlak(0.2, -0.05, 0.3, 0.2, 0.18);
      goz(0.34, -0.09, 0.045, '#c9a24a'); goz(0.34, 0.09, 0.045, '#c9a24a');
      ctx.fillStyle = 'rgba(40,25,12,.7)'; ctx.beginPath(); ctx.ellipse(X(0.25), X(-0.09), X(0.025), X(0.015), 0, 0, TAU); ctx.ellipse(X(0.25), X(0.09), X(0.025), X(0.015), 0, 0, TAU); ctx.fill();
    },

    ahtapot(wag, mouth, f, t) { // baş yukarı-geride, 8 dalgalı kol, vantuzlar, yatay göz bebeği
      const kol = (i, onde) => {
        const n = 12; const boy = 0.95 + (i % 3) * 0.08;
        let x = 0.2 - i * 0.035; let y = 0.18; let a = Math.PI * 0.62 + i * 0.09;
        const sol = []; const sag = []; const vantuz = [];
        for (let k = 0; k <= n; k++) {
          const p = k / n;
          a += Math.sin(t * 3 + i * 0.9 + p * 4 + f.phase) * 0.12 * p + 0.06 * p;
          const w = 0.085 * (1 - p) + 0.012;
          const nx = -Math.sin(a); const ny = Math.cos(a);
          sol.push([x + nx * w, y + ny * w]); sag.push([x - nx * w, y - ny * w]);
          if (onde && k > 1 && k < n - 1) vantuz.push([x - nx * w * 0.55, y - ny * w * 0.55, w * 0.38]);
          x += Math.cos(a) * boy / n; y += Math.sin(a) * boy / n;
        }
        ctx.fillStyle = onde ? '#e2573f' : '#a8322a';
        ctx.beginPath(); ctx.moveTo(X(sol[0][0]), X(sol[0][1]));
        for (const pt of sol) ctx.lineTo(X(pt[0]), X(pt[1]));
        for (let k = sag.length - 1; k >= 0; k--) ctx.lineTo(X(sag[k][0]), X(sag[k][1]));
        ctx.closePath(); ctx.fill();
        if (onde) {
          ctx.fillStyle = '#ffd2c2'; ctx.beginPath();
          for (const [vx, vy, r] of vantuz) { ctx.moveTo(X(vx + r), X(vy)); ctx.arc(X(vx), X(vy), X(r), 0, TAU); }
          ctx.fill();
        }
      };
      for (let i = 1; i < 8; i += 2) kol(i, false);
      for (let i = 0; i < 8; i += 2) kol(i, true);
      ctx.fillStyle = '#d24a38'; ctx.beginPath(); ctx.ellipse(X(0.12), X(0.1), X(0.26), X(0.14), -0.25, 0, TAU); ctx.fill(); // kolların birleştiği yer
      const yol = () => { ctx.beginPath(); ctx.ellipse(X(0.02), X(-0.18), X(0.5), X(0.36), -0.45, 0, TAU); };
      yol();
      ctx.fillStyle = dolgu(0.55, [[0, '#a8282a'], [0.5, '#df5540'], [1, '#f39074']]); ctx.fill();
      icine(() => {
        ctx.fillStyle = 'rgba(120,20,20,.3)'; ctx.beginPath();
        for (const [x, y, r] of [[-0.2, -0.3, 0.06], [-0.05, -0.42, 0.05], [0.1, -0.3, 0.04], [-0.3, -0.12, 0.05], [0.18, -0.12, 0.035], [-0.12, -0.15, 0.04], [0.02, -0.06, 0.03]]) {
          ctx.moveTo(X(x + r), X(y)); ctx.arc(X(x), X(y), X(r), 0, TAU);
        }
        ctx.fill();
      });
      yol(); kontur('rgba(90,15,15,.6)', 1.3);
      parlak(-0.1, -0.36, 0.3, 0.12, 0.38);
      ctx.fillStyle = '#ec6f52'; ctx.beginPath(); ctx.ellipse(X(0.27), X(-0.01), X(0.13), X(0.11), 0, 0, TAU); ctx.fill(); // göz kabartısı
      ctx.strokeStyle = 'rgba(120,25,20,.45)'; ctx.lineWidth = lw(1.2); ctx.stroke();
      goz(0.29, -0.02, 0.095, '#e6b94a', true);
      ctx.fillStyle = '#c94a3a'; ctx.beginPath(); ctx.ellipse(X(0.16), X(0.2), X(0.05), X(0.03), 0.6, 0, TAU); ctx.fill(); // sifon
    },

    yunus(wag, mouth, f, t) { // gaga, alın kabarığı, kavisli sırt yüzgeci, nefes deliği, gülen ağız
      kuyruk(-0.76, 0.035, 0.3, 0.24, 0.62, '#4a6375', wag, 0, 0.35);
      yuzgec([0.1, -0.27], [0.0, -0.58], [-0.2, -0.6], [-0.1, -0.42], [-0.22, -0.23], '#4a6375');
      const yol = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.96), X(0.04));
        ctx.quadraticCurveTo(X(0.86), X(-0.02), X(0.72), X(-0.06));
        ctx.quadraticCurveTo(X(0.62), X(-0.23), X(0.35), X(-0.27));
        ctx.quadraticCurveTo(X(-0.1), X(-0.32), X(-0.45), X(-0.17));
        ctx.quadraticCurveTo(X(-0.65), X(-0.07), X(-0.78), X(-0.03));
        ctx.lineTo(X(-0.78), X(0.03));
        ctx.quadraticCurveTo(X(-0.6), X(0.1), X(-0.3), X(0.2));
        ctx.quadraticCurveTo(X(0.2), X(0.3), X(0.55), X(0.17));
        ctx.quadraticCurveTo(X(0.8), X(0.1), X(0.96), X(0.04));
        ctx.closePath();
      };
      yol();
      ctx.fillStyle = dolgu(0.3, [[0, '#465e70'], [0.42, '#7690a2'], [0.62, '#cdd9e1'], [1, '#f0f4f7']]); ctx.fill();
      yol(); kontur('rgba(30,45,58,.6)', 1.3);
      parlak(0.2, -0.2, 0.5, 0.06, 0.4);
      yuzgec([0.42, 0.14], [0.34, 0.3], [0.18, 0.38], [0.26, 0.22], [0.3, 0.12], '#5b7486');
      ctx.strokeStyle = 'rgba(25,35,45,.8)'; ctx.lineWidth = lw(1.6); ctx.beginPath(); ctx.arc(X(0.47), X(-0.27), X(0.025), Math.PI * 0.1, Math.PI * 0.9, true); ctx.stroke();
      goz(0.62, -0.035, 0.05, '#2a1e18');
      cizgi([[0.96, 0.05], [0.8, 0.1 + mouth * 0.04], [0.66, 0.05]], 'rgba(30,40,50,.8)', 0.016);
    },

    kopek(wag, mouth) { // konik burun, beş solungaç yarığı, beyaz karın, uzun üst loblu kuyruk, dişler
      ctx.save(); ctx.translate(X(-0.76), 0); ctx.rotate(wag * 0.22);
      ctx.fillStyle = '#5a7081';
      ctx.beginPath(); ctx.moveTo(X(0.03), X(-0.05)); ctx.quadraticCurveTo(X(-0.2), X(-0.2), X(-0.42), X(-0.52)); ctx.quadraticCurveTo(X(-0.36), X(-0.2), X(-0.3), X(-0.02));
      ctx.quadraticCurveTo(X(-0.33), X(0.1), X(-0.3), X(0.3)); ctx.quadraticCurveTo(X(-0.18), X(0.12), X(0.03), X(0.05)); ctx.closePath(); ctx.fill();
      ctx.restore();
      yuzgec([0.18, -0.3], [0.05, -0.62], [-0.05, -0.68], [-0.04, -0.45], [-0.16, -0.3], '#536979');
      yuzgec([-0.5, -0.13], [-0.54, -0.22], [-0.57, -0.23], [-0.58, -0.15], [-0.62, -0.1], '#536979');
      yuzgec([-0.3, 0.18], [-0.34, 0.28], [-0.42, 0.28], [-0.42, 0.2], [-0.46, 0.14], '#8195a4');
      const yol = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.95), 0);
        ctx.quadraticCurveTo(X(0.8), X(-0.2), X(0.45), X(-0.3));
        ctx.quadraticCurveTo(X(0.0), X(-0.36), X(-0.45), X(-0.17));
        ctx.quadraticCurveTo(X(-0.65), X(-0.08), X(-0.78), X(-0.05));
        ctx.lineTo(X(-0.78), X(0.04));
        ctx.quadraticCurveTo(X(-0.6), X(0.1), X(-0.35), X(0.2));
        ctx.quadraticCurveTo(X(0.2), X(0.3), X(0.55), X(0.2));
        ctx.quadraticCurveTo(X(0.85), X(0.12), X(0.95), 0);
        ctx.closePath();
      };
      yol();
      ctx.fillStyle = dolgu(0.3, [[0, '#4f6576'], [0.5, '#7b91a1'], [1, '#8fa3b1']]); ctx.fill();
      icine(() => { // beyaz karın, düzensiz sınır
        ctx.fillStyle = '#eef2f5'; ctx.beginPath(); ctx.moveTo(X(0.95), X(0.03));
        const s = [[0.7, 0.06], [0.5, 0.04], [0.3, 0.08], [0.1, 0.06], [-0.1, 0.1], [-0.3, 0.07], [-0.5, 0.05], [-0.8, 0.03]];
        for (const [x, y] of s) ctx.lineTo(X(x), X(y));
        ctx.lineTo(X(-0.8), X(0.5)); ctx.lineTo(X(0.95), X(0.5)); ctx.closePath(); ctx.fill();
      });
      yol(); kontur('rgba(30,42,52,.6)', 1.3);
      parlak(0.25, -0.22, 0.5, 0.06, 0.35);
      ctx.strokeStyle = 'rgba(38,52,62,.65)'; ctx.lineWidth = lw(1.4); ctx.lineCap = 'round'; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const x = 0.43 - i * 0.045; ctx.moveTo(X(x), X(-0.12)); ctx.quadraticCurveTo(X(x - 0.03), X(0.0), X(x), X(0.12)); }
      ctx.stroke();
      yuzgec([0.36, 0.16], [0.22, 0.42], [0.02, 0.56], [0.15, 0.3], [0.16, 0.2], '#5c7283');
      ctx.fillStyle = '#0b0f12'; ctx.beginPath(); ctx.arc(X(0.64), X(-0.1), X(0.04), 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(X(0.655), X(-0.115), X(0.012), 0, TAU); ctx.fill();
      cizgi([[0.86, -0.04], [0.83, -0.03], [0.8, -0.035]], 'rgba(20,30,38,.7)', 0.012);
      // ağız: açılınca diş sıraları
      const m = mouth * 0.07;
      ctx.fillStyle = '#2a1014';
      ctx.beginPath(); ctx.moveTo(X(0.88), X(0.1)); ctx.quadraticCurveTo(X(0.72), X(0.13 - m * 0.4), X(0.56), X(0.15)); ctx.quadraticCurveTo(X(0.72), X(0.17 + m), X(0.86), X(0.13 + m)); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fbfbf5'; ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const x = 0.85 - i * 0.05;
        ctx.moveTo(X(x), X(0.105)); ctx.lineTo(X(x - 0.014), X(0.14 + m * 0.3)); ctx.lineTo(X(x - 0.028), X(0.11));
        if (m > 0.01) { ctx.moveTo(X(x - 0.01), X(0.14 + m)); ctx.lineTo(X(x - 0.022), X(0.115 + m * 0.5)); ctx.lineTo(X(x - 0.034), X(0.14 + m)); }
      }
      ctx.fill();
    },

    balina(wag, mouth, f, t) { // kambur balina: boğaz kıvrımları, baş yumruları, uzun beyaz kenarlı yüzgeç, fıskiye
      const nefes = Math.sin(t * 0.8 + f.phase);
      // balina kuyruğu: yukarı kalkık, iki yuvarlak lob (balık kuyruğu gibi dik değil)
      ctx.save(); ctx.translate(X(-0.8), X(-0.02)); ctx.rotate(-0.35 + wag * 0.18);
      ctx.fillStyle = '#2f4a6e';
      ctx.beginPath(); ctx.moveTo(X(0.04), X(-0.05));
      ctx.bezierCurveTo(X(-0.1), X(-0.12), X(-0.3), X(-0.3), X(-0.36), X(-0.2));
      ctx.quadraticCurveTo(X(-0.3), X(-0.06), X(-0.2), 0);
      ctx.quadraticCurveTo(X(-0.3), X(0.06), X(-0.36), X(0.2));
      ctx.bezierCurveTo(X(-0.3), X(0.3), X(-0.1), X(0.12), X(0.04), X(0.05));
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(225,235,245,.55)'; ctx.lineWidth = lw(1.6); ctx.stroke();
      ctx.restore();
      yuzgec([-0.2, -0.32], [-0.26, -0.42], [-0.33, -0.42], [-0.34, -0.32], [-0.42, -0.25], '#2f4a6e');
      const yol = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.97), X(0.06));
        ctx.quadraticCurveTo(X(0.86), X(-0.3), X(0.35), X(-0.36));
        ctx.quadraticCurveTo(X(-0.1), X(-0.4), X(-0.45), X(-0.22));
        ctx.quadraticCurveTo(X(-0.68), X(-0.1), X(-0.82), X(-0.06));
        ctx.lineTo(X(-0.82), X(0.03));
        ctx.quadraticCurveTo(X(-0.55), X(0.2), X(-0.15), X(0.34));
        ctx.quadraticCurveTo(X(0.45), X(0.44), X(0.87), X(0.2));
        ctx.quadraticCurveTo(X(0.97), X(0.12), X(0.97), X(0.06));
        ctx.closePath();
      };
      yol();
      ctx.fillStyle = dolgu(0.4, [[0, '#2c4769'], [0.5, '#4a6d98'], [1, '#6b8fbb']]); ctx.fill();
      icine(() => {
        ctx.fillStyle = 'rgba(205,216,230,.9)'; ctx.beginPath();
        ctx.moveTo(X(0.92), X(0.09)); ctx.quadraticCurveTo(X(0.4), X(0.16), X(-0.25), X(0.24)); ctx.lineTo(X(-0.25), X(0.6)); ctx.lineTo(X(0.95), X(0.6)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(40,55,80,.38)'; ctx.lineWidth = lw(1.2); ctx.beginPath();
        for (let i = 0; i < 7; i++) { ctx.moveTo(X(0.86), X(0.13 + i * 0.035)); ctx.quadraticCurveTo(X(0.35), X(0.22 + i * 0.03), X(-0.2), X(0.26 + i * 0.012)); }
        ctx.stroke();
        ctx.fillStyle = 'rgba(200,210,220,.55)'; ctx.beginPath();
        for (const [x, y, r] of [[0.8, -0.09, 0.02], [0.7, -0.15, 0.022], [0.6, -0.2, 0.02], [0.5, -0.24, 0.018], [0.75, -0.04, 0.016], [0.65, -0.1, 0.016]]) {
          ctx.moveTo(X(x + r), X(y)); ctx.arc(X(x), X(y), X(r), 0, TAU);
        }
        ctx.fill();
        ctx.fillStyle = 'rgba(235,235,225,.8)'; ctx.beginPath();
        for (const [x, y, r] of [[0.88, 0.12, 0.018], [0.84, 0.15, 0.014], [0.9, 0.08, 0.012]]) { ctx.moveTo(X(x + r), X(y)); ctx.arc(X(x), X(y), X(r), 0, TAU); }
        ctx.fill();
      });
      yol(); kontur('rgba(10,18,30,.6)', 1.4);
      parlak(0.1, -0.24, 0.55, 0.07, 0.25);
      const kanat = Math.sin(t * 1.2 + f.phase) * 0.05;
      yuzgec([0.36, 0.22], [0.22, 0.52 + kanat], [-0.3, 0.68 + kanat], [0.02, 0.36], [0.12, 0.27], '#3a5a84', 0, 'rgba(230,238,246,.7)');
      ctx.fillStyle = '#16233a'; ctx.beginPath(); ctx.ellipse(X(0.42), X(-0.275), X(0.03), X(0.012), -0.2, 0, TAU); ctx.fill();
      if (nefes > 0.7) {
        ctx.strokeStyle = 'rgba(190,232,255,.85)'; ctx.lineWidth = lw(2.2); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X(0.42), X(-0.3)); ctx.quadraticCurveTo(X(0.36), X(-0.55), X(0.28), X(-0.7));
        ctx.moveTo(X(0.42), X(-0.3)); ctx.quadraticCurveTo(X(0.48), X(-0.52), X(0.56), X(-0.66)); ctx.stroke();
        ctx.fillStyle = 'rgba(210,240,255,.7)'; ctx.beginPath();
        for (const [x, y] of [[0.27, -0.72], [0.57, -0.68], [0.42, -0.76]]) { ctx.moveTo(X(x + 0.025), X(y)); ctx.arc(X(x), X(y), X(0.025), 0, TAU); }
        ctx.fill();
      }
      goz(0.62, 0.02, 0.04, '#1a1410');
      cizgi([[0.95, 0.06], [0.75, 0.12 + mouth * 0.03], [0.52, 0.09]], 'rgba(10,15,25,.75)', 0.016);
    },

    ejderha(wag, mouth, f, t) { // kırmızı-altın pullar, dikenli yele yüzgeci, uzun bıyıklar, boynuzlar, parlayan göz
      ctx.save(); ctx.translate(X(-0.64), 0); ctx.rotate(wag * 0.25); // akan kuyruk
      const kg = ctx.createLinearGradient(0, 0, X(-0.6), 0); kg.addColorStop(0, 'rgba(255,170,30,.95)'); kg.addColorStop(1, 'rgba(255,60,10,.55)');
      ctx.fillStyle = kg; ctx.beginPath(); ctx.moveTo(X(0.04), X(-0.08));
      for (let i = 0; i <= 6; i++) { const k = i / 6; ctx.lineTo(X(-0.25 - k * 0.32), X(-0.45 + k * 0.42 + Math.sin(t * 4 + k * 5 + f.phase) * 0.04)); }
      for (let i = 6; i >= 0; i--) { const k = i / 6; ctx.lineTo(X(-0.25 - k * 0.32), X(0.45 - k * 0.42 + Math.sin(t * 4 + k * 5 + f.phase + 1) * 0.04)); }
      ctx.lineTo(X(0.04), X(0.08)); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,150,.45)'; ctx.lineWidth = lw(0.9); ctx.beginPath();
      for (let i = -4; i <= 4; i++) { ctx.moveTo(0, X(i * 0.015)); ctx.lineTo(X(-0.52), X(i * 0.1)); }
      ctx.stroke(); ctx.restore();
      // yele (dikenli sırt yüzgeci)
      ctx.fillStyle = 'rgba(255,190,40,.88)'; ctx.beginPath(); ctx.moveTo(X(0.42), X(-0.26));
      for (let i = 0; i < 8; i++) {
        const x = 0.4 - i * 0.13; const yb = -0.28 + i * 0.022;
        ctx.lineTo(X(x - 0.03), X(yb - 0.26 - Math.sin(t * 3 + i + f.phase) * 0.03)); ctx.lineTo(X(x - 0.1), X(yb - 0.04));
      }
      ctx.lineTo(X(-0.6), X(-0.08)); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(160,30,10,.5)'; ctx.lineWidth = lw(1); ctx.beginPath();
      for (let i = 0; i < 8; i++) { const x = 0.4 - i * 0.13; const yb = -0.26 + i * 0.022; ctx.moveTo(X(x - 0.06), X(yb)); ctx.lineTo(X(x - 0.03), X(yb - 0.24)); }
      ctx.stroke();
      yuzgec([-0.1, 0.27], [-0.14, 0.45], [-0.26, 0.44], [-0.4, 0.3], [-0.5, 0.14], 'rgba(255,170,40,.85)', 7);
      const B = { n: 0.88, ny: 0, sx: 0.2, st: 0.3, kx: 0.1, kb: 0.28, px: -0.66, ph: 0.08 };
      govde(B);
      ctx.fillStyle = dolgu(0.3, [[0, '#8a0d12'], [0.42, '#d6311b'], [0.62, '#ff8a2a'], [1, '#ffd770']]); ctx.fill();
      govde(B); pullar(0.14, '#ffd36a', 0.6, -0.68, 0.7, 0.32);
      govde(B); kontur('rgba(90,5,5,.7)', 1.4);
      parlak(0.2, -0.17, 0.45, 0.06, 0.35);
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); // boynuzlar
      ctx.moveTo(X(0.58), X(-0.2)); ctx.quadraticCurveTo(X(0.5), X(-0.42), X(0.32), X(-0.46)); ctx.quadraticCurveTo(X(0.46), X(-0.36), X(0.5), X(-0.2));
      ctx.moveTo(X(0.48), X(-0.23)); ctx.quadraticCurveTo(X(0.4), X(-0.38), X(0.26), X(-0.4)); ctx.quadraticCurveTo(X(0.38), X(-0.32), X(0.42), X(-0.24));
      ctx.fill();
      solungac(0.46, 0.03, 0.18, 'rgba(110,10,10,.55)');
      yuzgec([0.35, 0.12], [0.15, 0.35], [-0.05, 0.42], [0.12, 0.22], [0.28, 0.18], 'rgba(255,200,70,.85)', 6);
      for (const [y0, k] of [[0.06, 0], [0.1, 1.3]]) { // bıyıklar
        ctx.strokeStyle = '#ffd770'; ctx.lineWidth = X(0.018); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(X(0.84), X(y0));
        for (let i = 1; i <= 8; i++) { const p = i / 8; ctx.lineTo(X(0.84 - p * 0.75), X(y0 + p * 0.25 + Math.sin(t * 3 + p * 6 + k + f.phase) * 0.05 * p)); }
        ctx.stroke();
      }
      const pg = ctx.createRadialGradient(X(0.64), X(-0.06), 0, X(0.64), X(-0.06), X(0.18));
      pg.addColorStop(0, 'rgba(255,240,120,.55)'); pg.addColorStop(1, 'rgba(255,240,120,0)');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(X(0.64), X(-0.06), X(0.18), 0, TAU); ctx.fill();
      goz(0.64, -0.06, 0.08, '#ffd21a');
      cizgi([[0.87, 0.03], [0.76, 0.08 + mouth * 0.05], [0.64, 0.07]], 'rgba(80,5,5,.85)', 0.018);
    },

    kral(wag, mouth, f, t) { // admin: parlayan Kral Balık — mor-altın gövde, kırmızı pelerin, büyük taç, kral bıyığı
      const d = Math.sin(t * 3 + f.phase) * 0.05;
      const nabiz = 0.5 + 0.5 * Math.sin(t * 2.4);
      // altın hale + dönen ışık huzmeleri
      const hale = ctx.createRadialGradient(0, 0, X(0.2), 0, 0, X(1.35));
      hale.addColorStop(0, `rgba(255,220,90,${0.42 + nabiz * 0.2})`);
      hale.addColorStop(0.55, `rgba(255,190,60,${0.16 + nabiz * 0.1})`);
      hale.addColorStop(1, 'rgba(255,180,40,0)');
      ctx.fillStyle = hale; ctx.beginPath(); ctx.arc(0, 0, X(1.35), 0, TAU); ctx.fill();
      ctx.save(); ctx.rotate(t * 0.5);
      ctx.fillStyle = `rgba(255,236,150,${0.1 + nabiz * 0.08})`; ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.moveTo(Math.cos(a - 0.06) * X(0.45), Math.sin(a - 0.06) * X(0.45));
        ctx.lineTo(Math.cos(a) * X(1.3), Math.sin(a) * X(1.3));
        ctx.lineTo(Math.cos(a + 0.06) * X(0.45), Math.sin(a + 0.06) * X(0.45));
      }
      ctx.fill(); ctx.restore();
      // tül kuyruk ve yüzgeçler (altın, uzun ışınlı)
      yelpaze(-0.5, 0.12, 0.58, 0.52, 'rgba(255,196,60,.88)', wag, 'rgba(150,90,0,.75)', 10, 0.3, d);
      yuzgec([0.14, -0.42], [0.06, -0.8], [-0.22, -0.76 + d], [-0.3, -0.5], [-0.38, -0.3], 'rgba(255,205,70,.9)', 8, 'rgba(150,90,0,.6)');
      yuzgec([-0.1, 0.4], [-0.14, 0.64], [-0.28, 0.62 - d], [-0.34, 0.45], [-0.38, 0.28], 'rgba(255,215,90,.9)', 6, 'rgba(150,90,0,.6)');
      // gövde: kraliyet moru, altın pullar
      const B = { n: 0.66, ny: 0.02, sx: 0.02, st: 0.44, kx: -0.02, kb: 0.42, px: -0.52, ph: 0.12 };
      govde(B);
      ctx.fillStyle = dolgu(0.44, [[0, '#2e0a5c'], [0.38, '#6d24c4'], [0.6, '#b46cff'], [1, '#ecd3ff']]); ctx.fill();
      govde(B); pullar(0.12, '#ffd34d', 0.5, -0.55, 0.62, 0.45);
      govde(B); kontur('rgba(255,210,80,.95)', 2.2);
      parlak(0.05, -0.22, 0.42, 0.12, 0.45);
      // kırmızı kadife pelerin: boyundan sırta doğru dalgalanır, altın astarlı
      const p = Math.sin(t * 2.6 + f.phase) * 0.04;
      const pelerin = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.26), X(-0.4));
        ctx.quadraticCurveTo(X(-0.05), X(-0.5 + p), X(-0.42), X(-0.3 + p));
        ctx.quadraticCurveTo(X(-0.5), X(-0.05 + p), X(-0.44 + p), X(0.22));
        ctx.quadraticCurveTo(X(-0.2), X(0.12 - p), X(0.02), X(0.2));
        ctx.quadraticCurveTo(X(0.2), X(-0.05), X(0.26), X(-0.4));
        ctx.closePath();
      };
      pelerin();
      const pg = ctx.createLinearGradient(X(0.26), X(-0.4), X(-0.44), X(0.22));
      pg.addColorStop(0, '#e01b2e'); pg.addColorStop(0.6, '#a50d1d'); pg.addColorStop(1, '#6a0612');
      ctx.fillStyle = pg; ctx.fill();
      ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = lw(2.4); ctx.lineJoin = 'round'; ctx.stroke();
      icine(() => { // kadife kıvrımları
        ctx.strokeStyle = 'rgba(60,0,10,.35)'; ctx.lineWidth = lw(1.6); ctx.beginPath();
        for (const k of [0.25, 0.5, 0.75]) { ctx.moveTo(X(0.2 - k * 0.5), X(-0.42 + k * 0.05)); ctx.quadraticCurveTo(X(0.05 - k * 0.5), X(-0.1), X(-0.05 - k * 0.42 + p), X(0.18)); }
        ctx.stroke();
      });
      // kakım kürk yaka: beyaz, siyah benekli
      ctx.fillStyle = '#fbf7ee'; ctx.beginPath(); ctx.ellipse(X(0.24), X(-0.16), X(0.07), X(0.27), 0.12, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(160,140,110,.6)'; ctx.lineWidth = lw(1); ctx.stroke();
      ctx.fillStyle = '#16100c'; ctx.beginPath();
      for (const y of [-0.36, -0.24, -0.12, 0.0]) { ctx.moveTo(X(0.235), X(y - 0.02)); ctx.lineTo(X(0.25), X(y + 0.025)); ctx.lineTo(X(0.22), X(y + 0.025)); }
      ctx.fill();
      // altın göğüs yüzgeci
      yuzgec([0.3, 0.12], [0.18, 0.05], [0.1, 0.2], [0.2, 0.28], [0.3, 0.2], 'rgba(255,210,80,.92)', 5, 'rgba(150,90,0,.6)');
      goz(0.44, -0.1, 0.095, '#4a1a8a');
      // kral bıyığı
      ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = X(0.035); ctx.lineCap = 'round'; ctx.beginPath();
      ctx.moveTo(X(0.6), X(0.04)); ctx.quadraticCurveTo(X(0.66), X(0.14), X(0.74), X(0.08)); ctx.quadraticCurveTo(X(0.78), X(0.03), X(0.74), X(0.0));
      ctx.moveTo(X(0.6), X(0.04)); ctx.quadraticCurveTo(X(0.52), X(0.15), X(0.44), X(0.1)); ctx.quadraticCurveTo(X(0.4), X(0.06), X(0.43), X(0.03));
      ctx.stroke();
      cizgi([[0.64, 0.09], [0.6, 0.13 + mouth * 0.04], [0.55, 0.12]], 'rgba(60,10,90,.85)', 0.02);
      // büyük taç: beş uçlu, mücevherli, parlar
      const tac = () => {
        ctx.beginPath();
        ctx.moveTo(X(0.04), X(-0.44)); ctx.lineTo(X(-0.02), X(-0.72)); ctx.lineTo(X(0.1), X(-0.58)); ctx.lineTo(X(0.16), X(-0.8));
        ctx.lineTo(X(0.24), X(-0.58)); ctx.lineTo(X(0.36), X(-0.72)); ctx.lineTo(X(0.32), X(-0.42));
        ctx.quadraticCurveTo(X(0.18), X(-0.38), X(0.04), X(-0.44)); ctx.closePath();
      };
      tac();
      const tg = ctx.createLinearGradient(0, X(-0.8), 0, X(-0.4));
      tg.addColorStop(0, '#fff3a8'); tg.addColorStop(0.5, '#ffcc1f'); tg.addColorStop(1, '#c98a00');
      ctx.fillStyle = tg; ctx.fill();
      ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = lw(1.6); ctx.stroke();
      ctx.fillStyle = '#fff6c8'; ctx.beginPath();
      for (const [x, y] of [[-0.02, -0.72], [0.16, -0.8], [0.36, -0.72]]) { ctx.moveTo(X(x + 0.03), X(y)); ctx.arc(X(x), X(y), X(0.03), 0, TAU); }
      ctx.fill();
      for (const [x, y, r, c] of [[0.17, -0.5, 0.04, '#e8204a'], [0.07, -0.5, 0.025, '#2f7dff'], [0.27, -0.5, 0.025, '#22c55e']]) {
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(X(x), X(y), X(r), 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(X(x - r * 0.3), X(y - r * 0.3), X(r * 0.35), 0, TAU); ctx.fill();
      }
      // pırıltılar
      ctx.fillStyle = '#fffbe0';
      for (let i = 0; i < 6; i++) {
        const k = Math.max(0, Math.sin(t * 3.2 + i * 1.7));
        if (k < 0.15) continue;
        const a = i * 1.05 + 0.4; const r = 0.85 + (i % 3) * 0.12;
        const x = X(Math.cos(a) * r); const y = X(Math.sin(a) * r * 0.8); const b = X(0.07 * k);
        ctx.beginPath(); ctx.moveTo(x, y - b); ctx.lineTo(x + b * 0.25, y - b * 0.25); ctx.lineTo(x + b, y); ctx.lineTo(x + b * 0.25, y + b * 0.25);
        ctx.lineTo(x, y + b); ctx.lineTo(x - b * 0.25, y + b * 0.25); ctx.lineTo(x - b, y); ctx.lineTo(x - b * 0.25, y - b * 0.25); ctx.closePath(); ctx.fill();
      }
    },
  };

  function drawBody(c, key, s, wag, mouth, f, t) {
    const prevCtx = ctx; const prevU = u;
    ctx = c; u = s;
    const tur = SPECIES[key] || SPECIES[ESKI[key]] || SPECIES.anchovy;
    ctx.save();
    try {
      DRAW[tur.kind](wag || 0, mouth || 0, f || { phase: 0 }, t || 0);
    } finally {
      ctx.restore();
      ctx = prevCtx; u = prevU;
    }
  }

  global.FishArt = { SPECIES, drawBody };
})(typeof window !== 'undefined' ? window : globalThis);
