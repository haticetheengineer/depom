# Depom

Supabase kullanan, Electron ile masaüstünde çalışan stok ve depo takip sistemi.
Örnek veri: kampüsteki küçük bir kırtasiye ve büfe.
Kapadokya Üniversitesi KMYO, "Yapay Zekâ Destekli Modern Yazılım Geliştirme".

## Özellikler

- **Ürün giriş-çıkış işlemleri:** stok girişi ve satış (çıkış); stoktan fazla çıkış engellenir
- **Barkodla ürün tanıma:** USB barkod okuyucuyla, hiçbir yere tıklamadan okutulur.
  Kayıtlı ürün → giriş/çıkış penceresi açılır (aynı ürün tekrar okutulursa miktar artar).
  Kayıtsız barkod → yeni ürün formu barkodu doldurulmuş olarak açılır.
  13 basamaklı barkodlarda (EAN-13) kontrol basamağına bakılır, yanlış okumalar yakalanır.
- **Kritik stok uyarısı:** her ürünün kritik seviyesi var; satış ürünü kritiğe düşürürse
  masaüstü bildirimi gelir. Panelde kritik ürünler, "kaç gün yeter" tahmini ve sipariş önerisiyle listelenir.
- **Satış ve stok raporları:** 7/14/30 günlük ciro, maliyet, kâr ve kâr marjı; günlük ciro-kâr grafiği;
  en çok satanlar; kategoriye göre stok değeri; stok raporu ve hareket listesi CSV olarak indirilebilir
  (Excel'de Türkçe ayarlarla düzgün açılır).
- İşletim sistemi koyu moddaysa koyu tema

## Barkod okuyucu nasıl çalışır?

USB barkod okuyucular bilgisayara klavye gibi bağlanır: okuttuğunda rakamları çok hızlı yazar ve sonunda Enter'a basar.
Ek bir sürücü ya da kütüphane gerekmez. Uygulama, tuşların arasındaki süreye bakarak okuyucuyu klavyeden ayırır
(`src/stok.js` → `okuyucuTusu`). İnsan 60 milisaniyede bir tuşa basamaz, okuyucu basar.

Okuyucun yoksa: üstteki arama kutusuna barkodu yazıp Enter'a bas, aynı şey olur.
Denemek için örnek barkodlar: `8690012347594` (Su 500 ml), `8690012349079` (Tuzlu Kraker).

## Gereksinimler

- Node.js 26 LTS (en az 22.12)
- Bir Supabase projesi (diğer ders projeleriyle aynı proje olabilir; tablo adları `depom_` ile başlar)

## Kurulum

1. Bağımlılıkları kur:
   ```
   npm install
   ```
2. Supabase'te `supabase/kurulum.sql` dosyasını SQL Editor'de çalıştır.
   `depom_urunler` ve `depom_hareketler` tabloları, 16 ürün ve son 30 günün hareketleriyle oluşur.
3. `.env.example` dosyasını kopyala, adını `.env` yap ve kendi Supabase URL'ini ve publishable anahtarını yaz.

## Çalıştırma

```
npm start
```

## Testler

```
npx vitest
```

Tek seferlik çalıştırmak için: `npx vitest run`

## Paketleme

```
npm run dist
```

## Proje yapısı

| Dosya | Görevi |
| --- | --- |
| `main.js` | Electron ana süreci: pencereyi açar, `.env` dosyasını okur |
| `preload.js` | Sayfa ile ana süreç arasındaki güvenli köprü |
| `index.html` | Sol menü, dört sayfa, ürün ve giriş/çıkış pencereleri |
| `style.css` | Görünüm, açık ve koyu tema |
| `app.js` | Ekranı çizer, Supabase ile konuşur, barkod okuyucuyu dinler |
| `src/stok.js` | Barkod kontrolü, stok hesabı, kritik stok, tükenme tahmini, raporlar, CSV |
| `tests/stok.test.js` | `src/stok.js` testleri |
| `supabase/kurulum.sql` | Tablolar, güvenlik kuralları, deneme verisi |

## Tasarım kararları

- **Stok bir sütunda tutulmaz,** hareketlerden hesaplanır (girişler − çıkışlar). Böylece stok ile geçmiş hiç çelişmez.
- **Hareketler silinemez.** Yanlış girilen bir hareket ters hareketle düzeltilir; muhasebede de böyledir.
  Bu kural veritabanında da var: `anon` rolünün hareketleri silme ve değiştirme yetkisi yok.
- **Ürün silinirse hareketleri de silinir** (`on delete cascade`). Uygulama silmeden önce bir kez daha sorar.
- **Kâr,** ürünün bugünkü alış fiyatıyla hesaplanır. Gerçek sistemler her girişin maliyetini ayrı tutar (FIFO);
  ders için sade bıraktık.

## Güvenlik notları

- `.env` dosyası GitHub'a gönderilmez (`.gitignore` içinde).
- Uygulamaya yalnızca **publishable** anahtar konur. `sb_secret_` ile başlayan anahtar asla uygulamaya girmez.
- `supabase/kurulum.sql` içindeki kurallar ders için açıktır: giriş yapmadan herkes okuyup yazabilir.
  Gerçek bir uygulamada kullanıcı girişi ve `auth.uid()` ile sınırlandırılır.
