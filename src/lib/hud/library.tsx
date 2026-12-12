"use client";

/**
 * Hot Mic HUD component library.
 *
 * One contract, two consumers: the browser renders cards with it, and the server
 * prompts the model with its spec (`npm run spec` -> src/generated/hud.spec.json).
 * Keep prop order stable: stored programs are positional.
 */
import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  useIsStreaming,
  useStateField,
  useTriggerAction,
} from "@openuidev/react-lang";
import { z } from "zod";

/* ---------------------------------------------------------------- actions */

export const LogDecision = defineAction({
  name: "LogDecision",
  description:
    "Pin a decision the call agreed on to the decisions rail (and Slack, if connected). decision is a short sentence.",
  params: z.object({ decision: z.string() }),
});

/* ------------------------------------------------------------- primitives */

function fmt(n: number, unit?: string) {
  const v = Number.isInteger(n) ? n.toLocaleString("en-IN") : n.toFixed(1);
  if (!unit) return v;
  return unit.length <= 2 && !/^[a-z]/i.test(unit) ? `${unit}${v}` : `${v} ${unit}`;
}

/* ------------------------------------------------------------- components */

const Stat = defineComponent({
  name: "Stat",
  description:
    "One number someone said, shown big. value is preformatted text (\"₹4.2L\", \"90\", \"38%\"). delta is optional change text (\"+125%\"). trend: up or down.",
  props: z.object({
    label: z.string(),
    value: z.string(),
    delta: z.string().optional(),
    trend: z.enum(["up", "down"]).optional(),
  }),
  component: ({ props }) => (
    <div className="hud-stat" data-testid="hud-stat">
      <span className="hud-stat__label">{props.label}</span>
      <span className="hud-stat__value">{props.value}</span>
      {props.delta ? (
        <span className={`hud-stat__delta hud-stat__delta--${props.trend ?? "up"}`}>
          {props.trend === "down" ? "▼" : "▲"} {props.delta}
        </span>
      ) : null}
    </div>
  ),
});

const Bars = defineComponent({
  name: "Bars",
  description:
    "Horizontal bars comparing a few spoken numbers (2-6 items). labels and values have the same length. unit is optional (\"₹\", \"%\", \"users\").",
  props: z.object({
    title: z.string(),
    labels: z.array(z.string()),
    values: z.array(z.number()),
    unit: z.string().optional(),
  }),
  component: ({ props }) => {
    const labels = props.labels ?? [];
    const values = props.values ?? [];
    const max = Math.max(1, ...values.map((v) => Math.abs(v)));
    return (
      <div className="hud-bars" data-testid="hud-bars">
        <div className="hud-block-title">{props.title}</div>
        {labels.map((label, i) => {
          const v = values[i];
          if (v == null) return null;
          return (
            <div className="hud-bars__row" key={`${label}-${i}`}>
              <span className="hud-bars__label">{label}</span>
              <span className="hud-bars__track">
                <span className="hud-bars__fill" style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
              </span>
              <span className="hud-bars__value">{fmt(v, props.unit)}</span>
            </div>
          );
        })}
      </div>
    );
  },
});

