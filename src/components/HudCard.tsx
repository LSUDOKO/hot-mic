"use client";

import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { memo, useState } from "react";
import { library } from "@/lib/hud/library";
import type { Card } from "@/lib/cards";

type Props = {
  card: Card;
  onAction: (card: Card, event: ActionEvent) => void;
  onDismiss: (id: string) => void;
};

/** One streamed OpenUI program, rendered with the HUD library. */
export const HudCard = memo(function HudCard({ card, onAction, onDismiss }: Props) {
  const [errors, setErrors] = useState(0);
  return (
    <div className="stage-card" data-card-id={card.id} data-status={card.status}>
      <div className="stage-card__said" title={card.utterance}>
        “{card.utterance}”
      </div>
      {card.status === "error" ? (
        <div className="hud-card stage-card__error" role="alert">
          <header className="hud-card__title">Couldn’t burn that</header>
          <div className="hud-card__body">{card.error}</div>
        </div>
      ) : (
        <Renderer
          response={card.program || null}
          library={library}
          isStreaming={card.status === "streaming"}
          onAction={(e) => onAction(card, e as ActionEvent)}
          onError={(list) => setErrors(list.filter((e) => e.severity !== "warning").length)}
        />
      )}
      <div className="stage-card__meta">
        {card.status === "streaming" ? <span className="stage-card__live">streaming</span> : null}
        {errors > 0 && card.status === "done" ? <span>{errors} fixed by renderer</span> : null}
        <button type="button" className="stage-card__close" onClick={() => onDismiss(card.id)} aria-label="Dismiss card" data-pinchable>
          ×
        </button>
      </div>
    </div>
  );
});
