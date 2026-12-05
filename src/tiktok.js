'use strict';

/**
 * TikTok LIVE bağlantısı.
 *
 * İki yol var:
 *  1) Euler Stream bulut WebSocket'i (wss://ws.eulerstream.com) — ÜCRETSİZ API anahtarıyla çalışır
 *     (ücretsiz planda 25 eşzamanlı bağlantı). TikTok imzalamasını onlar yapar. Anahtar varsa bu kullanılır.
 *  2) `tiktok-live-connector` kütüphanesi — kendi bağlanır ama imza servisi artık ücretli plan isteyebiliyor.
 *     Anahtar yoksa denenir; olmazsa panelde ne yapılacağı yazılır.
 *
 * TikTok'tan gelen ham veri oyunun anladığı sade biçime çevrilir:
 *   { type: 'gift' | 'like' | 'chat' | 'follow' | 'share' | 'join', user: { id, name, avatar }, ... }
 * Sürümler arasında alan adları değişebildiği için her alan birkaç yoldan okunur.
 */

const EventEmitter = require('node:events');
const fs = require('node:fs');
const WebSocket = require('ws');

const EULER_WS_URL = process.env.EULER_WS_URL || 'wss://ws.eulerstream.com';
const NEED_KEY_MESSAGE = 'TikTok\'a bağlanmak için ücretsiz bir Euler Stream API anahtarı gerekiyor: '
  + 'eulerstream.com → ücretsiz kayıt → Dashboard → API Keys → Create. Anahtarı paneldeki kutuya yapıştırıp "Bağlan"a bas.';

let lib = null;
const loadLib = () => (lib ||= require('tiktok-live-connector'));

// ------------------------------------------------------------------ çeviriciler

function pickImage(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  const list = img.urlList || img.url_list || img.url || [];
  if (!Array.isArray(list) || !list.length) return '';
  return list.find((u) => /\.(jpe?g|png)(\?|$)/i.test(u)) || list[0];
}

function normUser(u) {
  if (!u) return null;
  const id = String(u.uniqueId || u.displayId || u.username || u.idStr || u.userId || u.id || '').trim();
  if (!id) return null;
  const name = String(u.nickname || u.nickName || '').trim() || id;
  const avatar = u.profilePictureUrl
    || pickImage(u.profilePicture) || pickImage(u.avatarThumb) || pickImage(u.avatarMedium) || pickImage(u.avatarLarge)
    || '';
  return { id, name, avatar };
}

function normGift(d, available) {
  const g = d.gift || d.giftDetails || {};
  const ext = d.extendedGiftInfo
    || (Array.isArray(available) ? available.find((x) => String(x.id) === String(d.giftId)) : null)
    || {};
  const coins = Number(g.diamondCount ?? g.diamond_count ?? d.diamondCount ?? ext.coins ?? ext.diamond_count ?? ext.diamondCount ?? 1);
  const type = Number(g.type ?? g.giftType ?? d.giftType ?? ext.type ?? 0);
  return {
    id: String(d.giftId ?? g.id ?? ext.id ?? ''),
    name: String(g.name || g.giftName || d.giftName || ext.name || `Hediye ${d.giftId ?? ''}`).trim(),
    coins: Number.isFinite(coins) && coins > 0 ? coins : 1,
    streakable: type === 1,
    image: pickImage(g.image) || pickImage(g.giftImage) || pickImage(g.icon) || d.giftPictureUrl || ext.image || '',
  };
}

function normalizeGiftList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((x) => ({
    id: String(x.id ?? ''),
    name: String(x.name || ''),
    coins: Number(x.diamond_count ?? x.diamondCount ?? 0),
    type: Number(x.type ?? 0),
    image: pickImage(x.image) || pickImage(x.icon),
  })).filter((x) => x.name);
}

/** Takip mi paylaşım mı? (TikTok ikisini de "social" mesajı olarak yollar) */
function socialKind(d) {
  const dt = String(d?.common?.displayText?.displayType || d?.common?.displayText?.key || d?.displayType || '').toLowerCase();
  if (dt.includes('follow')) return 'follow';
  if (dt.includes('share')) return 'share';
  const a = String(d?.action ?? '');
  if (a === '1') return 'follow';
  if (a === '3') return 'share';
  return null;
}

