'use strict';

/**
 * Mutlu Akvaryum CANLI — yerel sunucu
 *
 *  - http://localhost:3000/        → oyun ekranı (TikTok LIVE Studio / OBS bunu yakalar)
 *  - http://localhost:3000/panel   → yayın paneli (bağlan, test et, duyuru yap)
 *  - TikTok LIVE olaylarını dinler, oyun kurallarını uygular, sonuçları ekranlara yollar.
 *
 * Çalıştırma:  node server.js        (tarayıcıları da açmak için: node server.js --ac)
 */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { WebSocketServer } = require('ws');

const { GameLogic } = require('./src/game-logic');
const { AutoPilot, MODLAR } = require('./src/autopilot');
const MOD_YAZI = {
  kapali: 'kapalı.',
  sakin: 'yorumları sesli okur.',
  normal: 'yorumları okur, arada ipucu yazar, sessizlikte izleyicileri dürter.',
  sov: 'yorumları okur, ipucu yazar, dürter; günün yıldızını, çift teşvikini ve Admini yakala turunu kendisi başlatır.',
};
const { Duyurucu, duyuruAyari, sesliHali } = require('./src/duyuru');
const { SesliAnlar, yakalaBaslaSesi } = require('./src/sesli-anlar');
const { YorumOkuyucu } = require('./src/yorum-okuma');
const { Yakala } = require('./src/yakala');
const { denemeSerbest } = require('./src/guvenlik');
let sonDenemeUyari = 0;
const { GiftStreakTracker } = require('./src/streak');
const { TikTokSource } = require('./src/tiktok');
const { Voice, VOICES, VOICE_DEFAULTS, welcomeText } = require('./src/voice');
const { vendorYolu } = require('./src/vendor');
const { ekranKutusu } = require('./src/hud');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
// Test için başka bir kopya çalıştırılabilsin diye ortam değişkeniyle değiştirilebilir
const DATA_DIR = process.env.AKVARYUM_DATA_DIR ? path.resolve(process.env.AKVARYUM_DATA_DIR) : path.join(ROOT, 'data');
const CONFIG_PATH = process.env.AKVARYUM_CONFIG ? path.resolve(process.env.AKVARYUM_CONFIG) : path.join(ROOT, 'config.json');
const SAVE_PATH = path.join(DATA_DIR, 'kayit.json');
const SAMPLE_PATH = path.join(DATA_DIR, 'ornek-olaylar.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

// Ekran dosyalarının parmak izi: program yeni sürümle açılınca açık oyun ekranı / panel kendini yeniler
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  for (const f of ['index.html', 'game.js', 'game.css', 'fish-art.js', 'balik3d-hesap.js', 'kamera.js', 'panel.html', 'panel.js']) {
    try { h.update(fs.readFileSync(path.join(PUBLIC_DIR, f))); } catch { /* yoksa geç */ }
  }
  return h.digest('hex').slice(0, 12);
})();

// ------------------------------------------------------------------ ayarlar & kayıt

function loadConfig() {
  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^﻿/, '');
  } catch {
    console.error('❌ config.json bulunamadı. Proje klasöründe olmalı.');
    process.exit(1);
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    console.error(`❌ config.json içinde yazım hatası var: ${e.message}`);
    console.error('   (Virgül, tırnak veya parantez eksik olabilir. Düzeltip tekrar başlat.)');
    process.exit(1);
  }
}

// Listelerdeki her öğe (hediye, tür) tek satırda kalsın ki elle düzenlemek kolay olsun
function stringifyConfig(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/\n {4}\{\n((?: {6}[^\n]*\n)+?) {4}\}/g, (_, body) => `\n    { ${body.trim().split(/,\n\s*/).join(', ')} }`)
    .replace(/\[\n\s+([-\d.,\s]+?)\n\s+\]/g, (_, body) => `[${body.trim().split(/,\s*/).join(', ')}]`) + '\n';
}

function saveConfig() {
  fs.writeFileSync(CONFIG_PATH, stringifyConfig(config), 'utf8');
}

