// app.js: Arayüzü yönetir ve Supabase ile konuşur.
// Hesap yapan her şey src/stok.js içinde (saf fonksiyonlar, testli). Burada çizim, veri ve olaylar var.
import {
  KATEGORILER,
  BIRIMLER,
  DURUM_YAZISI,
  yuvarla,
  paraBicimle,
  miktarBicimle,
  sayiCoz,
  barkodTemizle,
  barkodGecerliMi,
  urunGecerliMi,
  hareketGecerliMi,
  urunleriZenginlestir,
  siparisOnerisi,
  kritikUrunler,
  kritigeDustuMu,
  gunAnahtari,
  satisOzeti,
  gunlukSatislar,
  enCokSatanlar,
  kategoriyeGoreStokDegeri,
  urunAra,
  csvOlustur,
  okuyucuTusu,
  karMarji,
} from './src/stok.js';

const KATEGORI_SIMGE = {
  Kırtasiye: '✏️', İçecek: '🥤', Atıştırmalık: '🍫', Temizlik: '🧻', Elektronik: '🔋', Diğer: '📦',
};
const SAYFA_BASLIKLARI = { panel: 'Panel', urunler: 'Ürünler', hareketler: 'Hareketler', raporlar: 'Raporlar' };

const $ = (id) => document.getElementById(id);

let db = null;
let urunler = [];     // Supabase'teki ürünler
let hareketler = [];  // Supabase'teki bütün hareketler (en yeni başta)
let zengin = [];      // ürünler + stok, durum, stok değeri, kaç gün yeter
let aktifSayfa = 'panel';
const filtre = { kategori: 'Tümü', durum: 'hepsi', hareketTur: 'hepsi', raporGun: 14, arama: '' };

// ---------- Küçük yardımcılar ----------

function ogeOlustur(etiket, sinif, yazi) {
  const oge = document.createElement(etiket);
  if (sinif) oge.className = sinif;
  if (yazi !== undefined) oge.textContent = yazi; // textContent: kullanıcı metni HTML olarak çalışmaz
  return oge;
}

function svgOlustur(etiket, oznitelikler = {}, yazi) {
  const oge = document.createElementNS('http://www.w3.org/2000/svg', etiket);
  for (const [ad, deger] of Object.entries(oznitelikler)) oge.setAttribute(ad, deger);
  if (yazi !== undefined) oge.textContent = yazi;
  return oge;
}

const kisaPara = (t) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(t);
const sayiYaz = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);
const tarihYaz = (t) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const urunBul = (id) => zengin.find((u) => u.id === id);

function hataGoster(mesaj) {
  $('hata').textContent = mesaj;
  $('hata').hidden = false;
}

let bildirimZamanlayici = null;
function bildirimGoster(mesaj, tur = 'basari') {
  const kutu = $('bildirim');
  kutu.textContent = mesaj;
  kutu.className = `bildirim ${tur}`;
  kutu.hidden = false;
  clearTimeout(bildirimZamanlayici);
  bildirimZamanlayici = setTimeout(() => { kutu.hidden = true; }, 3200);
}

// Masaüstü bildirimi (macOS bildirim merkezi / Windows bildirimleri)
function masaustuBildirimi(baslik, metin) {
  try {
    new Notification(baslik, { body: metin });
  } catch {
    // Bildirim desteklenmiyorsa yalnızca uygulama içi bildirim yeterli
  }
}

function durumRozeti(u) {
  return ogeOlustur('span', `stok-rozet d-${u.durum}`, miktarBicimle(u.stok, u.birim));
}

function urunHucresi(u) {
  const kutu = ogeOlustur('div', 'urun-hucre');
  kutu.append(ogeOlustur('span', 'urun-simge', KATEGORI_SIMGE[u.kategori] || '📦'));
  const metin = ogeOlustur('div');
  metin.append(ogeOlustur('strong', '', u.ad), ogeOlustur('small', '', u.barkod || 'Barkodsuz'));
  kutu.append(metin);
  return kutu;
}

