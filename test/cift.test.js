'use strict';

// Erkek / kız seçimi ve aşk balıkları (sevgililer): teklif, kabul, kurallar, ayrılma, kayıt
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { GameLogic } = require('../src/game-logic');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8').replace(/^﻿/, ''));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = '';
  c.eulerApiAnahtari = '';
  c.kurallar.jetonBasinaPuan = 30;
  c.kurallar.baliginGelmesiIcinBegeni = 30;
  c.yeme = { ...c.yeme, acik: true, gerekenBuyuklukOrani: 1.25, korunanKucukKg: 0, beklemeSaniye: 0 };
  c.efektler = { ...c.efektler, hediyeKalkaniSaniye: 0 };
  delete c.cift;
  return c;
};
const user = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), avatar: '' });
const T0 = 50_000_000;
const yaz = (g, id, text, t = T0) => g.handle({ type: 'chat', user: user(id), text }, t);
const balik = (g, id, kg = 1, t = T0) => { // beğeniyle balık, hediyeyle kilo
  g.handle({ type: 'like', user: user(id), count: 30 }, t);
  if (kg > 1) g.handle({ type: 'gift', user: user(id), gift: { id: 'Rose', name: 'Rose', coins: 1, image: '' }, count: Math.round(kg / 3) }, t);
};
const tipler = (out) => out.map((o) => o.t);
const toast = (out) => out.filter((o) => o.t === 'toast').map((o) => o.text);

test('Tek başına "erkek" ya da "kız" yazan cinsiyetini seçer; cümle içindeki sayılmaz', () => {
  const g = new GameLogic(cfg());
  balik(g, 'ece');
  let out = yaz(g, 'ece', 'Kız');
  assert.equal(g.players.get('ece').cins, 'kiz');
  assert.ok(toast(out).some((s) => s.includes('Ece kız oldu')));
  assert.ok(out.some((o) => o.t === 'update' && o.p.id === 'ece' && o.p.cins === 'kiz'), 'etiket rengi değişsin');
  assert.ok(!out.some((o) => o.t === 'say'), 'kelime balığın konuşma balonunda görünmez');
  yaz(g, 'ece', 'kız ne yapıyon');
  assert.equal(g.players.get('ece').cins, 'kiz', 'cümle değiştirmez');
  out = yaz(g, 'ece', 'ERKEK');
  assert.equal(g.players.get('ece').cins, 'erkek');
  yaz(g, 'ece', 'kiz!');
  assert.equal(g.players.get('ece').cins, 'kiz', '"kiz" ve sondaki ünlem de olur');
  assert.equal(g.view(g.players.get('ece')).cins, 'kiz');
});

test('İki kişi 60 sn içinde birbirine !@isim yazınca çift olur; kim önce yazdığı fark etmez', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece');
  let out = yaz(g, 'efe', '!@ece', T0 + 1000);
  const teklif = out.find((o) => o.t === 'teklif');
  assert.ok(teklif && teklif.from.id === 'efe' && teklif.to.id === 'ece', 'teklif olayı');
  assert.ok(out.some((o) => o.t === 'toast' && o.icon === '💌' && o.text.includes('Efe → Ece')));
  assert.equal(g.players.get('efe').es, undefined, 'henüz çift değil');
  out = yaz(g, 'ece', '!@ efe', T0 + 30_000);
  const cift = out.find((o) => o.t === 'cift');
  assert.ok(cift, 'çift oldu');
  assert.deepEqual([cift.a.id, cift.b.id].sort(), ['ece', 'efe']);
  assert.equal(g.players.get('efe').es, 'ece');
  assert.equal(g.players.get('ece').es, 'efe');
  assert.equal(cift.kalp, '💜', 'ilk çiftin kalbi');
  assert.ok(toast(out).some((s) => s.includes('Ece ile Efe artık çift') || s.includes('Efe ile Ece artık çift')));
  const v = g.view(g.players.get('efe'));
  assert.equal(v.es, 'ece');
  assert.equal(v.kalp, '💜');

  balik(g, 'can'); balik(g, 'nur');
  yaz(g, 'can', '!@nur', T0 + 40_000);
  out = yaz(g, 'nur', '!@can', T0 + 41_000);
  assert.equal(out.find((o) => o.t === 'cift').kalp, '💛', 'ikinci çifte başka renk');
});

