import { describe, it, expect } from 'vitest';
import {
  sayiCoz,
  miktarBicimle,
  barkodTemizle,
  ean13KontrolBasamagi,
  ean13GecerliMi,
  barkodGecerliMi,
  urunGecerliMi,
  hareketGecerliMi,
  stokHesapla,
  stokDurumu,
  tukenmeTahmini,
  urunleriZenginlestir,
  siparisOnerisi,
  kritikUrunler,
  kritigeDustuMu,
  satisOzeti,
  gunlukSatislar,
  enCokSatanlar,
  kategoriyeGoreStokDegeri,
  urunAra,
  csvOlustur,
  okuyucuTusu,
} from '../src/stok.js';

const simdi = new Date(2026, 11, 8, 15, 0); // 8 Aralık 2026, 15:00 (yerel saat)
const gunOnce = (g, saat = 12) => new Date(2026, 11, 8 - g, saat).toISOString();

const urunler = [
  { id: 1, ad: 'Kurşun Kalem', barkod: '4006381333931', kategori: 'Kırtasiye', birim: 'adet', alis_fiyati: 8, satis_fiyati: 15, kritik_seviye: 10 },
  { id: 2, ad: 'Su 500 ml', barkod: '8690000000012', kategori: 'İçecek', birim: 'adet', alis_fiyati: 5, satis_fiyati: 10, kritik_seviye: 24 },
  { id: 3, ad: 'Kahve', barkod: '', kategori: 'İçecek', birim: 'kg', alis_fiyati: 400, satis_fiyati: 650, kritik_seviye: 1 },
];
const hareketler = [
  { urun_id: 1, tur: 'giris', miktar: 50, birim_fiyat: 8, created_at: gunOnce(20) },
  { urun_id: 1, tur: 'cikis', miktar: 30, birim_fiyat: 15, created_at: gunOnce(10) },
  { urun_id: 1, tur: 'cikis', miktar: 12, birim_fiyat: 15, created_at: gunOnce(0, 10) },
  { urun_id: 2, tur: 'giris', miktar: 48, birim_fiyat: 5, created_at: gunOnce(5) },
  { urun_id: 2, tur: 'cikis', miktar: 48, birim_fiyat: 10, created_at: gunOnce(1) },
  { urun_id: 3, tur: 'giris', miktar: 2.5, birim_fiyat: 400, created_at: gunOnce(3) },
];

describe('sayiCoz', () => {
  it('Türkçe ve İngilizce yazımı okur', () => {
    expect(sayiCoz('1.250,75')).toBe(1250.75);
    expect(sayiCoz('2,5')).toBe(2.5);
    expect(sayiCoz('1.000')).toBe(1000);
    expect(sayiCoz('0,125')).toBe(0.125);
  });
  it('sayı olmayanı NaN yapar', () => {
    expect(sayiCoz('abc')).toBeNaN();
    expect(sayiCoz('')).toBeNaN();
  });
});

describe('miktarBicimle', () => {
  it('ondalığı virgülle yazar', () => expect(miktarBicimle(2.5, 'kg')).toBe('2,5 kg'));
});

describe('barkod', () => {
  it('okuyucudan gelen boşlukları ve görünmez karakterleri atar', () => {
    expect(barkodTemizle(' 4006381333931\r\n')).toBe('4006381333931');
  });
  it('EAN-13 kontrol basamağını hesaplar', () => {
    expect(ean13KontrolBasamagi('400638133393')).toBe(1);
    expect(ean13KontrolBasamagi('869000000001')).toBe(2);
  });
  it('geçerli EAN-13 barkodu tanır', () => {
    expect(ean13GecerliMi('4006381333931')).toBe(true);
  });
  it('tek basamağı yanlış okunmuş barkodu yakalar', () => {
    expect(ean13GecerliMi('4006381333932')).toBe(false);
    expect(ean13GecerliMi('4006381383931')).toBe(false);
  });
  it('boş barkoda ve kısa dükkân kodlarına izin verir', () => {
    expect(barkodGecerliMi('').gecerli).toBe(true);
    expect(barkodGecerliMi('1001').gecerli).toBe(true);
  });
  it('harf içeren ya da çok kısa barkodu reddeder', () => {
    expect(barkodGecerliMi('12a4').gecerli).toBe(false);
    expect(barkodGecerliMi('123').gecerli).toBe(false);
  });
});