// Gruplu çubuk grafik: her gün için ciro ve kâr yan yana
function satisGrafigiCiz(kutu, veriler) {
  // Genişliği kutunun gerçek genişliğinden al: yazılar büyüyüp küçülmesin (gizli sayfada 0 gelir)
  const G = kutu.clientWidth || 640;
  const Y = 230;
  const sol = 54;
  const alt = 26;
  const enBuyuk = Math.max(500, ...veriler.map((v) => v.ciro));
  const basamak = 10 ** Math.floor(Math.log10(enBuyuk));
  const tavan = Math.ceil(enBuyuk / (basamak / 2)) * (basamak / 2);
  const h = (t) => ((Y - alt - 10) * Math.max(t, 0)) / tavan;

  const svg = svgOlustur('svg', { viewBox: `0 0 ${G} ${Y}`, role: 'img', 'aria-label': 'Günlük ciro ve kâr' });
  for (let i = 0; i <= 4; i++) {
    const d = (tavan / 4) * i;
    const y = Y - alt - h(d);
    svg.append(svgOlustur('line', { x1: sol, x2: G, y1: y, y2: y, class: 'izgara-cizgi' }));
    svg.append(svgOlustur('text', { x: sol - 8, y: y + 4, class: 'eksen-yazi', 'text-anchor': 'end' }, kisaPara(d)));
  }
  const grup = (G - sol) / veriler.length;
  const w = Math.min(14, grup / 3);
  const etiketAdimi = veriler.length > 16 ? 3 : 1;
  veriler.forEach((v, i) => {
    const orta = sol + grup * i + grup / 2;
    const bugun = i === veriler.length - 1;
    for (const [tur, x] of [['ciro', orta - w - 1], ['kar', orta + 1]]) {
      const yuk = h(v[tur]);
      const r = svgOlustur('rect', { x, y: Y - alt - yuk, width: w, height: yuk, rx: Math.min(4, w / 2), class: `c-${tur}${bugun ? ' bugun' : ''}` });
      r.append(svgOlustur('title', {}, `${v.baslik}\nCiro: ${paraBicimle(v.ciro)}\nKâr: ${paraBicimle(v.kar)}`));
      svg.append(r);
    }
    if (i % etiketAdimi === 0 || bugun) {
      svg.append(svgOlustur('text', { x: orta, y: Y - 8, class: `eksen-yazi${bugun ? ' kalin' : ''}`, 'text-anchor': 'middle' }, v.etiket));
    }
  });
  kutu.replaceChildren(svg);
}

function gunlukVeri(gun) {
  const gunAdlari = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return gunlukSatislar(hareketler, urunler, new Date(), gun).map((v, i, dizi) => {
    const t = new Date(`${v.gun}T12:00:00`);
    return {
      ...v,
      etiket: i === dizi.length - 1 ? 'Bugün' : (gun <= 14 ? gunAdlari[t.getDay()] : String(t.getDate())),
      baslik: new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }).format(t),
    };
  });
}

// Yatay çubuklu sıralı liste (en çok satanlar, kategoriler)
function siraliListe(kutu, satirlar, bosMesaj) {
  kutu.replaceChildren();
  if (satirlar.length === 0) {
    kutu.append(ogeOlustur('p', 'bos', bosMesaj));
    return;
  }
  const enBuyuk = Math.max(...satirlar.map((s) => s.deger));
  satirlar.forEach((s, i) => {
    const satir = ogeOlustur('div', 'sirali-satir');
    satir.append(ogeOlustur('span', 'sira', String(i + 1)));
    const orta = ogeOlustur('div', 'sirali-orta');
    const ust = ogeOlustur('div', 'sirali-ust');
    ust.append(ogeOlustur('strong', '', s.ad), ogeOlustur('span', '', s.sag));
    const cubuk = ogeOlustur('div', 'cubuk');
    const dolu = ogeOlustur('div', 'cubuk-dolu');
    dolu.style.width = `${Math.max((s.deger / enBuyuk) * 100, 3)}%`;
    cubuk.append(dolu);
    orta.append(ust, cubuk);
    if (s.alt) orta.append(ogeOlustur('small', '', s.alt));
    satir.append(orta);
    kutu.append(satir);
  });
}

// ---------- Panel ----------

