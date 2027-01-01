import type { ReactNode } from "react";
import { RoomCreatingHost } from "@/components/mock-draft/setup/room-creating-host";

/** Keeps the room loading page up across the move from the setup form to the room. */
export default function MockDraftLayout({ children }: { children: ReactNode }) {
  return <RoomCreatingHost>{children}</RoomCreatingHost>;
}
