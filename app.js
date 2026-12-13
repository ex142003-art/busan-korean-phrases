(() => {
  'use strict';
  const CUSTOM_KEY = 'busanKo.custom.v1';
  const SETTINGS_KEY = 'busanKo.settings.v1';
  const $ = (id) => document.getElementById(id);

  // ---------- 資料 ----------
  const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  let custom = loadJSON(CUSTOM_KEY, []);
  let settings = Object.assign({ voiceMode: 'auto', rate: 0.9, tab: 'custom' }, loadJSON(SETTINGS_KEY, {}));
  const saveCustom = () => localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));
  const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  const ALL_TABS = [{ id: 'custom', name: '我的按鈕', icon: '⭐' }, ...CATEGORIES];
  const catName = (id) => (ALL_TABS.find(c => c.id === id) || { name: '我的按鈕' }).name;

  function allPhrases() {
    const out = [];
    for (const c of CATEGORIES) for (const [zh, ko] of PRESET_PHRASES[c.id]) out.push({ zh, ko, cat: c.id, custom: false });
    for (const p of custom) out.push({ ...p, custom: true });
    return out;
  }

  // ---------- 語音 ----------
  const hasSynth = 'speechSynthesis' in window;
  let koVoice = null;
  function pickVoice() {
    if (!hasSynth) return;
    const vs = speechSynthesis.getVoices();
    const ko = vs.filter(v => (v.lang || '').replace('_', '-').toLowerCase().startsWith('ko'));
    koVoice = ko.find(v => v.localService) || ko[0] || null;
    updateChip();
  }
  function updateChip() {
    const chip = $('voiceChip');
    if (settings.voiceMode === 'online') { chip.textContent = '🔊 使用線上韓文語音（需要網路）'; chip.classList.remove('warn'); return; }
    if (koVoice) { chip.textContent = '🔊 已找到手機的韓文語音：' + koVoice.name; chip.classList.remove('warn'); }
    else if (settings.voiceMode === 'device') { chip.textContent = '⚠️ 沒找到手機的韓文語音，請看設定裡的說明'; chip.classList.add('warn'); }
    else { chip.textContent = '⚠️ 沒找到手機的韓文語音，會改用線上語音（需要網路）'; chip.classList.add('warn'); }
  }
  if (hasSynth) {
    pickVoice();
    speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
    setTimeout(pickVoice, 500); setTimeout(pickVoice, 1500);
  } else updateChip();

  let audio = null;
  function stopAll() {
    if (hasSynth) speechSynthesis.cancel();
    if (audio) { audio.pause(); audio = null; }
  }
  function speakDevice(text, rate) {
    if (!hasSynth) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    if (koVoice) u.voice = koVoice;
    u.rate = rate; u.pitch = 1; u.volume = 1;
    speechSynthesis.speak(u);
    return true;
  }
  function speakOnline(text, rate) {
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ko&ttsspeed=' +
      (rate < 0.8 ? '0.4' : '1') + '&q=' + encodeURIComponent(text.slice(0, 190));
    audio = new Audio(url);
    audio.referrerPolicy = 'no-referrer';
    return audio.play();
  }
  function speak(text, slow) {
    stopAll();
    const rate = slow ? Math.min(settings.rate, 0.6) : settings.rate;
    const mode = settings.voiceMode;
    const useOnline = mode === 'online' || (mode === 'auto' && !koVoice);
    if (useOnline) {
      speakOnline(text, rate).catch(() => {
        if (speakDevice(text, rate)) toast('線上語音播放失敗，改用手機語音。');
        else toast('無法播放語音，請檢查網路或音量。');
      });
    } else if (!speakDevice(text, rate)) {
      speakOnline(text, rate).catch(() => toast('無法播放語音，請檢查網路或音量。'));
    }
  }

  // ---------- 畫面 ----------
  let currentTab = ALL_TABS.some(t => t.id === settings.tab) ? settings.tab : 'custom';
  function renderTabs() {
    const nav = $('tabs'); nav.innerHTML = '';
    for (const t of ALL_TABS) {
      const b = document.createElement('button');
      b.className = 'tab' + (t.id === currentTab ? ' active' : '');
      b.textContent = t.icon + ' ' + t.name;
      b.onclick = () => { currentTab = t.id; settings.tab = t.id; saveSettings(); $('search').value = ''; render(); window.scrollTo({ top: 0 }); };
      nav.appendChild(b);
    }
    nav.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function card(p) {
    const b = document.createElement('div');
    b.className = 'phrase' + (p.custom ? ' custom' : '');
    b.setAttribute('role', 'button'); b.tabIndex = 0;
    const zh = document.createElement('div'); zh.className = 'zh'; zh.textContent = p.zh;
    const ko = document.createElement('div'); ko.className = 'ko'; ko.textContent = p.ko;
    b.append(zh, ko);
    const play = () => openPlayer(p);
    b.onclick = play;
    b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); } };
    if (p.custom) {
      const tools = document.createElement('div'); tools.className = 'tools';
      const ed = document.createElement('button'); ed.className = 'mini'; ed.textContent = '✎'; ed.setAttribute('aria-label', '編輯');
      ed.onclick = (e) => { e.stopPropagation(); openEditor(p); };
      const del = document.createElement('button'); del.className = 'mini del'; del.textContent = '✕'; del.setAttribute('aria-label', '刪除');
      del.onclick = (e) => {
        e.stopPropagation();
        if (confirm('要刪除「' + p.zh + '」這個按鈕嗎？')) { custom = custom.filter(x => x.id !== p.id); saveCustom(); render(); }
      };
      tools.append(ed, del); b.appendChild(tools);
    }
    return b;
  }

  function render() {
    renderTabs();
    const list = $('list'); list.innerHTML = '';
    const q = $('search').value.trim().toLowerCase();
    let items;
    if (q) {
      items = allPhrases().filter(p => p.zh.toLowerCase().includes(q) || p.ko.toLowerCase().includes(q));
      const t = document.createElement('div'); t.className = 'section-title'; t.textContent = '搜尋結果：' + items.length + ' 筆';
      list.appendChild(t);
    } else if (currentTab === 'custom') {
      items = custom.map(p => ({ ...p, custom: true }));
      if (!items.length) {
        const e = document.createElement('div'); e.className = 'empty';
        e.innerHTML = '還沒有自訂按鈕。<br>按右下角「＋ 新增」，打中文就能做出自己的韓文按鈕。<br>上面的分類有預設的旅遊常用語。';
        list.appendChild(e); return;
      }
    } else {
      items = allPhrases().filter(p => p.cat === currentTab);
      items.sort((a, b) => (b.custom ? 1 : 0) - (a.custom ? 1 : 0));
    }
    for (const p of items) {
      if (q || currentTab === 'custom') {
        // 搜尋或「我的按鈕」時顯示分類名稱
        const c = card(p);
        if (p.cat && p.cat !== 'custom') { const s = document.createElement('div'); s.className = 'ko'; s.style.fontSize = '12px'; s.textContent = '分類：' + catName(p.cat); c.appendChild(s); }
        list.appendChild(c);
      } else list.appendChild(card(p));
    }
    if (q && !items.length) {
      const e = document.createElement('div'); e.className = 'empty';
      e.textContent = '找不到。可以按「＋ 新增」自己做一個按鈕。'; list.appendChild(e);
    }
  }
  $('search').addEventListener('input', render);

  // ---------- 播放視窗 ----------
  let playing = null;
  function openPlayer(p) {
    playing = p;
    $('playerKo').textContent = p.ko; $('playerZh').textContent = p.zh;
    $('player').classList.remove('hidden');
    speak(p.ko, false);
  }
  $('replayBtn').onclick = () => playing && speak(playing.ko, false);
  $('slowBtn').onclick = () => playing && speak(playing.ko, true);
  $('closePlayer').onclick = () => { stopAll(); $('player').classList.add('hidden'); };

  // ---------- 翻譯 ----------
  async function translate(text, from, to) {
    const enc = encodeURIComponent(text);
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${enc}`);
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      const out = (j[0] || []).map(s => s[0]).join('').trim();
      if (out) return out;
      throw new Error('empty');
    } catch (e1) {
      const lp = (from === 'zh-TW' ? 'zh-TW' : from) + '|' + (to === 'zh-TW' ? 'zh-TW' : to);
      const r = await fetch(`https://api.mymemory.translated.net/get?q=${enc}&langpair=${encodeURIComponent(lp)}`);
      const j = await r.json();
      const out = j?.responseData?.translatedText?.trim();
      if (out) return out;
      throw new Error('翻譯失敗');
    }
  }

  // ---------- 新增／編輯 ----------
  let editingId = null;
  function fillCatSelect(sel) {
    const s = $('catSelect'); s.innerHTML = '';
    for (const t of ALL_TABS) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.icon + ' ' + t.name; s.appendChild(o); }
    s.value = sel;
  }
  function openEditor(p) {
    editingId = p ? p.id : null;
    $('editorTitle').textContent = p ? '編輯自訂按鈕' : '新增自訂按鈕';
    $('zhInput').value = p ? p.zh : ($('search').value.trim() || '');
    $('koInput').value = p ? p.ko : '';
    fillCatSelect(p ? (p.cat || 'custom') : (currentTab || 'custom'));
    $('backCheck').classList.add('hidden');
    $('editor').classList.remove('hidden');
    if (!p) setTimeout(() => $('zhInput').focus(), 50);
  }
  async function backCheck() {
    const ko = $('koInput').value.trim();
    const box = $('backCheck');
    if (!ko) return;
    box.classList.remove('hidden'); box.textContent = '檢查意思中…';
    try { box.textContent = '韓文翻回中文是：「' + await translate(ko, 'ko', 'zh-TW') + '」'; }
    catch { box.textContent = '目前無法檢查（可能沒有網路）。'; }
  }
  $('addBtn').onclick = () => openEditor(null);
  $('cancelEdit').onclick = () => $('editor').classList.add('hidden');
  $('translateBtn').onclick = async () => {
    const zh = $('zhInput').value.trim();
    if (!zh) { toast('請先輸入中文'); $('zhInput').focus(); return; }
    const btn = $('translateBtn'); btn.disabled = true; btn.textContent = '翻譯中…';
    try { $('koInput').value = await translate(zh, 'zh-TW', 'ko'); await backCheck(); }
    catch { toast('翻譯失敗，請確認有網路，或自己貼上韓文。'); }
    finally { btn.disabled = false; btn.textContent = '翻譯成韓文'; }
  };
  $('recheckBtn').onclick = backCheck;
  $('previewBtn').onclick = () => { const ko = $('koInput').value.trim(); if (ko) speak(ko, false); else toast('還沒有韓文可以試聽'); };
  $('saveBtn').onclick = () => {
    const zh = $('zhInput').value.trim(), ko = $('koInput').value.trim(), cat = $('catSelect').value;
    if (!zh) { toast('請輸入中文'); return; }
    if (!ko) { toast('請先按「翻譯成韓文」'); return; }
    if (editingId) {
      const p = custom.find(x => x.id === editingId);
      if (p) Object.assign(p, { zh, ko, cat });
    } else {
      custom.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), zh, ko, cat });
    }
    saveCustom();
    $('editor').classList.add('hidden');
    currentTab = cat; settings.tab = cat; saveSettings();
    $('search').value = '';
    render();
    toast('已儲存「' + zh + '」');
  };

  // ---------- 設定 ----------
  $('settingsBtn').onclick = () => {
    $('voiceMode').value = settings.voiceMode; $('rateSelect').value = String(settings.rate);
    $('settings').classList.remove('hidden');
  };
  $('voiceMode').onchange = (e) => { settings.voiceMode = e.target.value; saveSettings(); updateChip(); };
  $('rateSelect').onchange = (e) => { settings.rate = parseFloat(e.target.value); saveSettings(); };
  $('testVoice').onclick = () => speak('안녕하세요. 만나서 반갑습니다.', false);
  $('closeSettings').onclick = () => $('settings').classList.add('hidden');

  // 點背景關閉
  for (const id of ['player', 'editor', 'settings']) {
    $(id).addEventListener('click', (e) => { if (e.target.id === id) { if (id === 'player') stopAll(); $(id).classList.add('hidden'); } });
  }

  // ---------- 小提示 ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
  }

  // 第一次打開時沒有自訂按鈕，先顯示「基本禮貌」
  if (currentTab === 'custom' && !custom.length && !localStorage.getItem(SETTINGS_KEY)) currentTab = 'basic';
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
