# Slido Question Translator

This extension translates the question that is picked up (highlighted) on a Slido wall screen (`wall.sli.do`) and shows it in a floating box drawn in front of everything else on the page.

- Japanese questions are translated into English, and English questions into Japanese, with Chrome's built-in [Translator API](https://developer.chrome.com/docs/ai/translator-api).
- Only the translation is shown, since the original text is already on the Slido screen.
- Drag the title bar to move the box, and drag the bottom-right corner to resize it. Use A− / A＋ to change the text size. Position, size and text size are remembered.
- × hides the box; click the extension icon to show or hide it again.
- Instead of the translation, the box can show any text you type (for example a break notice):
  - In the box: click ✎, type the text, then "このテキストを表示" (or Ctrl/⌘+Enter). "翻訳表示に戻す" switches back to the translation.
  - From another tab: open the extension's options page (right-click the extension icon → オプション) and set the text there, so you don't type on the projected screen.
  - The text is shared through `chrome.storage.local`, so every open Slido screen, including ones in iframes, updates at once.
- The page is watched with a MutationObserver plus a check every second. When the picked-up question changes, the box updates on its own.
- It also works when the Slido wall is embedded in an `<iframe>` on another page (for example the player page of pastak/movie-player). The box is drawn inside that iframe, so it hides together with it.

## Slido embedded in an iframe

Chrome only lets a cross-origin iframe use the Translator API when the embedding page grants it with `allow="translator"`.

- With `allow="translator"`: translation runs inside the iframe exactly as on the top-level page.
- Without it: the extension sends the text to its own offscreen document and translates there. The offscreen document cannot start a model download (no user click there), so the first time the box shows "翻訳モデルを準備する". Clicking it opens a setup tab where you download the ja⇄en models once; then go back and press "準備できたので再試行".

## Installation

1. Open `chrome://extensions` and turn on "Developer mode".
2. Click "Load unpacked" and select this folder.
3. Open the Slido wall screen; the translation box appears in the top-left corner.
4. The first time, click "翻訳モデルを準備する" (prepare the translation model) in the box to download the ja⇄en model.

Requirement: desktop Chrome 138 or later.

## How it works

- `content.js`: reads `[data-testid="question-on-wall"].card--highlighted .card__body__text` on `wall.sli.do`, translates it, and renders it in a Shadow DOM box shown with `popover="manual"`, so it sits in the browser's top layer above any `z-index`. Settings are kept in `chrome.storage.local` (key `overlay`).
- `service-worker.js`: toggles the box when the extension icon is clicked (in every frame), creates the offscreen document and relays translation requests from iframes, and opens the setup page.
- `offscreen/`: translates text for iframes that are not allowed to use the Translator API.
- `setup/`: page for downloading the translation models with a click.
- `control/`: options page for switching between the translation and custom text.

If Slido changes its DOM, update `HIGHLIGHTED_SELECTOR` in `content.js`.

## License

[MIT](LICENSE)