const Poll = defineComponent({
  name: "Poll",
  description:
    "Options someone listed for the call to choose from (2-5). Tapping an option adds a vote; \"Lock it in\" logs the leading option as a decision. name is a short unique id like \"offsite\".",
  props: z.object({
    name: z.string(),
    question: z.string(),
    options: z.array(z.string()),
  }),
  component: function PollView({ props }) {
    const options = props.options ?? [];
    const field = useStateField<Record<string, number>>(`poll:${props.name}`);
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    const votes = (field.value as Record<string, number> | undefined) ?? {};
    const total = Object.values(votes).reduce((a, b) => a + b, 0);
    const leader = options.reduce<string | null>(
      (best, o) => ((votes[o] ?? 0) > (best ? votes[best] ?? 0 : 0) ? o : best),
      null,
    );
    return (
      <div className="hud-poll" data-testid="hud-poll">
        <div className="hud-block-title">{props.question}</div>
        {options.map((o) => {
          const n = votes[o] ?? 0;
          const pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <button
              key={o}
              type="button"
              className={`hud-poll__option${o === leader ? " is-leading" : ""}`}
              disabled={streaming}
              onClick={() => field.setValue({ ...votes, [o]: n + 1 })}
              data-pinchable
            >
              <span className="hud-poll__fill" style={{ width: `${pct}%` }} />
              <span className="hud-poll__text">{o}</span>
              <span className="hud-poll__count">{n}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="hud-btn hud-btn--primary"
          disabled={streaming || !leader}
          data-pinchable
          onClick={() =>
            // Custom actions only fire as action-plan steps; the legacy
            // { type } form is ignored for library-declared actions.
            trigger(`Decided: ${leader}`, undefined, {
              steps: [
                { type: "custom_action", name: "LogDecision", params: { decision: `${props.question} → ${leader}` } },
              ],
            } as unknown as Parameters<typeof trigger>[2])
          }
        >
          Lock it in
        </button>
      </div>
    );
  },
});

const Checklist = defineComponent({
  name: "Checklist",
  description: "Tasks or to-dos someone listed (2-7 short items). Items can be ticked off live.",
  props: z.object({
    title: z.string(),
    items: z.array(z.string()),
  }),
  component: function ChecklistView({ props }) {
    const items = props.items ?? [];
    const field = useStateField<string[]>(`check:${props.title}`);
    const done = new Set((field.value as string[] | undefined) ?? []);
    return (
      <div className="hud-check" data-testid="hud-check">
        <div className="hud-block-title">
          {props.title}
          <span className="hud-check__progress">
            {done.size}/{items.length}
          </span>
        </div>
        {items.map((item) => {
          const on = done.has(item);
          return (
            <button
              key={item}
              type="button"
              className={`hud-check__item${on ? " is-done" : ""}`}
              data-pinchable
              onClick={() => {
                const next = new Set(done);
                if (on) next.delete(item);
                else next.add(item);
                field.setValue([...next]);
              }}
            >
              <span className="hud-check__box">{on ? "✓" : ""}</span>
              {item}
            </button>
          );
        })}
      </div>
    );
  },
});

const Split = defineComponent({
  name: "Split",
  description:
    "A spoken total shared between people (a budget, a bill). Shows the per-person share with a live slider for headcount. total is a number; currency is a symbol like \"₹\" or \"$\".",
  props: z.object({
    label: z.string(),
    total: z.number(),
    people: z.number(),
    currency: z.string().optional(),
  }),
  component: function SplitView({ props }) {
    const field = useStateField<number>(`split:${props.label}`);
    const people = Math.max(1, Number(field.value ?? props.people ?? 1));
    const cur = props.currency ?? "";
    const per = (props.total ?? 0) / people;
    const max = Math.max(20, (props.people ?? 1) * 2);
    return (
      <div className="hud-split" data-testid="hud-split">
        <div className="hud-block-title">{props.label}</div>
        <div className="hud-split__per">
          {cur}
          {Math.round(per).toLocaleString("en-IN")}
          <small> / person</small>
        </div>
        <input
          aria-label="People"
          className="hud-split__slider"
          type="range"
          min={1}
          max={max}
          value={people}
          onChange={(e) => field.setValue(Number(e.target.value))}
          data-pinchable
        />
        <div className="hud-split__meta">
          {people} people · total {cur}
          {(props.total ?? 0).toLocaleString("en-IN")}
        </div>
      </div>
    );
  },
});

const Step = defineComponent({
  name: "Step",
  description: "One step of a Timeline. when is short (\"Mon\", \"Day 1\", \"Q3\"); what is the step.",
  props: z.object({
    when: z.string(),
    what: z.string(),
  }),
  component: ({ props }) => (
    <li className="hud-step">
      <span className="hud-step__when">{props.when}</span>
      <span className="hud-step__what">{props.what}</span>
    </li>
  ),
});

const Timeline = defineComponent({
  name: "Timeline",
  description: "A plan or schedule someone described, as ordered steps (2-6).",
  props: z.object({
    title: z.string(),
    steps: z.array(Step.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="hud-timeline" data-testid="hud-timeline">
      <div className="hud-block-title">{props.title}</div>
      <ol>{renderNode(props.steps)}</ol>
    </div>
  ),
});

const Note = defineComponent({
  name: "Note",
  description: "One short takeaway line (max ~12 words). tone: info, win or warn.",
  props: z.object({
    text: z.string(),
    tone: z.enum(["info", "win", "warn"]).optional(),
  }),
  component: ({ props }) => (
    <p className={`hud-note hud-note--${props.tone ?? "info"}`} data-testid="hud-note">
      {props.text}
    </p>
  ),
});

const HudButton = defineComponent({
  name: "HudButton",
  description:
    "A button. Use @ToAssistant(\"...\") to ask for a refined card, @OpenUrl(url) for a link, or @LogDecision(\"...\") to pin a decision.",
  props: z.object({
    label: z.string(),
    action: action().optional(),
  }),
  component: function HudButtonView({ props }) {
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    return (
      <button
        type="button"
        className="hud-btn"
        disabled={streaming}
        data-pinchable
        onClick={() => trigger(props.label, undefined, props.action)}
      >
        {props.label}
      </button>
    );
  },
});

const Block = z.union([
  Stat.ref,
  Bars.ref,
  Poll.ref,
  Checklist.ref,
  Split.ref,
  Timeline.ref,
  Note.ref,
  HudButton.ref,
]);

const Hud = defineComponent({
  name: "Hud",
  description:
    "Root. One floating card shown next to the speaker on a video call. title is 2-5 words. blocks: 1-4 components, most important first.",
  props: z.object({
    title: z.string(),
    blocks: z.array(Block),
  }),
  component: ({ props, renderNode }) => (
    <section className="hud-card" data-testid="hud-card">
      <header className="hud-card__title">
        <span className="hud-card__flame" aria-hidden>
          ●
        </span>
        {props.title}
      </header>
      <div className="hud-card__body">{renderNode(props.blocks)}</div>
    </section>
  ),
});

export const library = createLibrary({
  id: "hot-mic-hud",
  root: "Hud",
  components: [Hud, Stat, Bars, Poll, Checklist, Split, Timeline, Step, Note, HudButton],
  actions: [LogDecision],
  componentGroups: [
    { name: "Numbers", components: ["Stat", "Bars", "Split"] },
    { name: "Choices and plans", components: ["Poll", "Checklist", "Timeline"] },
    { name: "Extras", components: ["Note", "HudButton"], notes: ["Use at most one HudButton per card."] },
  ],
});

export default library;
