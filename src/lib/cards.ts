/** Card list state for the overlay. Pure reducer, unit tested. */

export const MAX_CARDS = 3;

export type Card = {
  id: string;
  utterance: string;
  program: string;
  status: "streaming" | "done" | "error";
  error?: string;
  /** Earlier turns, kept so a refinement can send the card's own program back. */
  history: { role: "user" | "assistant"; content: string }[];
};

export type CardAction =
  | { type: "start"; id: string; utterance: string; history?: Card["history"]; replaces?: string }
  | { type: "text"; id: string; program: string }
  | { type: "done"; id: string }
  | { type: "error"; id: string; error: string }
  | { type: "dismiss"; id: string }
  | { type: "clear" };

export function cardsReducer(cards: Card[], action: CardAction): Card[] {
  switch (action.type) {
    case "start": {
      const card: Card = {
        id: action.id,
        utterance: action.utterance,
        program: "",
        status: "streaming",
        history: action.history ?? [],
      };
      if (action.replaces) {
        const i = cards.findIndex((c) => c.id === action.replaces);
        if (i >= 0) return cards.map((c, j) => (j === i ? card : c));
      }
      return [...cards, card].slice(-MAX_CARDS);
    }
    case "text":
      return cards.map((c) => (c.id === action.id ? { ...c, program: action.program } : c));
    case "done":
      return cards.map((c) => (c.id === action.id ? { ...c, status: "done" } : c));
    case "error":
      return cards.map((c) => (c.id === action.id ? { ...c, status: "error", error: action.error } : c));
    case "dismiss":
      return cards.filter((c) => c.id !== action.id);
    case "clear":
      return [];
  }
}