describe('urunGecerliMi', () => {
  const yeni = { ad: 'Silgi', barkod: '', kategori: 'Kırtasiye', birim: 'adet', alis_fiyati: 4, satis_fiyati: 8, kritik_seviye: 5 };
  it('geçerli ürünü kabul eder', () => expect(urunGecerliMi(yeni, urunler).gecerli).toBe(true));
  it('başka üründe kayıtlı barkodu reddeder', () => {
    expect(urunGecerliMi({ ...yeni, barkod: '4006381333931' }, urunler).hata).toBe('Bu barkod başka bir üründe kayıtlı.');
  });
  it('satış fiyatı alıştan düşükse reddeder', () => {
    expect(urunGecerliMi({ ...yeni, satis_fiyati: 3 }).gecerli).toBe(false);
  });
  it('eksi kritik seviyeyi reddeder', () => {
    expect(urunGecerliMi({ ...yeni, kritik_seviye: -1 }).gecerli).toBe(false);
  });
});

describe('hareketGecerliMi', () => {
  it('stoktan fazla çıkışı engeller', () => {
    const k = hareketGecerliMi({ tur: 'cikis', miktar: 9, birim_fiyat: 15 }, 8, 'adet');
    expect(k.gecerli).toBe(false);
    expect(k.hata).toBe('Stokta yalnızca 8 adet var.');
  });
  it('stok kadar çıkışa izin verir', () => {
    expect(hareketGecerliMi({ tur: 'cikis', miktar: 8, birim_fiyat: 15 }, 8).gecerli).toBe(true);
  });
  it('adetle satılan üründe küsuratı reddeder, kg ile satılanda kabul eder', () => {
    expect(hareketGecerliMi({ tur: 'giris', miktar: 1.5, birim_fiyat: 8 }, 0, 'adet').gecerli).toBe(false);
    expect(hareketGecerliMi({ tur: 'giris', miktar: 1.5, birim_fiyat: 8 }, 0, 'kg').gecerli).toBe(true);
  });
  it('sıfır miktarı reddeder', () => {
    expect(hareketGecerliMi({ tur: 'giris', miktar: 0, birim_fiyat: 8 }, 0).gecerli).toBe(false);
  });
});

describe('stok hesapları', () => {
  it('stok = girişler − çıkışlar', () => {
    const s = stokHesapla(hareketler);
    expect(s.get(1)).toBe(8);
    expect(s.get(2)).toBe(0);
    expect(s.get(3)).toBe(2.5);
  });
  it('durumları belirler', () => {
    expect(stokDurumu(0, 10)).toBe('tukendi');
    expect(stokDurumu(10, 10)).toBe('kritik');
    expect(stokDurumu(11, 10)).toBe('normal');
  });
  it('son 30 günün satış hızıyla kaç gün yeteceğini tahmin eder', () => {
    // 30 günde 42 kalem satıldı → günde 1,4; 8 / 1,4 = 5,7 → 5 gün
    expect(tukenmeTahmini(1, hareketler, 8, simdi)).toBe(5);
  });
  it('hiç satılmamış ürün için tahmin yapmaz', () => {
    expect(tukenmeTahmini(3, hareketler, 2.5, simdi)).toBe(null);
  });
  it('ürünlere stok, durum ve stok değeri ekler', () => {
    const z = urunleriZenginlestir(urunler, hareketler, simdi);
    expect(z[0].stok).toBe(8);
    expect(z[0].durum).toBe('kritik');
    expect(z[0].stokDegeri).toBe(64);
    expect(z[1].durum).toBe('tukendi');
    expect(z[2].durum).toBe('normal');
  });
  it('kritik listesinde önce tükenenler gelir', () => {
    const k = kritikUrunler(urunleriZenginlestir(urunler, hareketler, simdi));
    expect(k.map((u) => u.id)).toEqual([2, 1]);
  });
  it('kritik seviyenin iki katına tamamlayacak siparişi önerir', () => {
    expect(siparisOnerisi({ kritik_seviye: 10, stok: 8 })).toBe(12);
    expect(siparisOnerisi({ kritik_seviye: 10, stok: 50 })).toBe(0);
  });
  it('kritiğe düşüşü yalnızca ilk düştüğünde bildirir', () => {
    expect(kritigeDustuMu(12, 9, 10)).toBe(true);
    expect(kritigeDustuMu(9, 7, 10)).toBe(false);
    expect(kritigeDustuMu(20, 15, 10)).toBe(false);
  });
});

