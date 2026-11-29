// service worker から依頼された翻訳を Chrome 内蔵 Translator API で行う。
// offscreen document はユーザー操作を受けられないため、モデルのダウンロードは
// setup ページで行い、ここでは利用可能なモデルだけを使う。

const translators = new Map();

async function getTranslator(source, target) {
  const key = `${source}>${target}`;
  if (translators.has(key)) return translators.get(key);
  const availability = await Translator.availability({ sourceLanguage: source, targetLanguage: target });
  if (availability === 'unavailable') {
    const e = new Error(`${source} → ${target} の翻訳はこの環境では利用できません。`);
    throw e;
  }
  if (availability !== 'available') {
    const e = new Error('翻訳モデルのダウンロードが必要です。');
    e.needsSetup = true;
    throw e;
  }
  const promise = Translator.create({ sourceLanguage: source, targetLanguage: target });
  translators.set(key, promise);
  try {
    return await promise;
  } catch (err) {
    translators.delete(key);
    throw err;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'offscreen-translate') return false;
  (async () => {
    try {
      if (!('Translator' in self)) {
        throw new Error('このブラウザでは Translator API が使えません（Chrome 138 以降のデスクトップ版が必要です）。');
      }
      const translator = await getTranslator(msg.source, msg.target);
      sendResponse({ ok: true, result: await translator.translate(msg.text) });
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message ?? err), needsSetup: !!err?.needsSetup });
    }
  })();
  return true;
});
