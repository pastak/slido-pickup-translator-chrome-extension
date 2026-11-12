# Slido Question Translator

This extension shows the question that is picked up (highlighted) on a Slido wall screen (`wall.sli.do`) in Chrome's side panel, in both Japanese and English.

- Japanese questions are translated into English, and English questions into Japanese, with Chrome's built-in [Translator API](https://developer.chrome.com/docs/ai/translator-api).
- Only the translation is shown, since the original text is already on the Slido screen.
- The page is watched with a MutationObserver plus a check every second. When the picked-up question changes, the panel updates on its own.

## Installation

1. Open `chrome://extensions` and turn on "Developer mode".
2. Click "Load unpacked" and select this folder.
3. Open the Slido wall screen and click the extension icon to open the side panel.
4. The first time, click "翻訳モデルを準備する" (prepare the translation model) to download the ja⇄en model.

Requirement: desktop Chrome 138 or later.

## How it works

- `content.js`: reads `[data-testid="question-on-wall"].card--highlighted .card__body__text` on `wall.sli.do` and writes it to `chrome.storage.local` (key `currentQuestion`).
- `sidepanel/`: picks up the change through `storage.onChanged`, translates it and displays it. It also keeps the last 30 questions as history.
- `service-worker.js`: opens the side panel when the extension icon is clicked.

If Slido changes its DOM, update `HIGHLIGHTED_SELECTOR` in `content.js`.
