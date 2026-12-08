# Wini

**Snip anything on your screen and get it explained by an AI tutor, without leaving what you're reading.**

A [WatuLab Digital](https://watulab.com/wini/) product.

Reading a PDF and hit a word, formula or diagram you don't get? Press a shortcut, drag a box over it, and a small chat window pops up next to it explaining it like a patient tutor. Ask follow-ups, then press `Esc` to get back to studying.

- **Snip anything:** text, equations, diagrams and scanned pages. Works over any app.
- **Or just highlight text:** select text in any app and press the text shortcut.
- **Sign in with StudyPal:** no API key needed. Wini uses your [StudyPal](https://studypal.watulab.com) account: a free Lite plan includes AI credits and a number of Wini messages every few hours.
- **Or bring your own keys:** OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, xAI, DeepSeek, Together, any OpenAI-compatible endpoint, and local models through Ollama or LM Studio.
- **Models load automatically:** paste a key and Wini fetches that provider's model list.
- **Tutor-style answers:** short and clear first, with one-click **Simpler**, **Example**, **Go deeper**, **Key terms** and **Quiz me**. Math renders properly.
- **Every chat is saved:** reopen any past chat from History and keep going.
- **Private:** API keys and the StudyPal sign-in are encrypted on your PC with Windows DPAPI. With your own key, snips go only to the provider you chose. With StudyPal, they go through StudyPal to get the answer and are not stored there.
- **Works with text-only models:** if a model can't read images, Wini uses Windows' built-in OCR and sends the text instead.

## Shortcuts

| Action | Default |
|---|---|
| Snip and explain | `Alt+Shift+S` |
| Explain highlighted text | `Alt+Shift+A` |
| Close chat window | `Esc` |
| Cancel a snip | `Esc` or right-click |

You can change both shortcuts in **Settings → General**. Clicking the tray icon also starts a snip.

## Getting started (development)

Requirements: Windows 10/11 and [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev        # run with hot reload
npm run dist       # build the Windows installer into dist/
npm run installer-art   # redraw the installer artwork (after editing scripts/make-installer-art.mjs)
```

On first launch, Settings opens. Click **Sign in with StudyPal** (your browser opens; press Allow), or paste an API key for any provider and its models load automatically. Then press `Alt+Shift+S` anywhere.

For development against a local or preview StudyPal, set `WINI_STUDYPAL_URL` (default `https://studypal.watulab.com`).

## How it works

```
hotkey ─▶ capture the screen under the cursor ─▶ full-screen overlay, drag a box
       ─▶ crop ─▶ chat window opens beside the selection ─▶ stream answer from your provider
```

- **Electron + React + TypeScript**, built with electron-vite. All packages are bundled, so the installed app ships no `node_modules`.
- `src/main`: tray, global shortcuts, screen capture, sessions, provider streaming (official `@anthropic-ai/sdk` and `openai` SDKs).
- `src/main/presets.ts`: the built-in provider list. Add a provider here to ship it as a preset.
- `resources/helper.ps1`: a small long-lived PowerShell helper for Windows OCR and for copying highlighted text.
- `src/renderer`: the overlay, chat window and settings UI.

Data lives in `%APPDATA%\Wini`: `settings.json`, `keys.json` (encrypted) and `sessions/`.

## Contributing

Issues and pull requests are welcome. Run `npm run typecheck` before opening a PR.

## License

[MIT](LICENSE) © 2026 WatuLab Digital
