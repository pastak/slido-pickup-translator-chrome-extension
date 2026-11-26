// 拡張機能アイコンのクリックで、Slido 画面上の翻訳オーバーレイの表示/非表示を切り替える
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'toggle-overlay' });
  } catch {
    // wall.sli.do 以外のタブなど、content script がいない場合は何もしない
  }
});
