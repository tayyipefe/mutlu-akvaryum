'use strict';

// Sesli karşılama hataları: ElevenLabs'in cevabı anlaşılır Türkçeye çevrilir, yanlış anahtarla boşuna istek atılmaz,
// anahtar kaydedilince kredi harcamadan denenir.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

// Sahte ElevenLabs: her yol için sırayla verilecek cevap ayarlanır
const calls = [];
let tts = { status: 200, body: null };
let sub = { status: 200, body: { tier: 'free', character_count: 2460, character_limit: 10000 } };
const fake = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    calls.push(req.url.split('?')[0]);
    const r = req.url.startsWith('/v1/user/subscription') ? sub : tts;
    if (r.status === 200 && !req.url.startsWith('/v1/user/')) { res.writeHead(200, { 'content-type': 'audio/mpeg' }); return void res.end(Buffer.alloc(2000, 7)); }
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.body));
  });
});

const KEY_ID_ERR = { detail: { type: 'authentication_error', code: 'invalid_api_key', status: 'api_key_id_used_as_api_key', message: "API key ID used as API key - only valid API keys can be used. API keys start with 'sk_'." } };
const QUOTA_ERR = { detail: { status: 'quota_exceeded', message: 'This request exceeds your quota of 10000. You have 3 credits remaining, while 16 credits are required for this request.' } };

let Voice;
let sebep;
let dir;
test.before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.ELEVENLABS_API = `http://127.0.0.1:${fake.address().port}/v1/text-to-speech`;
  ({ Voice, sebep } = require('../src/voice'));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akvaryum-ses-hata-'));
});
test.after(() => { fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Hata cevapları anlaşılır Türkçe olur; kota bitince "anahtar geçersiz" denmez', () => {
  assert.match(sebep(400, KEY_ID_ERR).text, /Key ID.*sk_/);
  assert.equal(sebep(400, KEY_ID_ERR).kalici, true);
  const q = sebep(401, QUOTA_ERR); // ElevenLabs kota bitince 401 döndürüyor
  assert.match(q.text, /kredi bitti/);
  assert.equal(q.kota, true);
  assert.doesNotMatch(q.text, /geçersiz/);
  assert.match(sebep(401, { detail: { status: 'detected_unusual_activity', message: 'Unusual activity detected. Free Tier usage disabled.' } }).text, /ücretsiz kullanımı engelledi/);
  assert.match(sebep(400, { detail: { status: 'voice_not_found', message: 'A voice with the voice_id x was not found.' } }).text, /başka bir ses seç/);
  assert.match(sebep(401, { detail: { status: 'invalid_api_key', message: 'Invalid API key' } }).text, /anahtar geçersiz/);
  assert.match(sebep(429, {}).text, /çok sık/);
  assert.match(sebep(500, { detail: { message: 'Internal' } }).text, /HTTP 500: Internal/);
});

