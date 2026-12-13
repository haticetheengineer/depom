// Depom: saf fonksiyonlar. Ekrana ve Supabase'e dokunmaz, bu yüzden hepsi test edilebilir.

export const KATEGORILER = ['Kırtasiye', 'İçecek', 'Atıştırmalık', 'Temizlik', 'Elektronik', 'Diğer'];
export const BIRIMLER = ['adet', 'paket', 'kutu', 'kg', 'lt'];

// Stok durumu: tükendi, kritik (kritik seviyede ya da altında), normal
export const DURUM_YAZISI = { tukendi: 'Tükendi', kritik: 'Kritik', normal: 'Yeterli' };

/** Kuruş hatalarını önlemek için 2 basamağa yuvarlar. */
export function yuvarla(sayi, basamak = 2) {
  const carpan = 10 ** basamak;
  return Math.round(sayi * carpan) / carpan;
}

/** 1234.5 → "₺1.234,50" */
export function paraBicimle(tutar) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(tutar);
}

/** (12, 'adet') → "12 adet", (2.5, 'kg') → "2,5 kg" */
export function miktarBicimle(miktar, birim) {
  return `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(miktar)} ${birim}`;
}

/**
 * Kullanıcının yazdığı sayıyı çözer. Virgül de nokta da kabul edilir.
 * "1.250,75" → 1250.75, "2,5" → 2.5, "abc" → NaN
 */
export function sayiCoz(metin) {
  if (typeof metin !== 'string') return NaN;
  let temiz = metin.trim().replace(/\s|₺/g, '');
  if (temiz === '') return NaN;
  if (temiz.includes(',') && temiz.includes('.')) temiz = temiz.replace(/\./g, '');
  else if (/^\d{1,3}(\.\d{3})+$/.test(temiz)) temiz = temiz.replace(/\./g, '');
  temiz = temiz.replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(temiz)) return NaN;
  return Number(temiz);
}

// ================= Barkod =================

/** Barkod okuyucudan gelen yazıdaki boşlukları ve görünmez karakterleri atar. */
export function barkodTemizle(metin) {
  return String(metin ?? '').replace(/[^0-9]/g, '');
}

/**
 * EAN-13 kontrol basamağını hesaplar (ilk 12 basamaktan).
 * Tek sıradaki basamaklar 1, çift sıradakiler 3 ile çarpılıp toplanır;
 * toplamı 10'un katına tamamlayan sayı kontrol basamağıdır.
 * @param {string} ilk12
 */
export function ean13KontrolBasamagi(ilk12) {
  let toplam = 0;
  for (let i = 0; i < 12; i++) toplam += Number(ilk12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (toplam % 10)) % 10;
}

/**
 * Market ürünlerindeki 13 basamaklı barkod (EAN-13) geçerli mi?
 * Son basamak kontrol basamağıdır; okuma hatalarını yakalar.
 */
export function ean13GecerliMi(kod) {
  if (!/^\d{13}$/.test(kod)) return false;
  return ean13KontrolBasamagi(kod.slice(0, 12)) === Number(kod[12]);
}

/**
 * Barkodu kontrol eder. Boş barkod kabul edilir (her ürünün barkodu olmayabilir).
 * 13 basamaklıysa EAN-13 kontrol basamağına da bakılır; 8 basamaklı (EAN-8) ve
 * dükkânın kendi kısa kodları (4-12 basamak) da kabul edilir.
 */
export function barkodGecerliMi(kod) {
  if (kod === '') return { gecerli: true, hata: '' };
  if (!/^\d{4,13}$/.test(kod)) return { gecerli: false, hata: 'Barkod 4 ile 13 basamak arasında, yalnızca rakam olmalı.' };
  if (kod.length === 13 && !ean13GecerliMi(kod)) {
    return { gecerli: false, hata: 'Barkodun son basamağı tutmuyor. Yanlış okunmuş olabilir, tekrar okut.' };
  }
  return { gecerli: true, hata: '' };
}

// ================= Ürün ve hareket kontrolü =================

/**
 * Ürün formunu kontrol eder.
 * @param {object} urun
 * @param {object[]} [digerUrunler]  barkod çakışması için (düzenlenen ürün hariç)
 */
