import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    chainId: 1979,
    room: process.env.NEXT_PUBLIC_ROOM_SLUG ?? "main-lounge"
  });
}
