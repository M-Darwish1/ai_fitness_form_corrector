export interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

async function* parseSse(res: Response): AsyncGenerator<StreamEvent> {
  if (!res.body) throw new Error("Streaming is not supported in this browser");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf("\n\n");
    while (idx >= 0) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      idx = buffer.indexOf("\n\n");
      let event = "message";
      const dataLines: string[] = [];
      for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length) {
        try {
          yield { event, data: JSON.parse(dataLines.join("\n")) as Record<string, unknown> };
        } catch {
          yield { event, data: { text: dataLines.join("\n") } };
        }
      }
    }
  }
}

export async function streamChat(
  message: string,
  conversationId: string | null,
  onEvent: (ev: StreamEvent) => void,
  liveState?: Record<string, unknown> | null,
  onSession?: (id: string | null) => void,
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversation_id: conversationId, live_state: liveState ?? null }),
  });
  if (!res.ok) {
    let detail = `Coach request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // keep status
    }
    throw new Error(detail);
  }
  onSession?.(res.headers.get("X-Chat-Session"));
  for await (const ev of parseSse(res)) onEvent(ev);
}

export async function confirmChat(
  conversationId: string,
  approved: boolean,
  onEvent: (ev: StreamEvent) => void,
): Promise<void> {
  const res = await fetch("/api/chat/confirm", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversation_id: conversationId, approved }),
  });
  if (!res.ok) {
    let detail = `Confirmation failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // keep status
    }
    throw new Error(detail);
  }
  for await (const ev of parseSse(res)) onEvent(ev);
}
