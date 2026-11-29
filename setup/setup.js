const PAIRS = [
  ['ja', 'en'],
  ['en', 'ja'],
];
const message = document.getElementById('message');
const button = document.getElementById('download');

function setStatus(source, target, text, progress) {
  document.getElementById(`s-${source}-${target}`).textContent = text;
  if (progress !== undefined) document.getElementById(`p-${source}-${target}`).value = progress;
}

async function refresh() {
  if (!('Translator' in self)) {
    message.textContent = 'このブラウザでは Translator API が使えません（Chrome 138 以降のデスクトップ版が必要です）。';
    button.disabled = true;
    return;
  }
  let allReady = true;
  for (const [source, target] of PAIRS) {
    const a = await Translator.availability({ sourceLanguage: source, targetLanguage: target });
    const label = { available: '準備完了', downloadable: '未ダウンロード', downloading: 'ダウンロード中', unavailable: '利用不可' }[a] ?? a;
    setStatus(source, target, label, a === 'available' ? 1 : undefined);
    if (a !== 'available') allReady = false;
  }
  button.disabled = allReady;
  message.textContent = allReady ? '準備できました。このタブは閉じて大丈夫です。' : '';
}

button.addEventListener('click', async () => {
  button.disabled = true;
  message.textContent = 'ダウンロード中…';
  try {
    // クリック直後（ユーザー操作中）に create() を呼ぶ必要がある
    const translators = await Promise.all(
      PAIRS.map(([source, target]) =>
        Translator.create({
          sourceLanguage: source,
          targetLanguage: target,
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => {
              setStatus(source, target, `${Math.round(e.loaded * 100)}%`, e.loaded);
            });
          },
        }),
      ),
    );
    translators.forEach((t) => t.destroy?.());
    await refresh();
  } catch (err) {
    message.textContent = `失敗しました: ${err.message}`;
    button.disabled = false;
  }
});

refresh().catch((err) => {
  message.textContent = `確認に失敗しました: ${err.message}`;
});