function describeError(err, username) {
  const name = String(err?.constructor?.name || err?.name || '');
  const msg = String(err?.message || err || '');
  const all = `${name} ${msg}`;
  if (/Business plan|requires a .*plan|Purchase one/i.test(all)) {
    return { state: 'error', message: NEED_KEY_MESSAGE, fatal: true };
  }
  if (/UserOffline/i.test(name) || /offline|not live|isn'?t live|not currently live|LIVE has ended/i.test(msg)) {
    return { state: 'offline', message: `@${username} şu an canlı yayında değil. Yayın açılınca kendiliğinden bağlanacağım.` };
  }
  if (/RateLimit|429|rate.?limit/i.test(all)) {
    return { state: 'error', message: 'İmza servisi (Euler Stream) sınırına takıldı. Biraz bekle; sık oluyorsa ücretsiz API anahtarı ekle.' };
  }
  if (/InvalidUniqueId|user.?not.?found|does not exist/i.test(all)) {
    return { state: 'error', message: `@${username} bulunamadı. Kullanıcı adını kontrol et.`, fatal: true };
  }
  return { state: 'error', message: msg || 'Bilinmeyen hata' };
}

// Euler bulut WebSocket kapanış kodları → [durum, mesaj, ne yapılacak]
function describeCloudClose(code, reason, username) {
  switch (code) {
    case 4404: return ['offline', `@${username} şu an canlı yayında değil. Yayın açılınca kendiliğinden bağlanacağım.`, 'offline'];
    case 4005: return ['ended', 'Yayın bitti. Tekrar açılırsa kendiliğinden bağlanacağım.', 'offline'];
    case 4401: return ['error', 'Euler API anahtarı geçersiz. Panelden doğru anahtarı yapıştırıp tekrar bağlan.', 'stop'];
    case 4403: return ['error', 'Bu Euler anahtarının bu hesaba bağlanma izni yok.', 'stop'];
    case 4400: return /apiKey|jwtKey/i.test(reason)
      ? ['error', NEED_KEY_MESSAGE, 'stop']
      : ['error', `Bağlantı reddedildi${reason ? ` (${reason})` : ''}. @${username} kullanıcı adını kontrol edip tekrar bağlan.`, 'stop'];
    case 4429: return ['error', 'Euler: aynı anda çok fazla bağlantı ya da çok hızlı deneme. 1 dakika sonra tekrar denenecek.', 'slow'];
    case 4555: return ['disconnected', '8 saatlik bağlantı süresi doldu, yeniden bağlanılıyor.', 'now'];
    default: return ['disconnected', `Bağlantı koptu (${code}${reason ? `: ${reason}` : ''}). Tekrar deneniyor.`, 'retry'];
  }
}

// Örnek ham olayları dosyaya yazarken döngüleri ve devasa alanları kes
function safeSample(value, depth = 0) {
  if (depth > 5) return '…';
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return `<${value.length} bayt>`;
  if (Array.isArray(value)) return value.slice(0, 5).map((v) => safeSample(v, depth + 1));
  if (value && typeof value === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(value).slice(0, 60)) o[k] = safeSample(v, depth + 1);
    return o;
  }
  if (typeof value === 'string' && value.length > 300) return value.slice(0, 300) + '…';
  return value;
}

// ------------------------------------------------------------------ bağlantı

class TikTokSource extends EventEmitter {
  constructor({ sampleFile = null } = {}) {
    super();
    this.conn = null;      // kütüphane bağlantısı
    this.cloud = null;     // Euler bulut WebSocket'i
    this.username = '';
    this.apiKey = '';
    this.wanted = false;
    this.retryTimer = null;
    this.retryDelay = 10_000;
    this.offlineSince = 0;
    this.roomId = '';
    this.availableGifts = [];
    this.sampleFile = sampleFile;
    this.samples = {};
    this.keyUsed = null;
  }

