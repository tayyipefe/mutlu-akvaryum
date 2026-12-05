'use strict';
// Panelin deneme (sahte izleyici) olayları sadece yayın yokken işlenir.
// Yayına bağlıyken, bağlanırken, bağlantı koptuğunda ya da hata varken reddedilir:
// gerçek izleyicilere sahte isim, sahte hediye, sahte takip / paylaşım gösterilmez (yanıltıcı olur, TikTok kurallarına aykırı).
// Yayındaki izleyicilere destek ("support" komutu) bundan etkilenmez; o hediye atmış gibi göstermez.

const YAYINSIZ_DURUMLAR = ['idle', 'offline', 'ended'];

function denemeSerbest(state) {
  return YAYINSIZ_DURUMLAR.includes(state);
}

module.exports = { denemeSerbest, YAYINSIZ_DURUMLAR };