function readSave() {
  try {
    return JSON.parse(fs.readFileSync(SAVE_PATH, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`⚠️  Kayıt dosyası okunamadı (${e.message}). Yeni kayıtla başlanıyor.`);
    return null;
  }
}

const config = loadConfig();
if (config.oyunPenceresiAc === undefined) config.oyunPenceresiAc = false; // ayrı oyun penceresi (pencere yakalama için)
config.seslendirme = { ...VOICE_DEFAULTS, ...(config.seslendirme || {}) }; // ElevenLabs sesli karşılama
const logic = new GameLogic(config, readSave());
const yakala = new Yakala(logic, () => config.yakala, () => config.tiktokKullaniciAdi); // panelde "🎯 Admini yakala"
// panelde "🤖 Yetki: Yapay Zeka": Kapalı · Sakin · Normal · Şov (Şov modu Admini yakala turunu kendisi başlatabilir)
const autopilot = new AutoPilot(logic, config.otomatik, Date.now(), { yakala });
// 💬 yorum okuma (Sakin/Normal/Şov): izleyici yorumu Emel'in sesiyle okunur
const yorumOkuyucu = new YorumOkuyucu({ yayinci: config.tiktokKullaniciAdi || '' });
config.duyuru = duyuruAyari(config.duyuru); // panelde "🔁 Sürekli duyuru": ekrana kendi kendine sırayla mesaj yazar
const duyurucu = new Duyurucu(logic, () => config.duyuru);
const sureYazi = (sn) => (sn % 60 === 0 ? `${sn / 60} dk'da` : `${sn} sn'de`);
const kisaSes = (n) => String(n || '').replace(/^Microsoft\s+/i, '').replace(/\s+-\s+Turkish.*$/i, ''); // "Ahmet Online (Natural)"
const voice = new Voice(path.join(DATA_DIR, 'ses'), () => config.seslendirme); // panelde "🔊 Sesli karşılama"
voice.onDurum = () => toPanels({ t: 'settings', settings: panelSettings() }); // ✅ çalışıyor / ❌ neden çalışmıyor panelde görünsün
voice.onHata = (e) => voiceError(e);
// Açılışta ElevenLabs anahtarı kredi harcamadan denenir: yanlışsa panelde hemen görünür (ilk gelen beklenmez)
if (config.seslendirme.acik && config.seslendirme.kaynak === 'eleven' && config.seslendirme.anahtar) setTimeout(() => voice.kontrol().catch(() => {}), 3000);

// Yayına girene sesli "Hoş geldin Ayşe!" (önce kısa müzik oyunda çalar). Ücretsiz kaynakta (ya da ElevenLabs çalışmazsa)
// oyun penceresindeki Edge kendi Türkçe sesiyle okur. ElevenLabs hatası panele dakikada en fazla bir kez yazılır.
let lastVoiceErrAt = 0;
function voiceError(e) {
  if (Date.now() - lastVoiceErrAt < 60_000) return;
  lastVoiceErrAt = Date.now();
  log(`⚠️ ElevenLabs çalışmadı, ücretsiz Edge sesiyle okundu: ${e.message}`, 'warn');
}
function speakWelcome(o) {
  if (!config.seslendirme.acik) return;
  voice.mesaj(welcomeText(o.people, o.more)).then(toGames).catch(() => {});
}

// Ahmet'in (Edge'in yapay zeka Türkçe sesi) okuduğu kısa anlar: "Efe balina oldu!", "Admini yakala başladı!"
const sesliAnlar = new SesliAnlar();
function ahmetSoylesin(metin) {
  if (!metin || config.duyuru.sesli === false) return;
  toGames({ t: 'voice', text: sesliHali(metin), tts: true, erkek: true, ses: config.duyuru.sesAdi || '', music: false });
}

// Oyun ekranının (Edge) bildirdiği Türkçe sesler: panelde seçilebilsin
function noteSesler(ws, m) {
  const list = (Array.isArray(m.list) ? m.list : []).slice(0, 30)
    .map((x) => ({ name: String((x && x.name) || '').slice(0, 120), local: !!(x && x.local) }))
    .filter((x) => x.name);
  if (JSON.stringify(ws.sesler || null) === JSON.stringify(list)) return;
  ws.sesler = list;
  toPanels({ t: 'settings', settings: panelSettings() });
}
// Oyun ekranından: Edge cümleyi okudu mu (▶️ Dene sonucu panele; hata dakikada en fazla bir kez)
let lastSesHataAt = 0;
function noteSesDurum(ws, m) {
  const ses = kisaSes(m.ses).slice(0, 60);
  if (m.ok) { if (m.deneme) log(`✅ Edge sesi okudu${ses ? ` (${ses})` : ''}.`, 'ok'); return; }
  if (!m.deneme && Date.now() - lastSesHataAt < 60_000) return;
  lastSesHataAt = Date.now();
  log(`⚠️ Edge sesi okuyamadı (${String(m.hata || 'bilinmeyen hata').slice(0, 40)})${ses ? `: ${ses}` : ''}. Panelden başka bir Türkçe ses seç.`, 'warn');
}
function tarayiciSesleri() {
  const g = [...games].find((x) => x.mode === 'yan' && x.sesler) || [...games].find((x) => x.sesler);
  return g ? g.sesler : null; // null: henüz bir oyun ekranı bildirmedi
}
const streaks = new GiftStreakTracker();

let saving = false;
async function save() {
  if (!logic.dirty || saving) return;
  saving = true;
  logic.dirty = false;
  const json = JSON.stringify(logic.toJSON());
  try {
    const tmp = SAVE_PATH + '.tmp';
    await fsp.writeFile(tmp, json);
    await fsp.rename(tmp, SAVE_PATH);
  } catch {
    try { await fsp.writeFile(SAVE_PATH, json); } catch (e) { logic.dirty = true; console.error('⚠️  Kayıt yazılamadı:', e.message); }
  } finally {
    saving = false;
  }
}
setInterval(save, 10_000);

function saveSync() {
  try { fs.writeFileSync(SAVE_PATH, JSON.stringify(logic.toJSON())); } catch { /* kapanırken sessiz geç */ }
}

// ------------------------------------------------------------------ istemciler (oyun ekranları + paneller)

const games = new Set();
const panels = new Set();
let soundOn = true;
const kameraAcik = () => !config.kamera || config.kamera.acik !== false; // 🎥 balıklara yakınlaşma (varsayılan açık)
let giftImages = {}; // config'teki hediye adı -> TikTok resim adresi

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
const toGames = (msg) => {
  // oyun ekranına giden her ses (duyuru, karşılama, "balina oldu") bitene kadar yorum okunmaz; yorumun kendisi zaten sayılır
  if (msg && msg.t === 'voice' && !msg.yorum) yorumOkuyucu.sesGitti(msg.text || 'x'.repeat(26), Date.now());
  const s = JSON.stringify(msg);
  for (const c of games) send(c, s);
};
const toPanels = (msg) => { const s = JSON.stringify(msg); for (const c of panels) send(c, s); };

let status = { state: 'idle', username: config.tiktokKullaniciAdi || '', message: '', roomId: '', viewers: 0 };
const session = { coins: 0, gifts: 0, likes: 0, comments: 0, follows: 0, shares: 0 };

function statusPayload() {
  const now = Date.now();
  const gamesPerf = [...games].map((g) => (g.perf && now - g.perf.at < 15_000 ? g.perf : null));
  return {
    t: 'status', status, session, stats: logic.stats(), games: games.size, gamesPerf, king: logic.kingView(), boss: logic.bossView(),
    ciftler: logic.C.acik ? logic.ciftler(20) : [], // panelde 💞 Sevgililer listesi (Ayır düğmesiyle)
    yakala: yakala.durum(now),                       // 🎯 Admini yakala turu (yoksa null)
  };
}

// Oyun ekranlarının akıcılığı: her ekran 5 sn'de bir FPS'ini bildirir, panelde görünür; düşükse uyarılır
const SLOW_FPS = 45;
let lastPerfWarnAt = 0;
function notePerf(ws, m) {
  const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
  const p = {
    fps: Math.round(num(m.fps, 1000)), slow: Math.round(num(m.slow, 100_000)), worst: Math.round(num(m.worst, 600_000)),
    draw: Math.round(num(m.draw, 10_000) * 10) / 10, parts: Math.round(num(m.parts, 100_000)),
    w: Math.round(num(m.w, 20_000)), h: Math.round(num(m.h, 20_000)), at: Date.now(),
    vis: ['visible', 'hidden', 'prerender'].includes(m.vis) ? m.vis : '', tick: Math.round(num(m.tick, 1000)),
    hist: Array.isArray(m.hist) ? m.hist.slice(0, 5).map((x) => Math.round(num(x, 100_000))) : [],
    frame: m.frame === 'iframe' ? 'iframe' : 'top', seen: Math.round(Number(m.seen) || 0), ua: String(m.ua || '').slice(0, 80),
    mode: ws.mode || '',
  };
  ws.perf = p;
  pushStatusSoon();
  if (p.fps < SLOW_FPS && p.at - lastPerfWarnAt > 60_000) {
    lastPerfWarnAt = p.at;
    log(`⚠️ Oyun ekranı kasıyor: ${p.fps} FPS, en uzun takılma ${p.worst} ms, bir kare ${p.draw} ms'de çiziliyor.`, 'warn');
  }
}
let statusTimer = null;
function pushStatusSoon() {
  if (statusTimer) return;
  statusTimer = setTimeout(() => { statusTimer = null; toPanels(statusPayload()); }, 500);
}

function hudConfig() {
  return {
    gifts: logic.giftGuide(), // en çok atılan 3 hediye önde; her kart kazanılan kiloyu ve kalkanı söyler
    tiers: logic.tiers.map(({ tur, ad, jeton }) => ({ tur, ad, jeton })),
    likesToSpawn: config.kurallar.baliginGelmesiIcinBegeni,
    eatOn: !!config.yeme.acik,
    kgPerCoin: config.kurallar.jetonBasinaPuan / 10,
    shieldMin: Math.round((Number(logic.FX.hediyeKalkaniSaniye) || 0) / 6) / 10,
    kutu: ekranKutusu(config, logic, { yakala: yakala.aktif() }), // üst kutu: çalışan komutlar + hediyeler + büyük ödüller
  };
}

// En çok atılan hediyeler değişince oyun ekranlarındaki kartlar yeniden sıralanır
let lastGiftTopSig = '';
function pushGiftGuideIfChanged() {
  const guide = logic.giftGuide();
  const sig = guide.filter((c) => c.top).map((c) => c.ad).join('|');
  if (sig === lastGiftTopSig) return;
  lastGiftTopSig = sig;
  toGames({ t: 'gifts', gifts: guide });
}

function panelSettings() {
  const key = config.eulerApiAnahtari || '';
  return {
    username: config.tiktokKullaniciAdi || '',
    hasKey: !!key,
    keyHint: key ? `••••${key.slice(-4)}` : '',
    goalTarget: logic.goal.target,
    bossHp: config.boss.can,
    sound: soundOn,
    kamera: kameraAcik(),
    bots: { on: logic.botsOn, speed: logic.botSpeed },
    autopilot: autopilot.on,
    otoMod: autopilot.mod, // Kapalı · Sakin · Normal · Şov
    // 🔁 sürekli duyuru: ayarlar + ekrana yazılacak oyun bilgilerinin önizlemesi + son yazılan
    duyuru: { ...config.duyuru, ornek: duyurucu.onizleme().bilgi, son: duyurucu.son },
    voice: {
      on: !!config.seslendirme.acik,
      hasKey: !!config.seslendirme.anahtar,
      keyHint: config.seslendirme.anahtar ? `••••${config.seslendirme.anahtar.slice(-4)}` : '',
      durum: config.seslendirme.anahtar ? voice.durum : null, // { ok, text }: anahtar çalışıyor mu, kaç kredi kaldı
      kaynak: config.seslendirme.kaynak === 'eleven' ? 'eleven' : 'tarayici',
      tarayiciSesi: config.seslendirme.tarayiciSesi || '',
      tarayiciSesleri: tarayiciSesleri(),
      ses: config.seslendirme.ses,
      voices: VOICES,
    },
    // paneldeki hazır duyurular bu sayılarla yazılır
    rules: {
      need: logic.R.baliginGelmesiIcinBegeni,
      followKg: (Number(logic.R.takipPuani) || 0) / 10,
      shareKg: (Number(logic.R.paylasimPuani) || 0) / 10,
      idleMin: Number(logic.R.sessizBalikDakika) || 0,
      eat: !!logic.E.acik,
    },
    port,
  };
}

/** Oyun kurallarından çıkan mesajları ekranlara yollar, önemli anları panele yazar. */
function broadcast(outs) {
  if (!outs || !outs.length) return;
  for (const o of outs) {
    toGames(o);
    if (o.t === 'spawn' || o.t === 'toast') ahmetSoylesin(sesliAnlar.metin(o, Date.now()));
    if (o.sesli) ahmetSoylesin(o.sesli); // yapay zeka modu: dürtme, günün yıldızı, çift teşviki
    if (o.t === 'fx' && o.kind === 'balina') autopilot.buyukAn(Date.now()); // balina geçerken Şov anı yok
    switch (o.t) {
      case 'thanks': log(`🙏 Büyük hediye: ${o.p.name} (${o.coins} jeton) — ekranda teşekkür gösterildi`, 'gift'); break;
      case 'welcome': speakWelcome(o); break;
      case 'announce': if (o.auto) toPanels({ t: 'duyuruSon', text: o.text, at: Date.now() }); break;
      case 'voice': if (o.duyuru) toPanels({ t: 'duyuruSon', text: `🗣️ ${o.text}`, at: Date.now() }); break; // sesli okunan duyuru
      case 'king': if (o.changed && o.king) log(`👑 Yeni kral: ${o.king.name} (${o.king.coins} jeton)`, 'ok'); break;
      case 'cift': {
        log(`${o.kalp} Yeni çift: ${o.a.name} ile ${o.b.name}`, 'ok');
        if (config.duyuru.sesli !== false) { // Ahmet'in sesiyle kutlama (ücretsiz Edge sesi)
          toGames({ t: 'voice', text: sesliHali(`${o.a.name} ile ${o.b.name} artık çift!`), tts: true, erkek: true, ses: config.duyuru.sesAdi || '', music: false });
        }
        break;
      }
      case 'ayrildi': log(`💔 Çift ayrıldı (${o.a}${o.b ? ` · ${o.b}` : ''})`); break;
      case 'yakala': // tur başlayınca / bitince komut tahtasındaki "!yakala" satırı gelir / gider
        if (o.durum !== 'ilerle') toGames({ t: 'kutu', kutu: ekranKutusu(config, logic, { yakala: yakala.aktif() }) });
        if (o.durum === 'basla') ahmetSoylesin(yakalaBaslaSesi(o.odulKg));
        if (o.durum === 'yakalandi') log(`🎯 ${o.kazanan.name} admini yakaladı! +${o.odulKg} kg`, 'ok');
        if (o.durum === 'kacti') log('🎯 Admin kaçtı, kimse yakalayamadı.');
        if (o.durum === 'yakalandi' && config.duyuru.sesli !== false) {
          toGames({ t: 'voice', text: sesliHali(`${o.kazanan.name} admini yakaladı!`), tts: true, erkek: true, ses: config.duyuru.sesAdi || '', music: false });
        }
        break;
      case 'hunt': log(`🦈 Köpek balığı avı başladı${o.owner ? ` (${o.owner.name})` : ' (vahşi)'}`); break;
      case 'huntEnd': log(`🦈 Av bitti: ${o.count} balık ısırıldı`); break;
      case 'boss': log(`🐙 Dev Ahtapot geldi (can ${o.boss.maxHp})`); break;
      case 'bossEnd':
        if (o.result === 'win') log(`🐙 Dev Ahtapot yenildi! En çok vuran: ${o.top[0]?.name || '-'}`, 'ok');
        else if (o.result === 'escape') log('🐙 Dev Ahtapot kaçtı.');
        break;
      default: break;
    }
  }
  pushStatusSoon();
}

// Köpek balığı ısırıkları, ahtapotun süresi, botlar, sessiz balıklar ve yapay zeka modu gibi zamana bağlı şeyler
setInterval(() => {
  const now = Date.now();
  broadcast(logic.tick(now));
  broadcast(yakala.tick(now));
  autopilot.tipsPaused = config.duyuru.acik; // sürekli duyuru açıkken ipuçlarını o yazar (üst üste binmesin)
  broadcast(autopilot.tick(now));
  for (const line of autopilot.drainNotes()) {
    log(line);
    toPanels({ t: 'otoSon', text: line.replace(/^🧠\s*/, ''), at: now }); // panelde "🧠 Son yaptığı"
  }
  if (autopilot.yorumOku()) { // 💬 sırası gelen yorum Emel'in sesiyle okunur
    yorumOkuyucu.yayinciAyarla(config.tiktokKullaniciAdi || '');
    const okunacak = yorumOkuyucu.siradaki(now);
    if (okunacak) {
      toGames({ t: 'voice', text: sesliHali(okunacak), tts: true, erkek: false, ses: '', music: false, yorum: true });
      toPanels({ t: 'otoSon', text: `💬 okundu: ${okunacak}`, at: now });
    }
  }
  broadcast(duyurucu.tick(now));
}, 250);

// ------------------------------------------------------------------ olay akışı

// ------------------------------------------------------------------ yayındaki gerçek izleyiciler (panelde destek için)

const viewers = new Map(); // id -> { id, name, avatar, lastSeen }  (sıra: en eski → en yeni)
let viewersDirty = false;
function noteViewer(user) {
  if (!user || !user.id) return;
  const id = String(user.id);
  const v = viewers.get(id) || { id };
  v.name = user.name || v.name || id;
  v.avatar = user.avatar || v.avatar || '';
  v.lastSeen = Date.now();
  viewers.delete(id);
  viewers.set(id, v);
  if (viewers.size > 150) viewers.delete(viewers.keys().next().value);
  viewersDirty = true;
}
function viewersList() {
  return [...viewers.values()].reverse().slice(0, 40).map((v) => {
    const p = logic.players.get(v.id);
    return { id: v.id, name: v.name, avatar: v.avatar, fish: !!(p && p.hasFish), onScreen: !!(p && p.onScreen), kg: p ? Math.round(p.points) / 10 : 0 };
  });
}
setInterval(() => {
  if (viewersDirty && panels.size) { viewersDirty = false; toPanels({ t: 'viewers', list: viewersList() }); }
}, 1500);

function processEvent(ev, source) {
  if (!ev || typeof ev !== 'object' || !ev.type) return;
  if (source === 'tiktok') {
    noteViewer(ev.user);
    autopilot.note(ev, Date.now()); // yapay zeka modu yayının hareketini gerçek olaylardan ölçer
  }
  if (ev.type === 'gift') {
    if (!ev.gift) return;
    const n = streaks.push({
      userId: ev.user?.id,
      giftId: ev.gift.id || ev.gift.name,
      groupId: ev.groupId || '',
      streakable: !!ev.gift.streakable,
      repeatCount: ev.repeatCount ?? ev.count ?? 1,
      repeatEnd: !!ev.repeatEnd,
    });
    if (n <= 0) return;
    ev = { ...ev, count: n };
  }
  const simdi = Date.now();
  // 💬 yorum okuma: gerçek yorumlar (yayın kapalıyken panelin test izleyicisinin yorumları da, denemek için)
  if (ev.type === 'chat' && autopilot.yorumOku() && (source === 'tiktok' || source === 'test')) yorumOkuyucu.ekle(ev, simdi);
  broadcast(logic.handle(ev, simdi, source));
  broadcast(yakala.note(ev, simdi)); // 🎯 admini yakala: beğeni ve !yakala adım sayılır
  if (ev.type === 'gift' && source !== 'test') pushGiftGuideIfChanged();
  track(ev, source === 'test');
}

const likeBuffer = new Map();
function track(ev, isTest) {
  const tag = isTest ? '🧪 ' : '';
  const name = ev.user?.name || ev.user?.id || '?';
  switch (ev.type) {
    case 'gift': {
      const coins = (Number(ev.gift.coins) || 1) * ev.count;
      if (!isTest) { session.gifts += ev.count; session.coins += coins; }
      const rule = logic.ruleForGift(ev.gift);
      log(`${tag}🎁 ${name} → ${rule?.tr || ev.gift.name} ×${ev.count} (${coins} jeton)`, 'gift');
      break;
    }
    case 'like': {
      if (!isTest) session.likes += Number(ev.count) || 0;
      const key = tag + name;
      likeBuffer.set(key, (likeBuffer.get(key) || 0) + (Number(ev.count) || 0));
      break;
    }
    case 'chat': {
      if (!isTest) session.comments += 1;
      const userId = String(ev.user?.id || '');
      const text = `${tag}💬 ${name}: ${String(ev.text || '').slice(0, 120)}`;
      recentChats.push({ text, at: Date.now(), userId });
      if (recentChats.length > 60) recentChats.shift();
      log(text, 'chat', { userId });
      break;
    }
    case 'follow':
      if (!isTest) session.follows += 1;
      log(`${tag}💙 ${name} takip etti`, 'follow');
      break;
    case 'share':
      if (!isTest) session.shares += 1;
      log(`${tag}🔁 ${name} yayını paylaştı`, 'share');
      break;
    case 'join': { // yayına ilk girişte panelin yorum kutusuna düşer: adıyla selam verebilesin
      const userId = String(ev.user?.id || '');
      if (!userId || joinSeen.has(userId)) break;
      if (joinSeen.size >= 5000) joinSeen.clear();
      joinSeen.add(userId);
      const text = `${tag}👋 ${name} yayına girdi`;
      recentChats.push({ text, at: Date.now(), userId, kind: 'join' });
      if (recentChats.length > 60) recentChats.shift();
      log(text, 'join', { userId });
      break;
    }
    default:
      break;
  }
  pushStatusSoon();
}
const joinSeen = new Set(); // bu çalıştırmada girişi panele yazılmış izleyiciler (herkes bir kez)
setInterval(() => {
  if (!likeBuffer.size) return;
  const parts = [...likeBuffer.entries()].slice(0, 8).map(([n, c]) => `${n} +${c}`);
  const more = likeBuffer.size > 8 ? ` ve ${likeBuffer.size - 8} kişi daha` : '';
  likeBuffer.clear();
  log(`❤️ ${parts.join(', ')}${more}`, 'like');
}, 3000);

const recentChats = []; // son yorumlar: panel yenilenince de görünsün

function log(text, kind = 'info', extra = {}) {
  toPanels({ t: 'log', text, kind, at: Date.now(), ...extra });
}

// ------------------------------------------------------------------ TikTok

const tiktok = new TikTokSource({ sampleFile: SAMPLE_PATH });

tiktok.on('event', (ev) => processEvent(ev, 'tiktok'));
tiktok.on('status', (s) => {
  status = { ...status, ...s, viewers: s.state === 'connected' ? status.viewers : 0, message: s.message || '' };
  if (s.state !== 'connected') status.roomId = s.roomId || '';
  const line = {
    connecting: `⏳ @${s.username} yayınına bağlanılıyor...`,
    connected: `✅ @${s.username} yayınına bağlandı! (oda ${s.roomId || '?'})`,
    offline: `💤 ${s.message}`,
    disconnected: `⚠️ ${s.message}`,
    ended: `🏁 ${s.message}`,
    error: `❌ ${s.message}`,
    idle: '⏹ TikTok bağlantısı kapatıldı.',
  }[s.state] || s.state;
  console.log(line);
  log(line, s.state === 'connected' ? 'ok' : s.state === 'error' ? 'error' : 'info');
  logic.setAudience(status.viewers);
  toPanels(statusPayload());
  toGames({ t: 'status', state: s.state });
});
tiktok.on('viewers', (n) => { status.viewers = n; logic.setAudience(n); pushStatusSoon(); });
tiktok.on('retry', (ms) => log(`↻ ${Math.round(ms / 1000)} sn sonra tekrar denenecek`, 'info'));
tiktok.on('warn', (m) => { console.warn('⚠️ ', m); log('⚠️ ' + m, 'warn'); });
tiktok.on('gifts', (list) => {
  const byName = new Map(list.map((g) => [g.name.toLocaleLowerCase('tr-TR'), g]));
  giftImages = {};
  for (const r of config.hediyeler || []) {
    const hit = byName.get(String(r.ad).toLocaleLowerCase('tr-TR'));
    if (hit && hit.image) giftImages[r.ad] = hit.image;
  }
  toGames({ t: 'giftImages', images: giftImages });
  toPanels({ t: 'giftImages', images: giftImages });
});

// ------------------------------------------------------------------ panel komutları

function handlePanel(ws, m) {
  switch (m.t) {
    case 'connect': {
      const username = TikTokSource.cleanUsername(m.username);
      config.tiktokKullaniciAdi = username;
      if (typeof m.apiKey === 'string' && m.apiKey.trim()) config.eulerApiAnahtari = m.apiKey.trim();
      saveConfig();
      send(ws, { t: 'settings', settings: panelSettings() });
      tiktok.start(username, config.eulerApiAnahtari);
      break;
    }
    case 'disconnect':
      tiktok.stop();
      break;
    case 'forgetKey':
      config.eulerApiAnahtari = '';
      saveConfig();
      send(ws, { t: 'settings', settings: panelSettings() });
      log('🔑 Euler API anahtarı silindi.');
      break;
    case 'voiceKey': { // ElevenLabs anahtarı (boş gelirse silinir)
      const key = String(m.key || '').trim().slice(0, 200);
      config.seslendirme.anahtar = key;
      saveConfig();
      toPanels({ t: 'settings', settings: panelSettings() });
      if (!key) { log('🔑 ElevenLabs anahtarı silindi.'); break; }
      log('🔑 ElevenLabs anahtarı kaydedildi, deneniyor (kredi harcamaz)...');
      voice.kontrol()
        .then((r) => log(r.ok ? `✅ ElevenLabs anahtarı ${r.text}.` : `❌ ElevenLabs anahtarı çalışmıyor: ${r.text}`, r.ok ? 'ok' : 'warn'))
        .catch((e) => log(`⚠️ ElevenLabs'e ulaşılamadı, anahtar denenemedi: ${e.message}`, 'warn'));
      break;
    }
    case 'voice': { // sesli karşılama aç/kapat, kaynak (ücretsiz Edge sesi / ElevenLabs) ve ses seçimi
      const v = config.seslendirme;
      const eskiKaynak = v.kaynak;
      if ('on' in m) v.acik = !!m.on;
      if (m.kaynak === 'tarayici' || m.kaynak === 'eleven') v.kaynak = m.kaynak;
      if (typeof m.tarayiciSesi === 'string') v.tarayiciSesi = m.tarayiciSesi.slice(0, 120);
      if (VOICES.some((x) => x.id === m.ses)) v.ses = m.ses;
      saveConfig();
      toPanels({ t: 'settings', settings: panelSettings() });
      const nasil = v.kaynak === 'eleven'
        ? `ElevenLabs: ${(VOICES.find((x) => x.id === v.ses) || {}).ad || 'özel ses'}`
        : `ücretsiz Edge sesi: ${v.tarayiciSesi || 'en iyi Türkçe ses'}`;
      log(`🔊 Sesli karşılama ${v.acik ? 'açık' : 'kapalı'} (${nasil}).`);
      if (v.kaynak === 'eleven' && eskiKaynak !== 'eleven' && v.anahtar) voice.kontrol().catch(() => {}); // kredi durumu panelde görünsün
      break;
    }
    case 'voiceTest': { // panelden deneme: oyun ekranında müzik + "Hoş geldin Ayşe!"
      const text = welcomeText([{ name: String(m.name || 'Ayşe').slice(0, 30) }]);
      if (!games.size) { log('⚠️ Oyun ekranı açık değil: deneme sesini çalacak pencere yok.', 'warn'); break; }
      const sessiz = !!m.sessiz; // sesi kısık deneme: yayını / odayı rahatsız etmeden çalıştığını görmek için
      voice.mesaj(text, { force: true }).then((msg) => {
        toGames({ ...msg, deneme: true, ...(sessiz ? { sessiz: true, music: false } : {}) });
        log(`🔊 Deneme sesi oyun ekranında (${msg.tts ? 'ücretsiz Edge sesi' : 'ElevenLabs'}): "${text}"`);
      });
      break;
    }
    case 'sim': // deneme olayı: sadece yayın yokken (gerçek izleyicilere sahte isim / hediye gösterilmez)
      if (!denemeSerbest(status.state)) {
        const simdi = Date.now();
        if (simdi - sonDenemeUyari > 10_000) {
          sonDenemeUyari = simdi;
          log('🚫 Deneme olayı işlenmedi: yayına bağlıyken (ya da bağlantı koparken) sahte izleyici, sahte hediye gösterilmez. Kalabalık modu yayında isimsiz dekor balıklarla çalışır.', 'warn');
        }
        break;
      }
      processEvent(m.ev, 'test');
      break;
    case 'announce': {
      const text = String(m.text || '').trim().slice(0, 120);
      if (text) { toGames({ t: 'announce', text }); log(`📢 Duyuru: ${text}`); }
      break;
    }
    case 'duyuru': { // 🔁 sürekli duyuru: aç/kapat, 📝 ekrana yaz, 🗣️ sesli oku, sıklıklar, okuyan ses, oyun bilgileri, kendi mesajları
      const eski = config.duyuru;
      const al = (k) => (k in m ? { [k]: m[k] } : {});
      const yeni = duyuruAyari({
        ...eski,
        ...('on' in m ? { acik: !!m.on } : {}),
        ...al('kayan'), ...al('saniye'), ...al('ekran'), ...al('sesli'), ...al('sesliSaniye'), ...al('sesAdi'), ...al('bilgi'), ...al('mesajlar'),
      });
      config.duyuru = yeni;
      saveConfig();
      broadcast(duyurucu.kayanGuncelle(Date.now(), true)); // üstteki kayan yazı hemen yenilensin
      if ((yeni.acik && !eski.acik) || (yeni.ekran && !eski.ekran) || (yeni.sesli && !eski.sesli)
        || yeni.saniye !== eski.saniye || yeni.sesliSaniye !== eski.sesliSaniye) duyurucu.restart(Date.now());
      toPanels({ t: 'settings', settings: panelSettings() });
      const { bilgi, kendi } = duyurucu.onizleme();
      const okuyan = yeni.sesAdi ? kisaSes(yeni.sesAdi) : 'otomatik erkek sesi';
      if (yeni.acik !== eski.acik) {
        const ne = [yeni.kayan && 'üstte kayan yazı', yeni.ekran && `ortaya ${sureYazi(yeni.saniye)} bir yazar`, yeni.sesli && `${sureYazi(yeni.sesliSaniye)} bir sesli okur (${okuyan})`].filter(Boolean).join(', ');
        log(yeni.acik
          ? `🔁 Sürekli duyuru açık: ${ne || 'ama kayan yazı, ortaya yazma ve sesli okuma kapalı'} (${bilgi.length} oyun bilgisi + ${kendi.length} kendi mesajın).`
          : '🔁 Sürekli duyuru kapatıldı.', yeni.acik ? 'ok' : 'info');
      } else if (yeni.kayan !== eski.kayan) log(`📰 Kayan yazı (üstte) ${yeni.kayan ? 'açık' : 'kapalı'}.`, yeni.kayan ? 'ok' : 'info');
      else if (yeni.sesli !== eski.sesli) log(`🗣️ Sesli okuma ${yeni.sesli ? `açık: ${sureYazi(yeni.sesliSaniye)} bir (${okuyan}, ücretsiz Edge sesi)` : 'kapalı'}.`, yeni.sesli ? 'ok' : 'info');
      else if (yeni.ekran !== eski.ekran) log(`📝 Ortaya yazma ${yeni.ekran ? 'açık' : 'kapalı'}.`);
      else if (yeni.saniye !== eski.saniye) log(`📝 Ortaya yazma: ${sureYazi(yeni.saniye)} bir.`);
      else if (yeni.sesliSaniye !== eski.sesliSaniye) log(`🗣️ Sesli okuma: ${sureYazi(yeni.sesliSaniye)} bir.`);
      else if (yeni.sesAdi !== eski.sesAdi) log(`🗣️ Duyuruları okuyan ses: ${okuyan}.`);
      else if (yeni.bilgi !== eski.bilgi) log(`ℹ️ Oyun bilgileri sürekli duyuruda ${yeni.bilgi ? 'var' : 'yok'}.`);
      else if ('mesajlar' in m) log(`🔁 Kendi mesajların kaydedildi: ${kendi.length} mesaj (sesli okuma açıksa okunur da).`, 'ok');
      if (yeni.acik && !bilgi.length && !kendi.length) log('⚠️ Sürekli duyuru açık ama söyleyecek mesaj yok: oyun bilgilerini aç ya da kendi mesajını yaz.', 'warn');
      if (yeni.acik && !yeni.kayan && !yeni.ekran && !yeni.sesli) log('⚠️ Sürekli duyuru açık ama kayan yazı, ortaya yazma ve sesli okuma kapalı.', 'warn');
      break;
    }
    case 'duyuruSimdi': { // ⏭️ sıradaki duyuruyu hemen ekrana yaz (sesli okuma açıksa oku; hangi sesin okuduğu panele düşer)
      const out = duyurucu.simdi(Date.now());
      if (!out.length) { log('⚠️ Gösterilecek duyuru yok: oyun bilgilerini aç ya da kendi mesajını yaz.', 'warn'); break; }
      for (const o of out) if (o.t === 'voice') Object.assign(o, { deneme: true }, m.sessiz ? { sessiz: true } : {});
      broadcast(out);
      break;
    }
    case 'goal': {
      const target = Math.min(10_000_000, Math.max(10, parseInt(m.target, 10) || 0));
      config.kurallar.begeniHedefi = target;
      saveConfig();
      for (const o of logic.setGoalTarget(target)) toGames(o);
      log(`🎯 Beğeni hedefi: ${target}`);
      break;
    }
    case 'sound':
      soundOn = !!m.on;
      toGames({ t: 'sound', on: soundOn });
      break;
    case 'kamera': // 🎥 balıklara yakınlaşma: aç/kapat (ayarlara kaydedilir)
      config.kamera = { ...(config.kamera || {}), acik: !!m.on };
      saveConfig();
      toGames({ t: 'kamera', on: kameraAcik() });
      toPanels({ t: 'settings', settings: panelSettings() });
      log(kameraAcik() ? '🎥 Kamera yakınlaşması açıldı.' : '🎥 Kamera yakınlaşması kapatıldı.');
      break;
    case 'clearScreen':
      for (const o of logic.clearScreen()) toGames(o);
      log('🧹 Ekran temizlendi (balıklar kayıtlı, sahipleri etkileşince geri gelir).');
      break;
    case 'reset':
      broadcast(logic.reset());
      save();
      log('🗑️ Oyun sıfırlandı: tüm balıklar ve sıralama silindi.');
      break;
    case 'bossStart': {
      const hp = Math.min(10_000_000, Math.max(50, parseInt(m.hp, 10) || config.boss.can));
      if (hp !== config.boss.can) { config.boss.can = hp; saveConfig(); }
      if (logic.boss) log('🐙 Zaten bir Dev Ahtapot var.', 'warn');
      broadcast(logic.startBoss(Date.now(), hp));
      break;
    }
    case 'bossStop':
      broadcast(logic.stopBoss(Date.now()));
      log('🐙 Dev Ahtapot panelden bitirildi.');
      break;
    case 'hunt':
      broadcast(logic.startHunt(null, 1, Date.now(), []));
      break;
    case 'festival':
      broadcast(logic.festival());
      break;
    case 'showKing':
      broadcast(logic.showKing());
      break;
    case 'ayir': { // 💞 panelden çifti ayır (taciz / trol durumunda)
      const a = logic.players.get(String(m.id || ''));
      const b = a && a.es ? logic.players.get(a.es) : null;
      const out = logic.ayir(String(m.id || ''));
      if (out.length) { broadcast(out); log(`💔 Panelden ayrıldı: ${a ? a.name : '?'} ile ${b ? b.name : '?'}`, 'warn'); }
      break;
    }
    case 'yakala': { // 🎯 Admini yakala turu
      const r = yakala.baslat(Date.now());
      if (r.ok) { broadcast(r.out); log(`🎯 Admini yakala başladı: ${r.saniye} sn. İzleyiciler beğeniyle ve !yakala ile kovalıyor.`, 'ok'); }
      else log(`🎯 ${r.reason}`, 'warn');
      break;
    }
    case 'newSession':
      broadcast(logic.newSession());
      log('🔄 Yeni yayın: kral ve VIP renkleri sıfırlandı (balıklar ve kilolar duruyor).');
      break;
    case 'support': {
      // Sadece yayında görülmüş gerçek izleyicilere (ya da kayıtlı balıklara); isim / foto sunucudaki kayıttan alınır
      const id = String(m.userId || '');
      const v = viewers.get(id) || logic.players.get(id);
      const action = String(m.action || '');
      if (!v || !['fish', 'likes', 'gift', 'shield', 'spotlight'].includes(action)) {
        log('⚠️ Destek verilemedi: izleyici bulunamadı.', 'warn');
        break;
      }
      const count = Math.min(100, Math.max(1, parseInt(m.count, 10) || 1));
      broadcast(logic.support({ id: v.id, name: v.name, avatar: v.avatar }, action, { gift: m.gift, count }, Date.now()));
      const rule = (config.hediyeler || []).find((r) => r.ad === m.gift);
      const what = {
        fish: 'balık verildi',
        likes: `+${count} beğeni`,
        gift: `${rule ? `${rule.aciklama} (${rule.tr})` : m.gift}${count > 1 ? ` ×${count}` : ''}`,
        shield: 'kalkan verildi',
        spotlight: 'ekranda öne çıkarıldı',
      }[action];
      log(`🎁 Destek → ${v.name}: ${what}`, 'gift');
      viewersDirty = true;
      break;
    }
    case 'kill': { // yayıncının öldürme yetkisi (trol, uygunsuz isim, spam)
      const id = String(m.userId || '');
      if (m.fake) { // panelin sahte test izleyicisi: her şeyiyle silinir
        if (viewers.has(id)) { log('⚠️ Bu kişi yayında gerçek izleyici olarak görüldü, sahte diye silinmez. Destek modunda 💀 ile öldürebilirsin.', 'warn'); break; }
        const r = logic.removeFake(id);
        if (!r.ok) { log(`💀 ${r.reason}`, 'warn'); break; }
        broadcast(r.out);
        log(`💀 ${r.name} (sahte test izleyicisi) silindi: balığı, kilosu, jetonları ve krallığı gitti.`, 'warn');
        break;
      }
      const r = logic.kill(id, Date.now());
      if (!r.ok) { log(`💀 ${r.reason}`, 'warn'); break; }
      broadcast(r.out);
      viewersDirty = true;
      log(`💀 ${r.name}: balığı öldürüldü, kilosu sıfırlandı.`, 'warn');
      break;
    }
    case 'openStream':
      log(openStreamWindow()
        ? '🎥 Yayın penceresi açılıyor (yan yatık). LIVE Studio\'da Pencere yakalama ile alıp saat yönünde 90° döndür.'
        : '🎥 Yayın penceresi zaten açık; yerine konuyor.');
      break;
    case 'streamWin': { // ⬇️ arkaya al / 👁️ göster / 🙈 ekran dışı (arkada ya da ekran dışı seçimi kaydedilir)
      const islem = ['arkada', 'gizle', 'goster'].includes(m.islem) ? m.islem : 'arkada';
      if (islem !== 'goster') { config.yayinPenceresiGizli = islem === 'gizle'; saveConfig(); }
      streamWindow(islem, 0);
      break;
    }
    case 'removeFakes': { // panelin bütün sahte test izleyicileri (gerçek izleyicilere dokunmaz)
      const ids = Array.isArray(m.ids) ? m.ids.slice(0, 500).map((x) => String(x).slice(0, 64)) : [];
      const r = logic.removeFakes(ids, (id) => viewers.has(id));
      broadcast(r.out);
      const n = r.names.length;
      log(n ? `🧹 ${n} sahte test izleyicisi silindi: ${r.names.slice(0, 8).join(', ')}${n > 8 ? '…' : ''}` : '🧹 Silinecek sahte izleyici yok.', n ? 'warn' : 'info');
      break;
    }
    case 'bots': {
      const speed = Object.hasOwn(BOT_SPEED_TR, m.speed) ? m.speed : logic.botSpeed;
      const on = !!m.on;
      const changed = on !== logic.botsOn;
      broadcast(logic.setBots(on, speed, Date.now()));
      config.botlar = { ...config.botlar, acik: on, hiz: speed };
      saveConfig();
      toPanels({ t: 'settings', settings: panelSettings() });
      if (changed) log(on ? '👥 Kalabalık modu (güvenli hal) açıldı: isimsiz dekor balıklar. İzleyici arttıkça azalırlar.' : '👥 Kalabalık modu (güvenli hal) kapatıldı.');
      else log(`👥 Kalabalık hızı: ${BOT_SPEED_TR[speed]}`);
      break;
    }
    case 'autopilot': // eski panel: aç = Normal, kapat = Kapalı
    case 'otoMod': {
      const mod = m.t === 'otoMod' ? String(m.mod || '') : (m.on ? 'normal' : 'kapali');
      if (!Object.prototype.hasOwnProperty.call(MODLAR, mod)) return;
      autopilot.setMod(mod, Date.now());
      if (!autopilot.yorumOku()) yorumOkuyucu.temizle();
      config.otomatik = { ...autopilot.cfg, mod: autopilot.mod, acik: autopilot.on };
      saveConfig();
      toPanels({ t: 'settings', settings: panelSettings() });
      log(`🤖 Yetki: Yapay Zeka → ${MODLAR[autopilot.mod]} — ${MOD_YAZI[autopilot.mod]}`, autopilot.on ? 'ok' : 'info');
      break;
    }
    default:
      return;
  }
  pushStatusSoon();
}
const BOT_SPEED_TR = { cokyavas: 'çok yavaş', yavas: 'yavaş', orta: 'orta', hizli: 'hızlı' };

// ------------------------------------------------------------------ HTTP + resim vekili

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

// TikTok profil / hediye resimleri tarayıcıda bazen engellenir; sunucu üzerinden getirip önbellekte tutuyoruz.
const IMG_HOST_OK = /(^|\.)(tiktokcdn(-[a-z]+)?\.com|tiktokcdn\.us|ibyteimg\.com|byteimg\.com|tiktokv\.com|muscdn\.com)$/i;
const imgCache = new Map();
async function proxyImage(u, res) {
  try {
    const target = new URL(u);
    if (!/^https?:$/.test(target.protocol) || !IMG_HOST_OK.test(target.hostname)) throw new Error('izin yok');
    let hit = imgCache.get(u);
    if (!hit) {
      const r = await fetch(target, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const type = r.headers.get('content-type') || 'image/jpeg';
      if (!type.startsWith('image/')) throw new Error('resim değil');
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 3_000_000) throw new Error('çok büyük');
      hit = { type, buf };
      imgCache.set(u, hit);
      if (imgCache.size > 600) imgCache.delete(imgCache.keys().next().value);
    }
    res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'max-age=86400' });
    res.end(hit.buf);
  } catch {
    res.writeHead(404);
    res.end();
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/img') return void proxyImage(url.searchParams.get('u') || '', res);
  const sm = url.pathname.match(/^\/ses\/([0-9a-f]{16}\.mp3)$/); // sesli karşılama kayıtları (data/ses)
  if (sm) {
    return void fs.readFile(path.join(DATA_DIR, 'ses', sm[1]), (err, buf) => {
      if (err) { res.writeHead(404); return void res.end(); }
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'max-age=86400' });
      res.end(buf);
    });
  }
  if (url.pathname.startsWith('/vendor/')) { // 3D balıklar için three.js (projeye kurulu, internetten yüklenmez)
    const vf = vendorYolu(url.pathname, ROOT);
    if (!vf) { res.writeHead(404); return void res.end(); }
    return void fs.readFile(vf, (err, buf) => {
      if (err) { res.writeHead(404); return void res.end(); }
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(buf);
    });
  }

  let rel = url.pathname;
  if (rel === '/') rel = '/index.html';
  else if (rel === '/panel' || rel === '/panel/') rel = '/panel.html';
  let file;
  try { file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel))); } catch { file = ''; }
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return void res.end(); }

  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return void res.end('Bulunamadı');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(buf);
  });
});