  static cleanUsername(raw) {
    return String(raw || '').trim()
      .replace(/^https?:\/\/(www\.|m\.)?tiktok\.com\//i, '')
      .replace(/^@+/, '')
      .split(/[/?#\s]/)[0];
  }

  setStatus(state, extra = {}) {
    this.emit('status', { state, username: this.username, ...extra });
  }

  async start(username, apiKey = '') {
    const clean = TikTokSource.cleanUsername(username);
    await this.stop(true);
    if (!clean) {
      this.setStatus('error', { message: 'Önce TikTok kullanıcı adını yaz.' });
      return;
    }
    this.username = clean;
    this.apiKey = String(apiKey || '').trim();
    this.wanted = true;
    this.retryDelay = 10_000;
    this.offlineSince = 0;
    this.connect();
  }

  async stop(silent = false) {
    this.wanted = false;
    clearTimeout(this.retryTimer);
    const c = this.conn;
    const w = this.cloud;
    this.conn = null;
    this.cloud = null;
    if (w) { try { w.close(1000); } catch { /* zaten kapalı */ } }
    if (c) { try { c.removeAllListeners(); await c.disconnect(); } catch { /* zaten kapalı */ } }
    if (!silent) this.setStatus('idle');
  }

  connect() {
    clearTimeout(this.retryTimer);
    if (!this.wanted) return;
    if (this.apiKey) this.connectCloud();
    else this.connectLibrary();
  }

  scheduleRetry(fixedMs) {
    if (!this.wanted) return;
    const ms = fixedMs || this.retryDelay;
    if (!fixedMs) this.retryDelay = Math.min(this.retryDelay * 2, 120_000);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), ms);
    this.emit('retry', ms);
  }

  retryOffline() {
    this.offlineSince ||= Date.now();
    // Yayın kapalıyken ilk 5 dakika 30 sn'de bir, sonra dakikada bir bak
    this.scheduleRetry(Date.now() - this.offlineSince < 5 * 60_000 ? 30_000 : 60_000);
  }

  // ---------------------------------------------------- ortak: ham veriyi oyun olayına çevir

  emitUser(type, d, extra = {}) {
    const user = normUser(d.user);
    if (user) this.emit('event', { type, user, ...extra });
  }

  emitGift(d) {
    this.emitUser('gift', d, {
      gift: normGift(d, this.availableGifts),
      repeatCount: Number(d.repeatCount) || 1,
      repeatEnd: !!d.repeatEnd,
      groupId: String(d.groupId || ''),
    });
  }

  emitLike(d) {
    this.emitUser('like', d, {
      count: Number(d.likeCount ?? d.count) || 1,
      total: Number(d.totalLikeCount ?? d.total) || 0,
    });
  }

  emitChat(d) {
    this.emitUser('chat', d, { text: String(d.comment ?? d.content ?? '') });
  }

  emitViewers(d) {
    const n = Number(d.viewerCount ?? d.total ?? d.totalUser ?? 0);
    if (n > 0) this.emit('viewers', n);
  }

  // ---------------------------------------------------- 1) Euler bulut WebSocket'i

  connectCloud() {
    const params = new URLSearchParams({
      uniqueId: this.username,
      apiKey: this.apiKey,
      'features.bundleEvents': 'true',
      'features.schemaVersion': 'v2',
    });
    const ws = new WebSocket(`${EULER_WS_URL}?${params}`, { handshakeTimeout: 20_000 });
    this.cloud = ws;
    this.cloudLive = false;
    this.cloudFailed = false;
    this.setStatus('connecting');

    ws.on('message', (buf) => {
      if (this.cloud !== ws) return;
      let m;
      try { m = JSON.parse(buf.toString()); } catch { return; }
      const list = Array.isArray(m?.messages) ? m.messages : m?.type ? [m] : [];
      for (const msg of list) {
        try { this.onCloudMessage(msg); } catch (e) { this.emit('warn', `TikTok olayı işlenemedi (${msg?.type}): ${e.message}`); }
      }
    });
    ws.on('error', (err) => {
      if (this.cloud !== ws) return;
      const http = /Unexpected server response: (\d+)/.exec(err.message || '');
      if (http) {
        this.cloudFailed = true;
        const code = Number(http[1]);
        if (code === 401 || code === 403) {
          this.wanted = false;
          this.setStatus('error', { message: 'Euler API anahtarı geçersiz ya da yetkisiz. Panelden doğru anahtarı yapıştırıp tekrar bağlan.' });
        } else {
          this.setStatus('error', { message: `Euler sunucusu hata verdi (HTTP ${code}). Tekrar denenecek.` });
          this.scheduleRetry();
        }
      } else {
        this.emit('warn', `Euler bağlantı hatası: ${err.message}`);
      }
    });
    ws.on('close', (code, reasonBuf) => {
      if (this.cloud !== ws) return; // biz kapattık
      this.cloud = null;
      if (this.cloudFailed) return;   // hata zaten bildirildi
      const [state, message, plan] = describeCloudClose(code, String(reasonBuf || ''), this.username);
      this.setStatus(state, { message });
      if (plan === 'offline') this.retryOffline();
      else if (plan === 'stop') this.wanted = false;
      else if (plan === 'slow') this.scheduleRetry(60_000);
      else if (plan === 'now') this.scheduleRetry(2_000);
      else this.scheduleRetry();
    });
  }

  onCloudMessage(msg) {
    const type = msg?.type;
    const d = msg?.data || {};
    if (!type) return;
    this.sample(type, d);

    if (!this.cloudLive && type !== 'workerInfo') {
      this.cloudLive = true;
      this.retryDelay = 10_000;
      this.offlineSince = 0;
      this.setStatus('connected', { roomId: this.roomId });
    }

    switch (type) {
      case 'roomInfo': {
        const id = String(d.id || d.roomId || d.id_str || d?.data?.id || '');
        if (id && id !== this.roomId) { this.roomId = id; this.setStatus('connected', { roomId: id }); }
        break;
      }
      case 'WebcastGiftMessage': this.emitGift(d); break;
      case 'WebcastLikeMessage': this.emitLike(d); break;
      case 'WebcastChatMessage': this.emitChat(d); break;
      case 'WebcastMemberMessage': this.emitUser('join', d); break;
      case 'WebcastSocialMessage': {
        const kind = socialKind(d);
        if (kind) this.emitUser(kind, d);
        break;
      }
      case 'WebcastRoomUserSeqMessage': this.emitViewers(d); break;
      default: break;
    }
  }

  // ---------------------------------------------------- 2) tiktok-live-connector kütüphanesi

  async connectLibrary() {
    const { TikTokLiveConnection, WebcastEvent, ControlEvent, SignConfig } = loadLib();

    // Euler istemcisi anahtarı yalnızca ilk bağlantıda okur.
    if (this.keyUsed === null) {
      this.keyUsed = this.apiKey;
      if (this.apiKey) SignConfig.apiKey = this.apiKey;
    }

    const conn = new TikTokLiveConnection(this.username, {
      signApiKey: this.apiKey || undefined,
      enableExtendedGiftInfo: true,
      processInitialData: false,
    });
    this.conn = conn;
    this.bindLibrary(conn, WebcastEvent, ControlEvent);
    this.setStatus('connecting');

    try {
      const state = await conn.connect();
      if (this.conn !== conn) return;
      this.retryDelay = 10_000;
      this.offlineSince = 0;
      this.availableGifts = normalizeGiftList(conn.availableGifts);
      this.roomId = String(state?.roomId || conn.roomId || '');
      this.setStatus('connected', { roomId: this.roomId });
      if (this.availableGifts.length) this.emit('gifts', this.availableGifts);
    } catch (err) {
      if (this.conn !== conn) return;
      const info = describeError(err, this.username);
      this.setStatus(info.state, { message: info.message });
      if (info.fatal) this.wanted = false; // anahtar / kullanıcı adı düzelmeden tekrar denemenin anlamı yok
      else if (info.state === 'offline') this.retryOffline();
      else this.scheduleRetry();
    }
  }

  bindLibrary(conn, WebcastEvent, ControlEvent) {
    const on = (name, fn) => conn.on(name, (data) => {
      if (this.conn !== conn) return;
      try {
        this.sample(name, data);
        fn(data || {});
      } catch (e) {
        this.emit('warn', `TikTok olayı işlenemedi (${name}): ${e.message}`);
      }
    });

    on(WebcastEvent.GIFT, (d) => this.emitGift(d));
    on(WebcastEvent.LIKE, (d) => this.emitLike(d));
    on(WebcastEvent.CHAT, (d) => this.emitChat(d));
    on(WebcastEvent.FOLLOW, (d) => this.emitUser('follow', d));
    on(WebcastEvent.SHARE, (d) => this.emitUser('share', d));
    on(WebcastEvent.MEMBER, (d) => this.emitUser('join', d));
    on(WebcastEvent.ROOM_USER, (d) => this.emitViewers(d));
    on(WebcastEvent.STREAM_END, () => {
      this.setStatus('ended', { message: 'Yayın bitti. Tekrar açılırsa kendiliğinden bağlanacağım.' });
      this.retryOffline();
    });

    conn.on(ControlEvent.DISCONNECTED, (info) => {
      if (this.conn !== conn) return;
      this.setStatus('disconnected', { message: info?.reason ? `Bağlantı koptu (${info.reason})` : 'Bağlantı koptu' });
      this.scheduleRetry();
    });
    conn.on(ControlEvent.ERROR, (e) => {
      if (this.conn !== conn) return;
      const text = [e?.info, e?.exception?.message].filter(Boolean).join(' — ');
      if (text && !/Business plan/i.test(text)) this.emit('warn', `TikTok uyarısı: ${text}`);
    });
  }

  // İlk birkaç ham olayı data/ornek-olaylar.json dosyasına yazar (sorun çıkarsa alan adlarını görmek için)
  sample(name, data) {
    if (!this.sampleFile) return;
    const list = (this.samples[name] ||= []);
    if (list.length >= 3) return;
    list.push(safeSample(data));
    fs.writeFile(this.sampleFile, JSON.stringify(this.samples, null, 2), () => {});
  }
}

module.exports = { TikTokSource, normUser, normGift, normalizeGiftList, socialKind, describeError, describeCloudClose, NEED_KEY_MESSAGE };
