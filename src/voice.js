'use strict';

/**
 * Sesli karşılama: "Hoş geldin Ayşe!" gibi kısa cümleleri seslendirir.
 *  - Ücretsiz (varsayılan): oyun penceresindeki Edge cümleyi kendi Türkçe sesiyle okur (Web Speech API); burada iş yok.
 *  - ElevenLabs: ses burada üretilir, data/ses klasöründe saklanır; aynı cümle (aynı ses ve modelle) bir daha üretilmez.
 * Anahtar yalnızca config.json'da durur ve yalnızca api.elevenlabs.io'ya gönderilir.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.ELEVENLABS_API || 'https://api.elevenlabs.io/v1/text-to-speech';
const API_ROOT = API.replace(/\/text-to-speech\/?$/, ''); // .../v1 (hesap / kota sorgusu için)
const KOTA_BEKLEME_MS = 10 * 60_000;
const nf = new Intl.NumberFormat('tr-TR');

/**
 * ElevenLabs hatasını anlaşılır Türkçeye çevirir. ElevenLabs kota bitince de, şüpheli kullanımda da 401 döndürür;
 * sadece koda bakıp "anahtar geçersiz" demek yanıltıcı olur (yayıncı çalışan anahtarı değiştirir).
 *  kalici: anahtar değişene kadar tekrar denemenin anlamı yok · kota: bir süre sonra tekrar denenebilir
 */
function sebep(status, body) {
  const d = body && typeof body.detail === 'object' && body.detail ? body.detail : {};
  const code = String(d.status || d.code || '');
  const msg = String(d.message || (body && typeof body.detail === 'string' ? body.detail : '') || '');
  if (code === 'api_key_id_used_as_api_key' || /API key ID used/i.test(msg)) {
    return { kalici: true, text: "anahtar yanlış: kaydedilen şey Key ID. ElevenLabs'te yeni anahtar oluştur, 'sk_' ile başlayan gizli anahtarı kopyala" };
  }
  if (code === 'quota_exceeded' || status === 402 || /quota|credits? remaining/i.test(msg)) {
    return { kota: true, text: 'kredi bitti (ElevenLabs aylık kotası doldu; yenilenince ya da plan yükseltince çalışır)' };
  }
  if (code === 'detected_unusual_activity' || /unusual activity/i.test(msg)) {
    return { kalici: true, text: 'ElevenLabs ücretsiz kullanımı engelledi (VPN ya da çok hesap şüphesi); ücretli plan gerekebilir' };
  }
  if (code === 'voice_not_found' || /voice.{0,30}not (be )?found/i.test(msg)) {
    return { text: 'seçilen ses bu hesapta yok, panelden başka bir ses seç' };
  }
  if (code === 'missing_permissions') {
    return { kalici: true, text: "anahtarda 'Text to Speech' izni kapalı; ElevenLabs'te anahtarı düzenleyip izni aç" };
  }
  if (status === 401 || code === 'invalid_api_key') return { kalici: true, text: 'anahtar geçersiz (silinmiş ya da yanlış kopyalanmış)' };
  if (status === 429) return { text: 'çok sık istek; biraz sonra yine dener' };
  return { text: `HTTP ${status}${msg ? `: ${msg.slice(0, 100)}` : ''}` };
}

// ElevenLabs'in herkese açık hazır sesleri (Flash v2.5 modeliyle Türkçe konuşurlar)
const VOICES = [
  { id: 'JBFqnCBsd6RMkjVDRZzb', ad: 'George (erkek, sıcak)' },
  { id: 'pNInz6obpgDQGcFmaJgB', ad: 'Adam (erkek, tok)' },
  { id: '21m00Tcm4TlvDq8ikWAM', ad: 'Rachel (kadın, sakin)' },
  { id: 'EXAVITQu4vr4xnSDxMaL', ad: 'Sarah (kadın, genç)' },
];
// kaynak: 'tarayici' = ücretsiz, oyun penceresindeki Edge kendi Türkçe sesiyle okur (Microsoft Emel / Ahmet Online (Natural),
//         Tolga); anahtar, kredi, kota yok · 'eleven' = ElevenLabs (çalışmazsa karşılama susmasın diye ücretsiz sese geçer)
// tarayiciSesi: Edge sesinin adı ('' = en iyi Türkçe ses kendiliğinden seçilir)
const VOICE_DEFAULTS = { acik: false, kaynak: 'tarayici', tarayiciSesi: '', anahtar: '', ses: VOICES[0].id, model: 'eleven_flash_v2_5' };