// Sadece bu bilgisayardaki kendi sayfalarımız bağlanabilsin (başka bir web sitesi panel komutu gönderemesin)
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 64 * 1024,
  verifyClient: ({ origin }) => !origin || LOCAL_ORIGIN.test(origin),
});
wss.on('connection', (ws) => {
  ws.on('message', (buf) => {
    let m;
    try { m = JSON.parse(buf); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.role === 'panel') {
        panels.add(ws);
        send(ws, {
          t: 'panelInit', settings: panelSettings(), hud: hudConfig(), giftImages, viewers: viewersList(),
          chats: recentChats, features: ['bots', 'kill', 'autopilot', 'fakes', 'stream', 'voice', 'duyuru', 'cift', 'yakala'], build: BUILD,
        });
        send(ws, statusPayload());
      } else {
        games.add(ws);
        ws.mode = m.mode === 'yan' ? 'yan' : ''; // 'yan': pencere yakalama için yan yatık yayın penceresi
        send(ws, { t: 'init', ...logic.snapshot(), hud: hudConfig(), giftImages, sound: soundOn, kamera: kameraAcik(), state: status.state, build: BUILD, kayan: duyurucu.kayanDurum(), yakala: yakala.ekran() });
        pushStatusSoon();
      }
      return;
    }
    if (panels.has(ws)) handlePanel(ws, m); // komutları sadece panel verebilir
    else if (games.has(ws) && m.t === 'perf') notePerf(ws, m);
    else if (games.has(ws) && m.t === 'sesler') noteSesler(ws, m);
    else if (games.has(ws) && m.t === 'sesDurum') noteSesDurum(ws, m);
  });
  ws.on('close', () => {
    games.delete(ws);
    panels.delete(ws);
    pushStatusSoon();
  });
  ws.on('error', () => {});
});

