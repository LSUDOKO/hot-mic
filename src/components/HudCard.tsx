"use client";

import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { memo, useState } from "react";
import { library } from "@/lib/hud/library";
import type { Card, InteractionState } from "@/lib/cards";

type Props = {
  card: Card;
  onAction: (card: Card, event: ActionEvent) => void;
  onDismiss: (id: string) => void;
  onState?: (id: string, state: InteractionState) => void;
  onCancel?: (id: string) => void;
  onRetry?: (card: Card) => void;
  onRefine?: (card: Card, text: string) => void;
  onUndo?: (id: string) => void;
  onBookmark?: (id: string) => void;
};

function CardContent({ card, onAction, onState }: Pick<Props, "card" | "onAction" | "onState">) {
  const [initialState] = useState(() => card.formState ?? {});
  const [errors, setErrors] = useState(0);
  return <>
    <Renderer response={card.program || null} library={library} initialState={initialState}
      isStreaming={card.status === "streaming" && !card.candidate}
      onAction={(e) => onAction(card, e as ActionEvent)}
      onStateUpdate={(state) => onState?.(card.id, state)}
      onError={(list) => setErrors(list.filter((e) => e.severity !== "warning").length)} />
    {errors > 0 && card.status !== "streaming" && <div className="stage-card__error" role="alert">{errors} unresolved OpenUI rendering {errors === 1 ? "error" : "errors"}.</div>}
  </>;
}

export const HudCard = memo(function HudCard({ card, onAction, onDismiss, onState, onCancel, onRetry, onRefine, onUndo, onBookmark }: Props) {
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState("");
  const [copied, setCopied] = useState(false);
  const busy = card.status === "streaming";
  const usable = !!card.committed || card.status === "done" || !!card.candidate;
  return (
    <div className="stage-card" data-card-id={card.id} data-status={card.status}>
      <div className="stage-card__said" title={card.utterance}>“{card.utterance}”</div>
      {card.source && <div className="stage-card__source"><span aria-hidden>●</span> Live data · via Monid · {card.source}</div>}
      {usable || card.status === "streaming" ? <CardContent key={card.revision ?? 0} card={card} onAction={onAction} onState={onState} /> : null}
      {!card.program && busy && <div className="hud-card stage-card__loading" role="status">Building your card…</div>}
      {card.status === "error" && <div className="stage-card__error" role="alert">
        <strong>{usable ? "Refinement failed. Your working card is unchanged." : "Couldn’t burn that."}</strong>
        <div>{card.error}</div>
      </div>}
      {card.status === "cancelled" && <div className="stage-card__error" role="status">Generation cancelled.</div>}
      <div className="stage-card__meta">
        <span role="status">{busy ? card.candidate ? "Refining · current card stays live" : "Streaming OpenUI" : usable ? "OpenUI · ready" : card.status}</span>
        <div className="stage-card__actions">
          {onCancel && busy && <button type="button" onClick={() => onCancel(card.id)} data-pinchable>Cancel</button>}
          {onRetry && ["error", "cancelled"].includes(card.status) && <button type="button" onClick={() => onRetry(card)} data-pinchable>Retry</button>}
          {onRefine && <button type="button" onClick={() => setEditing(!editing)} disabled={!usable || busy} aria-expanded={editing} data-pinchable>Refine</button>}
          {onUndo && <button type="button" onClick={() => onUndo(card.id)} disabled={!card.versions?.length || busy} data-pinchable>Undo</button>}
          {onBookmark && <button type="button" onClick={() => onBookmark(card.id)} disabled={!usable} aria-pressed={!!card.bookmarked} data-pinchable>{card.bookmarked ? "Saved" : "Bookmark"}</button>}
          <button type="button" className="stage-card__close" onClick={() => onDismiss(card.id)} aria-label="Dismiss card" data-pinchable>×</button>
        </div>
      </div>
      {editing && <form className="stage-card__refine" onSubmit={(e) => {
        e.preventDefault(); if (!ask.trim() || busy) return;
        onRefine?.(card, ask.trim()); setEditing(false); setAsk("");
      }}>
        <label>Refinement<input aria-label="Refinement" value={ask} maxLength={600} onChange={(e) => setAsk(e.target.value)} placeholder="Change the headcount to 14" autoFocus /></label>
        <button type="submit" disabled={!ask.trim() || busy}>Apply</button>
      </form>}
      {!!card.program && <details className="stage-card__inspect">
        <summary>OpenUI program</summary>
        <pre>{card.program}</pre>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(card.program).then(() => setCopied(true)).catch(() => setCopied(false))}>{copied ? "Copied" : "Copy program"}</button>
      </details>}
    </div>
  );
});
