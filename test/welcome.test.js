'use strict';

// Yayına girenleri karşılama: ekranda hoş geldin kartı (yayında herkese bir kez, kalabalıkta toplu)
// ve ElevenLabs sesli karşılama (isim temizleme, cümle, önbellek).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

// Sahte ElevenLabs sunucusu: gerçek kota harcanmaz
let apiCalls = 0;
let apiStatus = 200;
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    apiCalls += 1;
    fake.last = { url: req.url, key: req.headers['xi-api-key'], body: JSON.parse(body || '{}') };
    if (apiStatus !== 200) { res.writeHead(apiStatus, { 'content-type': 'application/json' }); return void res.end('{"detail":"x"}'); }
    res.writeHead(200, { 'content-type': 'audio/mpeg' });
    res.end(Buffer.alloc(2000, 7));
  });
});

const { GameLogic } = require('../src/game-logic');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
const cfg = () => {
  const c = structuredClone(baseConfig);
  c.tiktokKullaniciAdi = '';
  c.eulerApiAnahtari = '';
  delete c.botlar;
  return c;
};
const join = (id, name = id) => ({ type: 'join', user: { id, name, avatar: '' } });
const T0 = 9_000_000;
const welcomes = (out) => out.filter((o) => o.t === 'welcome');

test('Yayına giren adıyla karşılanır; herkes bir kez; balığı olan "tekrar" diye', () => {
  const g = new GameLogic(cfg());
  g.handle({ type: 'like', user: { id: 'eski', name: 'Eski', avatar: '' }, count: 30 }, T0 - 5000); // balığı var
  g.handle({ type: 'like', user: { id: 'eski', name: 'Eski', avatar: '' }, count: 1 }, T0 - 4000);
  g.players.get('eski').onScreen = false;

  assert.deepEqual(welcomes(g.handle(join('ayse', 'Ayşe'), T0)), [], 'kart hemen değil, tick ile gelir');
  let out = g.tick(T0 + 10);
  let w = welcomes(out)[0];
  assert.deepEqual(w.people.map((p) => [p.name, p.back]), [['Ayşe', false]]);
  assert.equal(w.more, 0);
  assert.equal(w.need, g.R.baliginGelmesiIcinBegeni);

  g.handle(join('ayse', 'Ayşe'), T0 + 100); // çıkıp girdi
  g.handle(join('eski', 'Eski'), T0 + 200);
  out = g.tick(T0 + 8000);
  w = welcomes(out)[0];
  assert.deepEqual(w.people.map((p) => [p.id, p.back]), [['eski', true]], 'aynı kişi ikinci kez karşılanmaz; eski balık sahibi "tekrar"');
});

test('Kalabalıkta tek kartta toplanır: ilk 3 kişi + "+N"; kartlar 7 sn arayla', () => {
  const g = new GameLogic(cfg());
  for (let i = 0; i < 7; i++) g.handle(join(`k${i}`, `Kişi ${i}`), T0 + i);
  let w = welcomes(g.tick(T0 + 100))[0];
  assert.equal(w.people.length, 3);
  assert.equal(w.more, 4);
  g.handle(join('yeni', 'Yeni'), T0 + 200);
  assert.deepEqual(welcomes(g.tick(T0 + 3000)), [], '7 sn dolmadan yeni kart yok');
  w = welcomes(g.tick(T0 + 7200))[0];
  assert.deepEqual(w.people.map((p) => p.id), ['yeni']);
});

test('Hoş geldin kapatılabilir; bot karşılanmaz; eski girişler bayatlar; yeni yayında herkes yeniden karşılanır', () => {
  const c = cfg();
  c.kurallar.hosGeldin = false;
  const off = new GameLogic(c);
  off.handle(join('a'), T0);
  assert.deepEqual(welcomes(off.tick(T0 + 10)), []);

  const g = new GameLogic(cfg());
  g.setBots(true, 'yavas', T0);
  const bot = [...g.players.values()].find((p) => p.bot) || (g.tick(T0), [...g.players.values()].find((p) => p.bot));
  if (bot) g.handle(join(bot.id, bot.name), T0);
  g.handle(join('gec', 'Geç'), T0);
  assert.deepEqual(welcomes(g.tick(T0 + 61_000)), [], '1 dakikadan eski giriş karşılanmaz');

  g.handle(join('b', 'B'), T0 + 70_000);
  assert.equal(welcomes(g.tick(T0 + 70_100)).length, 1);
  g.newSession();
  g.handle(join('b', 'B'), T0 + 80_000);
  assert.equal(welcomes(g.tick(T0 + 80_100)).length, 1, 'yeni yayında yeniden');
});

test('İsim sesli okunacak hale gelir; cümleler kısa', () => {
  const { speakableName, welcomeText } = require('../src/voice');
  assert.equal(speakableName('yigit_ jetçi_44_DMR'), 'yigit jetçi DMR');
  assert.equal(speakableName('ecg🪷'), 'ecg');
  assert.equal(speakableName('Zeynep 🪭🌿✨🫒🥐'), 'Zeynep');
  assert.equal(speakableName('Mahmtt_41'), 'Mahmtt');
  assert.equal(speakableName('🔥🔥'), '');
  assert.equal(welcomeText([{ name: 'Ayşe' }]), 'Hoş geldin Ayşe!');
  assert.equal(welcomeText([{ name: 'Talha', back: true }]), 'Tekrar hoş geldin Talha!');
  assert.equal(welcomeText([{ name: '🔥🔥' }]), 'Hoş geldin!');
  assert.equal(welcomeText([{ name: 'Ayşe' }, { name: 'Can' }]), 'Hoş geldiniz Ayşe ve Can!');
  assert.equal(welcomeText([{ name: 'Ayşe' }, { name: 'Can' }, { name: 'Ece' }], 4), 'Hoş geldiniz Ayşe, Can ve 5 kişi daha!');
});

test('ElevenLabs: Türkçe ses üretilir, kaydedilir; aynı cümle ikinci kez istenmez; hatalar anlaşılır', async (t) => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  t.after(() => fake.close());
  process.env.ELEVENLABS_API = `http://127.0.0.1:${fake.address().port}/v1/text-to-speech`;
  delete require.cache[require.resolve('../src/voice')];
  const { Voice } = require('../src/voice');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akvaryum-ses-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const conf = { acik: true, anahtar: 'deneme-anahtar', ses: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_flash_v2_5' };
  const v = new Voice(dir, () => conf);

  const url = await v.synth('Hoş geldin Ayşe!');
  assert.match(url, /^\/ses\/[0-9a-f]{16}\.mp3$/);
  assert.ok(fs.existsSync(path.join(dir, url.slice(5))), 'data/ses içine kaydedildi');
  assert.equal(apiCalls, 1);
  assert.equal(fake.last.key, 'deneme-anahtar');
  assert.match(fake.last.url, /JBFqnCBsd6RMkjVDRZzb\?output_format=mp3_44100_64$/);
  assert.deepEqual(fake.last.body, { text: 'Hoş geldin Ayşe!', model_id: 'eleven_flash_v2_5', language_code: 'tr' });

  assert.equal(await v.synth('Hoş geldin Ayşe!'), url);
  assert.equal(apiCalls, 1, 'önbellekten: kota harcanmaz');

  apiStatus = 401;
  await assert.rejects(v.synth('Hoş geldin Can!'), /anahtar geçersiz/);
  apiStatus = 200;
  await assert.rejects(new Voice(dir, () => ({ ...conf, anahtar: '' })).synth('Merhaba'), /anahtarı yok/);
});