export function urunGecerliMi(urun, digerUrunler = []) {
  const { ad, barkod, kategori, birim, alis_fiyati, satis_fiyati, kritik_seviye } = urun;
  if (typeof ad !== 'string' || ad.trim().length < 2 || ad.trim().length > 60) {
    return { gecerli: false, hata: 'Ürün adı 2 ile 60 karakter arasında olmalı.' };
  }
  const barkodKontrol = barkodGecerliMi(barkod ?? '');
  if (!barkodKontrol.gecerli) return barkodKontrol;
  if (barkod && digerUrunler.some((u) => u.barkod === barkod)) {
    return { gecerli: false, hata: 'Bu barkod başka bir üründe kayıtlı.' };
  }
  if (!KATEGORILER.includes(kategori)) return { gecerli: false, hata: 'Geçerli bir kategori seç.' };
  if (!BIRIMLER.includes(birim)) return { gecerli: false, hata: 'Geçerli bir birim seç.' };
  for (const [deger, ad2] of [[alis_fiyati, 'Alış fiyatı'], [satis_fiyati, 'Satış fiyatı'], [kritik_seviye, 'Kritik seviye']]) {
    if (typeof deger !== 'number' || !Number.isFinite(deger) || deger < 0) {
      return { gecerli: false, hata: `${ad2} sıfır ya da daha büyük bir sayı olmalı.` };
    }
  }
  if (satis_fiyati < alis_fiyati) {
    return { gecerli: false, hata: 'Satış fiyatı alış fiyatından düşük olamaz.' };
  }
  return { gecerli: true, hata: '' };
}

/**
 * Stok hareketini kontrol eder. Çıkışta stoktan fazlası çıkarılamaz.
 * @param {{ tur: string, miktar: number, birim_fiyat: number }} hareket
 * @param {number} mevcutStok
 * @param {string} birim  kg ve lt dışındaki birimlerde miktar tam sayı olmalı
 */
export function hareketGecerliMi({ tur, miktar, birim_fiyat }, mevcutStok, birim = 'adet') {
  if (tur !== 'giris' && tur !== 'cikis') return { gecerli: false, hata: 'Hareket türü giriş ya da çıkış olmalı.' };
  if (typeof miktar !== 'number' || !Number.isFinite(miktar) || miktar <= 0) {
    return { gecerli: false, hata: 'Miktar sıfırdan büyük olmalı.' };
  }
  if (!['kg', 'lt'].includes(birim) && !Number.isInteger(miktar)) {
    return { gecerli: false, hata: `Miktar tam sayı olmalı (birim: ${birim}).` };
  }
  if (typeof birim_fiyat !== 'number' || !Number.isFinite(birim_fiyat) || birim_fiyat < 0) {
    return { gecerli: false, hata: 'Birim fiyat sıfır ya da daha büyük olmalı.' };
  }
  if (tur === 'cikis' && miktar > mevcutStok) {
    return { gecerli: false, hata: `Stokta yalnızca ${miktarBicimle(Math.max(mevcutStok, 0), birim)} var.` };
  }
  return { gecerli: true, hata: '' };
}

// ================= Stok hesapları =================

/**
 * Hareketlerden her ürünün stokunu hesaplar: girişler − çıkışlar.
 * Stok ayrı bir sütunda tutulmaz; böylece hareket geçmişiyle hiç çelişmez.
 * @param {{ urun_id: number, tur: string, miktar: number }[]} hareketler
 * @returns {Map<number, number>}
 */
export function stokHesapla(hareketler) {
  const stoklar = new Map();
  for (const h of hareketler) {
    const isaret = h.tur === 'giris' ? 1 : -1;
    stoklar.set(h.urun_id, yuvarla((stoklar.get(h.urun_id) || 0) + isaret * Number(h.miktar), 3));
  }
  return stoklar;
}

/** Stok miktarına ve kritik seviyeye göre durum. */
export function stokDurumu(stok, kritikSeviye) {
  if (stok <= 0) return 'tukendi';
  if (stok <= kritikSeviye) return 'kritik';
  return 'normal';
}

/**
 * Son N günün ortalama günlük satışına göre stokun kaç gün yeteceğini tahmin eder.
 * Hiç satış yoksa null döner (tahmin edilemez).
 * @param {number} urunId
 * @param {object[]} hareketler
 * @param {number} stok
 * @param {Date} simdi
 * @param {number} [gun]
 */
export function tukenmeTahmini(urunId, hareketler, stok, simdi, gun = 30) {
  const sinir = simdi.getTime() - gun * 86400000;
  let satilan = 0;
  for (const h of hareketler) {
    if (h.urun_id === urunId && h.tur === 'cikis' && new Date(h.created_at).getTime() >= sinir) satilan += Number(h.miktar);
  }
  if (satilan === 0) return null;
  return Math.floor(stok / (satilan / gun));
}

/**
 * Ürünlere stok, durum, stok değeri ve tükenme tahmini ekler.
 * @param {object[]} urunler
 * @param {object[]} hareketler
 * @param {Date} simdi
 */
