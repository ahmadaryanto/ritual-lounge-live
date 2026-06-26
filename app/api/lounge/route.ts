import { NextRequest, NextResponse } from "next/server";
import { appendLoungeMessage, listLoungeMessages } from "@/lib/lounge-store";

export async function GET() {
  const messages = await listLoungeMessages();
  return NextResponse.json({ messages });
}

export async function POST(request: NextRequest) {
  const payload = await request.json();

  const message = await appendLoungeMessage({
    author: String(payload.author ?? "anon"),
    body: String(payload.body ?? ""),
    kind: payload.kind === "assistant" ? "assistant" : "user",
    senderAddress: payload.senderAddress ? String(payload.senderAddress) : undefined,
    txHash: payload.txHash ? String(payload.txHash) : undefined,
    signature: payload.signature ? String(payload.signature) : undefined,
    signedAt: payload.signedAt ? String(payload.signedAt) : undefined
  });

  return NextResponse.json({ message }, { status: 201 });
}
