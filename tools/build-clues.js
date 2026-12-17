#!/usr/bin/env node
/*
  İpuçlarını şifreler.
  Kullanım:  node tools/build-clues.js   (ya da dosya ana klasördeyse: node build-clues.js)
  Girdi : clues.config.json  (cevaplar + dosya adları + notlar)
  Çıktı : clues/1.enc, clues/2.enc ...  (siteye bunlar yüklenir)
*/
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('node:crypto');

const ITERATIONS = 600000; // script.js ile aynı olmalı
const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.pdf': 'application/pdf'
};

// Proje ana klasörü: index.html'in bulunduğu klasör (script nerede durursa dursun bulunur).
function findRoot() {
  const starts = [__dirname, process.cwd()];
  for (const start of starts) {
    let dir = start;
    for (let i = 0; i < 4; i++) {
      if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
      dir = path.dirname(dir);
    }
  }
  throw new Error('index.html bulunamadı. Komutu proje klasörünün içinden çalıştır.');
}

const root = findRoot();
const outDir = path.join(root, 'clues');

function findConfig() {
  const candidates = [
    path.join(__dirname, 'clues.config.json'),
    path.join(root, 'tools', 'clues.config.json'),
    path.join(root, 'clues.config.json')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

// Listedeki dosyayı önce yazıldığı yerde, sonra tools/raw ve ana klasörde arar.
function findFile(name) {
  const base = path.basename(name);
  const candidates = [
    path.resolve(root, name),
    path.join(root, 'tools', 'raw', base),
    path.join(__dirname, 'raw', base),
    path.join(root, base)
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (found && !found.includes(`${path.sep}raw${path.sep}`)) {
    console.warn(`UYARI: ${base} herkese açık klasörde duruyor. Adresini yazan açabilir; tools/raw içine taşı.`);
  }
  return found;
}

// script.js içindeki fonksiyonla birebir aynı olmalı.
function normalize(text) {
  return text
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]/g, '');
}

async function encrypt(payload, answer) {
  const { subtle } = webcrypto;
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const material = await subtle.importKey(
    'raw', new TextEncoder().encode(normalize(answer)), 'PBKDF2', false, ['deriveKey']
  );
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const data = new Uint8Array(
    await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)))
  );
  return Buffer.concat([salt, iv, data]);
}

async function main() {
  const configPath = findConfig();
  if (!configPath) throw new Error('clues.config.json bulunamadı.');
  const clues = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  // Önce tüm dosyaları kontrol et; eksik varsa hiçbir şeyi silmeden dur.
  const missing = [];
  const resolved = clues.map((clue) =>
    (clue.files || []).map((file) => {
      const found = findFile(file);
      if (!found) missing.push(file);
      return found;
    })
  );
  if (missing.length) {
    throw new Error(`Şu dosyalar bulunamadı: ${missing.join(', ')}\nBunları tools/raw klasörüne koyup adlarının clues.config.json ile aynı olduğundan emin ol.`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const file of fs.readdirSync(outDir)) {
    if (file.endsWith('.enc')) fs.unlinkSync(path.join(outDir, file));
  }

  for (let i = 0; i < clues.length; i++) {
    const { answer, note } = clues[i];
    if (!answer || !normalize(answer)) throw new Error(`İpucu ${i + 1}: cevap boş ya da geçersiz.`);

    const media = resolved[i].map((filePath) => {
      const mime = MIME[path.extname(filePath).toLowerCase()];
      if (!mime) throw new Error(`İpucu ${i + 1}: desteklenmeyen dosya türü (${path.basename(filePath)}).`);
      const type = mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : 'pdf';
      return { type, mime, data: fs.readFileSync(filePath).toString('base64') };
    });

    fs.writeFileSync(path.join(outDir, `${i + 1}.enc`), await encrypt({ note: note || '', media }, answer));
    console.log(`clues/${i + 1}.enc hazır (${media.length} dosya)`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
