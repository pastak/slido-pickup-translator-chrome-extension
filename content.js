// Slido ウォール画面でピックアップ（ハイライト）された質問を監視し、
// Chrome 内蔵 Translator API で翻訳して、画面内の最前面に浮かぶ
// 移動・リサイズ可能なオーバーレイに表示する。

(() => {
  if (window.__slidoTranslatorLoaded) return;
  window.__slidoTranslatorLoaded = true;

  const HIGHLIGHTED_SELECTOR =
    '[data-testid="question-on-wall"].card--highlighted, .card--question.card--highlighted';
  const POLL_INTERVAL_MS = 1000;
  const JA_PATTERN = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
  const MIN_W = 200;
  const MIN_H = 100;
  const DEFAULTS = {
    visible: true,
    fontSize: 40,
    rect: { left: 24, top: 24, width: 560, height: 240 },
  };

  // ---------- 状態 ----------
  let settings = structuredClone(DEFAULTS);
  // 表示内容: 'translation' はピックアップ質問の翻訳、'custom' は任意のテキスト
  let display = { mode: 'translation', customText: '' };
  let editing = false;
  let lastText = null;
  let renderToken = 0;
  const translators = new Map();
  const translationCache = new Map();

  // ---------- オーバーレイ構築 ----------
  // popover="manual" でトップレイヤーに置くことで、z-index に関係なく最前面に出す
  const host = document.createElement('div');
  host.setAttribute('popover', 'manual');
  host.id = 'slido-translator-overlay';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        position: fixed !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        background: transparent !important;
        overflow: visible !important;
        box-sizing: border-box;
      }
      .panel {
        position: relative;
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        background: rgba(20, 20, 24, 0.88);
        color: #fff;
        border: 1px solid rgba(255,255,255,0.18);
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.35);
        font-family: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif;
        line-height: 1.45;
        overflow: hidden;
        backdrop-filter: blur(6px);
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        font-size: 12px;
        color: rgba(255,255,255,0.75);
        background: rgba(255,255,255,0.06);
        cursor: move;
        user-select: none;
        touch-action: none;
        flex: none;
      }
      .bar .title { flex: 1; font-weight: 600; }
      .bar button {
        all: unset;
        cursor: pointer;
        min-width: 22px;
        height: 22px;
        padding: 0 4px;
        text-align: center;
        border-radius: 4px;
        font-size: 13px;
        color: rgba(255,255,255,0.85);
      }
      .bar button:hover { background: rgba(255,255,255,0.15); }
      .body {
        flex: 1;
        overflow: auto;
        padding: 12px 16px;
      }
      .text {
        margin: 0;
        font-size: var(--q-size, 40px);
        font-weight: 600;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .muted { color: rgba(255,255,255,0.55); font-weight: 400; font-size: 14px; }
      .error { color: #ff8a80; font-weight: 400; font-size: 14px; }
      .prepare {
        all: unset;
        cursor: pointer;
        margin-top: 8px;
        padding: 6px 12px;
        border-radius: 6px;
        background: #8ab4f8;
        color: #111;
        font-size: 13px;
      }
      progress { width: 100%; margin-top: 8px; }
      .editor { display: flex; flex-direction: column; gap: 8px; height: 100%; }
      .editor textarea {
        flex: 1;
        min-height: 48px;
        box-sizing: border-box;
        padding: 8px;
        border: 1px solid rgba(255,255,255,0.3);
        border-radius: 6px;
        background: rgba(0,0,0,0.35);
        color: #fff;
        font: inherit;
        font-size: 16px;
        resize: none;
      }
      .editor .row { display: flex; gap: 8px; flex-wrap: wrap; }
      .editor .row .prepare { margin-top: 0; }
      .editor .row .secondary { background: rgba(255,255,255,0.15); color: #fff; }
      .grip {
        position: absolute;
        right: 0;
        bottom: 0;
        width: 18px;
        height: 18px;
        cursor: nwse-resize;
        touch-action: none;
        background:
          linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.35) 60%,
          transparent 60%, transparent 70%, rgba(255,255,255,0.35) 70%, rgba(255,255,255,0.35) 80%, transparent 80%);
      }
    </style>
    <div class="panel">
      <div class="bar">
        <span class="title">Slido 翻訳</span>
        <button type="button" data-act="edit" title="翻訳の代わりに任意のテキストを表示">✎</button>
        <button type="button" data-act="smaller" title="文字を小さく">A−</button>
        <button type="button" data-act="larger" title="文字を大きく">A＋</button>
        <button type="button" data-act="close" title="隠す（拡張アイコンで再表示）">×</button>
      </div>
      <div class="body"><p class="text muted">ピックアップされた質問を待っています…</p></div>
      <div class="grip" title="ドラッグでリサイズ"></div>
    </div>
  `;
  const bar = shadow.querySelector('.bar');
  const body = shadow.querySelector('.body');
  const titleEl = shadow.querySelector('.title');
  const grip = shadow.querySelector('.grip');

  function applyRect() {
    const r = settings.rect;
    const maxW = Math.max(MIN_W, window.innerWidth);
    const maxH = Math.max(MIN_H, window.innerHeight);
    r.width = Math.min(Math.max(r.width, MIN_W), maxW);
    r.height = Math.min(Math.max(r.height, MIN_H), maxH);
    r.left = Math.min(Math.max(r.left, 0), window.innerWidth - Math.min(r.width, 80));
    r.top = Math.min(Math.max(r.top, 0), window.innerHeight - 32);
    Object.assign(host.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      right: 'auto',
      bottom: 'auto',
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  }
  function applyFontSize() {
    host.style.setProperty('--q-size', `${settings.fontSize}px`);
  }

  async function save() {
    try {
      await chrome.storage.local.set({ overlay: settings });
    } catch {
      /* 拡張の再読み込み後などは無視 */
    }
  }

  function bringToFront() {
    if (!settings.visible || !host.isConnected) return;
    // トップレイヤー内で最後に追加された要素が最前面になるので出し直す
    if (host.matches(':popover-open')) host.hidePopover();
    host.showPopover();
  }

  function setVisible(v) {
    settings.visible = v;
    if (v) bringToFront();
    else if (host.matches(':popover-open')) host.hidePopover();
    save();
  }

  // ---------- ドラッグ移動 ----------
  function dragHandler(el, onMove) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const start = { x: e.clientX, y: e.clientY, ...settings.rect };
      const move = (ev) => {
        onMove(start, ev.clientX - start.x, ev.clientY - start.y);
        applyRect();
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        save();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }
  dragHandler(bar, (s, dx, dy) => {
    settings.rect.left = s.left + dx;
    settings.rect.top = s.top + dy;
  });
  dragHandler(grip, (s, dx, dy) => {
    settings.rect.width = s.width + dx;
    settings.rect.height = s.height + dy;
  });

  bar.addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'close') setVisible(false);
    if (act === 'edit') openEditor();
    if (act === 'smaller' || act === 'larger') {
      settings.fontSize = Math.min(160, Math.max(12, settings.fontSize + (act === 'larger' ? 4 : -4)));
      applyFontSize();
      save();
    }
  });

  window.addEventListener('resize', applyRect);
  document.addEventListener('fullscreenchange', bringToFront);

  // ---------- 翻訳 ----------
  function detectPair(text) {
    return JA_PATTERN.test(text)
      ? { source: 'ja', target: 'en' }
      : { source: 'en', target: 'ja' };
  }

  async function getTranslator(source, target, onProgress) {
    if (!('Translator' in self)) {
      throw new Error('このブラウザでは Translator API が使えません（Chrome 138 以降のデスクトップ版が必要です）。');
    }
    const key = `${source}>${target}`;
    if (translators.has(key)) return translators.get(key);
    const availability = await Translator.availability({ sourceLanguage: source, targetLanguage: target });
    if (availability === 'unavailable') {
      throw new Error(`${source} → ${target} の翻訳はこの環境では利用できません。`);
    }
    if (availability !== 'available' && !navigator.userActivation.isActive) {
      const e = new Error('翻訳モデルのダウンロードが必要です。');
      e.needsGesture = true;
      throw e;
    }
    const promise = Translator.create({
      sourceLanguage: source,
      targetLanguage: target,
      monitor(m) {
        m.addEventListener('downloadprogress', (ev) => onProgress?.(ev.loaded));
      },
    });
    translators.set(key, promise);
    try {
      return await promise;
    } catch (err) {
      translators.delete(key);
      if (err?.name === 'NotAllowedError') {
        const e = new Error('翻訳モデルのダウンロードが必要です。');
        e.needsGesture = true;
        throw e;
      }
      throw err;
    }
  }

  // 親ページが allow="translator" を付けていない iframe の中では Translator API が使えない。
  // その場合は拡張機能の offscreen document に翻訳を依頼する。
  const translateInPage =
    'Translator' in self &&
    (document.featurePolicy?.allowsFeature?.('translator') ?? window.top === window);

  async function translateText(text, source, target) {
    if (translateInPage) {
      const translator = await getTranslator(source, target);
      return translator.translate(text);
    }
    const res = await chrome.runtime.sendMessage({ type: 'translate', text, source, target });
    if (res?.ok) return res.result;
    const e = new Error(res?.error ?? '翻訳に失敗しました。');
    e.needsGesture = !!res?.needsSetup;
    throw e;
  }

  function el(tag, props) {
    return Object.assign(document.createElement(tag), props);
  }

  // ---------- 任意テキスト ----------
  function showContent() {
    if (editing) return;
    titleEl.textContent = display.mode === 'custom' ? 'テキスト表示' : 'Slido 翻訳';
    if (display.mode === 'custom') {
      ++renderToken; // 実行中の翻訳結果で上書きしない
      body.replaceChildren(el('p', { className: 'text', textContent: display.customText }));
    } else {
      render(lastText);
    }
  }

  async function setDisplay(next) {
    display = { ...display, ...next };
    showContent();
    try {
      // 他のタブ・iframe のオーバーレイにも storage.onChanged で反映される
      await chrome.storage.local.set({ display });
    } catch {
      /* 拡張の再読み込み後などは無視 */
    }
  }

  function openEditor() {
    if (editing) return;
    editing = true;
    ++renderToken;
    const textarea = el('textarea', {
      value: display.customText,
      placeholder: '表示したいテキストを入力（Ctrl/⌘+Enter で表示）',
    });
    const show = el('button', { type: 'button', className: 'prepare', textContent: 'このテキストを表示' });
    const back = el('button', { type: 'button', className: 'prepare secondary', textContent: '翻訳表示に戻す' });
    const cancel = el('button', { type: 'button', className: 'prepare secondary', textContent: 'キャンセル' });
    const row = el('div', { className: 'row' });
    row.append(show, back, cancel);
    const editor = el('div', { className: 'editor' });
    editor.append(textarea, row);
    // Slido 側のキーボードショートカットに入力を奪われないようにする
    for (const type of ['keydown', 'keyup', 'keypress']) {
      editor.addEventListener(type, (e) => e.stopPropagation());
    }
    const close = (next) => {
      editing = false;
      if (next) setDisplay(next);
      else showContent();
    };
    show.addEventListener('click', () => close({ mode: 'custom', customText: textarea.value }));
    back.addEventListener('click', () => close({ mode: 'translation' }));
    cancel.addEventListener('click', () => close(null));
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) show.click();
      if (e.key === 'Escape') cancel.click();
    });
    body.replaceChildren(editor);
    textarea.focus();
  }

  async function render(text) {
    if (editing || display.mode !== 'translation') return;
    const token = ++renderToken;
    if (!text) {
      body.replaceChildren(el('p', { className: 'text muted', textContent: '現在ピックアップされている質問はありません。' }));
      return;
    }
    const { source, target } = detectPair(text);
    if (translationCache.has(text)) {
      body.replaceChildren(el('p', { className: 'text', lang: target, textContent: translationCache.get(text) }));
      return;
    }
    body.replaceChildren(el('p', { className: 'text muted', textContent: '翻訳中…' }));
    try {
      const result = await translateText(text, source, target);
      translationCache.set(text, result);
      if (token !== renderToken) return;
      body.replaceChildren(el('p', { className: 'text', lang: target, textContent: result }));
    } catch (err) {
      if (token !== renderToken) return;
      const msg = el('p', { className: 'error', textContent: err.message });
      if (!err.needsGesture) {
        body.replaceChildren(msg);
        return;
      }
      // モデルのダウンロードにはユーザー操作（クリック）が必要
      const btn = el('button', { className: 'prepare', type: 'button', textContent: '翻訳モデルを準備する' });
      const progress = el('progress', { max: 1, value: 0, hidden: true });
      btn.addEventListener('click', async () => {
        if (!translateInPage) {
          // iframe 内ではダウンロードを始められないので、拡張機能の準備ページを開く
          if (btn.dataset.setupOpened) {
            render(lastText);
            return;
          }
          btn.dataset.setupOpened = '1';
          await chrome.runtime.sendMessage({ type: 'open-setup' });
          msg.textContent = '開いたタブでモデルを準備してから、この画面に戻ってください。';
          btn.textContent = '準備できたので再試行';
          return;
        }
        btn.hidden = true;
        progress.hidden = false;
        try {
          const onProgress = (v) => { progress.value = v; };
          await Promise.all([getTranslator('ja', 'en', onProgress), getTranslator('en', 'ja', onProgress)]);
          render(lastText);
        } catch (e) {
          msg.textContent = e.message;
          btn.hidden = false;
          progress.hidden = true;
        }
      });
      body.replaceChildren(msg, btn, progress);
    }
  }

  // ---------- 質問の監視 ----------
  function readHighlightedQuestion() {
    const card = document.querySelector(HIGHLIGHTED_SELECTOR);
    return (card?.querySelector('.card__body__text')?.innerText ?? '').trim();
  }

  function check() {
    if (!host.isConnected) {
      document.body?.append(host);
      bringToFront();
    }
    const text = readHighlightedQuestion();
    if (text === lastText) return;
    lastText = text;
    render(text);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.display) return;
    display = { mode: 'translation', customText: '', ...changes.display.newValue };
    showContent();
  });

  // ---------- 拡張アイコンからの表示切り替え ----------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'toggle-overlay') {
      setVisible(!settings.visible);
      sendResponse({ visible: settings.visible });
    }
  });

  // ---------- 起動 ----------
  (async () => {
    try {
      const { overlay } = await chrome.storage.local.get('overlay');
      if (overlay) settings = { ...structuredClone(DEFAULTS), ...overlay, rect: { ...DEFAULTS.rect, ...overlay.rect } };
      const stored = await chrome.storage.local.get('display');
      if (stored.display) display = { ...display, ...stored.display };
    } catch {
      /* 既定値で続行 */
    }
    applyRect();
    applyFontSize();
    document.body.append(host);
    if (settings.visible) bringToFront();

    let scheduled = false;
    new MutationObserver((mutations) => {
      // 自分のオーバーレイ内の変化は無視
      if (mutations.every((m) => host.contains(m.target))) return;
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        check();
      });
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    setInterval(check, POLL_INTERVAL_MS);
    check();
    showContent();
  })();
})();
