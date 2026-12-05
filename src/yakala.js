'use strict';

/**
 * 🎯 Admini yakala ("Beni yakala"nın ilk hali).
 * Yayıncı panelden başlatır. Akvaryuma yayıncının adıyla altın bir balık gelir ve kaçar.
 * İzleyiciler kovalar: her beğeni 1 adım, "!yakala" yorumu 10 adım (5 sn'de bir). İlk 50 adıma ulaşan yakalar,
 * ödül kilosunu kazanır. Süre biterse admin kaçar. Botlar ve balığı olmayanlar kovalayamaz.
 * Hiçbir yazı hediye istemez.
 */

const YAKALA_DEFAULTS = { saniye: 60, adim: 50, yorumAdim: 10, yorumBekleme: 5, odulKg: 30 };
const ILERLEME_MS = 250; // ekrana ilerleme en fazla saniyede 4 kez gider
const GOSTERILEN = 5;    // ekranda en öndeki 5 kovalayan

class Yakala {
  constructor(logic, getCfg = () => ({}), getAdmin = () => '') {
    this.logic = logic;
    this.getCfg = getCfg;
    this.getAdmin = getAdmin;
    this.tur = null;
  }

  ayar() {
    const c = { ...YAKALA_DEFAULTS, ...(this.getCfg() || {}) };
    for (const k of Object.keys(YAKALA_DEFAULTS)) c[k] = Math.max(1, Number(c[k]) || YAKALA_DEFAULTS[k]);
    return c;
  }

  aktif() { return !!this.tur; }

  baslat(now = Date.now()) {
    if (this.tur) return { ok: false, out: [], reason: 'Tur zaten sürüyor.' };
    const c = this.ayar();
    const name = String(this.getAdmin() || '').replace(/^@+/, '').trim() || 'Admin';
    this.tur = { basla: now, bitis: now + c.saniye * 1000, adim: new Map(), yorum: new Map(), degisti: false, sonIlerleme: 0, c };
    const out = [{ t: 'yakala', durum: 'basla', until: this.tur.bitis, saniye: c.saniye, adim: c.adim, odulKg: c.odulKg, admin: { name } }];
    return { ok: true, out, saniye: c.saniye };
  }

  /** Her olaydan sonra çağrılır (gerçek ya da test). Yakalanırsa sonuç olaylarını döndürür. */
  note(ev, now = Date.now()) {
    const tur = this.tur;
    if (!tur || !ev || !ev.user || now >= tur.bitis) return [];
    const p = this.logic.players.get(String(ev.user.id || '').slice(0, 64));
    if (!p || p.bot || !p.hasFish) return [];
    let kazanc = 0;
    if (ev.type === 'like') {
      kazanc = Math.max(0, Math.min(1000, Math.floor(Number(ev.count) || 0)));
    } else if (ev.type === 'chat') {
      const text = String(ev.text || '').toLocaleLowerCase('tr-TR').trim();
      if (!text.startsWith('!yakala')) return [];
      const son = tur.yorum.get(p.id) || 0;
      if (now - son < tur.c.yorumBekleme * 1000) return [];
      tur.yorum.set(p.id, now);
      kazanc = tur.c.yorumAdim;
    }
    if (!kazanc) return [];
    const adim = (tur.adim.get(p.id) || 0) + kazanc;
    tur.adim.set(p.id, adim);
    tur.degisti = true;
    if (adim >= tur.c.adim) return this.yakalandi(p, now);
    return [];
  }

  yakalandi(p, now) {
    const L = this.logic;
    const c = this.tur.c;
    this.tur = null;
    const out = [];
    L.show(p, now, out, 'return');
    L.addPoints(p, c.odulKg * 10, out);
    L.boardIfChanged(out);
    out.push({ t: 'yakala', durum: 'yakalandi', kazanan: L.view(p), odulKg: c.odulKg });
    out.push({ t: 'toast', icon: '🎯', text: `${p.name} admini yakaladı! +${c.odulKg} kg`, kind: 'yakala', id: p.id });
    return out;
  }

  liste(n = GOSTERILEN) {
    const tur = this.tur;
    if (!tur) return [];
    return [...tur.adim.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([id, adim]) => {
        const p = this.logic.players.get(id);
        return { id, name: p ? p.name : id, oran: Math.min(100, Math.round((adim / tur.c.adim) * 100)) };
      });
  }

  tick(now = Date.now()) {
    const tur = this.tur;
    if (!tur) return [];
    if (now >= tur.bitis) {
      this.tur = null;
      return [
        { t: 'yakala', durum: 'kacti' },
        { t: 'toast', icon: '💨', text: 'Admin kaçtı! Bir dahaki sefere 😄', kind: 'yakala' },
      ];
    }
    if (tur.degisti && now - tur.sonIlerleme >= ILERLEME_MS) {
      tur.degisti = false;
      tur.sonIlerleme = now;
      return [{ t: 'yakala', durum: 'ilerle', liste: this.liste(), kalan: Math.ceil((tur.bitis - now) / 1000) }];
    }
    return [];
  }

  /** Panel ve yeni açılan oyun ekranı için: { kalan, onde } ya da tur yoksa null. */
  durum(now = Date.now()) {
    const tur = this.tur;
    if (!tur) return null;
    const [onde] = this.liste(1);
    return { kalan: Math.max(0, Math.ceil((tur.bitis - now) / 1000)), onde: onde || null };
  }

  /** Yeni açılan oyun ekranı turu kaldığı yerden göstersin. */
  ekran(now = Date.now()) {
    const tur = this.tur;
    if (!tur) return null;
    const name = String(this.getAdmin() || '').replace(/^@+/, '').trim() || 'Admin';
    return { until: tur.bitis, saniye: Math.ceil((tur.bitis - now) / 1000), adim: tur.c.adim, odulKg: tur.c.odulKg, admin: { name }, liste: this.liste() };
  }
}

module.exports = { Yakala, YAKALA_DEFAULTS };
