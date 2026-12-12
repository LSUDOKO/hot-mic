# Hot Mic — build plan

> Say it on a call. It burns into UI.
> Entry for **Burn the Chat** (OpenUI buildathon), **Wildcard** track.

## The idea

Hot Mic listens to you on a live video call. When you say something that deserves a
visual — numbers, options, a plan, a budget — it asks a model to answer in
**OpenUI Lang**, and the streamed interface appears as a floating card next to your
face, inside the webcam feed. You can press its buttons by pinching your fingers in
the air. Through an OBS virtual camera, everyone on the Meet/Zoom call sees it.

## Judging fit (Wildcard: 1–5 each)

| Criterion | How Hot Mic answers it |
| --- | --- |
| Originality | Generative UI rendered *inside a webcam feed* on someone else's video call |
| Real demo | Runs live on a real Google Meet call; no mockups |
| Reaction | "Why would you even do that?" — charts appearing next to your head mid-meeting |

## Architecture

```
mic ──► Web Speech API ──► trigger gate (heuristics + cooldown)
                                   │ utterance
                                   ▼
                         POST /api/burn  (Next.js route, server-only key)
                                   │ system prompt from Hot Mic library spec (cloud: true)
                                   ▼
                         OpenUI Gateway  https://api.thesys.dev/v1  (streams OpenUI Lang,
                                   │                                validated + corrected)
                                   ▼ plain-text deltas
 webcam <video> ◄── overlay ◄── <Renderer library={hudLibrary} isStreaming onAction>
                         ▲
 MediaPipe HandLandmarker ── pinch (thumb tip 4 ↔ index tip 8) ──► click at fingertip
```

- **Component library** (`src/lib/hud/`): custom HUD components built with
  `defineComponent` from `@openuidev/react-lang`, sized for a small video tile.
- **Spec**: `openui generate --spec` writes `src/generated/hud.spec.json` (prebuild step).
- **Server**: `generateSystemPrompt({ cloud: true, library: spec, promptOptions })`
  through the OpenAI SDK pointed at Gateway. Gateway validates and fixes the output
  while it streams.
- **Actions**: `@ToAssistant` refines a card (new turn with the card's program as history);
  custom `@LogDecision` pins a decision to the decisions rail (and optionally posts to a
  Slack incoming webhook).
- **State**: poll votes, checklist ticks and slider values live in OpenUI state fields
  (`useStateField`), so they react instantly without another model call.

## Components

| Name | Use |
| --- | --- |
| `Hud` (root) | One floating card: title + blocks |
| `Stat` | One spoken number as a big KPI |
| `Bars` | Spoken comparisons / changes over time |
| `Poll` | Options someone listed; vote, then lock in a decision |
| `Checklist` | Tasks or steps someone listed |
| `Split` | Budget / cost per person with a live slider |
| `Timeline` + `Step` | A plan or schedule |
| `Note` | One short takeaway |
| `HudButton` | Any action: refine, open a link, log a decision |

## Milestones (one GitHub issue + PR each)

1. **Core loop** — `/api/burn` Gateway route, streaming client, card over webcam, typed input.
2. **HUD component library** — components, prompt options, spec generation, parser tests.
3. **Live speech** — Web Speech API transcript, trigger gate, cooldown, push-to-burn key.
4. **Actions & state** — refine via `@ToAssistant`, `@LogDecision` rail, Slack webhook.
5. **Air pinch** — MediaPipe hand tracking, pinch-to-click with hysteresis, cursor.
6. **Stage mode & docs** — clean capture view for OBS, README, demo script.
7. **Tests & CI** — Vitest units, Playwright e2e with fake media + mocked Gateway, GitHub Actions.

## Testing

| Layer | How |
| --- | --- |
| Library | Parse fixture programs with `createParser(spec.schema, spec.root)`; zero errors/unresolved/orphans |
| Logic | Trigger gate, cooldown, pinch detection, request validation (Vitest) |
| End-to-end | Playwright, Chrome fake camera, mocked `/api/burn` stream; card streams in, buttons fire actions |
| Live | One real Gateway run with the user's `THESYS_API_KEY` |
| Manual | Speech recognition, MediaPipe pinch, OBS virtual camera into Meet |

## Risks

- **Speech latency** — burn on final results only; push-to-burn key as backup.
- **Pinch accuracy** — big targets, hysteresis, mouse always works.
- **Card spam** — 8 s cooldown, max 3 cards, oldest docks away.
- **Free-model quota** — one model call per burn; no separate classifier call.
