// Slido ウォール画面でピックアップ（ハイライト）された質問を監視し、
// 変化があれば chrome.storage.local に書き込む。サイドパネルは storage の変更を購読する。

(() => {
  const HIGHLIGHTED_SELECTOR =
    '[data-testid="question-on-wall"].card--highlighted, .card--question.card--highlighted';
  const POLL_INTERVAL_MS = 1000;

  let lastText = null;

  function readHighlightedQuestion() {
    const card = document.querySelector(HIGHLIGHTED_SELECTOR);
    if (!card) return null;
    const textEl = card.querySelector('.card__body__text');
    const text = (textEl?.innerText ?? '').trim();
    if (!text) return null;
    const author = (card.querySelector('.author__name')?.innerText ?? '').trim();
    return { text, author };
  }

  async function check() {
    const q = readHighlightedQuestion();
    const text = q?.text ?? '';
    if (text === lastText) return;
    lastText = text;
    try {
      await chrome.storage.local.set({
        currentQuestion: q
          ? { text: q.text, author: q.author, detectedAt: Date.now(), pageUrl: location.href }
          : null,
      });
    } catch (err) {
      // 拡張機能の再読み込み後などでコンテキストが無効になった場合は監視を止める
      console.warn('[Slido Translator] storage write failed:', err);
      stop();
    }
  }

  // DOM 変化に即応しつつ、取りこぼし対策として定期ポーリングも行う
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      check();
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  const timer = setInterval(check, POLL_INTERVAL_MS);

  function stop() {
    observer.disconnect();
    clearInterval(timer);
  }

  check();
})();
