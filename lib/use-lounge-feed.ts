"use client";

import { useCallback, useEffect, useState } from "react";
import type { LoungeMessage } from "@/lib/types";

export function useLoungeFeed() {
  const [messages, setMessages] = useState<LoungeMessage[]>([]);

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      const response = await fetch("/api/lounge");
      const payload = await response.json();
      if (active) {
        setMessages(payload.messages);
      }
    }

    loadInitial().catch(() => undefined);

    const source = new EventSource("/api/lounge/stream");
    source.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type === "messages") {
        setMessages(payload.messages);
      }
    };

    return () => {
      active = false;
      source.close();
    };
  }, []);

  const publish = useCallback(async (message: Omit<LoungeMessage, "id" | "createdAt">) => {
    await fetch("/api/lounge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message)
    });
  }, []);

  return { messages, publish };
}
