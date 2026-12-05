'use strict';
// Balık türleri: yayıncının istediği deniz canlıları (2D, ayrıntılı çizim)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../public/fish-art.js');
const H = require('../public/balik3d-hesap.js');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8').replace(/^﻿/, ''));
const { SPECIES, drawBody } = globalThis.FishArt;

// Gerçek canvas gibi davranan sahte çizim yüzeyi: geçersiz sayı ve eksi yarıçap gerçek tarayıcıda hata verir
function sahteCtx() {
  const c = { cagri: 0, derinlik: 0, globalAlpha: 1 };
  const grad = { addColorStop(k) { if (!(k >= 0 && k <= 1)) throw new Error(`renk durağı ${k}`); } };
  return new Proxy(c, {
    get(o, ad) {
      if (ad in o) return o[ad];
      return (...args) => {
        o.cagri++;
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${String(ad)}: geçersiz sayı`);
        if (ad === 'arc' && args[2] < 0) throw new Error('arc: eksi yarıçap');
        if (ad === 'ellipse' && (args[2] < 0 || args[3] < 0)) throw new Error('ellipse: eksi yarıçap');
        if (ad === 'createRadialGradient' && (args[2] < 0 || args[5] < 0)) throw new Error('gradyan: eksi yarıçap');
        if (ad === 'save') o.derinlik++;
        if (ad === 'restore') o.derinlik--;
        if (ad === 'createLinearGradient' || ad === 'createRadialGradient') return grad;
        return undefined;
      };
    },
    set(o, ad, v) { o[ad] = v; return true; },
  });
}

test('tür merdiveni: hamsiden ejderhaya gerçek deniz canlıları, eşikler aynı kalır', () => {
  assert.deepEqual(config.turler.map((t) => t.ad), [
    'Hamsi', 'İstavrit', 'Palyaço Balığı', 'Barbunya', 'Lüfer', 'Palamut', 'Balon Balığı',
    'Vatoz', 'Ahtapot', 'Yunus', 'Köpek Balığı', 'Balina', 'Ejderha Balığı',
  ]);
  // eşikler değişmez: kimsenin kilosu ya da sırası değişmez, sadece balığının görünüşü değişir
  assert.deepEqual(config.turler.map((t) => t.jeton), [0, 3, 10, 25, 50, 100, 200, 350, 500, 1000, 2000, 5000, 10000]);
});

test('her türün çizimi ve aynı adı var; admin izleyicilerin hiçbirine benzemeyen parlayan Kral Balık', () => {
  for (const t of config.turler) {
    assert.ok(SPECIES[t.tur], `${t.tur} çizimi yok`);
    assert.equal(SPECIES[t.tur].name, t.ad);
  }
  assert.equal(SPECIES.admin.name, 'Kral Balık');
  const izleyiciCizimleri = config.turler.map((t) => SPECIES[t.tur].kind);
  assert.ok(!izleyiciCizimleri.includes(SPECIES.admin.kind), 'admin kendine özel çizimle');
});

test('kral balık parlar: etrafında ışık ve pırıltı çizilir', () => {
  const ctx = sahteCtx();
  const kayit = [];
  const izle = new Proxy(ctx, { get(o, ad) { if (ad === 'createRadialGradient') kayit.push(ad); return o[ad]; }, set(o, ad, v) { o[ad] = v; return true; } });
  drawBody(izle, 'admin', 120, 0, 0, { phase: 0 }, 1);
  // göz ve gövde parlaklığına ek olarak balığın etrafında altın hale
  assert.ok(kayit.length >= 3, `ışık halesi için radyal gradyan: ${kayit.length}`);
});

test('her tür hatasız çizilir: sağa, ağız açık, farklı anlarda; eski ve bilinmeyen tür adları da', () => {
  const ctx = sahteCtx();
  for (const key of [...Object.keys(SPECIES), 'goldfish', 'koi', 'seahorse', 'bilinmeyen']) {
    for (const [wag, mouth, t] of [[0, 0, 0], [1, 1, 2.5], [-1, 0.5, 7.3]]) {
      drawBody(ctx, key, 90, wag, mouth, { phase: 1.1 }, t);
    }
  }
  assert.ok(ctx.cagri > 5000, `çizim çağrısı ${ctx.cagri}`);
  assert.equal(ctx.derinlik, 0, 'save/restore dengeli');
});

test('büyük türler küçüklerden iri; hepsi ekrana sığan boyda', () => {
  const boy = (sp) => H.balikBoyu(sp, 0);
  assert.ok(boy('anchovy') < boy('bonito'), 'hamsi < palamut');
  assert.ok(boy('bonito') < boy('dolphin'), 'palamut < yunus');
  assert.ok(boy('dolphin') < boy('shark'), 'yunus < köpek balığı');
  assert.ok(boy('shark') < boy('whale'), 'köpek balığı < balina');
  for (const t of config.turler) {
    assert.ok(boy(t.tur) >= H.BOY_MIN && boy(t.tur) <= H.BOY_MAX, t.tur);
  }
});
