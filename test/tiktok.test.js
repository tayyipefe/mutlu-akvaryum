'use strict';

// Euler bulut WebSocket'ini taklit eden yerel bir sunucuyla TikTok köprüsünü uçtan uca dener.
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocketServer } = require('ws');

const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
let behave = 'live';
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  ws.send(JSON.stringify({ timestamp: Date.now(), messages: [{ type: 'workerInfo', data: { webSocketId: 'w1' } }] }));
  if (behave === 'offline') return void ws.close(4404, 'not live');
  if (behave === 'badkey') return void ws.close(4401, 'invalid auth');
  if (q.get('apiKey') !== 'test-key' || q.get('uniqueId') !== 'yayinci') return void ws.close(4400, 'bad options');
  const user = (id, name) => ({ uniqueId: id, nickname: name, profilePicture: { url: [`https://p16-sign.tiktokcdn.com/${id}.webp`, `https://p16-sign.tiktokcdn.com/${id}.jpeg`] } });
  ws.send(JSON.stringify({
    timestamp: Date.now(),
    messages: [
      { type: 'roomInfo', data: { id: '7400000000000000001' } },
      { type: 'WebcastGiftMessage', data: { giftId: 5655, repeatCount: 3, repeatEnd: 0, groupId: '99', user: user('ayse', 'Ayşe 🌸'), giftDetails: { giftName: 'Rose', diamondCount: 1, giftType: 1, giftImage: { url: ['https://p16-webcast.tiktokcdn.com/rose.png'] } } } },
      { type: 'WebcastLikeMessage', data: { likeCount: 15, totalLikeCount: 300, user: user('mehmet', 'Mehmet') } },
      { type: 'WebcastChatMessage', data: { comment: '!ye @ayse', user: user('mehmet', 'Mehmet') } },
      { type: 'WebcastSocialMessage', data: { common: { displayText: { displayType: 'pm_main_follow_message_viewer_2' } }, user: user('zeynep', 'Zeynep') } },
      { type: 'WebcastSocialMessage', data: { common: { displayText: { displayType: 'pm_mt_guidance_share' } }, user: user('can', 'Can') } },
      { type: 'WebcastMemberMessage', data: { user: user('elif', 'Elif') } },
      { type: 'WebcastRoomUserSeqMessage', data: { viewerCount: 42 } },
    ],
  }));
});

let TikTokSource;
test.before(async () => {
  await once(wss, 'listening');
  process.env.EULER_WS_URL = `ws://127.0.0.1:${wss.address().port}`;
  ({ TikTokSource } = require('../src/tiktok'));
});
test.after(() => wss.close());

function collect(src, untilState) {
  const events = [];
  const statuses = [];
  let viewers = 0;
  src.on('event', (e) => events.push(e));
  src.on('viewers', (n) => { viewers = n; });
  return new Promise((resolve) => {
    src.on('status', (s) => {
      statuses.push(s);
      if (s.state === untilState) setTimeout(() => resolve({ events, statuses, viewers }), 150);
    });
  });
}

test('Euler bulut: bağlanır, oda numarasını alır, olayları doğru çevirir', async () => {
  behave = 'live';
  const src = new TikTokSource();
  const done = collect(src, 'connected');
  await src.start('@yayinci', 'test-key');
  const { events, statuses, viewers } = await done;
  await new Promise((r) => setTimeout(r, 200));
  await src.stop(true);

  assert.ok(statuses.some((s) => s.state === 'connected' && s.roomId === '7400000000000000001'), 'oda numarası');
  const byType = (t) => events.filter((e) => e.type === t);

  const gift = byType('gift')[0];
  assert.deepEqual(gift.user, { id: 'ayse', name: 'Ayşe 🌸', avatar: 'https://p16-sign.tiktokcdn.com/ayse.jpeg' });
  assert.equal(gift.gift.name, 'Rose');
  assert.equal(gift.gift.coins, 1);
  assert.equal(gift.gift.streakable, true);
  assert.equal(gift.gift.image, 'https://p16-webcast.tiktokcdn.com/rose.png');
  assert.equal(gift.repeatCount, 3);
  assert.equal(gift.repeatEnd, false);
  assert.equal(gift.groupId, '99');

  assert.equal(byType('like')[0].count, 15);
  assert.equal(byType('chat')[0].text, '!ye @ayse');
  assert.equal(byType('follow')[0].user.id, 'zeynep');
  assert.equal(byType('share')[0].user.id, 'can');
  assert.equal(byType('join')[0].user.id, 'elif');
  assert.equal(viewers, 42);
});

test('Euler bulut: yayın kapalıysa "offline" der ve tekrar denemeyi planlar', async () => {
  behave = 'offline';
  const src = new TikTokSource();
  let retried = 0;
  src.on('retry', () => { retried += 1; });
  const done = collect(src, 'offline');
  await src.start('yayinci', 'test-key');
  const { statuses } = await done;
  await src.stop(true);
  assert.match(statuses.at(-1).message, /canlı yayında değil/);
  assert.equal(retried, 1);
});

test('Euler bulut: geçersiz anahtarda durur ve sebebini söyler', async () => {
  behave = 'badkey';
  const src = new TikTokSource();
  const done = collect(src, 'error');
  await src.start('yayinci', 'yanlis');
  const { statuses } = await done;
  assert.match(statuses.at(-1).message, /anahtarı geçersiz/);
  assert.equal(src.wanted, false, 'geçersiz anahtarla tekrar denememeli');
  await src.stop(true);
});

test('Kütüphane (v3) biçimindeki kullanıcı ve hediye de okunur', () => {
  const { normUser, normGift, socialKind, describeError } = require('../src/tiktok');
  assert.deepEqual(normUser({ displayId: 'ali', nickname: 'Ali', avatarThumb: { urlList: ['https://p16.tiktokcdn.com/ali.webp'] } }),
    { id: 'ali', name: 'Ali', avatar: 'https://p16.tiktokcdn.com/ali.webp' });
  const g = normGift({ giftId: '5655', gift: { name: 'Rose', diamondCount: 1, type: 1, image: { urlList: ['https://x.tiktokcdn.com/r.png'] } } });
  assert.deepEqual(g, { id: '5655', name: 'Rose', coins: 1, streakable: true, image: 'https://x.tiktokcdn.com/r.png' });
  assert.equal(socialKind({ action: '3' }), 'share');
  assert.equal(describeError(new Error('Failed to sign a request: This endpoint requires a Business plan.'), 'x').fatal, true);
});