/** İsmi sesli okunacak hale getirir: emoji, sayı ve semboller atılır, "_" "." "-" boşluk olur; en fazla 3 kelime, 24 harf. */
function speakableName(name) {
  const s = String(name || '')
    .normalize('NFC')
    .replace(/[_.\-]+/g, ' ')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = s.split(' ').filter((w) => Array.from(w).length >= 2).slice(0, 3);
  return Array.from(words.join(' ')).slice(0, 24).join('').trim();
}

/** Hoş geldin cümlesi: tek kişi adıyla, kalabalıkta ilk iki ad + "ve N kişi daha". Kısa tutulur (kota). */
function welcomeText(people = [], more = 0) {
  const one = people.length === 1 && !more;
  const names = people.map((p) => speakableName(p.name)).filter(Boolean);
  if (one) {
    const n = names[0] ? ` ${names[0]}` : '';
    return people[0].back ? `Tekrar hoş geldin${n}!` : `Hoş geldin${n}!`;
  }
  const list = names.slice(0, 2);
  const rest = people.length + more - list.length;
  if (!list.length) return 'Hoş geldiniz!';
  if (rest > 0) return `Hoş geldiniz ${list.join(', ')} ve ${rest} kişi daha!`;
  return `Hoş geldiniz ${list.join(' ve ')}!`;
}

class Voice {
  /**
   * @param {string} dir    seslerin saklandığı klasör (data/ses)
   * @param {() => object} getCfg  config.seslendirme'yi döndürür (anahtar, ses, model)
   */
  constructor(dir, getCfg) {
    this.dir = dir;
    this.getCfg = getCfg;
    this.queue = Promise.resolve(); // istekler sırayla gider, aynı anda yığılmaz
    this.clock = Date.now;
    // Yanlış anahtar / kota bitti: her yeni gelende boşuna istek atılmasın (anahtar değişince ya da süre dolunca tekrar dener)
    this.blocked = null;            // { key, until, reason }
    this.durum = null;              // panelde gösterilir: { ok, text, at }
    this.onDurum = null;            // durum değişince (panel güncellensin)
    this.onHata = null;             // ElevenLabs çalışmadı (ücretsiz sese geçildi): panele uyarı
  }

  setDurum(ok, text) {
    const changed = !this.durum || this.durum.ok !== ok || this.durum.text !== text;
    this.durum = { ok, text, at: this.clock() };
    if (changed && this.onDurum) this.onDurum(this.durum);
  }

  fileFor(text, cfg) {
    const h = crypto.createHash('sha1').update(`${cfg.ses}|${cfg.model}|${text}`).digest('hex').slice(0, 16);
    return { name: `${h}.mp3`, full: path.join(this.dir, `${h}.mp3`) };
  }

  /**
   * Cümleyi sese çevirir; önbellekte varsa oradan. Oyunun çalacağı adresi ("/ses/....mp3") döndürür.
   * force: paneldeki ▶️ Dene — anahtar engelliyken de bir kez dener.
   */
  synth(text, { force = false } = {}) {
    const cfg = { ...VOICE_DEFAULTS, ...this.getCfg() };
    if (!cfg.anahtar) return Promise.reject(new Error('ElevenLabs anahtarı yok'));
    if (!text) return Promise.resolve(null);
    const f = this.fileFor(text, cfg);
    if (fs.existsSync(f.full)) return Promise.resolve(`/ses/${f.name}`);
    const b = this.blocked;
    if (!force && b && b.key === cfg.anahtar && this.clock() < b.until) return Promise.reject(new Error(b.reason));
    const run = this.queue.then(() => this.fetchTo(text, cfg, f));
    this.queue = run.catch(() => {});
    return run;
  }

