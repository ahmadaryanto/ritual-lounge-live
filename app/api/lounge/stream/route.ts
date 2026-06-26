import { listLoungeMessages } from "@/lib/lounge-store";

export const dynamic = "force-dynamic";

function encode(event: unknown) {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function GET() {
  let timer: ReturnType<typeof setInterval> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      let lastSeen = "";

      controller.enqueue(encoder.encode(encode({ type: "ready" })));

      timer = setInterval(async () => {
        const messages = await listLoungeMessages();
        const snapshot = JSON.stringify(messages);

        if (snapshot !== lastSeen) {
          lastSeen = snapshot;
          controller.enqueue(encoder.encode(encode({ type: "messages", messages })));
        }
      }, 1500);

      heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 10000);
    },
    cancel() {
      if (timer) clearInterval(timer);
      if (heartbeat) clearInterval(heartbeat);
      return undefined;
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}
