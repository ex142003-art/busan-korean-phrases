(() => {
  'use strict';
  const CUSTOM_KEY = 'busanKo.custom.v1';
  const SETTINGS_KEY = 'busanKo.settings.v1';
  const $ = (id) => document.getElementById(id);

  // ---------- 資料 ----------
  const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  let custom = loadJSON(CUSTOM_KEY, []);
  const firstVisit = !localStorage.getItem(SETTINGS_KEY);
  let settings = Object.assign({ voiceMode: 'auto', rate: 0.9, tab: 'fav', hidden: [], favs: [] }, loadJSON(SETTINGS_KEY, {}));
  if (!Array.isArray(settings.hidden)) settings.hidden = [];
  if (!Array.isArray(settings.favs)) settings.favs = [];
  // 預設句子改過中文時，把舊代號換成新代號
  const RENAMED = (typeof PRESET_RENAMED === 'object' && PRESET_RENAMED) || {};
  const renameKeys = (keys) => [...new Set(keys.map(k => RENAMED[k] || k))];
  if ([...settings.hidden, ...settings.favs].some(k => RENAMED[k])) {
    settings.hidden = renameKeys(settings.hidden); settings.favs = renameKeys(settings.favs);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }
  const saveCustom = () => localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));
  const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  const ALL_TABS = [
    { id: 'fav', name: '常用', icon: '★' },
    { id: 'custom', name: '我的按鈕', icon: '📝' },
    ...CATEGORIES,
  ];
  const CAT_CHOICES = ALL_TABS.filter(t => t.id !== 'fav');
  const catName = (id) => (ALL_TABS.find(c => c.id === id) || { name: '我的按鈕' }).name;

  // 每個按鈕的固定代號：預設用語用「分類＋中文」，自訂用 id
  const keyOf = (p) => p.custom ? 'c:' + p.id : 'p:' + p.cat + ':' + p.zh;

  function allPhrases() {
    const out = [];
    for (const c of CATEGORIES) for (const [zh, ko] of PRESET_PHRASES[c.id]) out.push({ zh, ko, cat: c.id, custom: false });
    for (const p of custom) out.push({ ...p, custom: true });
    for (const p of out) p.key = keyOf(p);
    return out;
  }
  const isHidden = (p) => settings.hidden.includes(p.key);
  const isFav = (p) => settings.favs.includes(p.key);
  function toggleFav(p) {
    if (isFav(p)) settings.favs = settings.favs.filter(k => k !== p.key);
    else settings.favs.push(p.key);
    saveSettings();
  }
  function toggleHidden(p) {
    if (isHidden(p)) settings.hidden = settings.hidden.filter(k => k !== p.key);
    else settings.hidden.push(p.key);
    saveSettings();
  }
  function moveFav(p, dir) {
    const i = settings.favs.indexOf(p.key), j = i + dir;
    if (i < 0 || j < 0 || j >= settings.favs.length) return;
    [settings.favs[i], settings.favs[j]] = [settings.favs[j], settings.favs[i]];
    saveSettings();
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
  let editMode = false;
  let currentTab = ALL_TABS.some(t => t.id === settings.tab) ? settings.tab : 'fav';
  if (firstVisit) currentTab = 'basic';
  else if (currentTab === 'fav' && !settings.favs.length && !custom.length) currentTab = 'basic';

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

  function miniBtn(label, aria, cls, fn) {
    const b = document.createElement('button');
    b.className = 'mini' + (cls ? ' ' + cls : '');
    b.textContent = label; b.setAttribute('aria-label', aria); b.title = aria;
    b.onclick = (e) => { e.stopPropagation(); fn(); };
    return b;
  }

  function card(p, opts = {}) {
    const b = document.createElement('div');
    const hidden = isHidden(p);
    b.className = 'phrase' + (p.custom ? ' custom' : '') + (hidden ? ' is-hidden' : '') + (editMode ? ' editing' : '');
    b.setAttribute('role', 'button'); b.tabIndex = 0;
    const zh = document.createElement('div'); zh.className = 'zh';
    zh.textContent = (isFav(p) && !editMode && !opts.reorder ? '★ ' : '') + p.zh;
    const ko = document.createElement('div'); ko.className = 'ko'; ko.textContent = p.ko;
    b.append(zh, ko);
    if (opts.showCat && p.cat && p.cat !== 'custom') {
      const s = document.createElement('div'); s.className = 'cat-label'; s.textContent = '分類：' + catName(p.cat); b.appendChild(s);
    }
    if (hidden) { const s = document.createElement('div'); s.className = 'cat-label'; s.textContent = '（已隱藏）'; b.appendChild(s); }

    const play = () => openPlayer(p);
    b.onclick = editMode ? () => { toggleFav(p); render(); } : play;
    b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.onclick(); } };

    if (editMode) {
      const tools = document.createElement('div'); tools.className = 'tools';
      tools.appendChild(miniBtn(isFav(p) ? '★ 已常用' : '☆ 加常用', isFav(p) ? '移出常用' : '加入常用', 'wide-mini star' + (isFav(p) ? ' on' : ''), () => { toggleFav(p); render(); }));
      if (opts.reorder) {
        tools.appendChild(miniBtn('↑', '往上移', '', () => { moveFav(p, -1); render(); }));
        tools.appendChild(miniBtn('↓', '往下移', '', () => { moveFav(p, 1); render(); }));
      } else {
        tools.appendChild(miniBtn(hidden ? '👁 顯示' : '🙈 隱藏', hidden ? '恢復顯示' : '隱藏這個按鈕', 'wide-mini' + (hidden ? ' on-hidden' : ''), () => { toggleHidden(p); render(); }));
      }
      if (p.custom) {
        tools.appendChild(miniBtn('✎', '編輯', '', () => openEditor(p)));
        tools.appendChild(miniBtn('✕', '刪除', 'del', () => {
          if (confirm('要刪除「' + p.zh + '」這個按鈕嗎？')) {
            custom = custom.filter(x => x.id !== p.id);
            settings.favs = settings.favs.filter(k => k !== p.key);
            settings.hidden = settings.hidden.filter(k => k !== p.key);
            saveCustom(); saveSettings(); render();
          }
        }));
      }
      b.appendChild(tools);
    }
    return b;
  }

  function note(text, cls = 'empty') {
    const e = document.createElement('div'); e.className = cls; e.innerHTML = text; return e;
  }

  function render() {
    renderTabs();
    $('editBtn').textContent = editMode ? '✓ 完成' : '✏️ 整理';
    $('editBtn').classList.toggle('on', editMode);
    document.body.classList.toggle('edit-mode', editMode);
    $('addBtn').classList.toggle('hidden', editMode);
    const list = $('list'); list.innerHTML = '';
    const q = $('search').value.trim().toLowerCase();
    const all = allPhrases();
    const visible = (p) => editMode || !isHidden(p);

    const banner = $('editBanner');
    banner.classList.toggle('hidden', !editMode);
    banner.textContent = currentTab === 'fav'
      ? '✏️ 整理模式中：用 ↑ ↓ 排順序，按「★ 已常用」移出常用。完成後按右上「✓ 完成」。'
      : '✏️ 整理模式中：按「☆ 加常用」放到常用頁，按「隱藏」收起用不到的。完成後按右上「✓ 完成」。';

    if (q) {
      const items = all.filter(p => visible(p) && (p.zh.toLowerCase().includes(q) || p.ko.toLowerCase().includes(q)));
      list.appendChild(note('搜尋結果：' + items.length + ' 筆', 'section-title'));
      for (const p of items) list.appendChild(card(p, { showCat: true }));
      if (!items.length) list.appendChild(note('找不到。可以按「＋ 新增」自己做一個按鈕。'));
      return;
    }

    if (currentTab === 'fav') {
      const byKey = new Map(all.map(p => [p.key, p]));
      settings.favs = settings.favs.filter(k => byKey.has(k));
      const items = settings.favs.map(k => byKey.get(k));
      if (!items.length) {
        list.appendChild(note('「常用」頁還是空的。<br>按右上「✏️ 整理」，在各分類把常用的句子按 ☆ 加進來；<br>或在播放畫面按「☆ 加入常用」。'));
        return;
      }
      for (const p of items) list.appendChild(card(p, { showCat: true, reorder: true }));
      return;
    }

    if (currentTab === 'custom') {
      const items = all.filter(p => p.custom && visible(p));
      if (!custom.length) {
        list.appendChild(note('還沒有自訂按鈕。<br>按右下角「＋ 新增」，打中文就能做出自己的韓文按鈕。'));
        return;
      }
      for (const p of items) list.appendChild(card(p, { showCat: true }));
      const hiddenN = all.filter(p => p.custom && isHidden(p)).length;
      if (!editMode && hiddenN) list.appendChild(note('另有 ' + hiddenN + ' 個已隱藏，按「✏️ 整理」可以找回來。', 'section-title'));
      return;
    }

    const inCat = all.filter(p => p.cat === currentTab);
    inCat.sort((a, b) => (b.custom ? 1 : 0) - (a.custom ? 1 : 0));
    for (const p of inCat) if (visible(p)) list.appendChild(card(p));
    const hiddenN = inCat.filter(isHidden).length;
    if (!editMode && hiddenN) list.appendChild(note('這個分類有 ' + hiddenN + ' 個已隱藏，按「✏️ 整理」可以找回來。', 'section-title'));
    if (!editMode && hiddenN === inCat.length) list.appendChild(note('這個分類的按鈕都被你隱藏了。'));
  }
  $('search').addEventListener('input', render);
  $('editBtn').onclick = () => { editMode = !editMode; stopAll(); render(); window.scrollTo({ top: 0 }); };

  // ---------- 播放視窗 ----------
  let playing = null;
  function updatePlayerFav() {
    if (!playing) return;
    $('favBtn').textContent = isFav(playing) ? '★ 已在常用' : '☆ 加入常用';
  }
  function openPlayer(p) {
    playing = p;
    $('playerKo').textContent = p.ko; $('playerZh').textContent = p.zh;
    updatePlayerFav();
    $('player').classList.remove('hidden');
    speak(p.ko, false);
  }
  $('replayBtn').onclick = () => playing && speak(playing.ko, false);
  $('slowBtn').onclick = () => playing && speak(playing.ko, true);
  $('favBtn').onclick = () => {
    if (!playing) return;
    toggleFav(playing); updatePlayerFav();
    toast(isFav(playing) ? '已加入「常用」頁' : '已從「常用」頁移除');
    render();
  };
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
      const r = await fetch(`https://api.mymemory.translated.net/get?q=${enc}&langpair=${encodeURIComponent(from + '|' + to)}`);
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
    for (const t of CAT_CHOICES) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.icon + ' ' + t.name; s.appendChild(o); }
    s.value = CAT_CHOICES.some(t => t.id === sel) ? sel : 'custom';
  }
  function openEditor(p) {
    editingId = p ? p.id : null;
    $('editorTitle').textContent = p ? '編輯自訂按鈕' : '新增自訂按鈕';
    $('zhInput').value = p ? p.zh : ($('search').value.trim() || '');
    $('koInput').value = p ? p.ko : '';
    fillCatSelect(p ? (p.cat || 'custom') : currentTab);
    $('addFav').checked = p ? isFav(p) : currentTab === 'fav';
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
    let p;
    if (editingId) {
      p = custom.find(x => x.id === editingId);
      if (p) Object.assign(p, { zh, ko, cat });
    } else {
      p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), zh, ko, cat };
      custom.unshift(p);
    }
    saveCustom();
    if (p) {
      const key = 'c:' + p.id;
      const want = $('addFav').checked, has = settings.favs.includes(key);
      if (want && !has) settings.favs.push(key);
      if (!want && has) settings.favs = settings.favs.filter(k => k !== key);
    }
    $('editor').classList.add('hidden');
    if (currentTab !== 'fav' || !$('addFav').checked) currentTab = cat;
    settings.tab = currentTab; saveSettings();
    $('search').value = '';
    render();
    toast('已儲存「' + zh + '」');
  };

  // ---------- 設定 ----------
  $('settingsBtn').onclick = () => {
    $('voiceMode').value = settings.voiceMode; $('rateSelect').value = String(settings.rate);
    $('hiddenCount').textContent = settings.hidden.length ? '（目前隱藏 ' + settings.hidden.length + ' 個）' : '（目前沒有隱藏的按鈕）';
    $('settings').classList.remove('hidden');
  };
  $('voiceMode').onchange = (e) => { settings.voiceMode = e.target.value; saveSettings(); updateChip(); };
  $('rateSelect').onchange = (e) => { settings.rate = parseFloat(e.target.value); saveSettings(); };
  $('testVoice').onclick = () => speak('안녕하세요. 만나서 반갑습니다.', false);
  $('showAllBtn').onclick = () => {
    if (!settings.hidden.length) { toast('目前沒有隱藏的按鈕'); return; }
    if (confirm('要把隱藏的 ' + settings.hidden.length + ' 個按鈕全部顯示回來嗎？')) {
      settings.hidden = []; saveSettings(); render();
      $('hiddenCount').textContent = '（目前沒有隱藏的按鈕）';
      toast('已全部顯示');
    }
  };
  // ---------- 匯出／匯入 ----------
  // 短代碼：預設句子只存編號，自訂按鈕存文字，再用 LZString 壓縮
  const PRESET_KEYS = [];
  // 先放原本的句子，再依版本放新增的句子，舊的代碼編號才不會跑掉
  const presetVer = (row) => row[2] || 0;
  const presetVers = [...new Set(CATEGORIES.flatMap(c => PRESET_PHRASES[c.id].map(presetVer)))].sort((a, b) => a - b);
  for (const v of presetVers) for (const c of CATEGORIES) for (const row of PRESET_PHRASES[c.id]) if (presetVer(row) === v) PRESET_KEYS.push('p:' + c.id + ':' + row[0]);
  const CAT_IDS = CAT_CHOICES.map(t => t.id);

  function exportCode() {
    const toTok = (key) => {
      if (key.startsWith('c:')) { const i = custom.findIndex(p => 'c:' + p.id === key); return i < 0 ? null : '~' + i.toString(36); }
      const i = PRESET_KEYS.indexOf(key); return i < 0 ? null : i.toString(36);
    };
    const toks = (keys) => keys.map(toTok).filter(Boolean).join('.');
    const data = [2, toks(settings.hidden), toks(settings.favs),
      custom.map(p => [p.zh, p.ko, Math.max(0, CAT_IDS.indexOf(p.cat || 'custom'))])];
    if (!data[3].length) data.pop();
    return 'K' + LZString.compressToEncodedURIComponent(JSON.stringify(data));
  }

  const b64urlDecode = (code) => {
    let s = code.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  };
  const okStr = (x) => typeof x === 'string' && x.length > 0 && x.length < 500;

  function parseCode(raw) {
    let code = (raw || '').trim();
    const m = code.match(/#(?:i|import)=([A-Za-z0-9_.+$-]+)/);
    if (m) code = m[1];
    code = code.replace(/\s+/g, '');
    if (code.startsWith('BK1.')) {
      // 舊版長代碼
      const data = JSON.parse(b64urlDecode(code.slice(4)));
      if (!data || data.v !== 1) throw new Error('bad');
      const customIn = (Array.isArray(data.custom) ? data.custom : [])
        .filter(p => p && okStr(p.id) && okStr(p.zh) && okStr(p.ko))
        .map(p => ({ id: p.id, zh: p.zh, ko: p.ko, cat: CAT_IDS.includes(p.cat) ? p.cat : 'custom' }));
      const keys = (a) => renameKeys((Array.isArray(a) ? a : []).filter(okStr));
      return { custom: customIn, hidden: keys(data.hidden), favs: keys(data.favs) };
    }
    if (!code.startsWith('K')) throw new Error('bad');
    const json = LZString.decompressFromEncodedURIComponent(code.slice(1));
    const data = JSON.parse(json);
    if (!Array.isArray(data) || data[0] !== 2) throw new Error('bad');
    const customIn = (Array.isArray(data[3]) ? data[3] : [])
      .filter(a => Array.isArray(a) && okStr(a[0]) && okStr(a[1]))
      .map((a, i) => ({ id: Date.now().toString(36) + i + Math.random().toString(36).slice(2, 6), zh: a[0], ko: a[1], cat: CAT_IDS[a[2]] || 'custom' }));
    const fromToks = (str) => (typeof str === 'string' && str ? str.split('.') : []).map(t => {
      if (t.startsWith('~')) { const p = customIn[parseInt(t.slice(1), 36)]; return p ? 'c:' + p.id : null; }
      return PRESET_KEYS[parseInt(t, 36)] || null;
    }).filter(Boolean);
    return { custom: customIn, hidden: fromToks(data[1]), favs: fromToks(data[2]) };
  }

  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch { return false; }
  }
  const shareLink = () => location.origin + location.pathname + '#i=' + exportCode();

  function showQR(text) {
    const box = $('qrBox');
    try {
      const qr = qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      box.classList.remove('hidden');
      $('qrNote').textContent = '請同行的人用手機相機掃這個 QR code，打開後就會進到匯入畫面。';
    } catch {
      box.classList.add('hidden');
      $('qrNote').textContent = '設定太多，QR code 放不下，請改用「分享連結」。';
    }
  }

  $('exportBtn').onclick = async () => {
    const code = exportCode();
    $('ioText').value = code; $('ioText').select();
    $('codeLen').textContent = '代碼長度：' + code.length + ' 個字元';
    toast(await copyText(code) ? '代碼已複製，貼給對方就可以' : '代碼在下方框框裡，請長按複製');
  };
  $('qrBtn').onclick = () => {
    const link = shareLink();
    $('ioText').value = link;
    $('codeLen').textContent = '';
    showQR(link);
  };
  $('shareLinkBtn').onclick = async () => {
    const link = shareLink();
    $('ioText').value = link;
    $('codeLen').textContent = '';
    if (navigator.share) {
      try { await navigator.share({ title: '釜山旅遊韓語按鈕', text: '打開這個連結就能匯入我的按鈕設定', url: link }); return; } catch {}
    }
    toast(await copyText(link) ? '連結已複製，傳給對方打開就好' : '連結在下方框框裡，請長按複製');
  };
  function doImport(replace) {
    let data;
    try { data = parseCode($('ioText').value); }
    catch { toast('看不懂這段代碼，請確認有完整貼上'); return; }
    const msg = replace
      ? '要用匯入的設定取代這支手機目前的設定嗎？\n（目前的自訂按鈕、常用、隱藏會被清掉）'
      : '要把匯入的設定合併到這支手機嗎？\n（自訂按鈕 ' + data.custom.length + ' 個、常用 ' + data.favs.length + ' 個、隱藏 ' + data.hidden.length + ' 個）';
    if (!confirm(msg)) return;
    if (replace) {
      custom = data.custom; settings.hidden = data.hidden; settings.favs = data.favs;
    } else {
      // 同樣中文＋韓文的自訂按鈕不重複新增
      const remap = new Map();
      for (const p of data.custom) {
        const same = custom.find(x => x.id === p.id || (x.zh === p.zh && x.ko === p.ko));
        if (same) remap.set('c:' + p.id, 'c:' + same.id); else custom.push(p);
      }
      const fix = (k) => remap.get(k) || k;
      settings.hidden = [...new Set(settings.hidden.concat(data.hidden.map(fix)))];
      for (const k of data.favs.map(fix)) if (!settings.favs.includes(k)) settings.favs.push(k);
    }
    saveCustom(); saveSettings();
    $('settings').classList.add('hidden');
    $('qrBox').classList.add('hidden'); $('qrNote').textContent = '';
    currentTab = settings.favs.length ? 'fav' : currentTab; settings.tab = currentTab; saveSettings();
    render();
    toast('匯入完成');
  }
  $('importMergeBtn').onclick = () => doImport(false);
  $('importReplaceBtn').onclick = () => doImport(true);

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

  render();

  // 打開分享連結（#import=...）時，帶到匯入畫面
  const hm = location.hash.match(/^#(?:i|import)=(.+)$/);
  if (hm) {
    const code = hm[1];
    history.replaceState(null, '', location.pathname + location.search);
    $('settingsBtn').onclick();
    $('ioText').value = code;
    toast('收到別人分享的設定，請選「合併匯入」或「取代匯入」');
    setTimeout(() => $('ioText').scrollIntoView({ block: 'center' }), 100);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // 有新版時自動重新整理一次，避免新舊檔案混用
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
})();
