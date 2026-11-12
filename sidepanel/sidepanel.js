// サイドパネル: content script が storage に書いた「ピックアップ中の質問」を受け取り、
// Chrome 内蔵 Translator API で翻訳して日英併記で表示する。

const $ = (id) => document.getElementById(id);
const currentEl = $('current');
const historyEl = $('history');
const statusEl = $('status');
const statusTextEl = $('status-text');
const prepareBtn = $('prepare');
const progressEl = $('progress');
const fontSizeEl = $('font-size');

const HISTORY_LIMIT = 30;
const JA_PATTERN = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

/** @type {Map<string, Promise<any>>} "ja>en" などをキーに Translator インスタンスを保持 */
const translators = new Map();
const translationCache = new Map();
let renderToken = 0;
let latestQuestion = null;

// ---------- 言語判定 ----------
// 入力は日本語か英語の想定なので、かな・漢字が含まれていれば日本語とみなす
function detectPair(text) {
  return JA_PATTERN.test(text)
    ? { source: 'ja', target: 'en' }
    : { source: 'en', target: 'ja' };
}

// ---------- Translator API ----------
function showStatus(message, { button = false, progress = null } = {}) {
  statusEl.hidden = false;
  statusTextEl.textContent = message;
  prepareBtn.hidden = !button;
  progressEl.hidden = progress === null;
  if (progress !== null) progressEl.value = progress;
}
function hideStatus() {
  statusEl.hidden = true;
}

async function getTranslator(source, target) {
  if (!('Translator' in self)) {
    throw new Error('このブラウザでは Translator API が使えません（Chrome 138 以降のデスクトップ版が必要です）。');
  }
  const key = `${source}>${target}`;
  if (translators.has(key)) return translators.get(key);

  const availability = await Translator.availability({ sourceLanguage: source, targetLanguage: target });
  if (availability === 'unavailable') {
    throw new Error(`${source} → ${target} の翻訳はこの環境では利用できません。`);
  }

  const promise = Translator.create({
    sourceLanguage: source,
    targetLanguage: target,
    monitor(m) {
      m.addEventListener('downloadprogress', (e) => {
        showStatus(`翻訳モデルをダウンロード中… ${Math.round(e.loaded * 100)}%`, { progress: e.loaded });
        if (e.loaded >= 1) hideStatus();
      });
    },
  });
  translators.set(key, promise);
  try {
    const translator = await promise;
    hideStatus();
    return translator;
  } catch (err) {
    translators.delete(key);
    // モデル未ダウンロード時の create() はユーザー操作（クリック）が必要
    if (err?.name === 'NotAllowedError' || availability !== 'available') {
      const e = new Error('翻訳モデルのダウンロードが必要です。下のボタンを押してください。');
      e.needsGesture = true;
      throw e;
    }
    throw err;
  }
}

async function translate(text) {
  if (translationCache.has(text)) return translationCache.get(text);
  const { source, target } = detectPair(text);
  const translator = await getTranslator(source, target);
  const result = await translator.translate(text);
  translationCache.set(text, result);
  return result;
}

// ボタン押下（ユーザー操作）で両方向のモデルを準備する
prepareBtn.addEventListener('click', async () => {
  prepareBtn.disabled = true;
  showStatus('翻訳モデルを準備しています…', { progress: 0 });
  try {
    await Promise.all([getTranslator('ja', 'en'), getTranslator('en', 'ja')]);
    hideStatus();
    if (latestQuestion) renderQuestion(latestQuestion);
  } catch (err) {
    showStatus(err.message, { button: true });
  } finally {
    prepareBtn.disabled = false;
  }
});

// ---------- 表示 ----------
const LANG_LABEL = { ja: '日本語', en: 'English' };

function block(lang, text, extraClass = '') {
  const wrap = document.createElement('div');
  wrap.className = 'q-block';
  const label = document.createElement('span');
  label.className = 'lang-label';
  label.textContent = LANG_LABEL[lang];
  const p = document.createElement('p');
  p.className = `q-text ${extraClass}`.trim();
  p.lang = lang;
  p.textContent = text;
  wrap.append(label, p);
  return { wrap, p };
}

async function renderQuestion(q) {
  const token = ++renderToken;

  if (!q) {
    currentEl.replaceChildren(
      Object.assign(document.createElement('p'), {
        className: 'placeholder',
        textContent: '現在ピックアップされている質問はありません。',
      }),
    );
    return;
  }

  const { source, target } = detectPair(q.text);
  // 原文はSlido画面に出ているので、翻訳結果だけを表示する
  const translated = block(target, '翻訳中…', 'q-translated pending');

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = [q.author, new Date(q.detectedAt).toLocaleTimeString()].filter(Boolean).join(' · ');

  currentEl.replaceChildren(translated.wrap, meta);

  try {
    const result = await translate(q.text);
    if (token !== renderToken) return; // 翻訳中に質問が切り替わった
    translated.p.textContent = result;
    translated.p.classList.remove('pending');
    addHistory(q, source, result);
  } catch (err) {
    if (token !== renderToken) return;
    translated.p.textContent = err.message;
    translated.p.className = 'q-text q-translated error';
    if (err.needsGesture) showStatus(err.message, { button: true });
  }
}

const historyItems = [];
function addHistory(q, source, translatedText) {
  if (historyItems[0]?.text === q.text) return;
  historyItems.unshift({ text: q.text, translatedText, source });
  historyItems.length = Math.min(historyItems.length, HISTORY_LIMIT);
  historyEl.replaceChildren(
    ...historyItems.map((h) => {
      const li = document.createElement('li');
      li.textContent = h.translatedText;
      li.lang = h.source === 'ja' ? 'en' : 'ja';
      return li;
    }),
  );
}

// ---------- 文字サイズ ----------
async function initFontSize() {
  const { fontSize = 40 } = await chrome.storage.local.get('fontSize');
  fontSizeEl.value = fontSize;
  document.documentElement.style.setProperty('--q-size', `${fontSize}px`);
  fontSizeEl.addEventListener('input', async () => {
    document.documentElement.style.setProperty('--q-size', `${fontSizeEl.value}px`);
    await chrome.storage.local.set({ fontSize: Number(fontSizeEl.value) });
  });
}

// ---------- 起動 ----------
async function init() {
  await initFontSize();

  if (!('Translator' in self)) {
    showStatus('このブラウザでは Translator API が使えません（Chrome 138 以降のデスクトップ版が必要です）。');
  } else {
    const [jaEn, enJa] = await Promise.all([
      Translator.availability({ sourceLanguage: 'ja', targetLanguage: 'en' }),
      Translator.availability({ sourceLanguage: 'en', targetLanguage: 'ja' }),
    ]);
    if (jaEn !== 'available' || enJa !== 'available') {
      showStatus('初回は翻訳モデルのダウンロードが必要です。', { button: true });
    }
  }

  const { currentQuestion = null } = await chrome.storage.local.get('currentQuestion');
  latestQuestion = currentQuestion;
  if (currentQuestion) renderQuestion(currentQuestion);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !('currentQuestion' in changes)) return;
    latestQuestion = changes.currentQuestion.newValue ?? null;
    renderQuestion(latestQuestion);
  });
}

init().catch((err) => showStatus(`初期化に失敗しました: ${err.message}`));
