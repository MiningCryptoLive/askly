# Askly — AI Answer Engine

A Perplexity-style answer engine that runs as a static site / installable PWA.
Ask a question and Askly searches the live web, then writes a synthesized
answer with numbered citations you can tap through to the sources.

## How it works

- **No backend.** The page calls the [OpenRouter](https://openrouter.ai) API
  directly from your browser using **your own API key**.
- **Your key stays yours.** It is stored only in your browser's `localStorage`
  on this device — never in the code, never sent anywhere except OpenRouter.
  Get a key at <https://openrouter.ai/keys> (free to create), then open
  **Settings** in Askly and paste it in.
- **Threads, Spaces and history** are also stored only in `localStorage` on
  your device. Clearing site data erases them.

## Features

- **Search modes** — Search (fast), Pro Search (deeper), Research (deepest
  reasoning). The mode picks the matching Perplexity Sonar model tier.
- **Focus modes** — Web, Academic, Social, Video, Finance (domain-filtered
  search; Finance also limits to the past week), and Writing (no web search —
  just generates text with GPT-4o mini).
- **Model picker** — Auto (by mode), Sonar, Sonar Pro, Sonar Reasoning Pro,
  GPT-4o mini (web), Claude Sonnet 4 (web).
- **Citations** — numbered source cards above each answer; inline `[1]` `[2]`
  markers in the text link to the same sources.
- **Threads & Library** — every question starts a thread; follow-ups keep
  context. Search, rename and delete threads in the Library.
- **Related questions** under every answer — tap one to keep going.
- **Discover** — starter topics across tech, science, sports, finance, health.
- **Spaces** — named collections with custom instructions that shape every
  answer in their threads.
- **Answer actions** — Copy, Rewrite (fresh re-ask), Share.
- **Voice input** (where the browser supports it) and **file attach**
  (.txt/.md, up to ~20k characters, added as context).
- **PWA** — add it to your iPhone Home Screen from Safari's Share menu for a
  full-screen, app-like experience.

## Rough cost per question

You pay OpenRouter per use, from your own balance:

| Mode | Model | Approx. cost |
|---|---|---|
| Search | perplexity/sonar | ~$0.001–0.002 per question |
| Pro Search | perplexity/sonar-pro | ~$0.002–0.005 per question |
| Research | perplexity/sonar-reasoning-pro | higher — reasoning tokens add up |
| Writing | openai/gpt-4o-mini | a fraction of a cent |

A $5 OpenRouter top-up covers thousands of quick questions.

## Deploy / update

It's plain static files — no build step:

- **Vercel:** import the repo (or drag the folder into a new project).
  Framework preset: *Other*. No environment variables needed.
- **Any static host** works the same way (Netlify, GitHub Pages, Cloudflare
  Pages…). HTTPS is required for the service worker / install prompt.
- To update, replace the files and redeploy. Bump the `CACHE` version string
  in `sw.js` when you want installed devices to drop the old offline shell
  immediately.

## Files

| File | What it is |
|---|---|
| `index.html` | Page shell, views, modals |
| `styles.css` | All styling (Perplexity-like light UI, dark sidebar/nav) |
| `app.js` | The whole app: state, markdown renderer, OpenRouter streaming, views |
| `sw.js` | Service worker — offline app shell only; never touches API calls |
| `manifest.webmanifest` | PWA manifest |
| `icons/` | App icons (192/512, Apple touch 180, favicon 64) |

## Privacy notes

- Questions go from your browser to OpenRouter, and from there to the model
  provider (Perplexity/OpenAI/Anthropic). Don't ask it things you wouldn't
  type into those services directly.
- Favicon images on source cards come from Google's favicon service.
