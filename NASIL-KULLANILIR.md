# 🐠 Mutlu Akvaryum CANLI — Nasıl Kullanılır

TikTok canlı yayınında izleyiciler beğeni atınca kendi balıkları akvaryuma gelir. Hediye attıkça balıkları büyür, tür değiştirir (hamsiden Ejderha Balığı'na) ve ekranda efekt çıkar.

## 🌙 Yeni görünüş (Gece Neon) — kısa özet

- **Balıklar (2D, ayrıntılı):** 3D balıklar kaldırıldı; balıklar yine eski çizim tarzında ama daha ayrıntılı: gölgeli gövde, pullar, yüzgeç çizgileri, solungaç, parlak göz. Türler gerçek deniz canlıları: hamsi, istavrit, palyaço, barbunya, lüfer, palamut, balon balığı, vatoz, ahtapot, yunus, köpek balığı, balina, en tepede ejderha balığı. Admini yakala turunda yayıncının balığı kendine özel **Kral Balık**: etrafında parlayan altın hale, mücevherli taç, kırmızı pelerin, kürk yaka ve kral bıyığı.
- **Üstte tek kutu:** "🐠 NASIL OYNANIR" bölümünde sadece çalışan komutlar yazar. "🎁 HEDİYELER" bölümünde 8 kart var: hediyenin resmi büyük, adı, ne işe yaradığı ve kazandırdığı kilo yazar; jeton sayısı yazmaz. Son 3 kart altın çerçevelidir: Para Tabancası, Galaksi, Ejderha Balığı.
- **Fotoğraflı ilk 4:** Kutunun altında en büyük 4 balığın sahibi fotoğraflı durur. Çift varsa 10 saniyede bir "💞 en tatlı çiftler" ile yer değiştirir.
- **Kalkanlar:** Kayan yazı, beğeni hedefi / festival, Dev Ahtapot, tür merdiveni şeridi ve bot balıklar. Ayarlarda kapalılar (`kurallar.festival: false`, `duyuru.kayan: false`); kodları duruyor.
- **Erkek / kız ve sevgililer**, **🎯 Admini yakala**, **👥 kalabalık modu** ve **🤖 Yetki: Yapay Zeka**: aşağıda ayrıntılı.
- **🎥 Kamera:** Kamera birkaç saniyeliğine yakınlaşır: yeni düşen balığa, türü büyüyen balığa (en yakın) ve 45-75 sn'de bir rastgele bir balığa. Admini yakala, Dev Ahtapot, köpek balığı avı ya da balina geçerken kamera geniş kalır; büyüyen balığa yakınlaşma o an bitince yapılır. Üstteki kutu ve sıralama yakınlaşmaz. Panelde **"🎥 Kamera balıklara yakınlaşsın"** ile kapatılır (ayar kaydedilir).
- **🗣️ Sesli tür değişimi:** Yeni balık gelince ya da balık tür değiştirince Ahmet'in sesi (Edge'in yapay zeka Türkçe sesi, ücretsiz) "Efe hamsi oldu!", "Efe balina oldu!" der. Yayın gürültüye boğulmasın diye en fazla 6 sn'de bir konuşur; Ahtapot ve üstü beklemeden söylenir. Geri dönen balık ve 🤖 balıklar için konuşmaz. Panelde 🗣️ Sesli oku kapalıysa bunlar da susar.
- Ekranda en fazla **40 balık** yüzer (`kurallar.ekrandakiMaksimumBalik`).

---

## 1) Başlat

1. **`BASLAT.bat`** dosyasına çift tıkla.
2. Siyah bir pencere açılır. Bu pencere sunucudur, **yayın boyunca açık kalsın**.
3. Kendiliğinden iki pencere açılır:
   - **Yayın paneli** (tarayıcıda): Senin kontrol ekranın. Bunu yayına koyma.
   - **Oyun ekranı** (dikey Edge penceresi): Yayına koyacağın pencere bu.

> Panel elle de açılabilir: `http://localhost:3000/panel`. Oyun ekranı: `http://localhost:3000`
> Node.js yüklü değilse önce https://nodejs.org adresinden **LTS** sürümünü kur.

---

## 2) Önce yayın açmadan test et

Paneldeki **🧪 Test et** kutusunu kullan:

- Hediye düğmeleri: Gül, Parfüm, Galaksi gibi hediyeleri sahte izleyici adına gönderir.
- **Kombo** kutusunu işaretlersen hediye gerçek TikTok gibi ×5 seri halinde gelir.
- **+30 beğeni** düğmesine basınca izleyicinin balığı akvaryuma gelir.
- Yorum kutusunda komutları deneyebilirsin: `!ye @isim`, `!balık`
- **👥 Kalabalık modu** (ana ekrandaki "⚡ Yayın anları" kartında): yayın kapalıyken 30 sahte izleyici kendi kendine oynar (deneme hali). Ayrıntısı 5d'de.
- **💀 Bu sahte izleyiciyi sil:** "Kim?" listesinde seçili sahte izleyicinin balığı, kilosu, jetonları ve krallığı tamamen silinir. Kral oysa taht, bu yayında en çok jeton atan gerçek izleyiciye geçer.
- **🧹 Bütün sahte izleyicileri sil:** Ayşe, Selin gibi bütün sahte test izleyicilerini kayıttan siler. Gerçek izleyicilere dokunmaz.