describe('raporlar', () => {
  it('ciro, maliyet ve kârı hesaplar', () => {
    expect(satisOzeti(hareketler, urunler)).toEqual({ ciro: 1110, maliyet: 576, kar: 534, islemSayisi: 3 });
  });
  it('günlük satışları en eski gün başta verir', () => {
    const g = gunlukSatislar(hareketler, urunler, simdi, 3);
    expect(g.map((x) => x.gun)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    expect(g[1].ciro).toBe(480);
    expect(g[2].kar).toBe(84);
  });
  it('en çok satanları ciroya göre sıralar', () => {
    const e = enCokSatanlar(hareketler, urunler);
    expect(e.map((x) => [x.urun.id, x.ciro])).toEqual([[1, 630], [2, 480]]);
  });
  it('kategoriye göre stok değerini toplar, boşları atar', () => {
    expect(kategoriyeGoreStokDegeri(urunleriZenginlestir(urunler, hareketler, simdi))).toEqual([
      { kategori: 'İçecek', deger: 1000 },
      { kategori: 'Kırtasiye', deger: 64 },
    ]);
  });
});

describe('urunAra', () => {
  it('Türkçe harfleri doğru küçültür', () => {
    expect(urunAra(urunler, 'İÇECEK').map((u) => u.id)).toEqual([2, 3]);
    expect(urunAra(urunler, 'kurşun').map((u) => u.id)).toEqual([1]);
  });
  it('barkodun bir kısmıyla bulur', () => {
    expect(urunAra(urunler, '33393').map((u) => u.id)).toEqual([1]);
  });
});

describe('csvOlustur', () => {
  it('noktalı virgülle ayırır, ondalığı virgülle yazar ve BOM ekler', () => {
    expect(csvOlustur(['Ad', 'Fiyat'], [['Kalem', 12.5]])).toBe('﻿Ad;Fiyat\r\nKalem;12,5');
  });
  it('noktalı virgül ve tırnak içeren hücreyi kaçışlar', () => {
    expect(csvOlustur(['Ad'], [['Kalem; "mavi"']])).toBe('﻿Ad\r\n"Kalem; ""mavi"""');
  });
  it('barkodu Excel sayıya çevirmesin diye metin olarak yazar', () => {
    expect(csvOlustur(['Barkod'], [['8690012347594']])).toBe('\uFEFFBarkod\r\n="8690012347594"');
  });
  it('formül gibi başlayan metni zararsız hâle getirir', () => {
    expect(csvOlustur(['Ad'], [['=1+1']])).toBe("﻿Ad\r\n'=1+1");
  });
});

describe('okuyucuTusu', () => {
  const yaz = (metin, aralik) => {
    let durum = { kod: '', son: 0 };
    let okunan = null;
    let zaman = 1000;
    for (const tus of [...metin, 'Enter']) {
      zaman += aralik;
      ({ durum, okunan } = okuyucuTusu(durum, tus, zaman));
    }
    return okunan;
  };
  it('hızlı gelen rakamları ve Enter\'ı barkod sayar', () => {
    expect(yaz('4006381333931', 8)).toBe('4006381333931');
  });
  it('insan hızında yazılanı barkod saymaz', () => {
    expect(yaz('4006381333931', 180)).toBe(null);
  });
  it('çok kısa kodu barkod saymaz', () => {
    expect(yaz('12', 8)).toBe(null);
  });
  it('araya harf girerse baştan başlar', () => {
    let d = { kod: '', son: 0 };
    d = okuyucuTusu(d, '1', 10).durum;
    d = okuyucuTusu(d, 'a', 15).durum;
    expect(d.kod).toBe('');
  });
});
