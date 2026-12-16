// オーバーレイの表示内容（翻訳 / 任意テキスト）を別タブから切り替える。
// content script は chrome.storage.local の "display" を監視している。

const textEl = document.getElementById('text');
const statusEl = document.getElementById('status');

function showStatus(display) {
  statusEl.textContent =
    display?.mode === 'custom' ? '現在: 任意のテキストを表示中' : '現在: ピックアップ質問の翻訳を表示中';
}

async function save(next) {
  const { display = { mode: 'translation', customText: '' } } = await chrome.storage.local.get('display');
  const updated = { ...display, ...next };
  await chrome.storage.local.set({ display: updated });
  showStatus(updated);
}

document.getElementById('show').addEventListener('click', () =>
  save({ mode: 'custom', customText: textEl.value }),
);
document.getElementById('back').addEventListener('click', () => save({ mode: 'translation' }));
textEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) document.getElementById('show').click();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.display) return;
  const display = changes.display.newValue;
  // 入力中の内容は上書きしない
  if (document.activeElement !== textEl) textEl.value = display?.customText ?? '';
  showStatus(display);
});

const { display } = await chrome.storage.local.get('display');
textEl.value = display?.customText ?? '';
showStatus(display);