Test bitince **🧹 Bütün sahte izleyicileri sil** düğmesine bas. Sahte balıklar sıralamada kalırsa gerçek izleyiciler onları gerçek sanır. Her şeyi baştan başlatmak istersen **🗑️ Her şeyi sıfırla** gerçek balıkları da siler.

---

## 3) TikTok'a bağlan (ücretsiz anahtar gerekli)

TikTok, yayındaki hediyeleri okumak için resmi bir yol sunmuyor. Bu yüzden bağlantıyı **Euler Stream** adlı servis kuruyor.
Ücretsiz planı günde 1.500 istek ve aynı anda 25 bağlantı veriyor, tek yayın için fazlasıyla yeter.

1. https://www.eulerstream.com/register adresinde ücretsiz hesap aç.
2. **Dashboard → API Keys → Create** yolundan bir anahtar oluştur ve kopyala.
3. Panelde:
   - TikTok kullanıcı adını yaz (ör. `@seninhesabin`).
   - Anahtarı yapıştır.
   - **Bağlan**'a bas.
4. Yayın kapalıysa program bekler. Yayını açınca kendiliğinden bağlanır.
5. Bir sonraki açılışta kullanıcı adı ve anahtar hatırlanır, program kendiliğinden bağlanır.

Anahtar sadece bu bilgisayardaki `config.json` dosyasında durur. Kimseyle paylaşma.

---

## 4) Oyunu yayına ekle

**TikTok LIVE Studio ile — akıcı yol (önerilen): yan yatık yayın penceresi**

LIVE Studio'nun **Bağlantı** kaynağı oyunu gizli bir pencerede açıyor ve bilgisayar o pencereyi saniyede ~8 kareye kısıyor. 9 Kasım'daki yayında kasmanın sebebi buydu. Oyunun kendisi görünür bir pencerede saniyede 130 kare çizebiliyor. Bu yüzden oyunu görünür bir pencerede açıp LIVE Studio'ya pencere olarak veriyoruz:

1. Yayın yönünü **dikey** yap.
2. `BASLAT.bat` ile programı aç. Yayın penceresi **kendiliğinden açılır**, tam ekran olur ve bütün pencerelerin **arkasına** geçer: ekranını kaplamaz, LIVE Studio onu arkadayken de yakalar (11 Kasım yayınında doğrulandı). (Kapanırsa paneldeki **🎥 Yayın penceresini aç** düğmesi yeniden açar.)
   - Oyun bu pencerede **yan yatık** çizilir; 1920×1080 ekrana birebir sığdığı için net olur.
   - Panelde **⬇️ Arkaya al** pencereyi tekrar en arkaya koyar, **👁️ Göster** öne getirir.
   - Pencereyi **asla simge durumuna küçültme**: LIVE Studio küçültülen pencereyi kaybeder, yayında oyun **donar** ve geri açınca da kendiliğinden düzelmez. Yanlışlıkla küçültürsen **🎥 Yayın penceresini aç**'a bas, sonra LIVE Studio'da kaynağı yeniden seç.
   - Pencereyi ekranın dışına almak da mümkün (`config.json` → `"yayinPenceresiGizli": true`), ama Edge onu bazen geri çekiyor ve LIVE Studio'nun ekran dışını yakaladığı denenmedi; önerilmez.
   - Kendiliğinden açılmasın istersen `config.json`'da `"oyunPenceresiAc": false` yap.
3. LIVE Studio'ya geç: **Kaynak ekle → Pencere yakalama** → **Mutlu Akvaryum CANLI** penceresini seç. (Kaynak zaten varsa ve kırmızıysa: kaynağın ayarlarını açıp pencereyi yeniden seç.)
4. Kaynağı **Döndür → Saat yönünde 90 derece döndür**, sonra ekranı kaplayacak şekilde sığdır. Oyun düz ve net görünür.
5. Eski **Bağlantı** kaynaklarını sil. İki kopya birden açıkken bilgisayar boşuna iki kat yorulur.
6. Oyun sesleri gelmezse pencere kaynağının ayarlarında sesi aç.

Panelin üstündeki **🖥️ Oyun ekranı** rozeti her oyun ekranının FPS'ini gösterir. Rozet kırmızıysa ekran 45 FPS'in altında (kasıyor) ya da oyun birden fazla yerde açık demektir. Üzerine gelince ayrıntısı görünür.

**Eski yol: Bağlantı kaynağı** (net ama LIVE Studio kısıyor)
1. **Kaynak ekle → Bağlantı** seç, adrese `http://127.0.0.1:3000/#oyun.live` yaz.
   - Sondaki `#oyun.live` şart. LIVE Studio, `.com`, `.live` gibi bir uzantısı olmayan adresi "Doğru URL'yi girin" diyerek reddediyor. Bu ek oyuna hiçbir şey yapmaz.
2. **Özel çözünürlük**: `1080` × `1920`. **Sesi aç**'ı aç.

**Neden düz (dikey) pencere değil?** 1920×1080 ekranda dikey bir pencere en fazla ~600×1060 olur. LIVE Studio onu 1080×1920'ye büyütürken görüntü bulanıklaşır. Yan yatık pencere ise ekrana tam sığar.

