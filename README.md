# cinayetday

Gazete görseliyle açılan, cevapla ipucu açan kaydırmalı sayfa.

## Klasör yapısı

```
index.html  style.css  script.js
bg.jpeg        (arka plan)
gazete1.jpeg   (ilk ekrandaki gazete)
clues/         (şifreli ipuçları: 1.enc, 2.enc ...)
tools/build-clues.js
tools/clues.config.example.json
```

## İpucu ekleme

1. İpucu dosyalarını (görsel, ses, PDF) `tools/raw/` klasörüne koy. Bu klasör git'e gitmez.
   Aynı dosyaları sitenin ana klasöründe bırakma, orada herkes adresini yazarak açabilir.
2. `tools/clues.config.json` içinde her ipucu için `answer` (cevap), `files` (sırayla gösterilecek dosyalar) ve `note` (not) yaz.
   Ses kaydından sonra başka dosya varsa, o dosya kayıt bitince ya da "Kaydı dinledim, devam et" denince açılır.
3. Proje ana klasöründe `node tools/build-clues.js` çalıştır.
4. Oluşan `clues/` klasörünü siteyle birlikte yayınla.

Cevapta büyük/küçük harf, boşluk, noktalama ve Türkçe karakter farkı (ş/s, ı/i gibi) önemsenmez.
Kısa ve tahmin edilmesi kolay cevaplar şifreyi çevrimdışı denemeyle kırılabilir yapar; mümkünse uzun ve özgün cevaplar seç.

## Yerelde deneme

`fetch` ve şifre çözme `file://` ile çalışmaz, bir sunucu gerekir:

```
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` aç.
