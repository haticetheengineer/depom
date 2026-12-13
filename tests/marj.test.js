import { describe, it, expect } from 'vitest';
import { karMarji, ean13GecerliMi } from '../src/stok.js';

describe('karMarji', () => {
  it('satış fiyatına göre yüzde kârı verir', () => {
    expect(karMarji({ alis_fiyati: 115, satis_fiyati: 165 })).toBe(30);
  });
  it('satış fiyatı sıfırsa sıfır döner', () => {
    expect(karMarji({ alis_fiyati: 0, satis_fiyati: 0 })).toBe(0);
  });
});

describe('sınıftaki gerçek barkod', () => {
  it('su şişesinin barkodu geçerli', () => {
    expect(ean13GecerliMi('4006381333931')).toBe(true);
  });
});