function paneliCiz() {
  const bugunAnahtari = gunAnahtari(new Date());
  const dunAnahtari = gunAnahtari(new Date(Date.now() - 86400000));
  const bugunMu = (h) => gunAnahtari(h.created_at) === bugunAnahtari;
  const bugun = satisOzeti(hareketler, urunler, bugunMu);
  const dun = satisOzeti(hareketler, urunler, (h) => gunAnahtari(h.created_at) === dunAnahtari);

  const kritikler = kritikUrunler(zengin);
  const tukenen = kritikler.filter((u) => u.durum === 'tukendi').length;
  $('p-cesit').textContent = urunler.length;
  $('p-cesit-not').textContent = kritikler.length ? `${kritikler.length - tukenen} kritik, ${tukenen} tükendi` : 'Hepsinin stoku yeterli';
  $('p-deger').textContent = paraBicimle(zengin.reduce((t, u) => t + u.stokDegeri, 0));
  $('p-ciro').textContent = paraBicimle(bugun.ciro);
  $('p-ciro-not').textContent = `${bugun.islemSayisi} satış · dün ${kisaPara(dun.ciro)}`;
  $('p-kar').textContent = paraBicimle(bugun.kar);
  $('p-kar-not').textContent = bugun.ciro ? `Kâr marjı %${Math.round((bugun.kar / bugun.ciro) * 100)}` : 'Bugün henüz satış yok';

  satisGrafigiCiz($('p-grafik'), gunlukVeri(14));

  // Kritik stok listesi
  $('p-kritik-sayi').textContent = kritikler.length;
  const liste = $('p-kritik');
  liste.replaceChildren();
  if (kritikler.length === 0) liste.append(ogeOlustur('p', 'bos', 'Kritik seviyede ürün yok.'));
  for (const u of kritikler.slice(0, 6)) {
    const satir = ogeOlustur('div', `kritik-satir d-${u.durum}`);
    const bilgi = ogeOlustur('div', 'kritik-bilgi');
    bilgi.append(ogeOlustur('strong', '', u.ad));
    let alt = u.durum === 'tukendi' ? 'Tükendi' : `${miktarBicimle(u.stok, u.birim)} kaldı`;
    if (u.durum !== 'tukendi' && u.kacGunYeter !== null) alt += ` · ≈ ${u.kacGunYeter} gün yeter`;
    bilgi.append(ogeOlustur('small', '', alt));
    const oneri = siparisOnerisi(u);
    const dugme = ogeOlustur('button', 'stok-gir', `+ ${miktarBicimle(oneri, u.birim)}`);
    dugme.type = 'button';
    dugme.title = 'Önerilen sipariş miktarıyla stok girişi yap';
    dugme.addEventListener('click', () => hareketDialogAc(u, 'giris', oneri));
    satir.append(ogeOlustur('span', 'kritik-nokta'), bilgi, dugme);
    liste.append(satir);
  }
  if (kritikler.length > 6) {
    const tumu = ogeOlustur('button', 'metin-dugme', `+${kritikler.length - 6} ürün daha`);
    tumu.addEventListener('click', () => {
      filtre.durum = 'kritik';
      sayfaAc('urunler');
    });
    liste.append(tumu);
  }

  siraliListe($('p-coksatan'), enCokSatanlar(hareketler, urunler, 5, bugunMu).map((s) => ({
    ad: s.urun.ad, sag: paraBicimle(s.ciro), deger: s.ciro, alt: miktarBicimle(s.miktar, s.urun.birim),
  })), 'Bugün henüz satış yok.');

  const son = $('p-hareketler');
  son.replaceChildren();
  for (const h of hareketler.slice(0, 7)) {
    const u = urunBul(h.urun_id);
    if (!u) continue;
    const satir = ogeOlustur('div', 'hareket-satir');
    satir.append(
      ogeOlustur('span', `yon ${h.tur}`, h.tur === 'giris' ? '↓' : '↑'),
      ogeOlustur('span', 'hareket-ad', u.ad),
      ogeOlustur('span', `hareket-miktar ${h.tur}`, `${h.tur === 'giris' ? '+' : '−'}${miktarBicimle(Number(h.miktar), u.birim)}`),
      ogeOlustur('small', '', tarihYaz(h.created_at)),
    );
    son.append(satir);
  }
}

// ---------- Ürünler ----------

function filtreleriCiz() {
  const kutu = $('kategori-filtre');
  kutu.replaceChildren();
  for (const k of ['Tümü', ...KATEGORILER]) {
    const sayi = k === 'Tümü' ? zengin.length : zengin.filter((u) => u.kategori === k).length;
    if (sayi === 0 && k !== 'Tümü') continue;
    const cip = ogeOlustur('button', `cip${filtre.kategori === k ? ' secili' : ''}`, k);
    cip.type = 'button';
    cip.append(ogeOlustur('span', 'sayi', String(sayi)));
    cip.addEventListener('click', () => {
      filtre.kategori = k;
      urunleriCiz();
    });
    kutu.append(cip);
  }
  document.querySelectorAll('#durum-filtre button').forEach((d) => d.classList.toggle('secili', d.dataset.durum === filtre.durum));
}

function urunleriCiz() {
  filtreleriCiz();
  let liste = urunAra(zengin, filtre.arama);
  if (filtre.kategori !== 'Tümü') liste = liste.filter((u) => u.kategori === filtre.kategori);
  if (filtre.durum === 'kritik') liste = liste.filter((u) => u.durum !== 'normal');
  if (filtre.durum === 'tukendi') liste = liste.filter((u) => u.durum === 'tukendi');
  liste = [...liste].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));

  const govde = $('urun-tablosu');
  govde.replaceChildren();
  $('urun-bos').hidden = liste.length > 0;
  for (const u of liste) {
    const tr = ogeOlustur('tr');
    const td = (icerik, sinif = '') => {
      const h = ogeOlustur('td', sinif);
      if (typeof icerik === 'string') h.textContent = icerik;
      else h.append(icerik);
      return h;
    };
    const stokHucre = ogeOlustur('div', 'stok-hucre');
    stokHucre.append(durumRozeti(u));
    stokHucre.title = `${DURUM_YAZISI[u.durum]} · kritik seviye ${miktarBicimle(Number(u.kritik_seviye), u.birim)}`;

    let gun = '—';
    if (u.durum === 'tukendi') gun = 'Tükendi';
    else if (u.kacGunYeter !== null) gun = u.kacGunYeter > 365 ? '1 yıldan fazla' : `${u.kacGunYeter} gün`;

    const eylemler = ogeOlustur('div', 'satir-eylem');
    const dugme = (yazi, baslik, sinif, islem) => {
      const b = ogeOlustur('button', sinif, yazi);
      b.type = 'button';
      b.title = baslik;
      b.addEventListener('click', islem);
      return b;
    };
    eylemler.append(
      dugme('Giriş', 'Stok girişi', 'kucuk-dugme', () => hareketDialogAc(u, 'giris')),
      dugme('Çıkış', 'Stok çıkışı / satış', 'kucuk-dugme', () => hareketDialogAc(u, 'cikis')),
      dugme('⋯', 'Ürünü düzenle', 'kucuk-dugme simge-dugme', () => urunDialogAc(u)),
    );

    tr.append(
      td(urunHucresi(u)),
      td(u.kategori),
      td(stokHucre, 'sag'),
      td(gun, `sag ${u.kacGunYeter !== null && u.kacGunYeter <= 7 && u.durum !== 'tukendi' ? 'uyari-yazi' : ''}`),
      td(paraBicimle(Number(u.alis_fiyati)), 'sag soluk'),
      td(paraBicimle(Number(u.satis_fiyati)), 'sag'),
      td(`%${karMarji(u)}`, 'sag soluk'),
      td(paraBicimle(u.stokDegeri), 'sag'),
      td(eylemler, 'sag'),
    );
    govde.append(tr);
  }
}