export function urunleriZenginlestir(urunler, hareketler, simdi) {
  const stoklar = stokHesapla(hareketler);
  return urunler.map((u) => {
    const stok = stoklar.get(u.id) || 0;
    return {
      ...u,
      stok,
      durum: stokDurumu(stok, Number(u.kritik_seviye)),
      stokDegeri: yuvarla(stok * Number(u.alis_fiyati)),
      kacGunYeter: tukenmeTahmini(u.id, hareketler, stok, simdi),
    };
  });
}

/**
 * Sipariş önerisi: kritik seviyenin iki katına tamamlayacak kadar.
 * (Basit bir kural; gerçek sistemler tedarik süresine ve satış hızına da bakar.)
 */
export function siparisOnerisi(urun) {
  const hedef = Number(urun.kritik_seviye) * 2;
  return Math.max(Math.ceil(hedef - urun.stok), 0);
}

/**
 * Kritik ya da tükenmiş ürünler; önce tükenenler, sonra en az gün kalanlar.
 * @param {ReturnType<typeof urunleriZenginlestir>} urunler
 */
export function kritikUrunler(urunler) {
  return urunler
    .filter((u) => u.durum !== 'normal')
    .sort((a, b) => {
      if (a.durum !== b.durum) return a.durum === 'tukendi' ? -1 : 1;
      return (a.kacGunYeter ?? Infinity) - (b.kacGunYeter ?? Infinity) || a.stok - b.stok;
    });
}

/**
 * Bir çıkış, ürünü normalden kritik ya da tükendi durumuna düşürdü mü? (Bildirim için)
 */
export function kritigeDustuMu(oncekiStok, sonrakiStok, kritikSeviye) {
  return stokDurumu(oncekiStok, kritikSeviye) === 'normal' && stokDurumu(sonrakiStok, kritikSeviye) !== 'normal';
}

// ================= Raporlar =================