test('Yanlış anahtarla ilk hatadan sonra her yeni gelende boşuna istek atılmaz; anahtar değişince yine dener', async () => {
  const conf = { anahtar: '684d1f00anahtarId', ses: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_flash_v2_5' };
  const v = new Voice(dir, () => conf);
  const durumlar = [];
  v.onDurum = (d) => durumlar.push(d);
  tts = { status: 400, body: KEY_ID_ERR };
  calls.length = 0;
  await assert.rejects(v.synth('Hoş geldin Ali!'), /Key ID/);
  await assert.rejects(v.synth('Hoş geldin Veli!'), /Key ID/);
  await assert.rejects(v.synth('Hoş geldin Can!'), /Key ID/);
  assert.equal(calls.length, 1, 'sadece ilk gelen için istek atıldı');
  assert.equal(durumlar.length, 1);
  assert.equal(durumlar[0].ok, false);

  await assert.rejects(v.synth('Hoş geldin Ayşe!', { force: true }), /Key ID/);
  assert.equal(calls.length, 2, '▶️ Dene engeli aşar');

  conf.anahtar = 'sk_dogruAnahtar';
  tts = { status: 200 };
  assert.match(await v.synth('Hoş geldin Veli!'), /^\/ses\/[0-9a-f]{16}\.mp3$/);
  assert.equal(calls.length, 3);
  assert.equal(v.durum.ok, true);
});

test('Kredi bitince 10 dakika bekler, sonra yine dener', async () => {
  const conf = { anahtar: 'sk_kotasiBiten', ses: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_flash_v2_5' };
  const v = new Voice(dir, () => conf);
  let now = 1_000_000;
  v.clock = () => now;
  tts = { status: 401, body: QUOTA_ERR };
  calls.length = 0;
  await assert.rejects(v.synth('Hoş geldin Ece!'), /kredi bitti/);
  now += 9 * 60_000;
  await assert.rejects(v.synth('Hoş geldin Efe!'), /kredi bitti/);
  assert.equal(calls.length, 1);
  now += 2 * 60_000;
  tts = { status: 200 };
  assert.ok(await v.synth('Hoş geldin Efe!'));
  assert.equal(calls.length, 2);
});

test('Ses kaynağı: ücretsizde ElevenLabs hiç çağrılmaz; ElevenLabs çalışmazsa karşılama ücretsiz Edge sesine geçer', async () => {
  const { VOICE_DEFAULTS } = require('../src/voice');
  assert.equal(VOICE_DEFAULTS.kaynak, 'tarayici', 'varsayılan ücretsiz');
  const emel = 'Microsoft Emel Online (Natural) - Turkish (Türkiye)';
  const conf = { kaynak: 'tarayici', tarayiciSesi: emel, anahtar: 'sk_var', ses: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_flash_v2_5' };
  const v = new Voice(dir, () => conf);
  const hatalar = [];
  v.onHata = (e) => hatalar.push(e.message);
  calls.length = 0;
  let m = await v.mesaj('Hoş geldin Ali!');
  assert.deepEqual(m, { t: 'voice', text: 'Hoş geldin Ali!', music: true, tts: true, ses: emel });
  assert.equal(calls.length, 0, 'ücretsiz: ElevenLabs çağrılmaz, kredi harcanmaz');

  conf.kaynak = 'eleven';
  tts = { status: 200 };
  m = await v.mesaj('Hoş geldin Zeynep!');
  assert.match(m.url, /^\/ses\/[0-9a-f]{16}\.mp3$/);
  assert.equal(m.tts, undefined);

  tts = { status: 401, body: QUOTA_ERR };
  m = await v.mesaj('Hoş geldin Mert!');
  assert.equal(m.tts, true, 'kredi bitti: susmaz, ücretsiz sesle okunur');
  assert.equal(m.text, 'Hoş geldin Mert!');
  assert.match(hatalar[0], /kredi bitti/);

  conf.anahtar = '';
  m = await v.mesaj('Hoş geldin Can!');
  assert.equal(m.tts, true, 'ElevenLabs seçili ama anahtar yok: ücretsiz');
});

test('Anahtar kaydedilince kredi harcamadan denenir: kalan kredi ya da sebep', async () => {
  const conf = { anahtar: 'sk_yeni', ses: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_flash_v2_5' };
  const v = new Voice(dir, () => conf);
  calls.length = 0;
  sub = { status: 200, body: { tier: 'free', character_count: 2460, character_limit: 10000 } };
  let r = await v.kontrol();
  assert.deepEqual(calls, ['/v1/user/subscription'], 'ses üretilmez, sadece hesap sorulur');
  assert.equal(r.ok, true);
  assert.equal(r.kalan, 7540);
  assert.equal(v.durum.text, 'çalışıyor: 7.540 / 10.000 kredi kaldı (free)');

  sub = { status: 200, body: { tier: 'free', character_count: 10000, character_limit: 10000 } };
  r = await v.kontrol();
  assert.equal(r.ok, false);
  assert.match(r.text, /kredi bitti/);

  sub = { status: 400, body: KEY_ID_ERR };
  r = await v.kontrol();
  assert.equal(r.ok, false);
  assert.match(r.text, /Key ID/);
  assert.equal(v.durum.ok, false);

  sub = { status: 401, body: { detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission user_read.' } } };
  r = await v.kontrol();
  assert.equal(r.ok, true, 'sadece hesap okuma izni kapalı: ses yine de çalışabilir');
  assert.equal(r.kalan, null);
});
