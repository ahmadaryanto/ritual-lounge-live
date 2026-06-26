"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatEther, type Address } from "viem";
import { usePublicClient, useReadContract } from "wagmi";
import { ritualWalletAbi, RITUAL_WALLET_ADDRESS } from "@/lib/contracts";
import { ritualChain, ritualConfig } from "@/lib/ritual-config";
import type { LoungeMessage } from "@/lib/types";
import { useLoungeFeed } from "@/lib/use-lounge-feed";

export function ProfilePage({
  address,
  initialName
}: {
  address: Address;
  initialName?: string;
}) {
  const publicClient = usePublicClient();
  const { messages } = useLoungeFeed();
  const [resolvedSenders, setResolvedSenders] = useState<Record<string, Address>>({});
  const [xHandle, setXHandle] = useState("");

  const { data: walletBalance } = useReadContract({
    address: RITUAL_WALLET_ADDRESS,
    abi: ritualWalletAbi,
    functionName: "balanceOf",
    args: [address]
  });

  useEffect(() => {
    if (!publicClient) return;
    const client = publicClient;

    const unresolved = messages.filter(
      (message) => !message.senderAddress && message.txHash && !resolvedSenders[message.txHash]
    );

    if (unresolved.length === 0) return;

    let cancelled = false;

    async function hydrateSenders() {
      const entries = await Promise.all(
        unresolved.map(async (message) => {
          try {
            const transaction = await client.getTransaction({
              hash: message.txHash as `0x${string}`
            });

            return [message.txHash as string, transaction.from] as const;
          } catch {
            return null;
          }
        })
      );

      if (cancelled) return;

      const next = entries.filter(Boolean) as Array<readonly [string, Address]>;
      if (next.length === 0) return;

      setResolvedSenders((current) => ({
        ...current,
        ...Object.fromEntries(next)
      }));
    }

    hydrateSenders().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [messages, publicClient, resolvedSenders]);

  const profileMessages = useMemo(() => {
    return messages.filter((message) => effectiveSender(message, resolvedSenders)?.toLowerCase() === address.toLowerCase());
  }, [address, messages, resolvedSenders]);

  const usernames = useMemo(() => {
    const names = new Set<string>();
    profileMessages.forEach((message) => {
      if (message.author && message.author !== "ritual_bot") names.add(message.author);
    });
    if (initialName) names.add(initialName);
    return Array.from(names);
  }, [initialName, profileMessages]);

  const latestName = usernames[0] ?? "Unknown";
  const firstSeen = profileMessages[0]?.createdAt;
  const lastSeen = profileMessages.at(-1)?.createdAt;
  const profilePath = `/profile/${address}?name=${encodeURIComponent(latestName)}`;
  const profileUrl = `${ritualConfig.appUrl}${profilePath}`;
  const sanitizedHandle = xHandle.trim().replace(/^@/, "");
  const xAvatarUrl = sanitizedHandle ? `https://unavatar.io/x/${sanitizedHandle}` : null;
  const shareText = sanitizedHandle
    ? `I am @${sanitizedHandle} and I have ${profileMessages.length} onchain chats in Ritual Lounge Chat on Ritual.`
    : `${latestName} has ${profileMessages.length} onchain chats in Ritual Lounge Chat on Ritual.`;
  const shareHref = `https://twitter.com/intent/tweet?${new URLSearchParams({
    text: shareText,
    url: profileUrl
  }).toString()}`;

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="overflow-hidden rounded-[28px] border border-ritual-green/25 bg-ritual-elevated/70 shadow-glow-green backdrop-blur">
        <div className="flex flex-col gap-5 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.32em] text-ritual-green">Profile</p>
            <h1 className="mt-3 font-display text-4xl leading-none text-gray-100 sm:text-5xl">{latestName}</h1>
            <p className="mt-3 font-mono text-sm text-gray-400">{address}</p>
          </div>

          <div className="flex flex-wrap gap-3">
            <a
              href={shareHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-ritual-pink/40 px-4 py-3 text-sm font-semibold text-ritual-pink transition hover:bg-ritual-pink/10"
            >
              Share to X
            </a>
            <a
              href={`${ritualChain.blockExplorers?.default.url}/address/${address}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-ritual-green/40 px-4 py-3 text-sm font-semibold text-ritual-green transition hover:bg-ritual-green/10"
            >
              View on Explorer
            </a>
            <Link
              href="/"
              className="rounded-xl border border-gray-700 px-4 py-3 text-sm font-semibold text-gray-300 transition hover:border-gray-600 hover:bg-gray-900"
            >
              Back to room
            </Link>
          </div>
        </div>
      </header>

      <section className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="rounded-[24px] border border-gray-800 bg-ritual-elevated/70 p-5 shadow-card">
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">X Share</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-[72px_minmax(0,1fr)] sm:items-center">
              <div className="flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full border border-ritual-pink/30 bg-black/40">
                {xAvatarUrl ? (
                  <img src={xAvatarUrl} alt="X profile" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xs uppercase tracking-[0.24em] text-gray-500">X Pic</span>
                )}
              </div>

              <div>
                <label className="text-xs uppercase tracking-[0.24em] text-gray-500">X handle</label>
                <input
                  value={xHandle}
                  onChange={(event) => setXHandle(event.target.value)}
                  placeholder="@yourhandle"
                  className="mt-2 w-full rounded-xl border border-gray-700 bg-ritual-surface px-4 py-3 text-sm text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                />
                <p className="mt-2 text-xs leading-5 text-gray-500">
                  Enter the X handle you want to use. Share text will use this handle and the profile stats link.
                </p>
              </div>
            </div>
          </div>

          <ProfileStat label="Onchain chats" value={`${profileMessages.length}`} tone="green" />
          <ProfileStat
            label="RitualWallet"
            value={walletBalance ? `${Number(formatEther(walletBalance)).toFixed(3)} RITUAL` : "Loading..."}
            tone="gold"
          />
          <ProfileStat label="Usernames" value={usernames.join(", ") || "Unknown"} tone="pink" />
          <ProfileStat label="First seen" value={firstSeen ? new Date(firstSeen).toLocaleString() : "No messages"} tone="green" />
          <ProfileStat label="Last seen" value={lastSeen ? new Date(lastSeen).toLocaleString() : "No messages"} tone="gold" />
          <ProfileStat label="Room" value={ritualConfig.roomSlug} tone="pink" />
        </aside>

        <section className="overflow-hidden rounded-[28px] border border-gray-800 bg-black/45 shadow-card backdrop-blur">
          <div className="border-b border-gray-800 px-5 py-4">
            <p className="text-xs uppercase tracking-[0.24em] text-ritual-lime">Chat History</p>
            <h2 className="mt-2 text-2xl font-semibold text-gray-100">{profileMessages.length} onchain messages</h2>
          </div>

          <div className="space-y-3 px-4 py-4 sm:px-5">
            {profileMessages.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-gray-800 bg-black/25 px-6 py-12 text-center text-sm text-gray-400">
                No onchain messages found for this address in the current room feed.
              </div>
            ) : (
              profileMessages.map((message) => (
                <article
                  key={message.id}
                  className="rounded-3xl border border-gray-800 bg-ritual-elevated/70 px-4 py-4 sm:px-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs uppercase tracking-[0.24em] text-gray-500">{message.author}</p>
                        {message.signature ? (
                          <span className="rounded-full border border-ritual-green/25 px-2 py-1 text-[10px] uppercase tracking-[0.24em] text-ritual-green">
                            Signed
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-gray-200">{message.body}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-gray-500">{new Date(message.createdAt).toLocaleTimeString()}</p>
                      {message.txHash ? (
                        <a
                          href={`${ritualChain.blockExplorers?.default.url}/tx/${message.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 block font-mono text-[11px] text-ritual-green underline decoration-ritual-green/40 underline-offset-4 transition hover:text-ritual-lime"
                        >
                          {shorten(message.txHash)}
                        </a>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </section>
    </main>
  );
}

function effectiveSender(message: LoungeMessage, resolvedSenders: Record<string, Address>) {
  return message.senderAddress ?? (message.txHash ? resolvedSenders[message.txHash] : undefined);
}

function shorten(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

function ProfileStat({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: "green" | "pink" | "gold";
}) {
  const color = {
    green: "text-ritual-green",
    pink: "text-ritual-pink",
    gold: "text-ritual-gold"
  }[tone];

  return (
    <div className="rounded-[24px] border border-gray-800 bg-ritual-elevated/70 p-5 shadow-card">
      <p className="text-xs uppercase tracking-[0.24em] text-gray-500">{label}</p>
      <p className={`mt-3 text-sm font-semibold ${color}`}>{value}</p>
    </div>
  );
}