/** Tarih nesnesini yerel saate göre "YYYY-AA-GG" yazar. */
export function gunAnahtari(tarih) {
  const t = new Date(tarih);
  const iki = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${iki(t.getMonth() + 1)}-${iki(t.getDate())}`;
}

/**
 * Satış özeti: ciro (satış tutarı), maliyet (ürünün alış fiyatıyla) ve kâr.
 * @param {object[]} hareketler
 * @param {object[]} urunler
 * @param {(h: object) => boolean} [filtre]  ör. yalnızca bugün
 */
export function satisOzeti(hareketler, urunler, filtre = () => true) {
  const alis = new Map(urunler.map((u) => [u.id, Number(u.alis_fiyati)]));
  let ciro = 0;
  let maliyet = 0;
  let adet = 0;
  for (const h of hareketler) {
    if (h.tur !== 'cikis' || !filtre(h)) continue;
    ciro += Number(h.miktar) * Number(h.birim_fiyat);
    maliyet += Number(h.miktar) * (alis.get(h.urun_id) || 0);
    adet += 1;
  }
  return { ciro: yuvarla(ciro), maliyet: yuvarla(maliyet), kar: yuvarla(ciro - maliyet), islemSayisi: adet };
}

/**
 * Son N günün günlük ciro ve kârı, en eski gün başta.
 * @param {object[]} hareketler
 * @param {object[]} urunler
 * @param {Date} simdi
 * @param {number} [gun]
 */
export function gunlukSatislar(hareketler, urunler, simdi, gun = 14) {
  const sonuc = [];
  for (let i = gun - 1; i >= 0; i--) {
    const t = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() - i);
    const anahtar = gunAnahtari(t);
    const ozet = satisOzeti(hareketler, urunler, (h) => gunAnahtari(h.created_at) === anahtar);
    sonuc.push({ gun: anahtar, ciro: ozet.ciro, kar: ozet.kar });
  }
  return sonuc;
}

/**
 * En çok satan ürünler (ciroya göre).
 * @returns {{ urun: object, miktar: number, ciro: number }[]}
 */
export function enCokSatanlar(hareketler, urunler, adet = 5, filtre = () => true) {
  const toplam = new Map();
  for (const h of hareketler) {
    if (h.tur !== 'cikis' || !filtre(h)) continue;
    const t = toplam.get(h.urun_id) || { miktar: 0, ciro: 0 };
    t.miktar += Number(h.miktar);
    t.ciro += Number(h.miktar) * Number(h.birim_fiyat);
    toplam.set(h.urun_id, t);
  }
  const urunTablosu = new Map(urunler.map((u) => [u.id, u]));
  return [...toplam.entries()]
    .filter(([id]) => urunTablosu.has(id))
    .map(([id, t]) => ({ urun: urunTablosu.get(id), miktar: yuvarla(t.miktar, 3), ciro: yuvarla(t.ciro) }))
    .sort((a, b) => b.ciro - a.ciro)
    .slice(0, adet);
}

/** Kategoriye göre stok değeri (alış fiyatıyla), büyükten küçüğe. */
export function kategoriyeGoreStokDegeri(zenginUrunler) {
  const t = {};
  for (const u of zenginUrunler) t[u.kategori] = (t[u.kategori] || 0) + u.stokDegeri;
  return Object.entries(t)
    .map(([kategori, deger]) => ({ kategori, deger: yuvarla(deger) }))
    .filter((x) => x.deger > 0)
    .sort((a, b) => b.deger - a.deger);
}

/**
 * Ürün ve hareket listesinde arama: ad, barkod ya da kategori içinde geçiyorsa.
 * Türkçe büyük-küçük harf farkını gözetmez ("İ" ve "ı" dahil).
 */
export function urunAra(urunler, aranan) {
  const k = aranan.trim().toLocaleLowerCase('tr-TR');
  if (!k) return urunler;
  return urunler.filter((u) =>
    u.ad.toLocaleLowerCase('tr-TR').includes(k) || (u.barkod || '').includes(k) || u.kategori.toLocaleLowerCase('tr-TR').includes(k));
}

/**
 * Excel'in Türkçe ayarlarında düzgün açılan CSV üretir:
 * noktalı virgülle ayrılır, başında BOM vardır, tırnak ve satır sonu içeren hücreler kaçışlanır,
 * barkodlar sayıya dönüşmez.
 * @param {string[]} basliklar
 * @param {(string|number)[][]} satirlar
 */
export function csvOlustur(basliklar, satirlar) {
  const hucre = (deger) => {
    // Uzun rakam dizileri (barkod) Excel'de 8,69E+12 gibi görünmesin: ="..." ile metin olarak yaz.
    // İçinde yalnızca rakam olduğu için formül olarak tehlikesizdir.
    if (typeof deger === 'string' && /^\d{12,}$/.test(deger)) return `="${deger}"`;
    let metin = typeof deger === 'number' ? String(deger).replace('.', ',') : String(deger ?? '');
    // =, +, -, @ ile başlayan hücreler Excel'de formül sanılır; başına tek tırnak koy
    if (/^[=+\-@]/.test(metin) && typeof deger !== 'number') metin = `'${metin}`;
    return /[;"\n\r]/.test(metin) ? `"${metin.replace(/"/g, '""')}"` : metin;
  };
  const satirYaz = (s) => s.map(hucre).join(';');
  return '﻿' + [basliklar, ...satirlar].map(satirYaz).join('\r\n');
}

// ================= Barkod okuyucu =================
// USB barkod okuyucular klavye gibi davranır: rakamları çok hızlı yazar ve sonunda Enter'a basar.
// İnsan bu kadar hızlı yazamaz; bu farkla okuyucuyu klavyeden ayırırız.
export const OKUYUCU_ARALIGI = 60; // ms: iki tuş arası bundan kısaysa okuyucu yazıyordur

/**
 * Tuşları biriktirir; okuyucudan tam bir barkod geldiyse onu döndürür.
 * Saf fonksiyon: eski durumu değiştirmez, yenisini döndürür.
 * @param {{ kod: string, son: number }} durum
 * @param {string} tus  KeyboardEvent.key
 * @param {number} zaman  ms (olay zamanı)
 * @returns {{ durum: { kod: string, son: number }, okunan: string | null }}
 */
export function okuyucuTusu(durum, tus, zaman) {
  const hizli = zaman - durum.son <= OKUYUCU_ARALIGI;
  if (/^\d$/.test(tus)) {
    return { durum: { kod: hizli ? durum.kod + tus : tus, son: zaman }, okunan: null };
  }
  if (tus === 'Enter' && hizli && durum.kod.length >= 4) {
    return { durum: { kod: '', son: 0 }, okunan: durum.kod };
  }
  return { durum: { kod: '', son: 0 }, okunan: null };
}
/**
 * Kâr marjı (yüzde): satış fiyatının ne kadarı kâr? 165 TL'ye satılan, 115 TL'ye alınan ürün → 30
 */
export function karMarji(urun) {
  const satis = Number(urun.satis_fiyati);
  if (satis === 0) return 0;
  return Math.round(((satis - Number(urun.alis_fiyati)) / satis) * 100);
}