// ------------------------------------------------------------------ başlat

const port = Number(process.env.PORT) || Number(config.port) || 3000;

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`❌ ${port} numaralı kapı (port) kullanımda. Program zaten açık olabilir — açık olan siyah pencereyi kapatıp tekrar dene.`);
  } else {
    console.error('❌ Sunucu başlatılamadı:', e.message);
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  const base = `http://localhost:${port}`;
  console.log('');
  console.log('  🐠  MUTLU AKVARYUM CANLI çalışıyor');
  console.log(`  🎮  Oyun ekranı : ${base}/`);
  console.log(`  🎛️  Yayın paneli: ${base}/panel`);
  console.log('  ⛔  Kapatmak için bu pencereyi kapat (balıklar otomatik kaydedilir).');
  console.log('');
  if (process.argv.includes('--ac')) openBrowsers();
  if (config.acilistaBaglan && config.tiktokKullaniciAdi) {
    tiktok.start(config.tiktokKullaniciAdi, config.eulerApiAnahtari);
  }
});

/**
 * Yayın penceresini yerleştirir (tools/yayin-penceresi.ps1): 'gizle' ekranın dışına alır, 'goster' ekrana getirir.
 * Pencere küçültülmüşse geri açılır (küçültülen pencereyi LIVE Studio yakalayamıyor) ve boyutu tam 1920×1080 olur.
 */
