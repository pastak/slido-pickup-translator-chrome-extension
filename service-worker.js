const OFFSCREEN_PATH = 'offscreen/offscreen.html';
let creatingOffscreen = null;

// 拡張機能アイコンのクリックで、Slido 画面上の翻訳オーバーレイの表示/非表示を切り替える
// （frameId を指定しないので、iframe 内の Slido にも届く）
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'toggle-overlay' });
  } catch {
    // Slido がないタブなど、content script がいない場合は何もしない
  }
});

// iframe 内では Translator API が使えないことがあるため、offscreen document で翻訳する
async function ensureOffscreen() {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [url],
  });
  if (contexts.length > 0) return;
  creatingOffscreen ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['DOM_PARSER'],
      justification: 'iframe 内の Slido 画面の質問を Chrome 内蔵 Translator API で翻訳するため',
    })
    .finally(() => {
      creatingOffscreen = null;
    });
  await creatingOffscreen;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'translate') {
    (async () => {
      try {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({ ...msg, type: 'offscreen-translate' });
        sendResponse(res);
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message ?? err) });
      }
    })();
    return true;
  }
  if (msg?.type === 'open-setup') {
    (async () => {
      await chrome.tabs.create({ url: chrome.runtime.getURL('setup/setup.html') });
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});
