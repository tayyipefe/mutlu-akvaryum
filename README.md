# Mutlu Akvaryum — TikTok Canlı Yayın Oyunu

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=white) ![WebSocket](https://img.shields.io/badge/WebSocket-010101?style=flat-square) ![Canvas](https://img.shields.io/badge/Canvas-E34F26?style=flat-square&logo=html5&logoColor=white) ![TikTok LIVE](https://img.shields.io/badge/TikTok_LIVE-000000?style=flat-square&logo=tiktok&logoColor=white)

TikTok canlı yayınında izleyicilerin oynadığı etkileşimli akvaryum oyunu. İzleyici beğeni atınca kendi balığı
akvaryuma gelir; hediye attıkça balığı büyür, tür değiştirir ve ekranda efektler çıkar. Yayın yazılımına
(OBS / TikTok LIVE Studio) tarayıcı kaynağı olarak eklenir.

## Özellikler

- Canlı yayın olaylarını (beğeni, yorum, hediye, takip) gerçek zamanlı dinleme
- Her izleyiciye kendi balığı: hamsiden ejderha balığına uzanan tür ve seviye sistemi
- Hediyeye göre büyüme, efektler ve VIP seviyeleri; boss ve "admini yakala" turları
- Yorumları sesli okuma ve duyurular
- Kayıtların yedeklenmesi; ayarların tek dosyadan (`config.json`) yönetimi
- Yayıncı paneli: bağlanma, ayarlar ve test olayları

## Teknolojiler

Node.js, WebSocket (`ws`), HTML5 Canvas, `tiktok-live-connector`, JavaScript

## Çalıştırma

```bash
npm install
cp config.example.json config.json   # TikTok kullanıcı adını yaz
node server.js                       # ya da BASLAT.bat
```

Kullanım rehberi: [NASIL-KULLANILIR.md](NASIL-KULLANILIR.md)

---
Geliştiren: [Tayyip Efe Güneş](https://github.com/tayyipefe) · Bilgisayar Programcısı