function streamWindow(islem, waitSec = 0) {
  const script = path.join(__dirname, 'tools', 'yayin-penceresi.ps1');
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Islem', islem, '-Bekle', String(waitSec)];
  execFile('powershell.exe', args, { windowsHide: true, timeout: (waitSec + 20) * 1000 }, (err, stdout) => {
    if (String(stdout || '').trim().startsWith('TAMAM')) {
      log({
        arkada: '⬇️ Yayın penceresi bütün pencerelerin arkasında: ekranını kaplamaz, LIVE Studio yakalamaya devam eder. Küçültme!',
        gizle: '🙈 Yayın penceresi ekranın dışında. LIVE Studio önizlemesinde oyun donarsa ⬇️ Arkaya al\'a bas.',
        goster: '👁️ Yayın penceresi önde. İşin bitince ⬇️ Arkaya al; küçültme.',
      }[islem]);
    } else {
      log('⚠️ Yayın penceresi bulunamadı. Önce 🎥 Yayın penceresini aç.', 'warn');
    }
  });
}
function placeStreamWindow(waitSec) {
  // Varsayılan: ekranda ama en arkada (yayında doğrulandı). Ekran dışı sadece ayarda açıkça istenirse.
  streamWindow(config.yayinPenceresiGizli === true ? 'gizle' : 'arkada', waitSec);
}

