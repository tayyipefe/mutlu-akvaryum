'use strict';
// Yorum okuma: izleyici yorumu Emel'in sesiyle okunur; komut, link, küfür okunmaz; sesler üst üste binmez
const test = require('node:test');
const assert = require('node:assert/strict');
const { okunacakMetin, kufurMu, YorumOkuyucu } = require('../src/yorum-okuma');

const yorum = (id, text, name = id) => ({ type: 'chat', user: { id, name, avatar: '' }, text });

test('komut, cinsiyet kelimesi, link, telefon, emoji ve çok kısa yorum okunmaz', () => {
  for (const s of ['!ye @ece', '  !yakala', 'kız', 'Erkek', 'https://site.com bak', 'www.ornek.net', 'beni ekle insta.com',
    'ara beni 0532 123 45 67', '😂😂😂', 'a', '?!', '']) {
    assert.equal(okunacakMetin(s), null, s);
  }
});

test('normal yorum temizlenip okunur; uzun yorum ~100 harfte kelime sınırından kesilir', () => {
  assert.equal(okunacakMetin('  merhaba   nasılsınız  '), 'merhaba nasılsınız');
  assert.equal(okunacakMetin('kız mısın erkek misin'), 'kız mısın erkek misin', 'cümlenin içinde geçince okunur');
  const uzun = 'bu akvaryum çok güzel olmuş '.repeat(8);
  const k = okunacakMetin(uzun);
  assert.ok(k.length <= 101, `uzunluk ${k.length}`);
  assert.ok(!k.endsWith(' '), 'kelime ortasından kesilmez');
});

test('küfür ve hakaret okunmaz; harf oyunları da yakalanır', () => {
  for (const s of ['amk', 'AMK ya', 'siktir git', 'siiiiktir', 's.i.k.t.i.r', 'S İ K T İ R', 'orospu', 'oç', 'piç herif', 'yarrak',
    'ananı', 'şerefsiz', 'serefsiz adam', 'ibne', 'amına koyim', 'pezevenk']) {
    assert.ok(kufurMu(s), `yakalanmalı: ${s}`);
    assert.equal(okunacakMetin(s), null, s);
  }
});

test('masum yorumlar küfür sanılmaz', () => {
  for (const s of ['sıkıldım', 'sikildim biraz', 'anana selam söyle', 'malzeme', 'amca merhaba', 'piknik', 'ama neden', 'got it', 'kaşar peyniri', 'ibrahim', 'orası neresi']) {
    assert.equal(kufurMu(s), false, `masum: ${s}`);
  }
});

test('"İsim: yorum" olarak okunur; isim 20 harfe kısalır', () => {
  const o = new YorumOkuyucu();
  assert.equal(o.ekle(yorum('ece', 'merhaba herkese'), 0), true);
  assert.equal(o.siradaki(0), 'Ece: merhaba herkese'.replace('Ece', 'ece'));
  o.ekle(yorum('uzun', 'selam', 'Çok_Uzun_Bir_Kullanıcı_Adı_Burada'), 100_000);
  assert.equal(o.siradaki(100_000), 'Çok_Uzun_Bir_Kullanı: selam');
});

test('yayıncının kendi yorumu okunmaz', () => {
  const o = new YorumOkuyucu({ yayinci: 'pperspektif' });
  assert.equal(o.ekle(yorum('pperspektif', 'herkese merhaba'), 0), false);
  assert.equal(o.ekle(yorum('PPerspektif', 'hoş geldiniz'), 1000), false);
  assert.equal(o.siradaki(2000), null);
});

test('aynı kişi en fazla 20 sn\'de bir; aynı yorumu 60 sn içinde tekrar yazarsa okunmaz', () => {
  const o = new YorumOkuyucu();
  assert.equal(o.ekle(yorum('can', 'selam'), 0), true);
  assert.equal(o.ekle(yorum('can', 'nasılsınız'), 5000), false, '20 sn dolmadı');
  assert.equal(o.ekle(yorum('can', 'nasılsınız'), 21_000), true);
  assert.equal(o.ekle(yorum('can', 'selam'), 45_000), false, 'aynı yorum 60 sn içinde');
  assert.equal(o.ekle(yorum('can', 'selam'), 70_000), true);
});

test('kalabalıkta sırada en fazla 3 yorum bekler, eskisi atılır; 20 sn\'den eski yorum okunmaz', () => {
  const o = new YorumOkuyucu();
  for (const [i, id] of ['a', 'b', 'c', 'd', 'e'].entries()) o.ekle(yorum(id, `yorum ${id}`), i * 100);
  assert.equal(o.siradaki(1000), 'c: yorum c', 'en eski ikisi atıldı');
  o.sesGitti('', 1000); // hemen sıradakine geçebilsin
  const p = new YorumOkuyucu();
  p.ekle(yorum('x', 'eski yorum'), 0);
  assert.equal(p.siradaki(25_000), null, 'bayatladı');
});

test('bir ses bitmeden yorum okunmaz (~13 harf/sn + 0,8 sn); başka sesler de beklenir', () => {
  const o = new YorumOkuyucu();
  o.sesGitti('Efe balina oldu! Akvaryumun en büyüğü artık o.', 0); // 46 harf ≈ 3,5 sn + 0,8
  o.ekle(yorum('ece', 'tebrikler'), 100);
  assert.equal(o.siradaki(2000), null, 'Ahmet hâlâ konuşuyor');
  assert.equal(o.siradaki(4500), 'ece: tebrikler');
  o.ekle(yorum('can', 'süper'), 4600);
  assert.equal(o.siradaki(4700), null, 'Emel ece\'nin yorumunu okuyor');
  assert.ok(o.siradaki(7000));
});

test('yayıncı adı panelden değişirse yeni adın yorumu da okunmaz', () => {
  const o = new YorumOkuyucu({ yayinci: 'eski_hesap' });
  o.yayinciAyarla('@Yeni_Hesap');
  assert.equal(o.ekle(yorum('yeni_hesap', 'selam'), 0), false);
  assert.equal(o.ekle(yorum('eski_hesap', 'selam'), 0), true);
});

test('temizle: mod kapanınca bekleyenler silinir', () => {
  const o = new YorumOkuyucu();
  o.ekle(yorum('a', 'merhaba'), 0);
  o.temizle();
  assert.equal(o.siradaki(1000), null);
});
