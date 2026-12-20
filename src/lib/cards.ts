export const MAX_CARDS = 3;
export type InteractionState = Record<string, unknown>;
export type CardVersion = { program: string; formState: InteractionState; history: { role: "user" | "assistant"; content: string }[]; lastAsk?: string };
export type Card = {
  id: string;
  utterance: string;
  program: string;
  status: "streaming" | "done" | "error" | "cancelled";
  error?: string;
  history: { role: "user" | "assistant"; content: string }[];
  requestId?: string;
  committed?: boolean;
  lastAsk?: string;
  formState?: InteractionState;
  versions?: CardVersion[];
  bookmarked?: boolean;
  revision?: number;
  candidate?: { program: string; history: Card["history"]; ask: string };
  /** Monid endpoint that supplied live data for the card, e.g. "Nasdaq". */
  source?: string;
};
export type CardAction =
  | { type: "start"; id: string; requestId?: string; utterance: string; history?: Card["history"]; replaces?: string }
  | { type: "text"; id: string; requestId?: string; program: string }
  | { type: "done"; id: string; requestId?: string; formState?: InteractionState }
  | { type: "error"; id: string; requestId?: string; error: string }
  | { type: "cancel"; id: string }
  | { type: "state"; id: string; state: InteractionState }
  | { type: "undo"; id: string }
  | { type: "bookmark"; id: string }
  | { type: "restore"; cards: Card[] }
  | { type: "dismiss"; id: string }
  | { type: "source"; id: string; source: string }
  | { type: "clear" };

export function cardsReducer(cards: Card[], action: CardAction): Card[] {
  switch (action.type) {
    case "start": {
      const old = action.replaces && cards.find((c) => c.id === action.replaces);
      if (old) return cards.map((c) => c.id !== old.id ? c : {
        ...c, status: "streaming", error: undefined, requestId: action.requestId,
        candidate: { program: "", history: action.history ?? [], ask: action.utterance },
      });
      return [...cards, { id: action.id, requestId: action.requestId, utterance: action.utterance, program: "", status: "streaming" as const, history: action.history ?? [], formState: {}, versions: [], revision: 0 }].slice(-MAX_CARDS);
    }
    case "text":
      return cards.map((c) => c.id !== action.id || (action.requestId && c.requestId !== action.requestId) ? c : c.candidate ? { ...c, candidate: { ...c.candidate, program: action.program } } : { ...c, program: action.program });
    case "done":
      return cards.map((c) => {
        if (c.id !== action.id || (action.requestId && c.requestId !== action.requestId)) return c;
        if (!c.candidate) return { ...c, status: "done", committed: true, requestId: undefined };
        return { ...c, status: "done", committed: true, lastAsk: c.candidate.ask, error: undefined, program: c.candidate.program, history: c.candidate.history,
          formState: action.formState ?? c.formState ?? {}, candidate: undefined, requestId: undefined,
          revision: (c.revision ?? 0) + 1,
          versions: [...(c.versions ?? []), { program: c.program, formState: c.formState ?? {}, history: c.history, lastAsk: c.lastAsk }].slice(-3) };
      });
    case "error":
      return cards.map((c) => c.id !== action.id || (action.requestId && c.requestId !== action.requestId) ? c : { ...c, status: "error", error: action.error, candidate: undefined, requestId: undefined });
    case "cancel":
      return cards.map((c) => c.id !== action.id ? c : { ...c, status: c.candidate ? "done" : "cancelled", candidate: undefined, requestId: undefined, error: undefined });
    case "state": return cards.map((c) => c.id === action.id ? { ...c, formState: action.state } : c);
    case "bookmark": return cards.map((c) => c.id === action.id ? { ...c, bookmarked: !c.bookmarked } : c);
    case "undo": return cards.map((c) => {
      const version = c.versions?.at(-1);
      return c.id !== action.id || !version ? c : { ...c, ...version, lastAsk: version.lastAsk, status: "done", error: undefined, candidate: undefined, requestId: undefined, versions: c.versions!.slice(0, -1), revision: (c.revision ?? 0) + 1 };
    });
    case "restore": return action.cards.slice(-MAX_CARDS).map((c) => ({ ...c, status: "done", requestId: undefined, candidate: undefined, revision: (c.revision ?? 0) + 1 }));
    case "dismiss": return cards.filter((c) => c.id !== action.id);
    case "source": return cards.map((c) => c.id === action.id ? { ...c, source: action.source } : c);
    case "clear": return [];
  }
}