test('Teklif 60 sn sonra düşer', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece');
  yaz(g, 'efe', '!@ece', T0);
  const out = yaz(g, 'ece', '!@efe', T0 + 61_000);
  assert.ok(!tipler(out).includes('cift'), 'süre geçti, yeni teklif sayılır');
  assert.ok(tipler(out).includes('teklif'));
});

test('Kurallar: kendine, bota, çifti olana teklif yok; balığı olmayan teklif edemez', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece'); balik(g, 'can');
  const say = (out) => out.filter((o) => o.t === 'say' && o.deny).map((o) => o.text).join(' | ');
  assert.match(say(yaz(g, 'efe', '!@efe')), /kendine/i);
  assert.match(say(yaz(g, 'efe', '!@yokboyle')), /bulunamadı/);
  const bot = g.spawnBot(T0, []);
  assert.match(say(yaz(g, 'efe', `!@${bot.id}`)), /bot/i);
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  assert.match(say(yaz(g, 'can', '!@ece')), /zaten çift/i, 'çifti olana teklif edilemez');
  assert.match(say(yaz(g, 'efe', '!@can')), /zaten çiftsin/i, 'çifti olan teklif edemez');
  const out = yaz(g, 'misafir', '!@can');
  assert.ok(!tipler(out).includes('teklif'), 'balığı olmayan teklif edemez');
});

test('Sevgililer birbirini yiyemez', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe', 300); balik(g, 'ece', 3);
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  const out = yaz(g, 'efe', '!ye @ece', T0 + 5000);
  assert.ok(!tipler(out).includes('eat'));
  assert.ok(out.some((o) => o.t === 'say' && o.deny && /sevgilini/i.test(o.text)));
});

test('!ayrıl yazan çiftten çıkar; yayıncı panelden de ayırabilir', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece');
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  let out = yaz(g, 'ece', '!ayrıl', T0 + 9000);
  assert.ok(out.some((o) => o.t === 'ayrildi' && [o.a, o.b].sort().join() === 'ece,efe'));
  assert.ok(out.some((o) => o.t === 'toast' && o.icon === '💔' && /Ece ile Efe ayrıldı/.test(o.text)));
  assert.equal(g.players.get('efe').es, undefined);
  assert.equal(g.players.get('ece').es, undefined);
  assert.match(yaz(g, 'ece', '!ayril').filter((o) => o.deny).map((o) => o.text).join(), /çiftin yok/i);

  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  out = g.ayir('efe');
  assert.ok(out.some((o) => o.t === 'ayrildi'));
  assert.equal(g.players.get('ece').es, undefined);
});

test('Çiftler ve cinsiyet kayda yazılır, program açılınca devam eder; yarım kalan çift yüklenmez', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece');
  yaz(g, 'ece', 'kız');
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  const data = JSON.parse(JSON.stringify(g.toJSON()));
  const g2 = new GameLogic(cfg(), data);
  assert.equal(g2.players.get('efe').es, 'ece');
  assert.equal(g2.players.get('ece').es, 'efe');
  assert.equal(g2.players.get('ece').cins, 'kiz');
  assert.equal(g2.view(g2.players.get('ece')).kalp, '💜');

  data.players = data.players.filter((p) => p.id !== 'ece');
  const g3 = new GameLogic(cfg(), data);
  assert.equal(g3.players.get('efe').es, undefined, 'eşi kayıtta yoksa çift bozulur');
});

test('Çiftler listesi: toplam kiloya göre sıralı, isim ve kalp rengiyle', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe', 30); balik(g, 'ece', 30); balik(g, 'can', 300); balik(g, 'nur', 3);
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  yaz(g, 'can', '!@nur'); yaz(g, 'nur', '!@can');
  const l = g.ciftler();
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].a.id, l[0].b.id].sort(), ['can', 'nur'], 'en ağır çift önde');
  assert.equal(l[1].kalp, '💜');
  assert.ok(l[0].a.name && l[0].b.name && typeof l[0].kg === 'number');
});