// ---------- Hareketler ----------

function filtrelenmisHareketler() {
  const aranan = urunAra(zengin, filtre.arama);
  const izinli = new Set(aranan.map((u) => u.id));
  return hareketler.filter((h) => izinli.has(h.urun_id) && (filtre.hareketTur === 'hepsi' || h.tur === filtre.hareketTur));
}

function hareketleriCiz() {
  const liste = filtrelenmisHareketler();
  const govde = $('hareket-tablosu');
  govde.replaceChildren();
  for (const h of liste.slice(0, 300)) {
    const u = urunBul(h.urun_id);
    if (!u) continue;
    const tr = ogeOlustur('tr');
    const tutar = Number(h.miktar) * Number(h.birim_fiyat);
    const tur = ogeOlustur('span', `tur-hap ${h.tur}`, h.tur === 'giris' ? 'Giriş' : 'Çıkış');
    const turHucre = ogeOlustur('td');
    turHucre.append(tur);
    const urunTd = ogeOlustur('td');
    urunTd.append(urunHucresi(u));
    tr.append(
      ogeOlustur('td', 'soluk nowrap', tarihYaz(h.created_at)),
      urunTd,
      turHucre,
      ogeOlustur('td', `sag kalin ${h.tur}`, `${h.tur === 'giris' ? '+' : '−'}${miktarBicimle(Number(h.miktar), u.birim)}`),
      ogeOlustur('td', 'sag soluk', paraBicimle(Number(h.birim_fiyat))),
      ogeOlustur('td', 'sag', paraBicimle(tutar)),
      ogeOlustur('td', 'soluk', h.aciklama || ''),
    );
    govde.append(tr);
  }
  const giris = liste.filter((h) => h.tur === 'giris').length;
  $('hareket-ozet').textContent = `${liste.length} hareket · ${giris} giriş, ${liste.length - giris} çıkış${liste.length > 300 ? ' · son 300 tanesi gösteriliyor' : ''}`;
  document.querySelectorAll('#tur-filtre button').forEach((d) => d.classList.toggle('secili', d.dataset.tur === filtre.hareketTur));
}

// ---------- Raporlar ----------

function raporlariCiz() {
  const gun = filtre.raporGun;
  const simdi = new Date();
  const baslangic = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() - (gun - 1)).getTime();
  const donemde = (h) => new Date(h.created_at).getTime() >= baslangic;
  const ozet = satisOzeti(hareketler, urunler, donemde);

  $('r-ciro').textContent = paraBicimle(ozet.ciro);
  $('r-islem').textContent = `${ozet.islemSayisi} satış işlemi`;
  $('r-maliyet').textContent = paraBicimle(ozet.maliyet);
  $('r-kar').textContent = paraBicimle(ozet.kar);
  $('r-marj').textContent = ozet.ciro ? `Kâr marjı %${Math.round((ozet.kar / ozet.ciro) * 100)}` : '—';
  $('r-ortalama').textContent = paraBicimle(yuvarla(ozet.ciro / gun));

  satisGrafigiCiz($('r-grafik'), gunlukVeri(gun));

  siraliListe($('r-coksatan'), enCokSatanlar(hareketler, urunler, 8, donemde).map((s) => ({
    ad: s.urun.ad, sag: paraBicimle(s.ciro), deger: s.ciro, alt: `${miktarBicimle(s.miktar, s.urun.birim)} satıldı`,
  })), 'Bu dönemde satış yok.');

  siraliListe($('r-kategori'), kategoriyeGoreStokDegeri(zengin).map((k) => ({
    ad: `${KATEGORI_SIMGE[k.kategori] || ''} ${k.kategori}`, sag: paraBicimle(k.deger), deger: k.deger,
  })), 'Stokta ürün yok.');

  document.querySelectorAll('#donem-filtre button').forEach((d) => d.classList.toggle('secili', Number(d.dataset.gun) === gun));
}

