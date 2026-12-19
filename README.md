<div align="center">

# 🎙️ Hot Mic

**Say it on a call. It burns into UI.**

Hot Mic turns spoken or typed meeting moments into real OpenUI cards: presenter-operated polls, spoken-number comparisons, checklists, budget splits and timeboxes. Its Google Meet extension composites deliberately shared cards into your outgoing camera. The web studio also supports camera scenes and air-pinch interaction; other participants receive video pixels, not remote interactive controls.

*They burned the chat. I burned the call.*

[![CI](https://github.com/LSUDOKO/hot-mic/actions/workflows/ci.yml/badge.svg)](https://github.com/LSUDOKO/hot-mic/actions/workflows/ci.yml)
![OpenUI](https://img.shields.io/badge/OpenUI-react--lang%201.3-ff6a1a)
![Next.js](https://img.shields.io/badge/Next.js-16-000)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

Built for **[Burn the Chat](https://www.burnthechat.com)**, the OpenUI buildathon · Wildcard track

**[Try the live studio](https://hot-mic-virid.vercel.app)** · [Verified production proof](#verified-production-proof) · [One-minute demo script](docs/DEMO.md)

![Real production Hot Mic studio: Gateway-generated poll with two Goa votes, a bookmarked card and a local decision; camera off](docs/hero.jpg)

<sub>Actual production browser capture · Gateway live, not Demo mode · Camera and microphone off · 19 December 2026</sub>

</div>

---

## Why

Video calls are the last interface where everything is still just talking. Someone reads out numbers, someone lists three options, someone says "let's split it ten ways", and the whole call holds it in their heads. Hot Mic puts that moment on screen as an interface, inside the one video feed everyone is already looking at, with no app for the other people to install.

## Wildcard entry: judging evidence

The [official Wildcard brief](https://www.burnthechat.com) is **“Put OpenUI somewhere surprising.”** It requires a live build, no mockups, with OpenUI drawing the UI or acting as the inference format. The three criteria below are each scored **1–5, equally weighted**; Hottest Build is a separate valid-upvote award. Rules checked on 19 December 2026.

| Official criterion | What Hot Mic brings | Evidence and limits |
|---|---|---|
| **Originality** | Generated UI becomes part of the outgoing camera, rather than another chat window. Presenter-operated cards can be shared without installing an app for attendees. | [Camera compositor](extension/src/main-world.ts), [overlay lifecycle](extension/src/overlay.ts) and **9 extension browser tests** in [CI](https://github.com/LSUDOKO/hot-mic/actions/runs/50501177774). These tests use a stand-in Meet page and fake camera, not a real call. |
| **Real demo** | The deployed studio generates and renders actual OpenUI Lang, accepts votes, refines without losing compatible state, restores with Undo, runs a timer and exports the session. | [Production verification](docs/production-proof.json): **3 HTTP 200 Gateway responses, 17 passed browser checks, no browser errors**, plus the real screenshots and exported programs below. The required video on the camera-native surface still needs to be recorded. |
| **Audience reaction** | The reveal is “the conversation becomes a usable card inside the call”; a poll, budget split or timebox makes that concrete. | [One-minute camera-first demo script](docs/DEMO.md). Independent audience reactions, testimonials and upvote counts have **not** been verified or claimed. |

OpenUI does real work: the server generates the system prompt from our component spec; Gateway returns OpenUI Lang; the actual `<Renderer>` draws interactive cards. Votes and timer controls update local OpenUI state, not a hard-coded screenshot or another model response.

## Verified production proof

Captured from **[the deployed app](https://hot-mic-virid.vercel.app)** on **19 December 2026**, running source commit **`416d68b`**. All images show real browser UI driven through normal controls, with **Gateway live** visible. Generic prompts were typed; camera and microphone stayed off. These are not mockups, synthetic camera scenes or offline Demo-mode captures.

| Proof artifact | What it records |
|---|---|
| [Production verification JSON](docs/production-proof.json) | UTC capture times, deployment ID, source commit, actual HTTP status/mode, passed checks, exact generated programs, screenshot/export SHA-256 hashes and explicit unverified items. This is a recorded project smoke test, not an independent attestation. |
| [Real exported session](docs/session-example.json) | The two generated card programs, the bookmarked poll with two Goa votes and its locked state, the reset timer and the local decision. Downloaded using **Export JSON** in the actual app. No API keys, audio, video or private call content. |
| [Commit-specific GitHub CI](https://github.com/LSUDOKO/hot-mic/actions/runs/50501177774) | Passing lint, type checking, unit tests and Chromium end-to-end tests for the same source commit. Local verification passed **197 unit tests** and **22 browser tests** (13 studio + 9 extension). CI browser tests use Demo mode and fake camera; they are separate from the real Gateway run above. |

The hosted API also returned **400** for an invalid request, **403** for an untrusted browser origin and **204** for the Google Meet preflight. CORS is not authentication, and preflight success is not proof of remote video delivery.

### Refine without losing the vote

Typed: **“Options for the offsite: Goa, Manali or Jaipur.”** Tapped Goa twice, then refined: **“Keep the options and add a note to confirm travel dates.”** Gateway added the note while the same card retained both votes. Undo was then verified to restore the exact original program and both votes.

![Actual production refinement: Gateway adds a travel-date note while retaining two Goa votes and exposing Undo](docs/production-refinement.jpg)

The hero image above shows the next step: Undo, Bookmark and **Lock it in** capture Goa as a **local decision**, not a Slack delivery or a remote guest vote.

### A working five-minute timebox

Typed via the normal starter: **“Timebox the discussion for 5 minutes.”** Gateway generated `Timer("Discussion", 300)`. Start counted down, Pause stopped it, and Reset returned it to **5:00**. Focus one card changes the visible card without clearing session history.

![Actual production Gateway timer after Start, Pause and Reset, with focused-card controls and retained session history](docs/production-timebox.jpg)

### Mobile, without a mock phone frame

The same production session at **390 × 844**, using the system light theme and reduced motion. This is a crop of the real browser screenshot to its original viewport; no device mockup or interface data was added. The run verified no horizontal overflow, a usable composer and an explicit clean-stage exit.

<img src="docs/production-mobile.jpg" alt="Real 390-pixel production mobile viewport with Gateway live, a focused five-minute timer and camera off" width="390" />

### Reproduce the live studio proof

1. Open the [live studio](https://hot-mic-virid.vercel.app). Leave the camera, mic and local saving off.
2. Type the offsite prompt above; wait for **Gateway live** and **OpenUI · ready**. Tap Goa twice.
3. Refine with the travel-date note; verify the votes stay at two. Undo, Bookmark and Lock it in.
4. Choose **Timebox**. Start, Pause and Reset it; enable **Focus one card**.
5. Export JSON and Markdown. Inspect the JSON programs/state and resize to mobile; enter and exit clean stage.

Generated wording may vary. If the indicator says **Demo mode**, that run is not evidence of Gateway inference. Presenter tallies do not let attendees click video pixels remotely.

### Submission checklist

The [official rules](https://www.burnthechat.com/#panel-rules) require a name, one-liner, track, repo/package link and an approximately one-minute **YouTube or Loom video**; Wildcard must show it running on the real surface. A public **X or LinkedIn post tagging @openuidev / OpenUI with the build link** is also required. Screenshots and CI are supporting evidence, not substitutes.

- [x] Public OpenUI implementation, install steps and a working live studio.
- [x] Real Gateway screenshots, interaction checks and exported session evidence.
- [ ] Attach and verify the one-minute video on the real camera-native surface; use a consenting participant or a second device you control. [Recording script](docs/DEMO.md).
- [ ] Provide and verify the required public X/LinkedIn post; no post was published by this session.
- [ ] Save and verify the buildathon entry with **Wildcard**, the repository link and the video URL; entry acceptance has not been verified here.

**Entries and edits close 20 December 2026 at 11:59 PM PT** — **21 December, 07:59 UTC / 13:29 IST**. Real microphone speech, air pinch, OBS Virtual Camera and multi-person Meet delivery remain manual verification steps, not claims made by these screenshots.

## What it does

| You say | The card that burns in |
|---|---|
| "Sales went from 40 lakh to 90 lakh this quarter" | **Stat** with the change + **Bars** comparing the numbers |
| "Options for the offsite: Goa, Manali or Jaipur" | **Poll**: tap to vote, **Lock it in** logs the decision |
| "Budget is 50 thousand for 10 people" | **Split**: per-person share with a live headcount slider |
| "First freeze features, then beta Wednesday, then launch Friday" | **Timeline** of the plan |
| "We need to book venue, send invites, order food" | **Checklist** you can tick off live |
| "Hot mic, timebox this discussion for five minutes" | **Timer** with Start, Pause and Reset |

The studio offers explicit camera start/stop, device and mirror controls, scene placement and size, focused cards, program inspection, and keyboard shortcuts. Refinements keep the committed card usable until a complete valid replacement arrives; failures retain the original, and **Undo** restores its interaction state. Clear, dismiss, eviction and unmount cancel obsolete generation.

**Session capture is off by default.** Bookmarks and recent cards live in memory. Opt into local saving to retain a bounded, versioned session in this browser, or export JSON/Markdown with programs, interaction state and decisions. Restore is explicit; disabling saving discards the saved session. No continuous transcript or raw audio/video is stored by this feature. Web Speech recognition may process audio through the browser's service.

- 🔥 **Streams in**: each card is OpenUI Lang streamed token by token and rendered as it arrives
- 🗳️ **Interactive without a model call**: votes, ticks and sliders are OpenUI state
- **Refine in place**: outer card controls send the program and compatible presenter state back; Undo restores a saved revision
- 📌 **Decisions rail**: `@LogDecision` pins what the call agreed on, and posts it to Slack if you connect a webhook
- ✋ **Air pinch**: MediaPipe hand tracking turns a pinch into a click (and a pinch-drag into a slider move)
- 🎬 **Stage mode** (`S`): hides every control so OBS sends only you + the cards into Meet / Zoom

## How OpenUI is used

Hot Mic is a custom OpenUI component library, not a chat UI.

```
mic ─▶ Web Speech API ─▶ trigger gate ─▶ POST /api/burn ─▶ OpenUI Gateway (thesys)
                         (client, free)                      │  system prompt generated
                                                              │  from the HUD library spec
webcam ◀── <Renderer library={hud}> ◀── streamed OpenUI Lang ◀┘
   ▲                │
   │                └─ onAction: @ToAssistant (refine) · @LogDecision (rail/Slack) · @OpenUrl
   └── MediaPipe HandLandmarker ─▶ pinch cursor ─▶ clicks HUD controls
```

| Piece | Where |
|---|---|
| Component library: `Hud` root + `Stat`, `Bars`, `Poll`, `Checklist`, `Split`, `Timer`, `Timeline`/`Step`, `Note`, `HudButton`, built with `defineComponent` and zod | [`src/lib/hud/library.tsx`](src/lib/hud/library.tsx) |
| Custom action `@LogDecision` with `defineAction` | same file |
| Live state with `useStateField` (poll votes/lock, checklist, split headcount, timer remaining time) and `useTriggerAction` | same file |
| Prompt options: live-call preamble, rules, eight example programs | [`src/lib/hud/prompt-options.ts`](src/lib/hud/prompt-options.ts) |
| Library spec generated by the OpenUI CLI (`openui generate --spec`) before every build | `npm run spec` → `src/generated/hud.spec.json` |
| System prompt from the spec with `generateSystemPrompt({ cloud: true })`, sent to OpenUI Gateway, which validates and corrects the program as it streams | [`src/lib/gateway.ts`](src/lib/gateway.ts) |
| Streaming route (negotiated text/done/error events, bounded deadlines, cancellation; existing plain-text clients still supported) | [`src/app/api/burn/route.ts`](src/app/api/burn/route.ts) |
| `<Renderer>` per card with `onAction` / `onError` | [`src/components/HudCard.tsx`](src/components/HudCard.tsx) |

## Quick start

Needs Node 22+ and Chrome or Edge (for the Web Speech API).

```bash
git clone --branch feat/meet-extension https://github.com/LSUDOKO/hot-mic.git
cd hot-mic
npm install
cp .env.example .env.local
npx @openuidev/cli@latest generate-api-key   # creates a THESYS_API_KEY; put it in .env.local
npm run dev
```

Open http://localhost:3000. Choose **Start camera** if you want video; capture is off initially. Press **Start mic** and talk, or type a sentence and press **Burn**. The backend indicator reports Demo or Gateway only after an actual response.

**No key?** Run demo mode. A small rule-based writer produces real OpenUI Lang for the same library, so the whole renderer path still runs:

```bash
HOTMIC_DEMO=1 npm run dev
```

### Environment

| Variable | Required | What it does |
|---|---|---|
| `THESYS_API_KEY` | yes (unless demo) | OpenUI Gateway key. Server-only. |
| `HOTMIC_MODEL` | no | Gateway model id, default `google/gemini-3.6-flash-free` |
| `SLACK_WEBHOOK_URL` | no | Locked-in decisions are posted here |
| `HOTMIC_DEMO` | no | `1` = offline demo mode, no Gateway call |

## Use it in Google Meet (Chrome extension)

The extension puts the cards straight into the camera Meet sends. No OBS, nothing for the other people on the call to install.

1. Build the current `feat/meet-extension` source with `npm run build:extension` (output in `extension/dist`). The production proof is tied to this source; an older release ZIP may not contain the same studio or sharing safeguards.
2. Open `chrome://extensions` (or `brave://extensions`), turn on **Developer mode**, click **Load unpacked** and pick `extension/dist`.
3. Open or join a call on **meet.google.com**. The **Hot Mic** dock appears at the bottom left.
4. Press **Mic** and talk, or type a sentence and press **Burn**. Card sharing starts **off**. Deliberately enable sharing and select placement/size to send the card column. You operate polls, sliders, timers and refinement in the dock; the outgoing camera carries their pixels.
5. Turn sharing off or clear the cards to remove the overlay immediately. Collapsing the dock preserves interaction state. Muting the video track must remain black, including the overlay.

The dock uses a closed Shadow DOM for best-effort encapsulation, not a security boundary: Meet's page can read the intentionally shared overlay canvas. The extension reports compositor capability and sharing intent, not proof that remote participants received a frame. Its backend indicator distinguishes actual Demo/Gateway responses. Recent cards stay in memory and can be exported as JSON/Markdown directly from the dock; opt-in persistent saving and restore are available in the web studio.

How it works: a script in Meet's page wraps `getUserMedia`, and every camera frame runs through `MediaStreamTrackProcessor` → canvas → `MediaStreamTrackGenerator`, with the card column drawn on top. The dock renders the cards with OpenUI's `<Renderer>` and snapshots them into that column whenever they change. Cards come from the hosted backend at `hot-mic-virid.vercel.app` (OpenUI Gateway; rate limited per IP and per day).

Notes:
- Meet mirrors **your own** preview, so the card text looks reversed to you. Everyone else sees it the right way round.
- Speech recognition uses Chrome's Web Speech API. Brave does not provide it, so in Brave type instead.
- The extension targets Google Meet only. For Zoom or another desktop calling app, use the OBS route below.

## Use it with OBS (Zoom desktop, any app)

1. Run Hot Mic and open it in Chrome.
2. In **OBS**: add a *Window Capture* of the Hot Mic tab, press **S** in Hot Mic for stage mode, then **Start Virtual Camera**.
3. In **Google Meet / Zoom**: pick *OBS Virtual Camera* as your camera.
4. Press **Mic** (and **Hands** for pinch) and talk. Everyone on the call sees the cards in your video.

### Controls

| Key / phrase | Action |
|---|---|
| **Mic** | Listen to your speech |
| **Hands** | Turn on air pinch (MediaPipe loads on demand, ~15 s the first time) |
| `B` | Burn the last thing you said, ignoring the gate |
| `S` | Stage mode on/off |
| `Esc` | Clear all cards |
| "**Hot mic,** make this a checklist" | Wake phrase: always burns |
| "…, **burn that**" | Trailing phrase: always burns |

### The trigger gate

Not every sentence becomes a card. A sentence burns when it has at least 5 words and a signal (numbers, %, options, money, plans, tasks or a decision), and at least 8 s have passed since the last card. That keeps one model call per card and the screen calm. The wake phrases skip both checks.

## Development

```bash
npm run dev        # dev server
npm run spec       # regenerate the OpenUI library spec
npm test           # Vitest: library spec, prompt examples, renderer actions, gate, pinch math
npm run test:e2e   # Playwright: fake camera + demo mode, the full loop in Chromium
npm run lint && npm run typecheck
npm run build
npm run build:extension   # Meet extension -> extension/dist (HOTMIC_API=... to point it elsewhere)
```

### What is tested, and what is not

| Verification surface | Observed result | What it does not prove |
|---|---|---|
| **Deployed Gateway studio**, 19 December 2026 | 17 passed interaction checks, 3 real Gateway responses, JSON/Markdown downloads and no browser errors; [recorded evidence](docs/production-proof.json) | Every possible model output, real speech, webcam gestures or remote call delivery |
| **Unit tests, lint and types** for `416d68b` | 197 local unit tests passed; [CI core job passed](https://github.com/LSUDOKO/hot-mic/actions/runs/50501177774/job/155824652280). Covers prompt/spec, reducer, renderer state, transport, validation, sessions, speech lifecycle and timer logic. | Hardware or network conditions outside the test environment |
| **13 studio browser tests** | Camera opt-in/retry, the seven card kinds, polls/decisions, split math, refine/Undo, timer controls, sessions/exports, mobile and theme controls | CI uses rule-based Demo mode and fake camera, not live inference |
| **9 unpacked-extension browser tests** | Actual camera-track pixels on a stand-in Meet page, sharing off/clear, layout/size, retained poll state, backend mode/export, black native mute and source cleanup; [CI browser job passed](https://github.com/LSUDOKO/hot-mic/actions/runs/50501177774/job/155824652005) | A real Google Meet call with other people, real microphone recognition, real air pinch or OBS Virtual Camera |

## Project layout

```
src/
  app/            page, /api/burn (Gateway stream), /api/decision (Slack), styles
  components/     HotMicStage (stage, actions, keys), HudCard (Renderer), Webcam
  hooks/          useHotMic (the shared burn loop), useSpeech (Web Speech API), usePinch (MediaPipe)
  lib/            hud/ (OpenUI library + prompt), gateway, trigger gate, pinch math, demo writer
extension/        Meet extension: main-world.ts (camera compositor), content.tsx (dock + snapshots)
tests/            unit/ (Vitest + jsdom), e2e/ (Playwright, incl. the extension)
docs/             screenshots, DEMO.md (the 1-minute video script)
```

## License

[MIT](LICENSE)
