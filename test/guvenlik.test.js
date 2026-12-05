'use strict';

// Sahte (deneme) olaylar sadece yayın yokken işlenir: gerçek izleyicilere sahte isim / hediye gösterilmez
const test = require('node:test');
const assert = require('node:assert/strict');
const { denemeSerbest, YAYINSIZ_DURUMLAR } = require('../src/guvenlik');

test('Yayın yokken (bağlanmamış, yayın kapalı, yayın bitti) deneme serbest', () => {
  assert.deepEqual(YAYINSIZ_DURUMLAR, ['idle', 'offline', 'ended']);
  for (const s of ['idle', 'offline', 'ended']) assert.equal(denemeSerbest(s), true, s);
});

test('Yayına bağlıyken, bağlanırken, bağlantı koptuğunda ya da hata varken deneme olayı reddedilir', () => {
  for (const s of ['connected', 'connecting', 'disconnected', 'error', undefined, '']) assert.equal(denemeSerbest(s), false, String(s));
});
