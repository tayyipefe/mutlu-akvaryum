/* Mutlu Akvaryum CANLI — yayın paneli */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const nf = new Intl.NumberFormat('tr-TR');
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const proxied = (u) => (!u ? '' : /^https?:/i.test(u) ? '/img?u=' + encodeURIComponent(u) : u);

  let ws = null;
  let build = null; // programdaki ekran dosyalarının sürümü
  let hud = null;
  let giftImages = {};
  let settings = {};

  // ------------------------------------------------------------------ sahte izleyiciler
  const NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Emre', 'Elif', 'Burak', 'Defne', 'Can', 'Ece', 'Mert',
    'Selin', 'Kerem', 'İrem', 'Arda', 'Nehir', 'Yusuf', 'Duru', 'Efe', 'Asya', 'Kuzey',
    'Ada', 'Ömer', 'Lara', 'Deniz', 'Eylül', 'Poyraz', 'Mira', 'Aras', 'Beren', 'Atlas'];
  const DECOR = ['', '', '', ' ✨', ' 🌸', ' ⚡', ' 🐟', ' 💫'];
  const slug = (s) => s.toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '');
  const fakeUsers = NAMES.map((n, i) => ({ id: `${slug(n)}_${(i * 37) % 90 + 10}`, name: n + DECOR[i % DECOR.length], avatar: '' }));
  const PHRASES = ['merhaba 👋', 'çok tatlı balıklar', 'balığım nerede?', 'hadi büyü!', 'yem atın 😂', 'köpek balığı olacağım',
    'selam herkese', 'kalkan lazım bana', 'ahahaha', '❤️❤️❤️', 'balina gelsin!', 'kim en büyük?', 'beni yemeyin lütfen',
    'ilk kez izliyorum', 'süper yayın', 'disko disko 🪩'];

  // ------------------------------------------------------------------ yayındaki gerçek izleyiciler
  let realViewers = []; // sunucudan: en yeni en başta

  function fillUserSelect() {
    const sel = $('#simUser');
    const prev = sel.value;
    const real = realViewers.map((v) => `<option value="real:${esc(v.id)}">${v.fish ? '🐟 ' : ''}${esc(v.name)} (@${esc(v.id)})</option>`).join('');
    sel.innerHTML = (real ? `<optgroup label="📡 Yayındaki izleyiciler (gerçek)">${real}</optgroup>` : '')
      + '<optgroup label="🧪 Sahte test izleyicileri"><option value="__random">🎲 Rastgele sahte izleyici</option>'
      + fakeUsers.slice(0, 12).map((u) => `<option value="${esc(u.id)}">${esc(u.name)} (@${esc(u.id)})</option>`).join('')
      + '<option value="__custom">✏️ Özel isim…</option></optgroup>';
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    sel.onchange = () => {
      $('#simCustom').style.display = sel.value === '__custom' ? '' : 'none';
      updateMode();
    };
    updateMode();
  }
  function currentUser() {
    const v = $('#simUser').value;
    if (v.startsWith('real:')) {
      const r = realViewers.find((x) => `real:${x.id}` === v);
      if (r) return { id: r.id, name: r.name, avatar: r.avatar, real: true, fish: r.fish, kg: r.kg };
    }
    if (v === '__custom') {
      const n = $('#simCustom').value.trim() || 'Misafir';
      return { id: slug(n) || 'misafir', name: n, avatar: '' };
    }
    return fakeUsers.find((u) => u.id === v) || pick(fakeUsers);
  }
  function selectViewer(id) {
    const sel = $('#simUser');
    sel.value = `real:${id}`;
    if (sel.value !== `real:${id}`) { fillUserSelect(); sel.value = `real:${id}`; }
    $('#simCustom').style.display = 'none';
    updateMode();
  }
  function updateMode() {
    const u = currentUser();
    const real = !!u.real;
    document.body.classList.toggle('real-mode', real);
    const box = $('#modeBox');
    box.className = `mode ${real ? 'real' : 'test'}`;
    box.innerHTML = real
      ? `🎁 <b>Destek modu: ${esc(u.name)}</b> ${u.fish ? `(balığı ${nf.format(u.kg)} kg)` : '(henüz balığı yok)'} — düğmeler onun balığına destek olur. Ekranda hediye atmış gibi görünmez, sadece olan yazar (ör. "${esc(u.name)} +1 kg · Yem yağmuru!").`
      : '🧪 <b>Test modu:</b> sahte izleyici. Yaptıkların sadece deneme içindir.';
    document.querySelectorAll('.vchip').forEach((c) => c.classList.toggle('sel', real && c.dataset.id === u.id));
  }
  function renderViewers(list) {
    realViewers = Array.isArray(list) ? list : [];
    const box = $('#viewerChips');
    box.innerHTML = realViewers.length ? '' : '<span class="hint">Yayındaki izleyiciler burada görünecek.</span>';
    for (const v of realViewers.slice(0, 10)) {
      const b = document.createElement('button');
      b.className = 'vchip';
      b.dataset.id = v.id;
      const ini = esc((Array.from(v.name || '?')[0] || '?').toLocaleUpperCase('tr-TR'));
      b.innerHTML = (v.avatar ? `<img src="${esc(proxied(v.avatar))}" alt="">` : `<span class="ini">${ini}</span>`)
        + `<span>${esc(v.name)}</span>${v.fish ? `<small>🐟 ${nf.format(v.kg)}</small>` : ''}`;
      const img = b.querySelector('img');
      if (img) img.onerror = () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'ini', textContent: Array.from(v.name || '?')[0] || '?' })); };
      b.onclick = () => selectViewer(v.id);
      box.append(b);
    }
    // Liste sık güncellenir; açık duran açılır menüyü kapatmamak için sadece kişiler değişince yeniden kur
    const sig = realViewers.map((v) => `${v.id}|${v.name}|${v.fish ? 1 : 0}`).join(',');
    if (sig !== lastViewerSig && document.activeElement !== $('#simUser')) {
      lastViewerSig = sig;
      fillUserSelect();
    } else {
      updateMode();
    }
  }
  let lastViewerSig = '';
  const support = (action, extra = {}) => {
    const u = currentUser();
    if (!u.real) return;
    send({ t: 'support', userId: u.id, action, ...extra });
  };

  // ------------------------------------------------------------------ sunucuya gönder
  function send(m) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  }
  const sim = (ev) => send({ t: 'sim', ev });

  function simGift(g, user, combo) {
    if (user.real) { // gerçek izleyiciye destek: hediye atmış gibi gösterilmez
      send({ t: 'support', userId: user.id, action: 'gift', gift: g.ad, count: combo ? 5 : 1 });
      return;
    }
    const gift = { id: `test-${g.ad}`, name: g.ad, coins: g.jeton, streakable: !!combo, image: giftImages[g.ad] || '' };
    if (!combo) {
      sim({ type: 'gift', user, gift, repeatCount: 1, repeatEnd: true });
      return;
    }
    // Gerçek TikTok kombosu gibi: 1,2,3,4,5 ve sonunda "bitti" olayı
    const groupId = String(Date.now());
    let i = 0;
    const tick = () => {
      i += 1;
      sim({ type: 'gift', user, gift, repeatCount: i, repeatEnd: false, groupId });
      if (i < 5) setTimeout(tick, 220);
      else setTimeout(() => sim({ type: 'gift', user, gift, repeatCount: 5, repeatEnd: true, groupId }), 400);
    };
    tick();
  }
  function simLikes(user, total) {
    if (user.real) { send({ t: 'support', userId: user.id, action: 'likes', count: total }); return; }
    let left = total;
    let delay = 0;
    while (left > 0) { // TikTok beğenileri 15'lik paketler halinde gönderir
      const n = Math.min(15, left);
      left -= n;
      setTimeout(() => sim({ type: 'like', user, count: n }), delay);
      delay += 120;
    }
  }

  function renderGiftButtons() {
    if (!hud) return;
    const box = $('#giftButtons');
    box.innerHTML = '';
    for (const g of hud.gifts) {
      const b = document.createElement('button');
      b.className = 'gbtn';
      const img = giftImages[g.ad];
      b.innerHTML = `<span class="ic">${img ? `<img src="${esc(proxied(img))}" alt="">` : esc(g.emoji)}</span>`
        + `<span><b>${esc(g.tr)}</b><small><i>${nf.format(g.jeton)} 🪙</i> · ${esc(g.aciklama)}</small></span>`;
      b.onclick = () => simGift(g, currentUser(), $('#combo').checked);
      box.append(b);
    }
  }

  // ------------------------------------------------------------------ kalabalık modu
  let crowdTimer = null;
  function weightedGift() {
    const gs = hud.gifts;
    const weights = gs.map((g) => 1 / Math.max(1, g.jeton) ** 0.8);
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < gs.length; i++) { r -= weights[i]; if (r <= 0) return gs[i]; }
    return gs[0];
  }
  function crowdTick() {
    if (!hud) return;
    const u = pick(fakeUsers);
    const r = Math.random();
    if (r < 0.5) sim({ type: 'like', user: u, count: 1 + Math.floor(Math.random() * 15) });
    else if (r < 0.7) sim({ type: 'chat', user: u, text: pick(PHRASES) });
    else if (r < 0.86) simGift(weightedGift(), u, Math.random() < 0.3);
    else if (r < 0.9) sim({ type: 'chat', user: u, text: `!ye @${pick(fakeUsers.filter((x) => x !== u)).id}` });
    else if (r < 0.95) sim({ type: 'join', user: u });
    else if (r < 0.98) sim({ type: 'follow', user: u });
    else sim({ type: 'share', user: u });
  }
  // 👥 Kalabalık modu, yayıncı istediği zaman açar:
  //  - yayın kapalıyken: deneme hali, 30 sahte izleyici beğenir, yazar, hediye atar (sadece bu bilgisayarda deneme)
  //  - yayın açıkken: güvenli hal, sunucudaki isimsiz dekor balıklar yüzer; konuşmaz, hediye / takip / paylaşım göstermez.
  //    Gerçek izleyicilere sahte hediye göstermek yanıltıcı olur.
  const CROWD_MS = { cokyavas: 6000, yavas: 2500, orta: 1200, hizli: 350 };
  let isLive = false;
  let botsAcik = false;
  function setCrowd(on) {
    clearInterval(crowdTimer);
    crowdTimer = null;
    $('#crowd').checked = !!on;
    const speed = $('#crowdSpeed').value;
    if (isLive) {
      send({ t: 'bots', on: !!on, speed });
    } else {
      if (botsAcik) send({ t: 'bots', on: false, speed });
      if (on) crowdTimer = setInterval(crowdTick, CROWD_MS[speed] || CROWD_MS.yavas);
    }
  }
  $('#crowd').onchange = (e) => setCrowd(e.target.checked);
  $('#crowdSpeed').onchange = () => { if ($('#crowd').checked) setCrowd(true); };
  // "Yayın yok" sadece bağlanmamış / yayın kapalı / yayın bitti demektir. Bağlanırken, bağlantı koptuğunda ya da hata
  // varken yayın sürüyor olabilir: kalabalık modu deneme haline KENDİLİĞİNDEN geçmez (sunucu da deneme olaylarını reddeder).
  const YAYINSIZ = ['idle', 'offline', 'ended'];
  function updateCrowdForLive(state) {
    const live = !YAYINSIZ.includes(state);
    const degisti = live !== isLive;
    isLive = live;
    $('#crowdNote').innerHTML = live
      ? '🟢 <b>Yayın açık — güvenli hal:</b> akvaryuma isimsiz <b>dekor balıklar</b> gelir ve yüzer (denizanası gibi süs). Üstlerinde isim yok, konuşmazlar, izleyici taklidi yapmazlar; hediye, takip, paylaşım göstermez, sıralamaya girmezler. İzleyici arttıkça azalırlar.'
      : '🧪 <b>Yayın kapalı — deneme hali:</b> 30 sahte izleyici beğenir, yazar, hediye atar. Deneme olayları kayda yazılır; gerçek yayından önce Gelişmiş → 🧹 Bütün sahte izleyicileri sil.';
    if (live && !crowdTimer) $('#crowd').checked = botsAcik; // panel yayın sırasında yenilenince doğru durum görünsün
    if (!degisti || !$('#crowd').checked) return;
    if (live) {
      setCrowd(true); // deneme hali → güvenli hal (🤖 balıklar)
      log('👥 Yayın açık: kalabalık modu güvenli hale geçti (isimsiz dekor balıklar, sahte izleyici ve hediye yok).', 'info');
    } else {
      setCrowd(false); // yayın kapandı: deneme kendiliğinden başlamaz, istersen yeniden açarsın
      log('👥 Yayın kapandı: kalabalık modu kapatıldı. Deneme için yeniden açabilirsin.', 'info');
    }
  }
  updateCrowdForLive('idle');

  // ------------------------------------------------------------------ durum
  const STATES = {
    idle: ['Bağlı değil', ''],
    connecting: ['Bağlanıyor…', 'amber'],
    connected: ['Bağlı ✓', 'green'],
    offline: ['Yayın kapalı — bekleniyor', 'amber'],
    disconnected: ['Bağlantı koptu — tekrar deneniyor', 'amber'],
    ended: ['Yayın bitti — bekleniyor', 'amber'],
    error: ['Hata', 'red'],
  };
  function renderStatus(p) {
    const s = p.status || {};
    updateCrowdForLive(s.state);
    const [text, color] = STATES[s.state] || [s.state || '?', ''];
    for (const id of ['#hdrDot', '#stDot']) $(id).className = `dot ${color}`;
    $('#hdrText').textContent = s.state === 'connected' ? `@${s.username} bağlı` : text;
    $('#stText').textContent = text;
    $('#stMsg').textContent = s.message
      || (s.state === 'connected' ? `@${s.username} yayınındaki hediyeler, beğeniler ve yorumlar oyuna akıyor.` : 'Kullanıcı adını yazıp "Bağlan"a bas. Yayın kapalıysa açılınca kendiliğinden bağlanır.');
    $('#btnConnect').textContent = ['connected', 'connecting', 'offline', 'disconnected', 'ended'].includes(s.state) ? 'Yeniden bağlan' : 'Bağlan';
    const se = p.session || {};
    $('#sViewers').textContent = nf.format(s.viewers || 0);
    $('#hdrViewers').textContent = nf.format(s.viewers || 0);
    $('#sCoins').textContent = nf.format(se.coins || 0);
    $('#sLikes').textContent = nf.format(se.likes || 0);
    $('#sComments').textContent = nf.format(se.comments || 0);
    $('#sFish').textContent = nf.format(p.stats?.onScreen || 0);
    $('#gameCount').textContent = String(p.games ?? 0);
    $('#noGameWarn').style.display = p.games ? 'none' : 'block';
    $('#multiGameCount').textContent = String(p.games ?? 0);
    $('#multiGameWarn').style.display = p.games > 1 ? 'block' : 'none';
    // Her oyun ekranının akıcılığı: 45 FPS altı kasma sayılır
    const perf = (p.gamesPerf || []).filter(Boolean);
    $('#gameFps').textContent = perf.length ? ` · ${perf.map((x) => x.fps).join(' / ')} FPS` : '';
    $('#gameBadge').classList.toggle('bad', perf.some((x) => x.fps < 45) || p.games > 1);
    $('#gameBadge').title = perf.map((x, i) => `Ekran ${i + 1}${x.mode === 'yan' ? ' (yayın penceresi)' : ''}: ${x.fps} FPS · ${x.w}×${x.h} · bir kare ${x.draw} ms · 5 sn'de ${x.slow} takılma (en uzun ${x.worst} ms)`).join('\n');
    const parts = [p.king
      ? `👑 Kral: <b>${esc(p.king.name)}</b> (${nf.format(p.king.coins)} jeton)`
      : '👑 Henüz kral yok — ilk hediyeyi atan kral olur'];
    document.body.classList.toggle('boss-on', !!p.boss);
    if (p.boss) parts.push(`🐙 Ahtapot savaşıyor: <b>${nf.format(Math.max(0, p.boss.hp))} / ${nf.format(p.boss.maxHp)}</b> can`);
    const y = p.yakala;
    if (y) parts.push(`🎯 Admin kaçıyor: <b>${nf.format(y.kalan)} sn</b>${y.onde ? ` · önde <b>${esc(y.onde.name)}</b> %${y.onde.oran}` : ' · henüz kovalayan yok'}`);
    $('#btnYakala').classList.toggle('aktif', !!y);
    $('#momentStatus').innerHTML = parts.join('<br>');
    renderCiftler(p.ciftler);
  }
  // 💞 Sevgililer: çiftler ve "Ayır" düğmesi (taciz / trol durumunda yayıncı ayırabilir)
  let ciftSig = '';
  function renderCiftler(list) {
    if (!Array.isArray(list)) return;
    const sig = list.map((c) => `${c.a.id}|${c.b.id}|${c.a.name}|${c.b.name}`).join(',');
    if (sig === ciftSig) return;
    ciftSig = sig;
    const ul = $('#ciftListe');
    ul.innerHTML = list.length ? '' : '<li class="bos">Henüz çift yok. İki izleyici birbirine <code>!@isim</code> yazınca burada görünür.</li>';
    for (const c of list) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="kalp">${esc(c.kalp)}</span><span class="ad">${esc(c.a.name)} <small>&amp;</small> ${esc(c.b.name)}</span>`;
      const b = document.createElement('button');
      b.className = 'danger';
      b.textContent = '💔 Ayır';
      b.onclick = () => { if (confirm(`${c.a.name} ile ${c.b.name} ayrılsın mı?`)) send({ t: 'ayir', id: c.a.id }); };
      li.append(b);
      ul.append(li);
    }
  }
  function renderSettings(st) {
    settings = st || settings;
    if (settings.username && !$('#username').value) $('#username').value = '@' + settings.username;
    $('#keyHint').textContent = settings.hasKey
      ? `✅ Kayıtlı anahtar: ${settings.keyHint} (değiştirmek için yenisini yapıştır)`
      : '⚠️ Henüz anahtar yok. TikTok bağlantısı ücretsiz Euler anahtarıyla çalışır (test düğmeleri anahtarsız da çalışır).';
    $('#sound').checked = settings.sound !== false;
    $('#kamera').checked = settings.kamera !== false;
    if (settings.bots) { // yayın açıkken kalabalık modunun güvenli hali sunucudaki 🤖 balıklardır
      botsAcik = !!settings.bots.on;
      if (isLive) {
        $('#crowd').checked = botsAcik;
        if (settings.bots.speed) $('#crowdSpeed').value = settings.bots.speed;
      }
    }
    if ('otoMod' in settings || 'autopilot' in settings) otoModGoster(settings.otoMod || (settings.autopilot ? 'normal' : 'kapali'));
    if (settings.duyuru) renderDuyuru(settings.duyuru);
    if (settings.voice) {
      const v = settings.voice;
      $('#voiceOn').checked = !!v.on;
      const sel = $('#voiceSel');
      sel.innerHTML = (v.voices || []).map((x) => `<option value="${esc(x.id)}">${esc(x.ad)}</option>`).join('');
      sel.value = v.ses;
      const d = v.durum;
      const hint = $('#voiceKeyHint');
      hint.textContent = !v.hasKey
        ? "⚠️ Henüz anahtar yok: elevenlabs.io → API Keys → Create; çıkan 'sk_' ile başlayan anahtarı buraya yapıştır."
        : `🔑 Kayıtlı anahtar: ${v.keyHint}${d ? ` — ${d.ok ? '✅' : '❌'} ${d.text}` : ''} (değiştirmek için yenisini yapıştır, silmek için boş bırakıp Kaydet)`;
      hint.style.color = d && !d.ok ? 'var(--red)' : '';
      // Ses kaynağı: ücretsiz Edge sesi / ElevenLabs
      const eleven = v.kaynak === 'eleven';
      $('#voiceKaynak').value = eleven ? 'eleven' : 'tarayici';
      $('#voiceElevenBox').style.display = eleven ? '' : 'none';
      $('#voiceTrBox').style.display = eleven ? 'none' : '';
      const kisa = (n) => String(n).replace(/^Microsoft\s+/i, '').replace(/\s+-\s+Turkish.*$/i, '');
      const list = Array.isArray(v.tarayiciSesleri) ? v.tarayiciSesleri : [];
      const tr = $('#voiceTr');
      tr.innerHTML = '<option value="">⭐ Otomatik (en iyi Türkçe ses)</option>'
        + list.map((x) => `<option value="${esc(x.name)}">${esc(kisa(x.name))}${/Natural/i.test(x.name) ? ' — doğal' : ''}</option>`).join('');
      if (v.tarayiciSesi && !list.some((x) => x.name === v.tarayiciSesi)) tr.add(new Option(`${kisa(v.tarayiciSesi)} (şu an bulunamadı)`, v.tarayiciSesi));
      tr.value = v.tarayiciSesi || '';
      const trHint = $('#voiceTrHint');
      trHint.style.color = '';
      if (v.tarayiciSesleri == null) trHint.textContent = 'Oyun penceresi henüz sesleri bildirmedi (yayın penceresi açık mı?).';
      else if (!list.length) {
        trHint.textContent = "⚠️ Oyun penceresinde Türkçe ses bulunamadı: Windows Ayarlar → Saat ve dil → Konuşma → Ses ekle → Türkçe.";
        trHint.style.color = 'var(--red)';
      } else trHint.textContent = `✅ ${list.length} Türkçe ses bulundu. "Doğal" olanlar (Emel, Ahmet) en iyisi; internet ister. ▶️ Dene ile dinle.`;
    }
    renderQuick();
  }

  function log(text, kind = 'info', at = Date.now(), userId = '') {
    const li = document.createElement('li');
    li.className = kind;
    const time = new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    li.innerHTML = `<time>${time}</time>${esc(text)}`;
    const box = $('#log');
    box.prepend(li);
    while (box.children.length > 250) box.lastElementChild.remove();
    if (kind === 'chat') addChat(text, at, true, userId);
    else if (kind === 'join') addJoin(text, at, userId, true);
  }

  // ------------------------------------------------------------------ yorumlar kutusu
  // Sunucu yorumu "💬 İsim: yazı" (testte başında 🧪) olarak gönderir; beğeni satırları arasında kaybolmasın diye ayrı kutu.
  const baseTitle = document.title;
  let unread = 0;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { unread = 0; document.title = baseTitle; }
  });
  function parseChat(text) {
    const s = String(text ?? '');
    const i = s.indexOf('💬 ');
    const rest = i >= 0 ? s.slice(i + '💬 '.length) : s;
    const j = rest.indexOf(': ');
    return { test: s.startsWith('🧪'), name: j > 0 ? rest.slice(0, j) : '', msg: j > 0 ? rest.slice(j + 2) : rest };
  }
  function addChat(text, at = Date.now(), fresh = false, userId = '') {
    const box = $('#chatFeed');
    box.querySelector('li.empty')?.remove();
    const c = parseChat(text);
    const li = document.createElement('li');
    li.className = [fresh ? 'new' : '', c.msg.startsWith('!') ? 'cmd' : '', c.test ? 'test' : ''].join(' ').trim();
    const time = new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    li.innerHTML = `<time>${time}</time><b>${c.test ? '🧪 ' : ''}${esc(c.name || '?')}</b><span>${esc(c.msg)}</span>`;
    li.title = 'Tıkla: bu izleyiciyi Destek bölümünde seç';
    li.onclick = () => {
      const v = (userId && realViewers.find((x) => x.id === userId)) || realViewers.find((x) => x.name === c.name);
      if (v) selectViewer(v.id);
      else log(`${c.name || 'Bu kişi'} şu an izleyici listesinde yok.`, 'warn');
    };
    box.prepend(li);
    while (box.children.length > 120) box.lastElementChild.remove();
    if (fresh && document.hidden) { unread += 1; document.title = `(${unread}) 💬 ${baseTitle}`; }
  }
  // Yayına yeni giren: yorumların arasında soluk bir satır ("👋 Ayşe yayına girdi"); tıklayınca Destek'te seçilir
  function addJoin(text, at = Date.now(), userId = '', fresh = false) {
    const box = $('#chatFeed');
    box.querySelector('li.empty')?.remove();
    const li = document.createElement('li');
    li.className = `join${fresh ? ' new' : ''}`;
    const time = new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    li.innerHTML = `<time>${time}</time><span>${esc(text)}</span>`;
    li.title = 'Yayına yeni girdi: adıyla selam ver! (Tıkla: Destek bölümünde seç)';
    li.onclick = () => { if (userId && realViewers.some((x) => x.id === userId)) selectViewer(userId); };
    box.prepend(li);
    while (box.children.length > 120) box.lastElementChild.remove();
  }
  function fillChats(list) {
    const box = $('#chatFeed');
    box.innerHTML = '';
    for (const c of list) {
      if (c.kind === 'join') addJoin(c.text, c.at, c.userId, false);
      else addChat(c.text, c.at, false, c.userId);
    }
    if (!box.children.length) box.innerHTML = '<li class="empty">Henüz yorum yok. İzleyiciler yazdıkça burada görünecek.</li>';
  }

  // ------------------------------------------------------------------ düğmeler
  $('#btnConnect').onclick = () => {
    const username = $('#username').value.trim();
    if (!username) { $('#username').focus(); log('Önce TikTok kullanıcı adını yaz.', 'warn'); return; }
    send({ t: 'connect', username, apiKey: $('#apiKey').value.trim() });
    $('#apiKey').value = '';
  };
  $('#btnDisconnect').onclick = () => send({ t: 'disconnect' });
  $('#btnForget').onclick = () => { if (confirm('Kayıtlı Euler API anahtarı silinsin mi?')) send({ t: 'forgetKey' }); };
  $('#showKey').onclick = () => { const i = $('#apiKey'); i.type = i.type === 'password' ? 'text' : 'password'; };
  $('#btnAnnounce').onclick = () => {
    const text = $('#announce').value.trim();
    if (text) { send({ t: 'announce', text }); $('#announce').value = ''; }
  };
  $('#announce').onkeydown = (e) => { if (e.key === 'Enter') $('#btnAnnounce').click(); };

  // ------------------------------------------------------------------ hazır duyurular (tek tıkla ekrana)
  // Sayılar sunucunun kurallarından gelir (settings.rules); gelmezse varsayılanlar kullanılır.
  const RULE_DEFAULTS = { need: 30, followKg: 5, shareKg: 2, idleMin: 10, eat: true };
  function quickTexts(r) {
    return [
      ['🐟 Balık nasıl gelir', `🐟 Balığın yok mu? ${nf.format(r.need)} beğeni at, balığın akvaryuma gelsin!`],
      ['💬 !balık', '💬 Yoruma !balık yaz: balığın ekrana gelip kaç kilo olduğunu söylesin!'],
      r.eat && ['😋 !ye @isim', '😋 Yoruma !ye @isim yaz: senden küçük balığı ısır, kilosunu kap!'],
      r.idleMin > 0 && ['⏳ Sessiz balık', `⏳ ${nf.format(r.idleMin)} dk sessiz kalan balık yüzüp gider. Yorum yaz ya da beğen, geri gelsin!`],
      r.followKg > 0 && ['💙 Takip', `💙 Takip edenin balığına +${nf.format(r.followKg)} kg!`],
      r.shareKg > 0 && ['🔁 Paylaşım', `🔁 Yayını paylaşana +${nf.format(r.shareKg)} kg ve ekranda kutlama! 🎉`],
      ['👋 Hoş geldin', '👋 Yeni gelenler hoş geldiniz! Beğenin, balığınız gelsin 🐠'],
      ['🏆 Zirve', '🏆 Sıralamada en büyük balıklar var. Bu akşam zirve kimin olacak?'],
      ['🐙 Ahtapot', '🐙 Dev Ahtapot geldi! Beğenilerle vurun, birlikte yenelim!', 'boss'],
    ].filter(Boolean);
  }
  let quickWait = null;
  function renderQuick() {
    const r = { ...RULE_DEFAULTS, ...(settings.rules || {}) };
    const box = $('#quickAnnounce');
    box.innerHTML = '';
    for (const [label, text, only] of quickTexts(r)) {
      const b = document.createElement('button');
      b.textContent = label;
      b.title = text;
      if (only === 'boss') b.className = 'quick-boss'; // sadece ahtapot ekrandayken görünür
      b.onclick = () => {
        if (quickWait) return; // art arda basılıp ekran doldurulmasın
        if (!ws || ws.readyState !== 1) { log('Programa bağlı değil, duyuru gitmedi.', 'warn'); return; }
        send({ t: 'announce', text });
        box.classList.add('sent');
        quickWait = setTimeout(() => { quickWait = null; box.classList.remove('sent'); }, 3000);
      };
      box.appendChild(b);
    }
  }
  $('#sound').onchange = (e) => send({ t: 'sound', on: e.target.checked });
  $('#kamera').onchange = (e) => send({ t: 'kamera', on: e.target.checked });
  $('#btnClear').onclick = () => send({ t: 'clearScreen' });
  $('#btnReset').onclick = () => {
    if (confirm('TÜM balıklar ve sıralama kalıcı olarak silinecek. Emin misin?')) send({ t: 'reset' });
  };
  $('#openGame').onclick = () => window.open('/', 'akvaryum', 'popup,width=540,height=960');
  $('#openStream').onclick = () => send({ t: 'openStream' });
  $('#hideStream').onclick = () => send({ t: 'streamWin', islem: 'arkada' });
  $('#showStream').onclick = () => send({ t: 'streamWin', islem: 'goster' });
  $('#btnHunt').onclick = () => send({ t: 'hunt' });
  $('#btnKing').onclick = () => send({ t: 'showKing' });
  $('#btnNewSession').onclick = () => {
    if (confirm('Yeni yayın: kral ve VIP renkleri sıfırlansın mı? (Balıklar ve kilolar kalır.)')) send({ t: 'newSession' });
  };

  document.querySelectorAll('[data-like]').forEach((b) => { b.onclick = () => simLikes(currentUser(), Number(b.dataset.like)); });
  // Takip / paylaşım / yorum gerçek izleyici adına yapılamaz (kimsenin adına konuşmayalım)
  const testOnly = (fn) => () => { const u = currentUser(); if (!u.real) fn(u); };
  $('#simFollow').onclick = testOnly((u) => sim({ type: 'follow', user: u }));
  $('#simShare').onclick = testOnly((u) => sim({ type: 'share', user: u }));
  $('#simJoin').onclick = testOnly((u) => sim({ type: 'join', user: u }));
  $('#btnChat').onclick = testOnly((u) => {
    const text = $('#chat').value.trim();
    if (!text) return;
    sim({ type: 'chat', user: u, text });
    $('#chat').value = '';
  });
  $('#supFish').onclick = () => support('fish');
  $('#supShield').onclick = () => support('shield');
  $('#supSpot').onclick = () => support('spotlight');
  $('#supKill').onclick = () => { // yayıncının öldürme yetkisi
    const u = currentUser();
    if (!u.real) return;
    if (!u.fish) { log(`💀 ${u.name}: öldürülecek balığı yok.`, 'warn'); return; }
    const need = hud?.likesToSpawn || 30;
    if (confirm(`${u.name} adlı izleyicinin balığı öldürülsün mü?\n\nKilosu sıfırlanır; yeniden ${need} beğeniyle başlar.`)) send({ t: 'kill', userId: u.id });
  };
  $('#testKill').onclick = () => { // panelin sahte test izleyicisi: her şeyiyle silinir
    const u = currentUser();
    if (u.real) return;
    if ($('#simUser').value === '__random') { log('Önce "Kim?" listesinden silinecek sahte izleyiciyi seç.', 'warn'); return; }
    if (confirm(`${u.name} sahte test izleyicisi.\n\nBalığı, kilosu, jetonları ve krallığı tamamen silinsin mi?`)) send({ t: 'kill', userId: u.id, fake: true });
  };
  $('#clearFakes').onclick = () => {
    if (confirm('Ayşe, Selin gibi bütün sahte test izleyicileri kayıttan silinsin mi?\n\nGerçek izleyicilere dokunulmaz.')) send({ t: 'removeFakes', ids: fakeUsers.map((u) => u.id) });
  };
  // 🤖 Yetki: Yapay Zeka — 4 mod
  const OTO_MOD_YAZI = {
    kapali: 'Kapalı: hiçbir şey yapmaz.',
    sakin: 'Sakin: izleyici yorumlarını Emel\'in sesiyle okur ("Ece: merhaba"). Komut, link, numara ve küfür okunmaz; kalabalıkta sırayla ve kısa okur.',
    normal: 'Normal: yorumları okur + arada ekrana ipucu yazar + yayın sessizleşince izleyicileri yazıyla ve Ahmet\'in sesiyle dürter.',
    sov: 'Şov: Normal + oyun anlarını kendisi başlatır: ~6 dk\'da bir günün yıldızı (kamera + anlatım), ~8 dk\'da bir çift teşviki, 10-12 dk\'da bir Admini yakala. Büyük hediye anlarında bekler.',
  };
  function otoModGoster(mod) {
    for (const b of document.querySelectorAll('#otoModlar button')) b.classList.toggle('secili', b.dataset.mod === mod);
    $('#otoModYazi').textContent = OTO_MOD_YAZI[mod] || '';
  }
  for (const b of document.querySelectorAll('#otoModlar button')) b.onclick = () => send({ t: 'otoMod', mod: b.dataset.mod });

  // ------------------------------------------------------------------ 🔁 sürekli duyuru
  const secimYap = (sel, val, label) => {
    const v = String(val);
    if (![...sel.options].some((o) => o.value === v)) sel.add(new Option(label, v));
    sel.value = v;
  };
  function renderDuyuru(d) {
    $('#duyuruOn').checked = !!d.acik;
    $('#duyuruBilgi').checked = d.bilgi !== false;
    // Oyun bilgileri kapalı ve kendi mesaj yoksa: kayan yazı görünmez, ses okumaz — açıkça söyle
    const bos = $('#duyuruBos');
    const soyleyecekYok = d.bilgi === false && !(d.mesajlar || []).length;
    bos.style.display = d.acik && soyleyecekYok ? '' : 'none';
    bos.textContent = '⚠️ Söyleyecek bir şey yok: ses okumaz, ortaya yazmaz. "ℹ️ Oyun bilgileri"ni aç ya da kendi mesajını yazıp kaydet.';
    $('#duyuruEkran').checked = d.ekran !== false;
    $('#duyuruSesli').checked = d.sesli !== false;
    secimYap($('#duyuruSn'), d.saniye || 30, `${d.saniye} sn'de bir`);
    secimYap($('#duyuruSesSn'), d.sesliSaniye || 60, `${d.sesliSaniye} sn'de bir`);
    // Okuyan ses: oyun penceresinin bildirdiği Türkçe Edge sesleri (varsayılan: otomatik erkek sesi)
    const kisa = (n) => String(n).replace(/^Microsoft\s+/i, '').replace(/\s+-\s+Turkish.*$/i, '');
    const sesler = (settings.voice && Array.isArray(settings.voice.tarayiciSesleri)) ? settings.voice.tarayiciSesleri : [];
    const sa = $('#duyuruSesAdi');
    sa.innerHTML = '<option value="">🧔 Otomatik erkek sesi (Ahmet)</option>'
      + sesler.map((x) => `<option value="${esc(x.name)}">🗣️ ${esc(kisa(x.name))}${/Natural/i.test(x.name) ? ' — doğal' : ''}</option>`).join('');
    secimYap(sa, d.sesAdi || '', `${kisa(d.sesAdi)} (şu an bulunamadı)`);
    sa.disabled = d.sesli === false;
    $('#duyuruSesSn').disabled = d.sesli === false;
    $('#duyuruSn').disabled = d.ekran === false;
    const ta = $('#duyuruMesajlar');
    if (!ta.dataset.dirty) ta.value = (d.mesajlar || []).join('\n'); // yazılıp kaydedilmemiş metnin üstüne yazma
    const ul = $('#duyuruOrnek');
    ul.innerHTML = '';
    const ornek = d.bilgi !== false ? (d.ornek || []) : [];
    for (const s of [...ornek, ...(d.mesajlar || [])]) {
      const li = document.createElement('li');
      li.textContent = s;
      ul.appendChild(li);
    }
    if (!ul.children.length) ul.innerHTML = '<li>Yazacak mesaj yok: oyun bilgilerini aç ya da kendi mesajını yaz.</li>';
    if (d.son) showDuyuruSon(d.son.text, d.son.at);
  }
  function showDuyuruSon(text, at) {
    const time = new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('#duyuruSon').textContent = `📢 Son otomatik duyuru (${time}): ${text}`;
  }
  $('#duyuruOn').onchange = (e) => send({ t: 'duyuru', on: e.target.checked });
  $('#duyuruSn').onchange = (e) => send({ t: 'duyuru', saniye: Number(e.target.value) });
  $('#duyuruEkran').onchange = (e) => send({ t: 'duyuru', ekran: e.target.checked });
  $('#duyuruSesli').onchange = (e) => send({ t: 'duyuru', sesli: e.target.checked });
  $('#duyuruSesSn').onchange = (e) => send({ t: 'duyuru', sesliSaniye: Number(e.target.value) });
  $('#duyuruSesAdi').onchange = (e) => send({ t: 'duyuru', sesAdi: e.target.value });
  $('#duyuruBilgi').onchange = (e) => {
    const kendi = (settings.duyuru && settings.duyuru.mesajlar) || [];
    if (!e.target.checked && !kendi.length
      && !confirm('Oyun bilgilerini kapatırsan ve kendi mesajın yoksa üstteki kayan yazı kaybolur, sesli okuma da susar.\n\nYine de kapatılsın mı?')) {
      e.target.checked = true;
      return;
    }
    send({ t: 'duyuru', bilgi: e.target.checked });
  };
  $('#duyuruMesajlar').oninput = (e) => { e.target.dataset.dirty = '1'; };
  $('#duyuruKaydet').onclick = () => {
    const ta = $('#duyuruMesajlar');
    delete ta.dataset.dirty;
    send({ t: 'duyuru', mesajlar: ta.value.split('\n') });
  };
  $('#duyuruSimdi').onclick = () => send({ t: 'duyuruSimdi' });
  $('#voiceOn').onchange = (e) => send({ t: 'voice', on: e.target.checked });
  $('#voiceSel').onchange = (e) => send({ t: 'voice', ses: e.target.value });
  $('#voiceKaynak').onchange = (e) => send({ t: 'voice', kaynak: e.target.value });
  $('#voiceTr').onchange = (e) => send({ t: 'voice', tarayiciSesi: e.target.value });
  $('#voiceTest').onclick = () => send({ t: 'voiceTest', name: 'Ayşe' });
  $('#voiceKeySave').onclick = () => {
    const key = $('#voiceKey').value.trim();
    if (!key && !confirm('Kayıtlı ElevenLabs anahtarı silinsin mi?')) return;
    if (key && !key.startsWith('sk_') && !confirm("Bu anahtar 'sk_' ile başlamıyor. ElevenLabs listesinde görünen Key ID olabilir; o çalışmaz.\n\nDoğru anahtar, ElevenLabs'te yeni anahtar oluşturunca BİR KEZ gösterilen ve 'sk_' ile başlayan uzun yazıdır.\n\nYine de kaydedilsin mi?")) return;
    send({ t: 'voiceKey', key });
    $('#voiceKey').value = '';
  };
  $('#btnYakala').onclick = () => send({ t: 'yakala' });
  $('#chat').onkeydown = (e) => { if (e.key === 'Enter') $('#btnChat').click(); };

  // ------------------------------------------------------------------ bağlantı
  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', role: 'panel' }));
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      switch (m.t) {
        case 'panelInit':
          // Program yeni sürümle açıldıysa paneli yenile
          if (m.build && build && m.build !== build) { location.reload(); return; }
          if (m.build) build = m.build;
          for (const f of ['bots', 'kill', 'autopilot', 'fakes', 'stream', 'voice', 'duyuru', 'cift', 'yakala']) document.body.classList.toggle(`has-${f}`, (m.features || []).includes(f));
          hud = m.hud;
          giftImages = m.giftImages || {};
          renderSettings(m.settings);
          renderGiftButtons();
          renderViewers(m.viewers || []);
          if (Array.isArray(m.chats)) fillChats(m.chats);
          break;
        case 'viewers': renderViewers(m.list || []); break;
        case 'settings': renderSettings(m.settings); break;
        case 'status': renderStatus(m); break;
        case 'log': log(m.text, m.kind, m.at, m.userId); break;
        case 'duyuruSon': showDuyuruSon(m.text, m.at); break;
        case 'otoSon': { // 🧠 yapay zekanın son yaptığı
          const saat = new Date(m.at || Date.now()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
          $('#otoSon').textContent = `🧠 Son yaptığı (${saat}): ${m.text}`;
          break;
        }
        case 'giftImages': giftImages = m.images || {}; renderGiftButtons(); break;
        default: break;
      }
    };
    ws.onclose = () => {
      for (const id of ['#hdrDot', '#stDot']) $(id).className = 'dot red';
      $('#hdrText').textContent = 'Program kapalı';
      $('#stText').textContent = 'Programa ulaşılamıyor';
      $('#stMsg').textContent = 'Siyah pencere (sunucu) kapanmış olabilir. BASLAT.bat ile tekrar aç.';
      setTimeout(connect, 2000);
    };
    ws.onerror = () => {};
  }

  fillUserSelect();
  renderQuick();
  connect();
})();
