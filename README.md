# Slido Question Translator

This extension translates the question that is picked up (highlighted) on a Slido wall screen (`wall.sli.do`) and shows it in a floating box drawn in front of everything else on the page.

- Japanese questions are translated into English, and English questions into Japanese, with Chrome's built-in [Translator API](https://developer.chrome.com/docs/ai/translator-api).
- Only the translation is shown, since the original text is already on the Slido screen.
- Drag the title bar to move the box, and drag the bottom-right corner to resize it. Use A− / A＋ to change the text size. Position, size and text size are remembered.
- × hides the box; click the extension icon to show or hide it again.
- The page is watched with a MutationObserver plus a check every second. When the picked-up question changes, the box updates on its own.

## Installation

1. Open `chrome://extensions` and turn on "Developer mode".
2. Click "Load unpacked" and select this folder.
3. Open the Slido wall screen; the translation box appears in the top-left corner.
4. The first time, click "翻訳モデルを準備する" (prepare the translation model) in the box to download the ja⇄en model.

Requirement: desktop Chrome 138 or later.

## How it works

- `content.js`: reads `[data-testid="question-on-wall"].card--highlighted .card__body__text` on `wall.sli.do`, translates it, and renders it in a Shadow DOM box shown with `popover="manual"`, so it sits in the browser's top layer above any `z-index`. Settings are kept in `chrome.storage.local` (key `overlay`).
- `service-worker.js`: toggles the box when the extension icon is clicked.

If Slido changes its DOM, update `HIGHLIGHTED_SELECTOR` in `content.js`.