**OBS ile:** Kaynak → **Tarayıcı** → URL `http://127.0.0.1:3000`, genişlik `1080`, yükseklik `1920`.

Ekranın üst kısmı (~150 px) ve alt kısmı TikTok'un kendi yazılarıyla kapanır. Paneller bu yüzden o aralıkta duruyor.

---

## 5) Oyun kuralları (izleyicilere anlatabilirsin)

| Ne yaparsan | Ne olur |
|---|---|
| ❤️ 30 beğeni | Kendi balığın akvaryuma gelir |
| 🎁 Her jeton | Balığın **+3 kg** büyür ve **2 dakika yenilmez** (🛡️ kalkan) |
| 💙 Takip | +5 kg (bir kez) |
| 🔁 Paylaşım | +2 kg (yayın başına en fazla 3 kez) |
| 💬 Yorum | Balığının üstünde konuşma balonu olarak çıkar |
| 💬 Sadece `erkek` ya da `kız` | Balığının isim etiketi renklenir (erkek camgöbeği, kız pembe, seçmemiş mor, kral altın) |
| 💌 `!@isim` | Aşk teklifi; ikisi de birbirine yazarsa çift olurlar (aşağıda) |

**Tür merdiveni (kilo):** 0 Hamsi · 3 İstavrit · 10 Palyaço · 25 Barbunya · 50 Lüfer · 100 Palamut · 200 Balon Balığı · 350 Vatoz · 500 Ahtapot · 1.000 Yunus · 2.000 Köpek Balığı · 5.000 Balina · 10.000 Ejderha Balığı
- Hediye 1 jeton = 3 kg verdiği için hediye atan türleri 3 kat hızlı atlar. (`config.json`'daki `turler` listesinde eşikler hâlâ `"jeton"` adıyla yazılı ama kilo olarak okunur.)

**Komutlar:**
- `!ye @isim`: Senden en az %25 küçük bir balığı ısırırsın.
  - Isırılan balık kilosunun **%10**'unu kaybeder, ama bir ısırıkta **en fazla 20 kg**. Kaybettiğinin yarısı sana geçer.
  - 60 saniyede bir kullanılabilir.
  - Isırılan balık 2 dakika korunur.
  - **5 kg altındaki yavru balıklar** yenmez; yeni gelenler hemen kaybetmesin.
  - Kalkanlı balık ısırılamaz. Hediye atan herkes 2 dakika kalkanlıdır.
  - Ayarlar `config.json` → `yeme`: `hedefinKaybettigiOran`, `enFazlaKayipKg`, `korunanKucukKg`. Hediye kalkanı: `efektler.hediyeKalkaniSaniye`.
- `!balık`: Balığının türünü ve kilosunu gösterir.
- `erkek` / `kız` (ya da `kiz`): yorumda **tek başına** yazılırsa cinsiyet seçilir. "kız ne yapıyon" gibi cümle içindeki kelime sayılmaz. Ekranda "Ece kız oldu" bildirimi çıkar, etiket rengi değişir.
- `!@isim` (ya da `!@ isim`): **💌 aşk teklifi.** Teklif eden balık hedefe doğru yüzer, etrafında kalpler döner, ekranda "💌 Efe → Ece" yazar.
  - Hedef **60 saniye içinde** `!@efe` yazarsa **çift olurlar**. Kim önce yazdığı önemli değil; ikisi de birbirini yazmalı.
  - Çift olunca: "💞 ÇİFT OLDULAR!" kutlaması, kalp yağmuru, Ahmet'in sesi "Efe ile Ece artık çift!" der. Her çifte bir kalp rengi verilir (💜 💛 💚 💙 🧡 ❤️ 🩷 🤍); adlarının yanında görünür.
  - Sevgililerin balıkları ekrandayken birbirinin etrafında döner, birlikte gezer, üstlerinden kalp yükselir.
  - Çiftten biri hediye ya da beğeni atınca kalpler sevgilisine uçar. Kilo sadece atana gider.
  - Herkesin tek çifti olur. Kendine, bota ve çifti olana teklif edilemez. Sevgililer birbirini `!ye` ile yiyemez.
- `!ayrıl` (ya da `!ayril`): çiftten çıkar, ekranda "💔 Efe ile Ece ayrıldı" yazar. Sen de paneldeki **💞 Sevgililer** listesinden **💔 Ayır** ile ayırabilirsin (taciz / trol için).
  - Çiftler ve cinsiyet kayda yazılır; program kapanıp açılınca devam eder. Kapatmak için `config.json` → `cift.acik: false`.
- `!yakala`: sadece **🎯 Admini yakala** turu sürerken çalışır (5c).

**Hediye → efekt:**

| Hediye | Jeton | Efekt |
|---|---|---|
| 🌹 Gül (Rose) | 1 | Yem yağmuru: balıklar yemlere koşar |
| 🎵 TikTok | 1 | Baloncuk şöleni |
| 🫰 Parmak Kalp (Finger Heart) | 5 | Kalp yağmuru |
| 🧴 Parfüm (Perfume) | 20 | Disko ışıkları (12 sn, art arda gelirse uzar) |
| 🍩 Donut (Doughnut) | 30 | Hazine sandığı açılır |
| 🫶 El Kalpleri (Hand Hearts) | 100 | Balığına 5 dk kalkan (ısırılamaz) |
| 💸 Para Tabancası (Money Gun) | 500 | **Köpek balığı avı** (aşağıda) |
| 🌌 Galaksi (Galaxy) | 1.000 | Dev balina geçer |

Listede olmayan hediyeler de çalışır: 1.000+ jeton balina, 500+ köpek balığı avı, 99+ hazine sandığı getirir. Daha ucuzlar sadece büyütür.

Hediyenin kilosu **sadece gönderene** gider (her jeton +3 kg). Balina ve hazine sandığı sadece gösteridir, başkasının balığını büyütmez.

**Ekranda hediye:**
- **Hediye kartları** (üstteki kutuda, 8 kart): hediyenin TikTok'taki resmi kartın arkasında büyük durur. Üstünde adı ve ne işe yaradığı ("yem yağmuru", "🛡️ 5 dk kalkan"), köşesinde kazandırdığı kilo ("+3 kg") yazar. Jeton sayısı yazmaz.
  - Hangi 5 hediyenin görüneceği `config.json` → `ekranHediyeleri` listesinden seçilir. Arkasından 500+ jetonluk büyük ödüller ve en büyük balık (Ejderha) altın çerçeveyle gelir.
  - Hediye atılınca o hediyenin kartı parlar.
- **Hediye anı:** Her hediyede akvaryumun ortasında büyük bir kart çıkar: gönderenin fotoğrafı ve adı, hediyenin resmi ve sayısı, kazandığı kilo ve 🛡️ kalkan süresi. Gönderenin balığı parlar.
  - Aynı kişinin seri hediyesi aynı kartta "×5" diye birikir. 99+ jetonluk seriler mor "büyük hediye" kartıyla çıkar.

---

## 5b) ⭐ Hediye atanı öne çıkaran özellikler

| Özellik | Nasıl çalışır |
|---|---|
| 👑 **Akvaryumun Kralı** | Bu yayında en çok jeton atan kişi kral olur. Balığında taç ve altın ışık olur, isim etiketinin halkası altın olur. Biri onu geçince ekranda **"TAHT DEĞİŞTİ!"** anı çıkar. Kral ekrandan hiç atılmaz. |
| 🙏 **Büyük hediye teşekkürü** | 99 jeton ve üstü hediyede (kombo toplamı da sayılır) ekranın ortasında kocaman profil fotoğrafı, "TEŞEKKÜRLER" yazısı ve konfeti çıkar. |
| 💎 **VIP isim renkleri** | Bu yayındaki toplam jetona göre isim renklenir ve rozet alır: **BRONZ** 10+, **GÜMÜŞ** 100+, **ALTIN** 500+, **ELMAS** 1.000+. Elmasların balığı ışıl ışıl parlar. |
| 🦈 **Köpek balığı avı** | Para Tabancası atanın adını taşıyan köpek balığı 15 saniye avlanır, en fazla 5 balık ısırır. Isırılan balık ölmez: %30 küçülür (en fazla 100 kg), kaybın yarısı köpek balığının sahibine geçer. **🛡️ Kalkanlı balıklar (El Kalpleri) ısırılamaz.** Isırılan balık 2 dakika korunur. |
| 🐙 **Dev Ahtapot** | Gece Neon'da kaldırıldı (panelde düğmesi yok). Kodu duruyor; `otomatik.ahtapot: true` ile yapay zekaya açtırılabilir. |

## 5b-2) 🎁 Yayındaki izleyicilere destek ol

Paneldeki **"Test et & Destek ol"** kartının üstünde **📡 Yayına son gelenler** var. Yayına giren, beğenen ya da yazan gerçek izleyiciler burada otomatik çıkar; en son gelen en baştadır.

Birine tıkla, yeşil **Destek modu** açılır. Sonra şunları yapabilirsin:

| Düğme | Ne olur |
|---|---|
| 🐟 Balık ver | 30 beğeni beklemeden balığı akvaryuma gelir |
| Hediye düğmeleri (Gül, Donut…) | O hediyenin efekti olur ve balığı o kadar kilo alır |
| ❤️ +15 / +30 beğeni | Balığı biraz büyür (30'a ulaşınca balığı gelir) |
| 🛡️ 5 dk kalkan | Balığı ısırılamaz |
| ⭐ Öne çıkar | Ekranda "⭐ GÜNÜN YILDIZI" kartı çıkar |

Ekranda sadece olan şey yazar, ör. "Ayşe +1 kg · Yem yağmuru!". İzleyici hediye atmış gibi gösterilmez; hediye adı ya da teşekkür kartı çıkmaz, kral ve VIP değişmez.
- Yanlış hediye bilgisi izleyicileri yanıltır.
- TikTok bunu sahte hediye isteme sayabilir.

Gerçek izleyici adına **yorum yazma ve takip etme kapalıdır**.

**Program yayın ortasında kapanıp 20 dakika içinde yeniden açılırsa** kral, VIP renkleri, kalkanlar ve ekrandaki balıklar kaldığı yerden devam eder.

## 5c) ⚡ Yayın anları (panelin ana ekranı)

Panelin ana ekranında sadece sık kullandıkların var: yorumlar, **🤖 Yetki: Yapay Zeka**, **⚡ Yayın anları**, **💞 Sevgililer** ve olay akışı. Bağlantı, sesler, duyuru ayarları, yayın penceresi ve test **⚙️ Gelişmiş** altında.

- **🎯 Admini yakala:** Akvaryuma senin adınla (`tiktokKullaniciAdi`) parlayan, kral kostümlü **Kral Balık** gelir ve kaçar. Ne yapılacağı her yerde açıkça yazar: ekranda "🎯 ADMİNİ YAKALA! Yoruma !yakala yaz ya da kalp at · yakalayan +30 kg", komut tahtasının en üstünde `🎯 Yoruma !yakala yaz → yakalayan +30 kg · 56 sn`, Kral Balık'ın altında "💬 Yoruma !yakala yaz" ve geri sayım. Tur başlarken Ahmet'in sesi "Admini yakala başladı! Yorumlara yakala yaz, yakalayan 30 kilo kazanır!" der. Önde olan, kovalayan balıkların üstünde görünür.
  - 60 saniye boyunca izleyiciler kovalar: **her beğeni 1 adım**, **`!yakala` yorumu 10 adım** (5 sn'de bir). **50 adıma ilk ulaşan yakalar**, **+30 kg** kazanır; büyük kutlama ve konfeti olur, Ahmet adını söyler.
  - Kovalayan balıklar adımlarına göre admin balığına yaklaşır; en öndeki 5 kişi ekranda kovalar. Botlar ve balığı olmayanlar kovalayamaz.
  - Süre biterse "💨 Admin kaçtı!" yazar. Ayarlar: `config.json` → `yakala` (`saniye`, `adim`, `yorumAdim`, `odulKg`).
- **👑 Kralı göster:** Bu yayının kralını ekranda büyük gösterir.
- **🦈 Köpek balığı sal:** Kimseye kilo kazandırmayan "vahşi" bir köpek balığı gelir. İzleyicilere "kalkanını al!" demenin eğlenceli yolu.
- **🔄 Yeni yayın:** Kral ve VIP renklerini sıfırlar, balıklar ve kilolar kalır.
- **📢 Hazır duyurular** ve **✍️ Kendi duyurun** da bu kartta.
- **🔁 Sürekli duyuru** (⚙️ Gelişmiş → "🎛️ Yayın kontrolü", varsayılan **açık**): izleyicilere kendi kendine, sırayla ne yapacaklarını söyler; sen bir şey yapmazsın. Sevgili (`!@isim`) ve erkek / kız bilgileri de sırada.
  - **🗣️ Sesli oku** (varsayılan açık, 1 dk'da bir): sıradaki bilgiyi **erkek sesiyle** (Ahmet, yoksa Tolga) okur. Ücretsiz Edge sesi; kredi harcamaz. Okuyan sesi kutudan değiştirebilirsin. Emoji ve işaretler okunmaz; her bilginin okunmak için yazılmış doğal hali var ("!ye @isim" → "Yoruma ünlem ye ve birinin adını yaz…"). İlk okunan ve her üç okumadan biri "30 kalp at, balığın akvaryuma düşsün!".
  - **📝 Ortaya yaz** (varsayılan açık, 2 dk'da bir; 15 sn – 5 dk seçilebilir): ortadaki büyük yazı, ~9 sn kalır. Komutlar üstteki kutuda hep yazdığı için seyrek tut; ortada asıl önemli anlar (hediye, kral, senin yazdığın duyuru) görünsün. Okunan duyuru ortada altyazı gibi de görünür.
  - Hoş geldin sesleriyle üst üste binmez, sırayla okunur.
  - **ℹ️ Oyun bilgileri:** 30 kalp → balık, takip / paylaşım kilosu, `!ye @isim`, `!@isim` aşk teklifi, erkek / kız, `!balık`, kral, en büyük balık, akvaryumdaki balık sayısı, sessiz balık. Sayılar kurallardan o an alınır. "Kalp at" mesajı her üç bilgiden birinde tekrar gelir.
  - **✍️ Kendi mesajların:** kutuya her satıra bir mesaj yaz, **💾 Mesajları kaydet**'e bas. Oyun bilgileriyle sırayla döner.
  - **⏭️ Sıradakini şimdi göster:** beklemeden hemen yazar.
  - Hediye ya da hoş geldin kartı ekrandayken bekler, kart kapanınca çıkar. Otomatik duyurular sessiz çıkar (zil sesi sadece elle yazdığın duyuruda).
  - Açıkken 🤖 yapay zeka kendi ipuçlarını yazmaz (üst üste binmesin); dürtme sürer.
  - Hediye istemez. Kendi mesajlarında da hediye isteme: TikTok sürekli hediye isteyen yayınların görünürlüğünü kısıtlayabiliyor.
- **📢 Hazır duyurular** (ana ekrandaki "⚡ Yayın anları" kartında): tıklayınca ekrana gider.
  - Balık nasıl gelir, `!balık`, `!ye @isim`, takip, paylaşım, hoş geldin gibi kısa metinler. Hiçbiri hediye istemez.
  - Art arda basılmasın diye bastıktan sonra 3 saniye bekler.
- **🔄 Yeni yayın:** gerçek yayına başlarken bir kez bas; testteki kral ve VIP renkleri silinsin. Programı kapatıp açmak da aynı işi görür.

**Yayın fikri:** Yayının ortasında "Bakalım beni kim yakalayacak!" deyip **🎯 Admini yakala**'ya bas. Herkes beğeniyle kovalar; yakalayanı adıyla kutla.

## 5d) 💬 Yorumlar, 🤖 Yetki: Yapay Zeka, 👥 Kalabalık modu, 💀 Öldürme

- **👋 Hoş geldin:** Yayına giren herkes (yayında bir kez) ekranda yeşil bir kartla adıyla karşılanır: "Hoş geldin Ayşe! ❤️ Kalp at: 30 kalpte balığın akvaryuma düşer!". Balığı olan eski izleyiciye "Tekrar hoş geldin" denir.
  - Aynı anda çok kişi girerse tek kartta toplanır ("Hoş geldiniz Ece, Mert, Defne +2!"); kartlar en fazla 7 saniyede bir çıkar, hediye kartları her zaman önce gösterilir.
  - Panelin yorumlar kutusuna da yeşil "👋 Ayşe yayına girdi" satırı düşer; adıyla selam verebilirsin.
  - Kapatmak için `config.json` → `kurallar.hosGeldin: false`.
- **🔊 Sesli karşılama:** Açıksa hoş geldin kartıyla birlikte kısa bir karşılama müziği çalar ve bir ses "Hoş geldin Ayşe!" der.
  - **Ses kaynağı** (paneldeki 🔊 kartında):
    - **🆓 Ücretsiz: Edge'in Türkçe sesi** (varsayılan): oyun penceresindeki Edge cümleyi kendi sesiyle okur. Anahtar, kredi, kota yok. Bu bilgisayarda **Emel** ve **Ahmet** (doğal, internet ister) ile **Tolga** (yerel) var. "⭐ Otomatik" en iyisini (Emel) seçer.
    - **💎 ElevenLabs:** daha doğal ses. Anahtarı yapıştır (ElevenLabs → API Keys → Create; `sk_` ile başlayan gizli anahtar, listedeki Key ID değil). Kaydedince kredi harcamadan denenir: panelde ✅ ve kalan kredi ya da ❌ ve sebebi yazar. Kredi biterse ya da anahtar çalışmazsa karşılama susmaz, ücretsiz Edge sesiyle okunur.
  - **▶️ Dene** sesi oyun penceresinde çalar (yayın açıksa yayına da gider). Edge okuyunca panelde "✅ Edge sesi okudu" yazar; okuyamazsa sebebini yazar.
  - İsimdeki emoji, sayı ve "_" gibi işaretler okunmaz ("yigit_jetçi_44" → "yigit jetçi").
  - ElevenLabs'te her cümle bir kez üretilir ve `data/ses` klasöründe saklanır; aynı kişi tekrar gelirse kredi harcanmaz.
  - Sesin yayına gitmesi için LIVE Studio'da masaüstü sesi açık olmalı. Oyun sesleri kapalıysa (🔊 Oyun sesleri) sesli karşılama da çalmaz.
  - ElevenLabs'in ücretsiz planı ticari kullanıma izin vermiyor; hediye kazandığın yayında ücretli plan gerekebilir.
- **💬 Yorumlar kutusu** panelin en üstündedir. Sadece izleyici yorumları, en yenisi üstte görünür. Beğeniler araya karışmaz.
  - Bir yoruma tıklarsan o izleyici aşağıda **Destek** bölümünde seçilir.
  - Panel yenilense de son 60 yorum geri gelir.
- **🤖 Yetki: Yapay Zeka** (ana ekranda 4 büyük düğme; seçtiğin mod kaydedilir). Ekranda ve seste hiçbir yerde "yapay zeka" yazmaz; şovun parçası gibi durur. **Hediye istemez**, senin ağzından konuşmaz:
  - **⏸️ Kapalı:** hiçbir şey yapmaz.
  - **💬 Sakin:** izleyici yorumlarını **Emel'in sesiyle** okur ("Ece: merhaba herkese"). Okumadıkları: `!` komutları, tek başına "kız"/"erkek", link, telefon numarası, emoji/çok kısa yorum, küfür ve hakaret (harf oyunları dahil), senin kendi yorumların, aynı kişinin aynı yorumu. Kalabalıkta en fazla 3 yorum sırada bekler (eskisi atılır), 20 sn'den eski yorum okunmaz, aynı kişi en fazla 20 sn'de bir okunur. Bir ses bitmeden yorum okunmaz; karşılama, duyuru ve "Efe balina oldu!" yorumların altında kalmaz. Yayın kapalıyken 🧪 test izleyicisiyle yorum yazıp deneyebilirsin. 🔊 Oyun sesleri kapalıysa okunmaz.
  - **🎙️ Normal:** Sakin + ~2,5 dakikada bir ekrana ipucu (Sürekli duyuru açıkken ipuçlarını o söyler) + yayın 1,5 dakika sessiz kalırsa izleyicileri yazıyla ve Ahmet'in sesiyle dürter (en fazla 3 dakikada bir).
  - **🎪 Şov:** Normal + oyun anlarını kendisi başlatır: ~6 dakikada bir **⭐ günün yıldızı** (en büyük balık, kamera yakınlaşır, Ahmet "Akvaryumun yıldızı Efe: 3.000 kiloluk köpek balığı!" der), ~8 dakikada bir **💞 çift teşviki** (en az 4 balık ve 2'den az çift varsa), 10-12 dakikada bir **🎯 Admini yakala** (en az 3 balık varsa). İki an arasında en az 3 dakika olur; Admini yakala, Dev Ahtapot, köpek balığı avı ya da balina geçişi sürerken bekler.
  - Kartın altında **🧠 Son yaptığı** satırı ne yaptığını gösterir (okuduğu yorum dahil). Eski ayar dosyasında "açık" olan yapay zeka **Normal** olarak açılır.
- **👥 Kalabalık modu** ("⚡ Yayın anları" kartının altında; hız: 🐌 çok yavaş · 🐢 yavaş · 🚶 orta · ⚡ hızlı) istediğin zaman açarsın:
  - **Yayın kapalıyken (deneme hali):** 30 sahte izleyici beğenir, yazar, hediye atar. Deneme olayları kayda yazılır; gerçek yayından önce ⚙️ Gelişmiş → **🧹 Bütün sahte izleyicileri sil**.
  - **Yayın açıkken (güvenli hal):** akvaryuma isimsiz **dekor balıklar** gelir (hamsi, istavrit, palyaço, barbunya, lüfer karışık; normal balıklar gibi görünürler). Denizanası gibi süstürler: üstlerinde isim yok, konuşmazlar, izleyici taklidi yapmazlar. Hediye, takip, paylaşım göstermez; sıralamaya, krallığa ve kayda girmezler; `!ye` ile hedef alınamazlar (köpek balığı avında ısırılabilirler). En fazla 10 tane olur, izleyici arttıkça azalır (30 izleyicide hiç kalmaz).
  - Gerçek izleyicilere sahte hediye göstermek yanıltıcı olur ve TikTok kurallarına aykırıdır; bu yüzden yayına bağlıyken, bağlanırken ya da bağlantı koptuğunda program deneme olaylarını (sahte beğeni, yorum, hediye, takip, paylaşım) hiç işlemez. Deneme sadece "Bağlı değil", "Yayın kapalı" ya da "Yayın bitti" durumunda çalışır.
  - Yayın açılınca açık kalabalık modu kendiliğinden güvenli hale geçer. Yayın kapanınca kapanır; deneme yapmak istersen yeniden açarsın.
  - Eski "🤖 Bot balıklar" kartı kalktı; onun yerini bu güvenli hal aldı.
- **💀 Balığı öldür** (Destek modunda, kırmızı düğme): trol, uygunsuz isim ya da spam için.
  - Balık ekranda karnı üste dönüp ölür. Kilosu ve beğeni sayacı sıfırlanır, kişi yeniden 30 beğeniyle başlar.
  - Jetonları, kral ve VIP durumu değişmez.
  - Basmadan önce onay sorar.
  - Sahte test izleyicileri için **🧪 Test et** bölümündeki **💀 Bu sahte izleyiciyi sil** düğmesi var. Onların jetonu ve krallığı da silinir.
- **😴 Sessiz balıklar** (kalabalık olmasın diye): 10 dakika hiç etkileşmeyen izleyicinin balığı ekrandan yüzüp çıkar.
  - Kilosu silinmez; beğeni, yorum ya da hediyeyle geri gelir.
  - Kral ve kalkanlı balıklar çıkmaz.
- **🔁 Paylaşım kutlaması:** Biri yayını paylaşınca ekranda "YAYINI PAYLAŞTI!" kartı, konfeti ve +2 kg. Kişi başı yayında en fazla 3 kez.

> ⚠️ Yapay zeka ve kalabalık modu **senin yerine geçmez**, yardımcıdır. TikTok, başında kimse olmayan yayınları kısıtlayabilir ve hediye kazancını kapatabilir. Yayını tamamen bota bırakma.

---

## 6) Ayarları değiştirme (`config.json`)

1. Siyah pencereyi kapat.
2. `config.json` dosyasını Not Defteri ile aç, değiştir, kaydet.
3. `BASLAT.bat` ile tekrar aç.

- **Hediye eklemek / değiştirmek:** `hediyeler` listesine satır ekle.
  - `ad`: TikTok'un İngilizce hediye adı, ör. `"Rose"`. Adı bilmiyorsan biri o hediyeyi atınca paneldeki olay akışında görünür.
  - `efekt` şunlardan biri olabilir: `yem`, `kabarcik`, `kalp`, `disko`, `sandik`, `kalkan`, `kopekbaligi`, `balina`, `buyu`.
  - Ekranda ilk 8 hediye kart olarak gösterilir. Fazlası da çalışır ama kartı görünmez.
- **Kurallar** (`kurallar` bölümü):
  - Balığın gelmesi için gereken beğeni sayısı
  - Jeton başına puan (10 = 1 jeton başına 1 kg)
  - Takip ve paylaşım puanları
  - Ekranda aynı anda en fazla kaç balık olacağı
- **Isırma** (`yeme` bölümü): `"acik": false` yaparsan `!ye` komutu kapanır.
- **Büyük hediye teşekkürü:** `buyukHediyeJeton` (99). `0` yaparsan kapanır.
- **VIP seviyeleri:** `vipSeviyeleri` (`[10, 100, 500, 1000]` = Bronz, Gümüş, Altın, Elmas için gereken jeton).
- **Köpek balığı** (`kopekbaligi` bölümü):
  - Kaç balık ısıracağı ve kaç saniye kalacağı
  - Isırılanın kaybettiği oran (`0.3` = %30)
  - Bir ısırıkta en fazla kaç kg gideceği
  - Sahibine kaybın ne kadarının geçeceği (`0.5` = yarısı)
- **Dev Ahtapot** (`boss` bölümü):
  - Varsayılan can ve süre (saniye)
  - Beğeni ve jeton başına hasar
  - Kazanınca herkese verilecek kg
  - `otomatikDakika`: `0` dışında bir sayı yazarsan ahtapot o kadar dakikada bir kendiliğinden gelir.
- **Sessiz balıklar:** `kurallar` → `sessizBalikDakika` (10). `0` yaparsan sessiz balıklar ekrandan çıkmaz.
- **Bot balıklar** (`botlar` bölümü, panelden açınca dosyaya eklenir):
  - `enFazlaBot` (5): en fazla kaç bot olacağı
  - `izleyiciEsigi` (30): bu kadar izleyicide hiç bot kalmaz
- **Yapay zeka modu** (`otomatik` bölümü, panelden açınca dosyaya eklenir):
  - `mod`: `kapali` · `sakin` · `normal` · `sov` (paneldeki 4 düğme)
  - `duyuruSaniye` (150): duyuru aralığı
  - `ahtapotDakika` (12) ve `festivalDakika` (20): ahtapot ve festival aralığı
  - `sessizSaniye` (90): kaç saniye sessizlikte dürtsün

Dosyada bir virgül ya da tırnak eksik kalırsa program açılırken hatanın yerini söyler.

---

## 7) ⚠️ TikTok kuralları — önemli

TikTok'un LIVE para kazanma kuralları, hediyeyi **mekanik şekilde ve sürekli isteyen** ya da izleyiciyle **etkileşmeyen** yayınları cezalandırabiliyor.
Ceza uyarıyla başlar, hediye ve sıralama özelliklerinin geçici ya da kalıcı kaybına kadar gidebilir.

- **Yayının başında ol.** Konuş, izleyicilerin balıklarına tepki ver, oyunu sen yönet.
- 7/24 başında kimsenin olmadığı "kendi kendine dönen" bot yayın açma. 🧠 Yapay zeka modu ve 🤖 botlar sadece yardımcıdır.
- "Hediye atın, hediye atın" diye sürekli ısrar etme. Ekrandaki hediye listesi bilgi amaçlı, yeterli.
- Hediye karşılığı **para, gerçek ödül veya çekiliş** vaat etme. Kumar sayılabilir. Bu oyundaki ödüller sadece oyun içi (kg, efekt).
- Hediye almak için 18 yaşından büyük olmalısın. TikTok ayrıca canlı yayın için takipçi şartı koyuyor.

---

## 8) Sorun giderme

| Mesaj / durum | Çözüm |
|---|---|
| "Euler API anahtarı geçersiz" | Anahtarı Euler panelinden tekrar kopyalayıp yapıştır |
| "Ücretsiz Euler Stream API anahtarı gerekiyor" | 3. adımı yap |
| "@... şu an canlı yayında değil" | Yayını aç; program 30 sn içinde kendiliğinden bağlanır |
| "3000 numaralı kapı kullanımda" | Program zaten açık. Eski siyah pencereyi kapatıp tekrar başlat |
| Panelde "Oyun ekranı: 0" | **🎮 Oyun penceresini aç** düğmesine bas |
| Oyun ekranı donuk | Oyun penceresi simge durumunda olmasın |
| Ses yok | Oyun penceresine bir kez tıkla. Panelde "Oyun sesleri" açık mı bak. LIVE Studio'da masaüstü sesi açık olmalı |
| Gerçek yayında bir hediye ya da efekt beklendiği gibi çalışmıyor | `data/ornek-olaylar.json` dosyası TikTok'tan gelen ilk örnek olayları tutar; bu dosyayla birlikte sor |

**Kayıtlar:** Balıklar `data/kayit.json` dosyasında saklanır (10 saniyede bir ve kapanırken). Yedek almak için bu dosyayı kopyalaman yeterli.

**Yeni sürümü uygulamak:** Siyah pencereyi kapat, `BASLAT.bat` ile tekrar aç.
- 20 dakika içinde açarsan kral, VIP ve ekrandaki balıklar kaldığı yerden devam eder.
- Bundan sonraki güncellemelerde oyun ekranı ve panel kendini otomatik yeniler.
- Bu özellikten önceki sürümden geçerken bir kereliğine LIVE Studio'yu kapatıp aç (ya da Tarayıcı yakalama kaynağını yenile), oyun yeni sürümü yüklesin.

---

## Dosyalar (meraklısına)

| Dosya | Ne işe yarar |
|---|---|
| `server.js` | Yerel sunucu: TikTok olaylarını alır, oyuna ve panele iletir |
| `src/game-logic.js` | Oyun kuralları: puan, tür, kalkan, `!ye`, beğeni hedefi |
| `src/tiktok.js` | TikTok bağlantısı (Euler bulut bağlantısı + yedek kütüphane) |
| `src/streak.js` | Kombo hediyelerin çift sayılmasını önler |
| `public/` | Oyun ekranı (`index.html`, `game.js`, `fish-art.js`) ve panel (`panel.html`, `panel.js`) |
| `test/` | Otomatik testler: `npm test` |