  async fetchTo(text, cfg, f) {
    if (fs.existsSync(f.full)) return `/ses/${f.name}`;
    const res = await fetch(`${API}/${encodeURIComponent(cfg.ses)}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': cfg.anahtar, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: cfg.model, language_code: 'tr' }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const s = sebep(res.status, body);
      const reason = `ElevenLabs: ${s.text}`;
      if (s.kalici || s.kota) this.blocked = { key: cfg.anahtar, until: s.kalici ? Infinity : this.clock() + KOTA_BEKLEME_MS, reason };
      this.setDurum(false, s.text);
      throw new Error(reason);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100) throw new Error('ElevenLabs: boş ses döndü');
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(f.full, buf);
    this.blocked = null;
    if (!this.durum || !this.durum.ok) this.setDurum(true, 'ses üretiliyor');
    return `/ses/${f.name}`;
  }

  /**
   * Oyun ekranına gidecek ses mesajı. Ücretsiz kaynak seçiliyse, anahtar yoksa ya da ElevenLabs çalışmazsa
   * oyun ekranı cümleyi Edge'in Türkçe sesiyle kendisi okur ({ tts: true }): karşılama hiç susmaz.
   * force: paneldeki ▶️ Dene (ElevenLabs engelliyken de bir kez dener).
   */
  async mesaj(text, { force = false } = {}) {
    const cfg = { ...VOICE_DEFAULTS, ...this.getCfg() };
    const ucretsiz = { t: 'voice', text, music: true, tts: true, ses: String(cfg.tarayiciSesi || '') };
    if (cfg.kaynak !== 'eleven' || !cfg.anahtar) return ucretsiz;
    try {
      const url = await this.synth(text, { force });
      return url ? { t: 'voice', url, text, music: true } : ucretsiz;
    } catch (e) {
      if (this.onHata) this.onHata(e);
      return ucretsiz;
    }
  }

  /** Anahtarı dener (kredi harcamaz): çalışıyor mu, hangi plan, kaç kredi kaldı. Sonucu panel durumuna da yazar. */
  async kontrol() {
    const cfg = { ...VOICE_DEFAULTS, ...this.getCfg() };
    if (!cfg.anahtar) { this.durum = null; return { ok: false, text: 'anahtar yok' }; }
    const res = await fetch(`${API_ROOT}/user/subscription`, { headers: { 'xi-api-key': cfg.anahtar }, signal: AbortSignal.timeout(10_000) });
    const body = await res.json().catch(() => ({}));
    let r;
    if (res.ok) {
      const limit = Number(body.character_limit) || 0;
      const kalan = Math.max(0, limit - (Number(body.character_count) || 0));
      r = { ok: kalan > 0, kalan, limit, plan: String(body.tier || '') };
      r.text = kalan > 0 ? `çalışıyor: ${nf.format(kalan)} / ${nf.format(limit)} kredi kaldı${r.plan ? ` (${r.plan})` : ''}`
        : `kredi bitti: ${nf.format(limit)} kredinin hepsi kullanılmış${r.plan ? ` (${r.plan})` : ''}`;
    } else if ((body.detail && body.detail.status) === 'missing_permissions') {
      r = { ok: true, kalan: null, text: 'anahtar kabul edildi (kalan krediyi okuma izni kapalı)' }; // ses izni ayrı, açık olabilir
    } else {
      r = { ok: false, text: sebep(res.status, body).text };
    }
    if (r.ok) this.blocked = null;
    this.setDurum(r.ok, r.text);
    return r;
  }
}

module.exports = { Voice, VOICES, VOICE_DEFAULTS, speakableName, welcomeText, sebep };