// CSV dosyasını indirir (Electron "Farklı kaydet" penceresini açar)
function indir(dosyaAdi, metin) {
  const url = URL.createObjectURL(new Blob([metin], { type: 'text/csv;charset=utf-8' }));
  const a = ogeOlustur('a');
  a.href = url;
  a.download = dosyaAdi;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stokCsvIndir() {
  const satirlar = [...zengin].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map((u) => [
    u.ad, u.barkod || '', u.kategori, u.birim, u.stok, Number(u.kritik_seviye), DURUM_YAZISI[u.durum],
    Number(u.alis_fiyati), Number(u.satis_fiyati), u.stokDegeri, u.kacGunYeter ?? '',
  ]);
  indir(`depom-stok-${gunAnahtari(new Date())}.csv`, csvOlustur(
    ['Ürün', 'Barkod', 'Kategori', 'Birim', 'Stok', 'Kritik seviye', 'Durum', 'Alış', 'Satış', 'Stok değeri', 'Kaç gün yeter'], satirlar,
  ));
  bildirimGoster('Stok raporu hazırlandı.');
}

function hareketCsvIndir() {
  const satirlar = filtrelenmisHareketler().map((h) => {
    const u = urunBul(h.urun_id);
    return [tarihYaz(h.created_at), u?.ad ?? '', u?.barkod ?? '', h.tur === 'giris' ? 'Giriş' : 'Çıkış',
      Number(h.miktar), u?.birim ?? '', Number(h.birim_fiyat), yuvarla(Number(h.miktar) * Number(h.birim_fiyat)), h.aciklama || ''];
  });
  indir(`depom-hareketler-${gunAnahtari(new Date())}.csv`, csvOlustur(
    ['Tarih', 'Ürün', 'Barkod', 'Tür', 'Miktar', 'Birim', 'Birim fiyat', 'Tutar', 'Açıklama'], satirlar,
  ));
  bildirimGoster('Hareket listesi hazırlandı.');
}

// ---------- Hepsini çiz ----------

function ekraniGuncelle() {
  zengin = urunleriZenginlestir(urunler, hareketler, new Date());
  const kritikSayisi = zengin.filter((u) => u.durum !== 'normal').length;
  $('kritik-rozeti').textContent = kritikSayisi;
  $('kritik-rozeti').hidden = kritikSayisi === 0;
  paneliCiz();
  urunleriCiz();
  hareketleriCiz();
  raporlariCiz();
}

function sayfaAc(ad) {
  aktifSayfa = ad;
  document.querySelectorAll('.menu-oge').forEach((d) => d.classList.toggle('secili', d.dataset.sayfa === ad));
  document.querySelectorAll('.sayfa').forEach((s) => { s.hidden = s.id !== `sayfa-${ad}`; });
  $('sayfa-basligi').textContent = SAYFA_BASLIKLARI[ad];
  ekraniGuncelle();
}

// ---------- Ürün formu ----------

let duzenlenenUrun = null;
let silmeOnayi = null;

function urunDialogAc(urun = null, barkod = '') {
  duzenlenenUrun = urun;
  $('urun-dialog-baslik').textContent = urun ? 'Ürünü düzenle' : 'Yeni ürün';
  $('u-ad').value = urun?.ad ?? '';
  $('u-barkod').value = urun?.barkod ?? barkod;
  $('u-kategori').value = urun?.kategori ?? KATEGORILER[0];
  $('u-birim').value = urun?.birim ?? 'adet';
  $('u-alis').value = urun ? sayiYaz(Number(urun.alis_fiyati)) : '';
  $('u-satis').value = urun ? sayiYaz(Number(urun.satis_fiyati)) : '';
  $('u-kritik').value = urun ? sayiYaz(Number(urun.kritik_seviye)) : '5';
  $('u-acilis').value = '';
  $('u-acilis-alan').hidden = Boolean(urun);
  $('urun-sil').hidden = !urun;
  $('urun-sil').textContent = 'Ürünü sil';
  silmeOnayi = null;
  $('urun-hata').hidden = true;
  marjiGuncelle();
  $('urun-dialog').showModal();
  $('u-ad').focus();
}

function marjiGuncelle() {
  const alis = sayiCoz($('u-alis').value);
  const satis = sayiCoz($('u-satis').value);
  const not = $('u-marj');
  if (Number.isFinite(alis) && Number.isFinite(satis) && satis > 0) {
    const kar = satis - alis;
    not.textContent = `Birim kâr ${paraBicimle(kar)} · kâr marjı %${Math.round((kar / satis) * 100)}`;
    not.classList.toggle('eksi', kar < 0);
  } else {
    not.textContent = '';
  }
}

async function urunKaydet() {
  const kayit = {
    ad: $('u-ad').value.trim(),
    barkod: barkodTemizle($('u-barkod').value),
    kategori: $('u-kategori').value,
    birim: $('u-birim').value,
    alis_fiyati: sayiCoz($('u-alis').value),
    satis_fiyati: sayiCoz($('u-satis').value),
    kritik_seviye: sayiCoz($('u-kritik').value || '0'),
  };
  const digerleri = urunler.filter((u) => u.id !== duzenlenenUrun?.id);
  const kontrol = urunGecerliMi(kayit, digerleri);
  const acilis = $('u-acilis').value.trim() ? sayiCoz($('u-acilis').value) : 0;
  let hata = kontrol.hata;
  if (kontrol.gecerli && !duzenlenenUrun && acilis > 0) {
    hata = hareketGecerliMi({ tur: 'giris', miktar: acilis, birim_fiyat: kayit.alis_fiyati }, 0, kayit.birim).hata;
  }
  if (!duzenlenenUrun && Number.isNaN(acilis)) hata = 'Açılış stoğu bir sayı olmalı.';
  if (hata) {
    $('urun-hata').textContent = hata;
    $('urun-hata').hidden = false;
    return;
  }

  const veri = { ...kayit, barkod: kayit.barkod || null }; // boş barkod veritabanına null gider
  if (duzenlenenUrun) {
    const { error } = await db.from('depom_urunler').update(veri).eq('id', duzenlenenUrun.id);
    if (error) return hataGoster('Ürün güncellenemedi: ' + error.message);
    bildirimGoster(`${kayit.ad} güncellendi.`);
  } else {
    const { data, error } = await db.from('depom_urunler').insert(veri).select().single();
    if (error) return hataGoster('Ürün eklenemedi: ' + error.message);
    if (acilis > 0) {
      const sonuc = await db.from('depom_hareketler').insert({
        urun_id: data.id, tur: 'giris', miktar: acilis, birim_fiyat: kayit.alis_fiyati, aciklama: 'Açılış stoğu',
      });
      if (sonuc.error) return hataGoster('Açılış stoğu kaydedilemedi: ' + sonuc.error.message);
    }
    bildirimGoster(`${kayit.ad} eklendi.`);
  }
  $('urun-dialog').close();
  await verileriYukle();
}

// Silme iki adımlı: ilk basışta onay ister, 4 saniye içinde ikinci basışta siler
async function urunSil() {
  const dugme = $('urun-sil');
  if (!silmeOnayi) {
    dugme.textContent = 'Emin misin? Hareketleri de silinir';
    silmeOnayi = setTimeout(() => {
      dugme.textContent = 'Ürünü sil';
      silmeOnayi = null;
    }, 4000);
    return;
  }
  clearTimeout(silmeOnayi);
  silmeOnayi = null;
  const { error } = await db.from('depom_urunler').delete().eq('id', duzenlenenUrun.id);
  if (error) return hataGoster('Ürün silinemedi: ' + error.message);
  bildirimGoster(`${duzenlenenUrun.ad} silindi.`);
  $('urun-dialog').close();
  await verileriYukle();
}

// ---------- Stok giriş / çıkış ----------

let hareketUrun = null;
let hareketTur = 'cikis';

function hareketDialogAc(urun, tur = 'cikis', miktar = 1) {
  const dialog = $('hareket-dialog');
  // Aynı ürün açıkken barkod yeniden okutulursa miktarı bir artır
  if (dialog.open && hareketUrun?.id === urun.id && tur === hareketTur) {
    $('h-miktar').value = sayiYaz((sayiCoz($('h-miktar').value) || 0) + 1);
    hareketOnizle();
    return;
  }
  hareketUrun = urun;
  $('h-urun-ad').textContent = urun.ad;
  $('h-urun-alt').textContent = `${urun.barkod || 'Barkodsuz'} · Stok: ${miktarBicimle(urun.stok, urun.birim)}`;
  $('h-birim').textContent = urun.birim;
  $('h-miktar').value = sayiYaz(miktar);
  $('h-aciklama').value = '';
  $('hareket-hata').hidden = true;
  hareketTuruSec(tur);
  if (!dialog.open) dialog.showModal();
  $('h-miktar').select();
}

function hareketTuruSec(tur) {
  hareketTur = tur;
  document.querySelectorAll('#h-tur button').forEach((d) => d.classList.toggle('secili', d.dataset.tur === tur));
  $('h-fiyat').value = sayiYaz(Number(tur === 'giris' ? hareketUrun.alis_fiyati : hareketUrun.satis_fiyati));
  $('h-kaydet').textContent = tur === 'giris' ? 'Girişi kaydet' : 'Satışı kaydet';
  $('h-kaydet').classList.toggle('giris', tur === 'giris');
  hareketOnizle();
}

function hareketOnizle() {
  const miktar = sayiCoz($('h-miktar').value);
  const fiyat = sayiCoz($('h-fiyat').value);
  const gecerli = Number.isFinite(miktar);
  $('h-tutar').textContent = gecerli && Number.isFinite(fiyat) ? paraBicimle(miktar * fiyat) : '—';
  const sonra = gecerli ? yuvarla(hareketUrun.stok + (hareketTur === 'giris' ? miktar : -miktar), 3) : hareketUrun.stok;
  $('h-stok').textContent = `${sayiYaz(hareketUrun.stok)} → ${sayiYaz(sonra)} ${hareketUrun.birim}`;
  $('h-stok').classList.toggle('eksi', sonra < 0);
}

async function hareketKaydet() {
  const u = hareketUrun;
  const kayit = {
    urun_id: u.id,
    tur: hareketTur,
    miktar: sayiCoz($('h-miktar').value),
    birim_fiyat: sayiCoz($('h-fiyat').value),
    aciklama: $('h-aciklama').value.trim() || (hareketTur === 'giris' ? 'Stok girişi' : 'Satış'),
  };
  const kontrol = hareketGecerliMi(kayit, u.stok, u.birim);
  if (!kontrol.gecerli) {
    $('hareket-hata').textContent = kontrol.hata;
    $('hareket-hata').hidden = false;
    return;
  }
  const { error } = await db.from('depom_hareketler').insert(kayit);
  if (error) return hataGoster('Hareket kaydedilemedi: ' + error.message);
  $('hareket-dialog').close();

  const sonra = yuvarla(u.stok + (kayit.tur === 'giris' ? kayit.miktar : -kayit.miktar), 3);
  const miktarYazi = miktarBicimle(kayit.miktar, u.birim);
  bildirimGoster(kayit.tur === 'giris' ? `${u.ad}: ${miktarYazi} giriş yapıldı.` : `${u.ad}: ${miktarYazi} satıldı.`);
  if (kayit.tur === 'cikis' && kritigeDustuMu(u.stok, sonra, Number(u.kritik_seviye))) {
    const mesaj = sonra <= 0
      ? `${u.ad} tükendi.`
      : `${u.ad} kritik seviyede: ${miktarBicimle(sonra, u.birim)} kaldı.`;
    masaustuBildirimi('Kritik stok', mesaj);
    setTimeout(() => bildirimGoster(`⚠ ${mesaj}`, 'uyari'), 300);
  }
  await verileriYukle();
}

// ---------- Barkod ve arama ----------

function barkodOkundu(hamKod) {
  const kod = barkodTemizle(hamKod);
  const urun = zengin.find((u) => u.barkod === kod);
  if (urun) {
    $('arama').value = '';
    aramaSonuclariniGizle();
    hareketDialogAc(urun, $('hareket-dialog').open ? hareketTur : 'cikis');
    return;
  }
  const kontrol = barkodGecerliMi(kod);
  if (!kontrol.gecerli) {
    bildirimGoster(kontrol.hata, 'hata');
    return;
  }
  if ($('hareket-dialog').open) $('hareket-dialog').close();
  $('arama').value = '';
  aramaSonuclariniGizle();
  bildirimGoster('Bu barkod kayıtlı değil. Yeni ürün olarak ekleyebilirsin.', 'uyari');
  urunDialogAc(null, kod);
}

function aramaSonuclariniGizle() {
  $('arama-sonuclari').hidden = true;
}

function aramaSonuclariniCiz() {
  const metin = $('arama').value;
  filtre.arama = metin;
  if (aktifSayfa === 'urunler') urunleriCiz();
  if (aktifSayfa === 'hareketler') hareketleriCiz();

  const kutu = $('arama-sonuclari');
  kutu.replaceChildren();
  if (!metin.trim() || aktifSayfa === 'urunler') {
    kutu.hidden = true;
    return;
  }
  const sonuclar = urunAra(zengin, metin).slice(0, 6);
  if (sonuclar.length === 0) {
    kutu.append(ogeOlustur('li', 'bos', /^\d{4,}$/.test(metin.trim()) ? 'Enter: barkod olarak ara' : 'Eşleşen ürün yok'));
  }
  for (const u of sonuclar) {
    const li = ogeOlustur('li');
    li.append(urunHucresi(u), durumRozeti(u));
    li.addEventListener('mousedown', (olay) => {
      olay.preventDefault(); // input odağını kaybetmeden seç
      $('arama').value = '';
      aramaSonuclariniGizle();
      hareketDialogAc(u, 'cikis');
    });
    kutu.append(li);
  }
  kutu.hidden = false;
}

// Odak bir yazı kutusunda değilken okuyucudan gelen tuşları yakala
let okuyucu = { kod: '', son: 0 };
document.addEventListener('keydown', (olay) => {
  const hedef = olay.target;
  const yaziKutusu = hedef instanceof HTMLInputElement || hedef instanceof HTMLSelectElement || hedef instanceof HTMLTextAreaElement;
  if (yaziKutusu || olay.metaKey || olay.ctrlKey || olay.altKey) return;
  const sonuc = okuyucuTusu(okuyucu, olay.key, olay.timeStamp);
  okuyucu = sonuc.durum;
  if (sonuc.okunan) {
    olay.preventDefault();
    barkodOkundu(sonuc.okunan);
  }
});

// ---------- Supabase ----------

async function verileriYukle() {
  const [u, h] = await Promise.all([
    db.from('depom_urunler').select('*').order('ad'),
    db.from('depom_hareketler').select('*').order('created_at', { ascending: false }),
  ]);
  if (u.error) return hataGoster('Ürünler yüklenemedi: ' + u.error.message);
  if (h.error) return hataGoster('Hareketler yüklenemedi: ' + h.error.message);
  $('hata').hidden = true;
  urunler = u.data;
  hareketler = h.data;
  ekraniGuncelle();
}

// ---------- Olaylar ----------

document.querySelectorAll('.menu-oge').forEach((d) => d.addEventListener('click', () => sayfaAc(d.dataset.sayfa)));
document.querySelectorAll('[data-git]').forEach((d) => d.addEventListener('click', () => sayfaAc(d.dataset.git)));
document.querySelectorAll('[data-kapat]').forEach((d) => d.addEventListener('click', () => d.closest('dialog').close()));

document.querySelectorAll('#durum-filtre button').forEach((d) => d.addEventListener('click', () => {
  filtre.durum = d.dataset.durum;
  urunleriCiz();
}));
document.querySelectorAll('#tur-filtre button').forEach((d) => d.addEventListener('click', () => {
  filtre.hareketTur = d.dataset.tur;
  hareketleriCiz();
}));
document.querySelectorAll('#donem-filtre button').forEach((d) => d.addEventListener('click', () => {
  filtre.raporGun = Number(d.dataset.gun);
  raporlariCiz();
}));
document.querySelectorAll('#h-tur button').forEach((d) => d.addEventListener('click', () => hareketTuruSec(d.dataset.tur)));

$('arama').addEventListener('input', aramaSonuclariniCiz);
$('arama').addEventListener('blur', () => setTimeout(aramaSonuclariniGizle, 100));
$('arama').addEventListener('keydown', (olay) => {
  if (olay.key === 'Escape') {
    $('arama').value = '';
    aramaSonuclariniCiz();
  }
  if (olay.key !== 'Enter') return;
  const metin = $('arama').value.trim();
  if (/^\d{4,13}$/.test(barkodTemizle(metin)) && barkodTemizle(metin) === metin.replace(/\s/g, '')) {
    barkodOkundu(metin);
    return;
  }
  const sonuclar = urunAra(zengin, metin);
  if (sonuclar.length === 1) {
    $('arama').value = '';
    aramaSonuclariniGizle();
    hareketDialogAc(sonuclar[0], 'cikis');
  }
});

$('yeni-urun').addEventListener('click', () => urunDialogAc());
$('urun-formu').addEventListener('submit', (olay) => {
  olay.preventDefault();
  urunKaydet();
});
$('urun-sil').addEventListener('click', urunSil);
$('u-alis').addEventListener('input', marjiGuncelle);
$('u-satis').addEventListener('input', marjiGuncelle);

$('hareket-formu').addEventListener('submit', (olay) => {
  olay.preventDefault();
  hareketKaydet();
});
$('h-miktar').addEventListener('input', hareketOnizle);
$('h-fiyat').addEventListener('input', hareketOnizle);
for (const [id, adim] of [['h-azalt', -1], ['h-artir', 1]]) {
  $(id).addEventListener('click', () => {
    const simdiki = sayiCoz($('h-miktar').value) || 0;
    $('h-miktar').value = sayiYaz(Math.max(simdiki + adim, 1));
    hareketOnizle();
  });
}

$('stok-csv').addEventListener('click', stokCsvIndir);
$('hareket-csv').addEventListener('click', hareketCsvIndir);

// Pencere boyutu değişince grafikleri yeni genişliğe göre yeniden çiz
let boyutZamanlayici = null;
window.addEventListener('resize', () => {
  clearTimeout(boyutZamanlayici);
  boyutZamanlayici = setTimeout(ekraniGuncelle, 150);
});

// ---------- Başlat ----------

async function baslat() {
  for (const k of KATEGORILER) $('u-kategori').append(new Option(k, k));
  for (const b of BIRIMLER) $('u-birim').append(new Option(b, b));
  ekraniGuncelle();

  if (!window.api) {
    return hataGoster('Bu uygulama Electron ile çalışır. Terminalde "npm start" yaz.');
  }
  if ((await window.api.platformGetir()) === 'darwin') document.body.classList.add('mac');

  const ayarlar = await window.api.ayarlariGetir();
  if (!ayarlar.supabaseUrl || !ayarlar.supabaseKey) {
    return hataGoster('.env dosyası bulunamadı ya da boş. .env.example dosyasını kopyalayıp doldur.');
  }
  db = window.supabase.createClient(ayarlar.supabaseUrl, ayarlar.supabaseKey);
  await verileriYukle();
}

baslat();
