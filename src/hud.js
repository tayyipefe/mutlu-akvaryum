'use strict';
// Oyun ekranının üstündeki kutu: nasıl oynanır (sadece çalışan komutlar) + hediye kartları + büyük ödüller.
// Yazılar hediye istemez; sadece hediyenin ne verdiğini söyler. Kartlarda jeton sayısı yazmaz:
// hediyenin resmi, adı, ne işe yaradığı ve kazandırdığı kilo yazar.

const { YAKALA_DEFAULTS } = require('./yakala');

const VARSAYILAN_HEDIYELER = ['Rose', 'Finger Heart', 'Perfume', 'Doughnut', 'Hand Hearts'];
const BUYUK_ODUL_JETON = 500;
const BUYUK_ODUL_YAZI = { kopekbaligi: 'köpek balığı avı', balina: 'balina' };
const TUR_EMOJI = { dragonfish: '🐉', whale: '🐋', shark: '🦈', dolphin: '🐬' };
const kgYazi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const kucuk = (s) => String(s || '').toLocaleLowerCase('tr-TR');

/** durum: { yakala: true } → admini yakala turu sürüyor */
function ekranKutusu(config, logic, durum = {}) {
  const R = config.kurallar || {};
  const FX = config.efektler || {};
  const cift = !config.cift || config.cift.acik !== false;
  const begeni = Number(R.baliginGelmesiIcinBegeni) || 30;
  const kalkan = (Number(FX.hediyeKalkaniSaniye) || 0) > 0;
  const yeme = !!(config.yeme && config.yeme.acik);

  // 2 sütun: soldakiler oyun, sağdakiler aşk (tasarim/gece-neon-v4.html).
  // Admini yakala turu sürerken en üste tam satır gelir; kutu büyüyüp akvaryumu kapatmasın diye iki açıklama satırı çekilir.
  const yakala = !!durum.yakala;
  const odulKg = Number(config.yakala && config.yakala.odulKg) || YAKALA_DEFAULTS.odulKg;
  const komutlar = [
    yakala && { k: '🎯 Yoruma !yakala yaz', a: `yakalayan +${kgYazi.format(odulKg)} kg`, vurgu: true },
    { k: `❤️ ${begeni} kalp at`, a: 'balığın gelir' },
    { k: 'erkek ya da kız', a: 'cinsiyet seç' },
    cift && { k: '💌 !@ece', a: 'aşk teklifi' },
    cift && !yakala && { k: '💞 ikiniz de yazarsanız', a: 'çift' },
    yeme && { k: '😋 !ye @ece', a: 'küçüğü ısır' },
    cift && { k: '💔 !ayrıl', a: 'çiftten ayrıl' },
    { k: '🐟 !balık', a: 'balığını gör' },
    kalkan && !yakala && { k: '🛡️ hediye atan', a: 'yenmez' },
  ].filter(Boolean);

  const rehber = logic.giftGuide(99);
  const secili = Array.isArray(config.ekranHediyeleri) && config.ekranHediyeleri.length ? config.ekranHediyeleri : VARSAYILAN_HEDIYELER;
  const kart = (r, altin) => ({
    emoji: r.emoji,
    ad: r.tr,
    hediye: r.ad, // TikTok'taki adı: oyun ekranı gerçek hediye resmini bununla bulur
    yazi: altin ? (BUYUK_ODUL_YAZI[r.efekt] || kucuk(r.aciklama || r.tr))
      : r.efekt === 'kalkan' ? `🛡️ ${Number(FX.kalkanDakika) || 5} dk kalkan`
        : kucuk(r.aciklama || r.tr),
    kg: `+${kgYazi.format(r.kg)} kg`,
    altin,
  });
  const normal = secili.map((ad) => rehber.find((r) => r.ad === ad)).filter(Boolean).map((r) => kart(r, false));
  const buyuk = rehber.filter((r) => r.jeton >= BUYUK_ODUL_JETON && !secili.includes(r.ad))
    .sort((a, b) => a.jeton - b.jeton).map((r) => kart(r, true));
  // Son kart: tür merdiveninin en büyük balığı (Aşama 4'te Neon Ejderha olur)
  const enBuyuk = logic.tiers[logic.tiers.length - 1];
  const son = enBuyuk ? [{ emoji: TUR_EMOJI[enBuyuk.tur] || '🐟', ad: enBuyuk.ad, hediye: '', yazi: 'en büyük balık', kg: '', altin: true }] : [];

  return { komutlar, hediyeler: [...normal, ...buyuk, ...son], kgJeton: (Number(R.jetonBasinaPuan) || 0) / 10 };
}

module.exports = { ekranKutusu, VARSAYILAN_HEDIYELER };
