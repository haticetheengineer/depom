// main.js: Electron'un "ana süreci". Pencereyi açar, .env dosyasını okur.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { parseEnv } = require('node:util');

// .env dosyasını okuyup Supabase ayarlarını döndürür.
function ayarlariOku() {
  const envYolu = path.join(app.getAppPath(), '.env');
  try {
    const env = parseEnv(fs.readFileSync(envYolu, 'utf8'));
    return {
      supabaseUrl: env.SUPABASE_URL || '',
      supabaseKey: env.SUPABASE_PUBLISHABLE_KEY || '',
    };
  } catch (hata) {
    console.error('.env dosyası okunamadı:', envYolu);
    return { supabaseUrl: '', supabaseKey: '' };
  }
}

function pencereOlustur() {
  const pencere = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1020,
    minHeight: 660,
    title: 'Depom',
    // macOS'ta başlık çubuğunu gizleyip pencere düğmelerini içeriğin üstüne koyar
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f4f5fa',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // Sayfa ile Electron'un iç dünyası birbirinden ayrı
      nodeIntegration: false, // Sayfadaki kod Node.js'e (dosyalara) erişemez
      sandbox: true, // Sayfa kum havuzunda (sınırlı yetkiyle) çalışır
    },
  });

  // Uygulama içinden yeni pencere açılmasını engelle
  pencere.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  pencere.loadFile('index.html');
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && !app.isPackaged) {
    app.dock.setIcon(path.join(__dirname, 'build', 'icon.png'));
  }
  const ayarlar = ayarlariOku();
  ipcMain.handle('ayarlari-getir', () => ayarlar);
  // Sayfa hangi işletim sisteminde çalıştığını bilsin (macOS'ta üst boşluk için)
  ipcMain.handle('platform-getir', () => process.platform);

  pencereOlustur();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) pencereOlustur();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
