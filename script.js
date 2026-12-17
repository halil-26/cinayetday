/*
  İpucu sistemi
  -------------
  İpuçları (görsel, ses, PDF + not) clues/1.enc, clues/2.enc ... dosyalarında ŞİFRELİ durur.
  Şifre, oyuncunun yazdığı cevaptır. Kaynak kodunda ne cevap ne de ipucu dosyaları bulunur.
  Cevap doğruysa dosyanın şifresi çözülür ve ipucu ekranda belirir; yanlışsa çözme başarısız olur.
  Dosyaları üretmek için: node tools/build-clues.js
*/
(() => {
  const CLUE_DIR = 'clues/';
  const ITERATIONS = 600000; // build-clues.js ile aynı olmalı
  const stagesEl = document.getElementById('stages');
  const textEnc = new TextEncoder();
  const textDec = new TextDecoder();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* yoksay */ } }
  };

  // Büyük/küçük harf, boşluk, noktalama ve Türkçe karakter farklarını yok sayar.
  // build-clues.js içindeki fonksiyonla birebir aynı olmalı.
  function normalize(text) {
    return text
      .toLocaleLowerCase('tr-TR')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i')
      .replace(/[^a-z0-9]/g, '');
  }

  async function loadClue(n) {
    try {
      const res = await fetch(`${CLUE_DIR}${n}.enc`);
      return res.ok ? await res.arrayBuffer() : null;
    } catch {
      return null;
    }
  }

  // Yanlış cevapta AES-GCM hata fırlatır.
  async function decryptClue(buffer, answer) {
    const bytes = new Uint8Array(buffer);
    const salt = bytes.slice(0, 16);
    const iv = bytes.slice(16, 28);
    const data = bytes.slice(28);
    const material = await crypto.subtle.importKey(
      'raw', textEnc.encode(normalize(answer)), 'PBKDF2', false, ['deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return JSON.parse(textDec.decode(plain));
  }

  // ---------- Yanlış denemelere bekleme süresi ----------
  // 3. yanlıştan sonra 5 sn, sonra her yanlışta iki katı (en çok 2 dk). Sayfa yenilense de sürer.
  function lockState(n) {
    return store.get(`lock-${n}`) || { fails: 0, until: 0 };
  }
  function registerFail(n) {
    const state = lockState(n);
    state.fails += 1;
    if (state.fails >= 3) {
      const seconds = Math.min(120, 5 * 2 ** (state.fails - 3));
      state.until = Date.now() + seconds * 1000;
    }
    store.set(`lock-${n}`, state);
  }

  // ---------- İpucunu ekrana koyma ----------
  function toBlobUrl(item) {
    const bin = atob(item.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: item.mime }));
  }

  // Dosyaları sırayla gösterir. Ses kaydından sonra başka dosya varsa,
  // kayıt bitince (ya da "devam et" denince) sıradaki dosya açılır.
  function renderFrom(container, items, start) {
    for (let i = start; i < items.length; i++) {
      const item = items[i];
      const url = toBlobUrl(item);

      if (item.type === 'image') {
        const figure = document.createElement('figure');
        figure.className = 'frame';
        const img = document.createElement('img');
        img.alt = 'İpucu görseli';
        img.src = url;
        figure.appendChild(img);
        container.appendChild(figure);

      } else if (item.type === 'audio') {
        const box = document.createElement('div');
        box.className = 'audio-card';
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'auto';
        audio.src = url;
        box.appendChild(audio);
        container.appendChild(box);

        if (i < items.length - 1) {
          let opened = false;
          const skip = document.createElement('button');
          skip.type = 'button';
          skip.className = 'gate';
          skip.textContent = 'Kaydı dinledim, devam et';
          const next = () => {
            if (opened) return;
            opened = true;
            skip.remove();
            renderFrom(container, items, i + 1);
          };
          skip.addEventListener('click', next);
          audio.addEventListener('ended', next);
          box.appendChild(skip);
        }
        return; // sıradaki dosyalar kayıt bitince açılır

      } else if (item.type === 'pdf') {
        const figure = document.createElement('figure');
        figure.className = 'frame';
        const frame = document.createElement('iframe');
        frame.title = 'İpucu belgesi';
        frame.src = url;
        figure.appendChild(frame);
        container.appendChild(figure);

        const link = document.createElement('a');
        link.className = 'pdf-link';
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'PDF dosyasını ayrı sekmede aç';
        container.appendChild(link);
      }
    }
  }

  function showClue(container, clue) {
    container.innerHTML = '';
    container.hidden = false;

    if (clue.note) {
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = clue.note;
      container.appendChild(note);
    }

    renderFrom(container, clue.media || [], 0);
    container.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  // ---------- Cevap kutusu ----------
  async function addStage(n) {
    const buffer = await loadClue(n);
    if (!buffer) return; // başka ipucu yok

    const stage = document.createElement('section');
    stage.className = 'stage';
    stage.innerHTML = `
      <form autocomplete="off">
        <label for="answer-${n}">Cevabını yaz</label>
        <div class="row">
          <input id="answer-${n}" type="text" required autocapitalize="off" spellcheck="false">
          <button type="submit">Gönder</button>
        </div>
        <p class="msg" role="status" aria-live="polite"></p>
      </form>
      <div class="result" hidden></div>`;
    stagesEl.appendChild(stage);

    const form = stage.querySelector('form');
    const input = stage.querySelector('input');
    const button = stage.querySelector('button');
    const msg = stage.querySelector('.msg');
    const result = stage.querySelector('.result');

    let lockTimer = null;
    let lockShown = false;

    // Bekleme süresi doluysa false, sürüyorsa true döner.
    function applyLock() {
      clearTimeout(lockTimer);
      const left = lockState(n).until - Date.now();
      if (left > 0) {
        button.disabled = true;
        lockShown = true;
        msg.className = 'msg error';
        msg.textContent = 'Çok fazla yanlış deneme. Biraz bekleyip tekrar dene.';
        lockTimer = setTimeout(applyLock, left + 50);
        return true;
      }
      button.disabled = false;
      if (lockShown) {
        lockShown = false;
        msg.className = 'msg';
        msg.textContent = '';
      }
      return false;
    }
    applyLock();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (applyLock() || !normalize(input.value)) return;

      button.disabled = true;
      msg.className = 'msg';
      msg.textContent = '';

      try {
        const clue = await decryptClue(buffer, input.value);
        store.set(`lock-${n}`, null);
        msg.className = 'msg ok';
        msg.textContent = 'Doğru cevap. İpucu açıldı.';
        input.disabled = true;
        button.hidden = true;
        showClue(result, clue);
        addStage(n + 1);
      } catch {
        registerFail(n);
        msg.className = 'msg error';
        msg.textContent = 'Cevap yanlış. Tekrar dene.';
        form.classList.remove('shake');
        void form.offsetWidth; // animasyonu yeniden başlat
        form.classList.add('shake');
        button.disabled = false;
        input.select();
        applyLock(); // 3. yanlıştan sonra bekleme mesajı bunun üstüne yazar
      }
    });
  }

  addStage(1);
})();
