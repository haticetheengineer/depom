// preload.js: Sayfa ile ana süreç arasındaki güvenli köprü.
// Sayfaya yalnızca burada izin verdiğimiz iki fonksiyonu açıyoruz.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ayarlariGetir: () => ipcRenderer.invoke('ayarlari-getir'),
  platformGetir: () => ipcRenderer.invoke('platform-getir'),
});
