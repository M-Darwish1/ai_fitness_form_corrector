import { useCallback, useState, type MutableRefObject } from "react";
import type { ProfilePayload } from "../lib/types";

export function endConversation(id: string | null) {
  if (!id) return;
  const url = "/api/chat/session/" + encodeURIComponent(id) + "/end";
  if (!navigator.sendBeacon?.(url)) {
    void fetch(url, { method: "POST", keepalive: true }).catch(() => {});
  }
}

export function useConversationProfile(
  conversation: MutableRefObject<string | null>,
  generation: MutableRefObject<number>,
) {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [isPending, setPending] = useState(false);
  const accept = useCallback((profile: ProfilePayload | null) => {
    setData(profile);
    setError(null);
  }, []);

  async function update(
    method: "POST" | "DELETE",
    payload?: { category: string; key: string; value: string },
    key?: string,
  ) {
    const version = generation.current;
    setPending(true);
    try {
      const response = await fetch("/api/profile" + (key ? "/" + encodeURIComponent(key) : ""), {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Chat-Session": conversation.current || "",
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      if (!response.ok) throw new Error("Could not update conversation profile");
      const profile = (await response.json()) as ProfilePayload & { conversation_id: string | null };
      if (version !== generation.current) {
        endConversation(profile.conversation_id);
        return false;
      }
      conversation.current = profile.conversation_id;
      accept(profile);
      return true;
    } catch (err) {
      if (version === generation.current) setError(err);
      return false;
    } finally {
      setPending(false);
    }
  }

  return { data, error, isPending, accept, update };
}