test('Aynı kişiye tekrar teklif sessizce yok sayılır; yeni teklif için 20 sn beklenir (taciz olmasın)', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece'); balik(g, 'nur');
  assert.ok(tipler(yaz(g, 'efe', '!@ece', T0)).includes('teklif'));
  let out = yaz(g, 'efe', '!@ece', T0 + 2000);
  assert.ok(!tipler(out).includes('teklif') && !tipler(out).includes('toast'), 'tekrar yayınlanmaz, bildirim çıkmaz');
  out = yaz(g, 'efe', '!@nur', T0 + 5000);
  assert.ok(!tipler(out).includes('teklif'), 'başka birine hemen teklif edemez');
  assert.ok(out.some((o) => o.deny && /bekle/i.test(o.text)));
  assert.ok(tipler(yaz(g, 'efe', '!@nur', T0 + 21_000)).includes('teklif'), '20 sn sonra olur');
  assert.ok(tipler(yaz(g, 'ece', '!@efe', T0 + 22_000)).includes('teklif'), 'eski teklif yeni teklifle düştü; ece\'ninki yeni teklif olur');
});

test('Kabul eden kişi bekleme süresine takılmaz', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece'); balik(g, 'nur');
  yaz(g, 'ece', '!@nur', T0);              // ece başka birine teklif etti
  yaz(g, 'efe', '!@ece', T0 + 1000);       // efe ece'ye teklif etti
  const out = yaz(g, 'ece', '!@efe', T0 + 3000); // ece kabul ediyor (bekleme süresi dolmadı ama kabul serbest)
  assert.ok(tipler(out).includes('cift'));
});

test('Öldürülen, silinen ya da sıfırlanan oyuncunun çifti ve teklifleri bozulur', () => {
  const g = new GameLogic(cfg());
  balik(g, 'efe'); balik(g, 'ece'); balik(g, 'can'); balik(g, 'nur');
  yaz(g, 'efe', '!@ece'); yaz(g, 'ece', '!@efe');
  yaz(g, 'can', '!@nur');
  let r = g.kill('efe', T0 + 1000);
  assert.ok(r.out.some((o) => o.t === 'ayrildi'), 'öldürülünce çift bozulur');
  assert.equal(g.players.get('ece').es, undefined);
  r = g.kill('can', T0 + 2000);
  assert.equal(g.teklifler.has('can'), false, 'öldürülenin teklifi düşer');
  balik(g, 'can', 1, T0 + 3000);
  assert.ok(!tipler(yaz(g, 'nur', '!@can', T0 + 4000)).includes('cift'), 'eski teklif kabul edilemez');

  yaz(g, 'ece', '!@nur', T0 + 30_000); yaz(g, 'nur', '!@ece', T0 + 31_000);
  g.removeFake('nur');
  assert.equal(g.players.get('ece').es, undefined, 'silinen sahte izleyicinin eşi serbest kalır');

  yaz(g, 'ece', '!@can', T0 + 60_000); yaz(g, 'can', '!@ece', T0 + 61_000);
  const out = g.reset();
  assert.ok(out.some((o) => o.t === 'ciftler' && o.top.length === 0));
  assert.equal(g.ciftler().length, 0);
});

test('Balığı olmayan ama erkek / kız yazan izleyicinin cinsiyeti de kayda yazılır', () => {
  const g = new GameLogic(cfg());
  yaz(g, 'misafir', 'kız');
  const g2 = new GameLogic(cfg(), JSON.parse(JSON.stringify(g.toJSON())));
  assert.equal(g2.players.get('misafir')?.cins, 'kiz');
});

test('Çift özelliği ayardan kapatılırsa !@ ve !ayrıl çalışmaz', () => {
  const c = cfg();
  c.cift = { acik: false };
  const g = new GameLogic(c);
  balik(g, 'efe'); balik(g, 'ece');
  yaz(g, 'efe', '!@ece');
  const out = yaz(g, 'ece', '!@efe');
  assert.ok(!tipler(out).includes('cift') && !tipler(out).includes('teklif'));
});
