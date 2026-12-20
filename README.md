<div align="center">

<img src="docs/brand/logo-horizontal-transparent.png" alt="Hot Mic" width="520" />

**Say it on a call. It burns into UI.**

Hot Mic turns spoken or typed meeting moments into interactive OpenUI cards that can appear in your outgoing camera feed.

[![Live app](https://img.shields.io/badge/live-app-e5383b?labelColor=000000)](https://hot-mic-virid.vercel.app)
[![Website](https://img.shields.io/badge/project-website-e5383b?labelColor=000000)](https://claude.ai/artifact/JUtTr9vejnCKcNRpHKDfvw)
[![CI](https://img.shields.io/github/actions/workflow/status/LSUDOKO/hot-mic/ci.yml?label=CI&color=e5383b&labelColor=000000)](https://github.com/LSUDOKO/hot-mic/actions/workflows/ci.yml)
[![Wildcard](https://img.shields.io/badge/Burn%20the%20Chat-Wildcard-e5383b?labelColor=000000)](https://www.burnthechat.com/)
[![OpenUI](https://img.shields.io/badge/built%20with-OpenUI-e5383b?labelColor=000000)](https://openui.com/)
[![Monid](https://img.shields.io/badge/built%20with-Monid-e5383b?labelColor=000000)](https://monid.ai)
[![License](https://img.shields.io/badge/license-MIT-e5383b?labelColor=000000)](LICENSE)

</div>

<img src="docs/brand/hero-stage.jpg" alt="Hot Mic studio with OpenUI cards" width="100%" />

*The real Hot Mic studio with live OpenUI Gateway cards. The person is a generated stand-in camera image.*

Project website: https://claude.ai/artifact/JUtTr9vejnCKcNRpHKDfvw

## See it in motion

<table>
<tr>
<td width="50%"><img src="docs/gifs/poll.gif" alt="A spoken question becomes a live poll in the camera" width="100%"/><br/><sub><b>Say it.</b> “Goa, Manali or Coorg?” becomes a poll you can vote on.</sub></td>
<td width="50%"><img src="docs/gifs/monid.gif" alt="A live NVIDIA quote fetched through Monid" width="100%"/><br/><sub><b>Ask for live facts.</b> Monid fetches the Nasdaq quote; OpenUI draws it.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/gifs/cards3d.gif" alt="Real Hot Mic cards" width="100%"/><br/><sub><b>Nine card types</b>, all real output from the app.</sub></td>
<td width="50%"><img src="docs/gifs/meet.gif" alt="Hot Mic card visible to everyone on a call" width="100%"/><br/><sub><b>Everyone on the call sees it.</b> It is just your camera feed.</sub></td>
</tr>
</table>

*Clips come from the demo film: real Hot Mic recordings with live OpenUI Gateway and Monid calls. People are generated stand-ins.*

## The 30-second version

1. Speak on a call or type a meeting moment.
2. The trigger gate selects a speech moment, and OpenUI Gateway streams an OpenUI Lang program. Typed requests can be sent directly.
3. OpenUI renders the program as a card with controls the presenter can operate.
4. In Google Meet, opt in to draw the card into your camera track, so other participants can see the video pixels without installing Hot Mic.

## Why this is a Wildcard

Hot Mic is an entry in the **Burn the Chat** OpenUI buildathon's Wildcard track. Each criterion is scored from 1 to 5; OpenUI must be in the loop and the build must work live. See the [event](https://www.burnthechat.com/) and [demo script](docs/DEMO.md).

| Criterion | What judges look for | Where Hot Mic delivers | Evidence |
|---|---|---|---|
| Originality | How unexpected it is | OpenUI cards become outgoing camera pixels | [Camera compositor](extension/src/main-world.ts) |
| Real demo | On the actual thing | Live Gateway studio and a Meet extension | [Production proof](docs/production-proof.json), [extension test](tests/e2e/extension.spec.ts) |
| Reaction | “Why would you even do that?” | Meeting moments become visible, interactive cards | [Demo script](docs/DEMO.md) |

### Originality — how unexpected it is

Generative UI commonly lives in a chat window: a model responds and the user interacts with the result inside the app. Hot Mic takes that idea to a stranger surface: the outgoing camera track. A stat, poll or timer can sit beside the presenter as part of the video that a meeting already carries. The presenter opts in to sharing, and everyone else needs only the call. They see pixels, so they do not need the extension; they also cannot click those pixels remotely.

The [Meet extension](extension/manifest.json) makes that possible with a MAIN-world `getUserMedia` patch. Its [camera compositor](extension/src/main-world.ts) reads frames with `MediaStreamTrackProcessor`, draws the overlay with `OffscreenCanvas`, and supplies a track through `MediaStreamTrackGenerator`. The dock snapshots actual OpenUI `Renderer` output with `html-to-image`, using a rendering approach compatible with Meet's Trusted Types and `strict-dynamic` CSP. The [extension test](tests/e2e/extension.spec.ts) exercises that path against a stand-in page with Meet's CSP.

OpenUI is the answer format, not a decorative layer. Gateway streams OpenUI Lang, the library defines the available components and actions, and the renderer turns the program into the card whose pixels enter the video. The presenter's controls operate the underlying card in the dock.

### Real demo — on the actual thing

The deployed studio has been exercised in Gateway mode, with typed prompts and the camera and microphone off. The [production proof](docs/production-proof.json) records the live responses and generated programs, interaction checks and screenshots, including a [poll refinement](docs/production-refinement.jpg) and [timer](docs/production-timebox.jpg). The [exported session](docs/session-example.json) contains generated programs and presenter state. The extension targets real Google Meet; the evidence does not yet establish delivery to a second participant in a real call.

The automated [end-to-end test](tests/e2e/extension.spec.ts) loads the real extension in Chromium on a stand-in Meet page with Meet's CSP and checks camera-track pixels for the card. It uses a fake camera and Demo mode; it does not prove remote delivery. CI also runs lint, types, unit and browser tests, as listed below.

The approximately one-minute [recording script](docs/DEMO.md) starts with a real remote Meet view, then shows a Gateway stat and bars, a presenter-operated poll, a budget split refined and undone, and a timer started and paused. It finishes by turning sharing off, exporting JSON and returning to the studio and remote view. The video link is to be added at submission. Real microphone recognition, webcam hand tracking, OBS Virtual Camera, multi-person Meet delivery and independent reactions still need manual verification.

### Reaction — “why would you even do that?”

First, a sales stat appears next to your face while you talk. It is absurd because a meeting participant has seemingly become a live presentation surface; it is useful because the number is visible where everyone is already looking. Next comes a poll for the whole call: the group can discuss its choices while the presenter records votes in the dock, and everyone sees the tally in the video. It feels like a broadcast graphic that can be operated during a conversation.

A timer puts the remaining discussion time in that same shared view. A countdown beside someone's face is a peculiar meeting accessory, but it makes the timebox hard to miss. Voice refinement lets a spoken change update a working card, keeping the conversation moving instead of making the presenter rebuild the visual. The scripted sequence demonstrates refinement with a budget split before the timer.

Finally, the web studio's [air pinch](src/hooks/usePinch.ts) can press a card control in mid-air: a gesture that looks theatrical but offers a hands-free way to interact. Show this through the studio and OBS Virtual Camera; the Meet extension uses ordinary pointer and keyboard controls. The intended payoff is a live audience reaction, which has not yet been independently verified. The scripted video and real speech, hand tracking and OBS route still require manual verification.

### OpenUI is doing real work

| OpenUI piece | Role and evidence |
|---|---|
| `defineComponent` | Defines the card components and their schemas in [the HUD library](src/lib/hud/library.tsx). |
| `createLibrary` | Assembles those components into the HUD library in [the same file](src/lib/hud/library.tsx). |
| `Renderer` | Renders each streamed card in [HudCard](src/components/HudCard.tsx). |
| `defineAction` and custom actions | Defines `LogDecision` and invokes it from cards in [the HUD library](src/lib/hud/library.tsx); [HudCard](src/components/HudCard.tsx) passes actions to the host. |
| OpenUI CLI `generate --spec` | `npm run spec` generates [the library spec](src/generated/hud.spec.json); see [package.json](package.json). |
| `generateSystemPrompt` | Builds the Gateway prompt from the spec and [prompt options](src/lib/hud/prompt-options.ts) in [gateway.ts](src/lib/gateway.ts). |
| Gateway streaming | [The burn route](src/app/api/burn/route.ts) streams live OpenUI Lang to the client. |

## Live data with Monid

Meetings stall on “what is X right now?” Hot Mic hears the question and fetches the real fact through [Monid](https://monid.ai), a tool gateway for agents with one key, one balance and pay-per-call access. OpenUI turns it into a card in your camera, labelled `Live data · via Monid · <source>`.

<img src="docs/monid-live.jpg" alt="Live Nasdaq quote in a Hot Mic card" width="100%" />

*A live Nasdaq quote fetched through Monid and rendered by OpenUI. The person is a generated stand-in camera image.*

1. The `planLookup` intent gate selects live-data questions.
2. Monid receives `POST /v1/run`; it returns synchronously or Hot Mic polls `/v1/runs/:id`.
3. Output is trimmed and passed to the OpenUI Gateway as labelled untrusted data.
4. The card streams back with an `X-Hotmic-Source` response header.
5. A provenance chip is rendered on the card and drawn into the camera.

| Provider and endpoint | Used for | Returns |
|---|---|---|
| `nasdaq /get_stock_quote` | Recognised company or `$TICKER` stock price questions | A stock quote |
| `parallel /search` (fast mode) | Latest news, weather, look-ups and other live questions | Web search results |

**Guardrails**

- Off unless `MONID_API_KEY` is set; never used in demo mode.
- Only new cards matching the live-data intent are eligible.
- A 12-second deadline falls back to writing the card without live data.
- `HOTMIC_MONID_DAILY_CAP` limits calls per server instance (default 300).
- Fetched data is labelled untrusted; the key stays on the server.

**Try it:** “what is nvidia stock trading at right now” or “what is the latest news on the James Webb telescope”.

## How it works

```mermaid
flowchart LR
    A[Speech or typing] --> B[Trigger gate / direct burn]
    B --> C["/api/burn"]
    C --> D[OpenUI Gateway]
    C --> M[Optional Monid lookup]
    M --> D
    D --> E[Streamed OpenUI Lang]
    E --> F[OpenUI Renderer]
    F --> G[html-to-image snapshot]
    G --> H[Overlay canvas]
    H --> I[MediaStreamTrackGenerator]
    I --> J[Google Meet]
```

In the extension, [the dock](extension/src/content.tsx) renders and snapshots cards. The [main-world camera wrapper](extension/src/main-world.ts) reads camera frames, draws the opted-in overlay onto a canvas, and supplies a generated video track to Meet. Sharing starts off; the presenter can turn it off or clear cards. If the required browser APIs are unavailable, the original camera is used.

The [API proxy](src/proxy.ts) permits same-origin and originless requests and allows cross-origin browser access from `https://meet.google.com`; CORS is not authentication. The [rate limit](src/lib/rate-limit.ts) is per IP with a daily cap, held in memory per server instance. The extension uses a CSP/Trusted Types-compatible rendering approach and a closed shadow root for encapsulation, not a security boundary. Hot Mic does not record raw audio or video; browser speech recognition may process audio through the browser's service. Session saving is opt-in in the studio, and exports contain card programs, state and decisions.

## Design

The studio uses black, film grain, Outfit and JetBrains Mono, with red `#e5383b` as its accent. One [SVG mark](docs/brand/mark.svg) is used for the favicon, app header and extension icons. Cards maintain at least 4.3:1 contrast for red bars and 9:1 for text over a live camera.

## Card library

The [HUD library](src/lib/hud/library.tsx) defines these components. Examples are prompts, so generated output may vary.

| Component | Purpose | Example sentence |
|---|---|---|
| `Hud` | Root container for a card and its blocks | “Summarize the launch plan.” |
| `Stat` | Highlight a number and optional change | “Sales reached 90 lakh this quarter.” |
| `Bars` | Compare values | “Sales went from 40 lakh to 90 lakh.” |
| `Poll` | Presenter-operated local tally | “Options for the offsite: Goa, Manali or Jaipur.” |
| `Checklist` | Track tasks | “We need to book the venue, send invites and order food.” |
| `Split` | Divide an amount across people | “Budget is 50 thousand for 10 people.” |
| `Timer` | Run a specified countdown | “Timebox this discussion for five minutes.” |
| `Timeline` | Show a sequence of steps | “Freeze features Monday, beta Wednesday, launch Friday.” |
| `Step` | One labeled item inside a timeline | “Beta Wednesday.” |
| `Note` | Display a short message or missing detail | “Set a timer; I haven't picked the duration.” |
| `HudButton` | Offer a labeled action | “We decided to launch Friday; log the decision.” |

## Try it

**Live studio:** [hot-mic-virid.vercel.app](https://hot-mic-virid.vercel.app). Start the camera or microphone when you want them, or type a sentence and press Burn. The backend indicator distinguishes Gateway from Demo mode.

**Google Meet extension:**

1. Install dependencies with `npm install`, then run `npm run build:extension`.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/dist`.
3. Open Google Meet. Use the Hot Mic dock to speak or type, then deliberately enable **Share cards on camera**. Operate the cards in the dock; attendees see the result in your video.

**Local development:** Node 22 and Chrome are recommended. Set `THESYS_API_KEY` in `.env.local` for Gateway. Optionally set `MONID_API_KEY` to enable live data and `HOTMIC_MONID_DAILY_CAP` to set the daily call cap (default 300), then run:

```bash
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). For the offline, rule-based demo writer instead of Gateway, run `HOTMIC_DEMO=1 npm run dev`. `npm run spec` regenerates the OpenUI spec, and `npm run build` creates a production build.

**Other calling apps:** Open the studio in Chrome, add a Window Capture of the studio in OBS, press `S` for stage mode, and start OBS Virtual Camera. Select that virtual camera in your calling app. The studio's Hands control enables air pinch. This route remains a manual verification step.

## Quality

The project records passing checks in [GitHub Actions](.github/workflows/ci.yml); browser tests use Chromium, a fake camera and Demo mode. The extension test uses a stand-in Meet page, not a real call.

| Check | Command | Coverage / result |
|---|---|---|
| Lint | `npm run lint` | ESLint |
| Types | `npm run typecheck` | Next type generation and TypeScript |
| Unit | `npm test` | 197 Vitest tests in 17 files |
| End-to-end | `npm run test:e2e` | 22 Playwright tests, including extension camera-pixel compositing |
| Generated spec | `npm run spec && git diff --exit-code src/generated` | CI checks that the spec matches the library |

## Project layout

```text
src/app/          Studio, styles and API routes
src/components/   Stage, camera and rendered cards
src/hooks/        Burn loop, speech and hand tracking
src/lib/          OpenUI library, Gateway, trigger and session logic
src/generated/    Generated OpenUI library spec
extension/        Google Meet extension and camera compositor
tests/            Unit and end-to-end tests
docs/             Demo script, production proof and brand assets
.github/workflows/  GitHub Actions CI
```

## Submission checklist

- [x] Public OpenUI implementation, install steps and a working live studio.
- [x] Real Gateway screenshots, interaction checks and exported session evidence.
- [ ] Tick Best Use of Monid on the entry.
- [ ] Attach and verify the one-minute video on the real camera-native surface; use a consenting participant or a second device you control. [Recording script](docs/DEMO.md).
- [ ] Provide and verify the required public X/LinkedIn post; no post was published by this session.
- [ ] Save and verify the buildathon entry with **Wildcard**, the repository link and the video URL; entry acceptance has not been verified here.

## Licence and credits

Hot Mic is released under the [MIT License](LICENSE). Built with [OpenUI](https://openui.com/), the open-source generative UI toolkit by Thesys.
