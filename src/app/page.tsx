import type { Metadata } from "next";
import { HotMicStage } from "@/components/HotMicStage";

export const metadata: Metadata = {
  title: "Hot Mic — Wildcard Studio",
  description: "An opt-in local camera studio. Turn spoken or typed thoughts into interactive cards, capture decisions, and keep a session on your terms.",
};

export default function Home() {
  return <HotMicStage />;
}