function launch(args) {
  try { spawn('cmd', ['/c', 'start', '', ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* yoksay */ }
}

function openBrowsers() {
  launch([`http://127.0.0.1:${port}/panel`]);
  // config.json'da "oyunPenceresiAc": true ise yayın penceresi de program açılınca kendiliğinden açılır.
  // Biraz beklenir: önceden açık kalmış yayın penceresi yeniden bağlanırsa ikinci bir pencere açılmasın.
  if (config.oyunPenceresiAc) setTimeout(openStreamWindow, 4000);
}

/**
 * Yayın penceresi: oyun tam ekran ve yan yatık açılır (1920×1080 ekrana birebir sığar).
 * LIVE Studio'da "Pencere yakalama" ile alınıp saat yönünde 90° döndürülür: net ve akıcı.
 * Bağlantı kaynağı oyunu gizli pencerede açtığı için tarayıcı onu saniyede ~8 kareye kısıyor; bu pencere görünür olduğu için kısılmaz.
 */
function openStreamWindow() {
  if ([...games].some((g) => g.mode === 'yan')) { // zaten açık: küçültülmüşse geri aç, yerine koy
    placeStreamWindow(0);
    return false;
  }
  setTimeout(() => placeStreamWindow(20), 1500); // açılınca tam 1920×1080 yap ve (ayara göre) ekranın dışına al
  launch([
    'msedge',
    `--app=http://127.0.0.1:${port}/?yan=1`,
    '--start-fullscreen',
    '--autoplay-policy=no-user-gesture-required',
    // Üstüne başka pencere gelse de çizim durmasın (LIVE Studio yakalamaya devam etsin)
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    `--user-data-dir=${path.join(DATA_DIR, 'oyun-penceresi')}`,
    '--no-first-run',
  ]);
  return true;
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(sig, () => { saveSync(); process.exit(0); });
}
process.on('exit', saveSync);
process.on('unhandledRejection', (e) => console.error('⚠️  Beklenmeyen hata:', e?.message || e));
process.on('uncaughtException', (e) => console.error('⚠️  Beklenmeyen hata:', e?.message || e));
