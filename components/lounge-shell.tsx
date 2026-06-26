"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatEther, type Address } from "viem";
import { useAccount, useBalance, useConnect, useDisconnect, usePublicClient, useReadContract } from "wagmi";
import { injected } from "wagmi/connectors";
import { useLoungeFeed } from "@/lib/use-lounge-feed";
import { useRitualChat } from "@/lib/use-ritual-chat";
import { ritualWalletAbi, RITUAL_WALLET_ADDRESS, ritualChatAbi } from "@/lib/contracts";
import { ritualChain, ritualConfig } from "@/lib/ritual-config";

export function LoungeShell() {
  const { address, isConnected, chain } = useAccount();
  const publicClient = usePublicClient();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const [mounted, setMounted] = useState(false);
  const [alias, setAlias] = useState("oracle_guest");
  const [prompt, setPrompt] = useState("");
  const [pendingEcho, setPendingEcho] = useState("");
  const [pendingUserTxHash, setPendingUserTxHash] = useState<string | undefined>();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [selectedParticipant, setSelectedParticipant] = useState<{
    name: string;
    address?: Address;
    txHash?: string;
    resolving?: boolean;
  } | null>(null);
  const [resolvedSenders, setResolvedSenders] = useState<Record<string, Address>>({});

  const { messages, publish } = useLoungeFeed();
  const chat = useRitualChat({
    alias,
    onLocalUserMessage(message, nextTxHash, signature, signedAt, mode) {
      setPendingEcho(message);
      setPendingUserTxHash(nextTxHash);
      publish({
        author: alias,
        body: message,
        kind: "user",
        senderAddress: address,
        txHash: nextTxHash,
        signature: mode === "room" ? signature : signature,
        signedAt
      });
    },
    onAssistantSettled(result, settledTxHash) {
      publish({
        author: "ritual_bot",
        body: result,
        kind: "assistant",
        senderAddress: ritualConfig.chatContract,
        txHash: settledTxHash
      });
      setPendingEcho("");
      setPendingUserTxHash(undefined);
    }
  });

  const { data: walletBalance } = useReadContract({
    address: RITUAL_WALLET_ADDRESS,
    abi: ritualWalletAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address) }
  });

  const { data: nativeBalance } = useBalance({
    address,
    query: { enabled: Boolean(address) }
  });

  const { data: roomStats } = useReadContract({
    address: ritualConfig.chatContract,
    abi: ritualChatAbi,
    functionName: "getRoomSnapshot",
    args: [ritualConfig.roomSlug],
    query: { enabled: ritualConfig.chatContract !== "0x0000000000000000000000000000000000000000" }
  });

  const { data: selectedBalance } = useReadContract({
    address: RITUAL_WALLET_ADDRESS,
    abi: ritualWalletAbi,
    functionName: "balanceOf",
    args: selectedParticipant?.address ? [selectedParticipant.address] : undefined,
    query: { enabled: Boolean(selectedParticipant?.address) }
  });

  useEffect(() => {
    setMounted(true);
    try {
      const seen = window.localStorage.getItem("ritual-lounge-onboarding-seen");
      setShowOnboarding(seen !== "true");
    } catch {
      setShowOnboarding(true);
    }
  }, []);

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

  const loungeCount = useMemo(() => messages.length, [messages.length]);
  const wrongChain = Boolean(mounted && isConnected && chain?.id !== ritualChain.id);
  const invokesOracle = /\britual bot\b/i.test(prompt);
  const onchainChatCount = roomStats ? Number(roomStats[0]) : 0;

  async function submitPrompt() {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    await chat.submit(trimmed);
    setPendingEcho(trimmed);
    setPrompt("");
  }

  async function openParticipant(message: (typeof messages)[number]) {
    if (message.senderAddress) {
      setSelectedParticipant({
        name: message.author,
        address: message.senderAddress as Address,
        txHash: message.txHash
      });
      return;
    }

    const cachedSender = message.txHash ? resolvedSenders[message.txHash] : undefined;
    if (cachedSender) {
      setSelectedParticipant({
        name: message.author,
        address: cachedSender,
        txHash: message.txHash
      });
      return;
    }

    if (!message.txHash || !publicClient) {
      setSelectedParticipant({
        name: message.author,
        txHash: message.txHash
      });
      return;
    }

    setSelectedParticipant({
      name: message.author,
      txHash: message.txHash,
      resolving: true
    });

    try {
      const transaction = await publicClient.getTransaction({
        hash: message.txHash as `0x${string}`
      });

      setSelectedParticipant({
        name: message.author,
        address: transaction.from,
        txHash: message.txHash
      });
    } catch {
      setSelectedParticipant({
        name: message.author,
        txHash: message.txHash
      });
    }
  }

  const selectedParticipantOnchainCount = selectedParticipant?.address
    ? messages.filter((message) => {
        const effectiveSender = message.senderAddress ?? (message.txHash ? resolvedSenders[message.txHash] : undefined);
        return effectiveSender?.toLowerCase() === selectedParticipant.address?.toLowerCase();
      }).length
    : 0;
  const selectedParticipantProfilePath = selectedParticipant?.address
    ? `/profile/${selectedParticipant.address}?name=${encodeURIComponent(selectedParticipant.name)}`
    : null;
  const selectedParticipantProfileUrl = selectedParticipantProfilePath
    ? `${ritualConfig.appUrl}${selectedParticipantProfilePath}`
    : null;
  const selectedParticipantShareHref =
    selectedParticipantProfileUrl && selectedParticipant?.address
      ? `https://x.com/intent/tweet?text=${encodeURIComponent(
          `This Ritual Lounge profile ${selectedParticipantProfileUrl} for ${selectedParticipant.address} has ${selectedParticipantOnchainCount} onchain chats on Ritual.`
        )}`
      : null;

  function dismissOnboarding() {
    setShowOnboarding(false);
    try {
      window.localStorage.setItem("ritual-lounge-onboarding-seen", "true");
    } catch {}
  }

  function reopenOnboarding() {
    setShowOnboarding(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      {showOnboarding ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-[28px] border border-ritual-green/25 bg-ritual-elevated p-6 shadow-glow-green">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-ritual-green">Before You Start</p>
                <h2 className="mt-3 font-display text-3xl leading-none text-gray-100 sm:text-4xl">
                  Ritual Lounge quick guide
                </h2>
              </div>
              <button
                type="button"
                onClick={dismissOnboarding}
                className="rounded-xl border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 transition hover:border-gray-600 hover:bg-black/30"
              >
                Skip
              </button>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <TipCard
                title="Everything is on-chain"
                body="Human room messages and oracle-triggered messages both create real on-chain transactions."
                tone="green"
              />
              <TipCard
                title="Mention ritual bot"
                body='Write "ritual bot" in your message when you want the oracle to respond in the thread.'
                tone="pink"
              />
              <TipCard
                title="Two balances matter"
                body="Wallet Balance is your normal testnet RITUAL. RitualWallet is the locked async-call balance used for oracle jobs."
                tone="gold"
              />
              <TipCard
                title="Profiles are clickable"
                body="Click any username to inspect wallet details, on-chain counts, and the full profile page."
                tone="green"
              />
              <TipCard
                title="Shareable stats"
                body="Room and profile pages can share on-chain chat stats directly to X with links."
                tone="pink"
              />
              <TipCard
                title="Explorer visibility"
                body="Transaction hashes link straight to Ritual Explorer so everyone can inspect activity."
                tone="gold"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-400">
                Set your username, connect your wallet, then start chatting or call the oracle.
              </p>
              <button
                type="button"
                onClick={dismissOnboarding}
                className="rounded-xl border border-ritual-green px-4 py-3 text-sm font-semibold text-ritual-green transition hover:bg-ritual-green/10"
              >
                Enter the room
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <header className="overflow-hidden rounded-[28px] border border-ritual-green/25 bg-ritual-elevated/70 shadow-glow-green backdrop-blur">
        <div className="flex flex-col gap-5 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3">
              <a
                href="https://x.com/ritualfnd"
                target="_blank"
                rel="noreferrer"
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-ritual-green/30 bg-black/30 transition hover:border-ritual-lime/40 hover:bg-ritual-green/10"
                aria-label="Ritual on X"
              >
                <img
                  src="https://unavatar.io/x/ritualfnd"
                  alt="Ritual profile"
                  className="h-full w-full object-cover"
                />
              </a>
              <p className="text-xs uppercase tracking-[0.32em] text-ritual-green">On-Chain Chat</p>
            </div>
            <h1 className="mt-3 font-display text-4xl leading-none text-gray-100 sm:text-5xl">
              Ritual room chat with a live oracle in the thread.
            </h1>
            <p className="mt-3 text-sm leading-6 text-gray-400">
              Public messages stay room-first. The Ritual bot streams responses live from the chain, then lands the
              final answer back into the lounge for everyone.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label="Room" value={ritualConfig.roomSlug} tone="pink" />
              <Pill label="Chain" value="1979" tone="green" />
              <Pill label="Feed" value={`${loungeCount}`} tone="gold" />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={reopenOnboarding}
                className="rounded-xl border border-gray-700 px-4 py-3 text-sm font-semibold text-gray-300 transition hover:border-gray-600 hover:bg-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                How it works
              </button>

              {!mounted ? (
                <button
                  type="button"
                  disabled
                  className="rounded-xl border border-gray-800 px-4 py-3 text-sm font-semibold text-gray-500"
                >
                  Loading Wallet
                </button>
              ) : !isConnected ? (
                <button
                  type="button"
                  onClick={() => connect({ connector: injected() })}
                  className="rounded-xl border border-ritual-green px-4 py-3 text-sm font-semibold text-ritual-green transition hover:bg-ritual-green/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                >
                  Connect Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => disconnect()}
                  className="rounded-xl border border-gray-700 px-4 py-3 text-sm font-semibold text-gray-300 transition hover:border-gray-600 hover:bg-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-h-[72vh] flex-col overflow-hidden rounded-[28px] border border-gray-800 bg-black/45 shadow-card backdrop-blur">
          <div className="border-b border-gray-800 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-ritual-lime">Public Lounge</p>
                <h2 className="mt-2 text-2xl font-semibold text-gray-100">Room feed</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-ritual-pink/30 px-3 py-1 text-xs text-ritual-pink">
                  Ritual bot live
                </span>
                <span className="rounded-full border border-gray-700 px-3 py-1 text-xs text-gray-400">
                  SSE mirror
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-72 items-center justify-center rounded-3xl border border-dashed border-gray-800 bg-black/25 px-6 text-center">
                <div>
                  <p className="text-sm uppercase tracking-[0.24em] text-gray-500">Room is quiet</p>
                  <p className="mt-4 max-w-md text-sm leading-6 text-gray-400">
                    Start the thread with a human message or ask the Ritual oracle to open the room.
                  </p>
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <article
                  key={message.id}
                  className={`rounded-3xl border px-4 py-4 sm:px-5 ${
                    message.kind === "assistant"
                      ? "border-ritual-pink/25 bg-gradient-to-r from-ritual-pink/8 to-black/20"
                      : "border-gray-800 bg-ritual-elevated/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openParticipant(message)}
                          className="text-xs uppercase tracking-[0.24em] text-gray-500 transition hover:text-gray-300"
                        >
                          {message.author}
                        </button>
                        {message.kind === "assistant" ? (
                          <span className="rounded-full border border-ritual-pink/25 px-2 py-1 text-[10px] uppercase tracking-[0.24em] text-ritual-pink">
                            Oracle
                          </span>
                        ) : message.signature ? (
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
                          href={txUrl(message.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 block font-mono text-[11px] text-ritual-green underline decoration-ritual-green/40 underline-offset-4 transition hover:text-ritual-lime"
                        >
                          {shorten(message.txHash)}
                        </a>
                      ) : null}
                      {message.signature ? (
                        <p className="mt-2 font-mono text-[11px] text-gray-500">
                          sig {shorten(message.signature)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="border-t border-gray-800 bg-black/35 px-4 py-4 sm:px-5">
            <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {chat.states.map((state) => (
                    <span
                      key={state.label}
                      className={`rounded-full border px-3 py-1 text-[10px] uppercase tracking-[0.24em] ${
                        state.active
                          ? "border-ritual-green/35 bg-ritual-green/10 text-ritual-green"
                          : "border-gray-800 text-gray-500"
                      }`}
                    >
                      {state.label}
                    </span>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-gray-100">Username</p>
                    <p className="mt-1 text-xs leading-5 text-gray-500">This name appears in the room chat.</p>
                  </div>

                  <input
                    value={alias}
                    onChange={(event) => setAlias(event.target.value)}
                    placeholder="Choose your username"
                    className="w-full rounded-xl border border-gray-700 bg-ritual-surface px-4 py-3 text-sm text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setPrompt("Greet the public lounge, respond with short paragraphs, and invite a new topic from the room.")
                }
                className="rounded-xl border border-dashed border-ritual-pink/50 px-4 py-3 text-sm font-semibold text-ritual-pink transition hover:bg-ritual-pink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                Load Starter Prompt
              </button>
            </div>

            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder='Chat normally, or mention "ritual bot" to trigger the oracle.'
              className="mt-4 min-h-32 w-full rounded-3xl border border-gray-700 bg-black/40 px-4 py-4 text-sm leading-6 text-gray-200 placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            />

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-gray-500">
                {chat.streamedText
                  ? "Streaming reply in the side rail."
                  : invokesOracle
                    ? 'Mention detected. "ritual bot" will trigger an on-chain oracle reply.'
                    : "No mention detected. This human message will still post on-chain to the room."}
              </p>
              <button
                type="button"
                onClick={submitPrompt}
                disabled={!isConnected || wrongChain || chat.isBusy}
                className="rounded-xl border border-ritual-green px-5 py-3 text-sm font-semibold text-ritual-green transition hover:bg-ritual-green/10 disabled:cursor-not-allowed disabled:border-gray-700 disabled:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ritual-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                {chat.isBusy ? "Submitting..." : invokesOracle ? "Send To Ritual Bot" : "Send To Room"}
              </button>
            </div>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="rounded-[28px] border border-ritual-pink/25 bg-black/50 p-5 shadow-glow-pink backdrop-blur">
            <p className="text-xs uppercase tracking-[0.28em] text-ritual-pink">Oracle Stream</p>
            <p className="mt-3 text-lg font-semibold text-gray-100">{chat.statusLabel}</p>
            <p className="mt-4 min-h-48 whitespace-pre-wrap text-sm leading-7 text-gray-300">
              {chat.streamedText || "When the bot is responding, token streaming will paint the answer here in real time."}
            </p>
          </div>

          <div className="rounded-[28px] border border-gray-800 bg-ritual-elevated/70 p-5 shadow-card">
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Room Details</p>
            <div className="mt-4 space-y-3">
              <StatusRow
                label="Wallet Balance"
                value={nativeBalance ? `${Number(nativeBalance.formatted).toFixed(3)} ${nativeBalance.symbol}` : "No balance read"}
                tone="green"
              />
              <StatusRow label="Wallet" value={address ? shorten(address) : "Disconnected"} tone="green" />
              <StatusRow
                label="RitualWallet"
                value={walletBalance ? `${Number(formatEther(walletBalance)).toFixed(3)} RITUAL` : "No balance read"}
                tone="gold"
              />
              <StatusRow label="Executor" value={shorten(ritualConfig.executor)} tone="pink" />
              <StatusRow
                label="Snapshot"
                value={
                  roomStats
                    ? `${roomStats[0].toString()} msgs / ${roomStats[1].toString()} prompts / ${roomStats[2].toString()} completions`
                    : "No room stats"
                }
                tone="green"
              />
              <StatusRow label="Funding" value={shorten(ritualConfig.fundingWallet)} tone="gold" />
            </div>

            {chat.txHash ? (
              <div className="mt-4 space-y-3">
                <a
                  href={txUrl(chat.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-2xl border border-ritual-green/25 bg-ritual-green/10 px-4 py-3 text-sm text-ritual-green transition hover:bg-ritual-green/15"
                >
                  View latest tx on Ritual Explorer: <span className="font-mono">{shorten(chat.txHash)}</span>
                </a>
                {chat.promptSignature ? (
                  <div className="rounded-2xl border border-gray-800 bg-black/30 px-4 py-3 text-sm text-gray-300">
                    One-time prompt signature: <span className="font-mono text-gray-400">{shorten(chat.promptSignature)}</span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {selectedParticipant ? (
              <div className="mt-4 rounded-2xl border border-gray-800 bg-black/30 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Clicked Participant</p>
                    <p className="mt-2 text-sm font-semibold text-gray-100">{selectedParticipant.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedParticipant(null)}
                    className="text-xs text-gray-500 transition hover:text-gray-300"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  <StatusRow
                    label="Address"
                    value={
                      selectedParticipant.resolving
                        ? "Resolving from tx..."
                        : selectedParticipant.address
                          ? shorten(selectedParticipant.address)
                          : "No wallet attached"
                    }
                    tone="green"
                  />
                  <StatusRow
                    label="RitualWallet"
                    value={
                      selectedParticipant.resolving
                        ? "Resolving..."
                        : selectedParticipant.address
                        ? selectedBalance
                          ? `${Number(formatEther(selectedBalance)).toFixed(3)} RITUAL`
                          : "Loading..."
                        : "Unavailable"
                    }
                    tone="gold"
                  />
                </div>

                {selectedParticipant.txHash ? (
                  <a
                    href={txUrl(selectedParticipant.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 block rounded-2xl border border-gray-800 bg-black/30 px-4 py-3 text-sm text-gray-300 transition hover:border-gray-700 hover:text-gray-100"
                  >
                    Source tx: <span className="font-mono">{shorten(selectedParticipant.txHash)}</span>
                  </a>
                ) : null}

                {selectedParticipant.address ? (
                  <div className="mt-4 space-y-3">
                    <div className="rounded-2xl border border-gray-800 bg-black/30 px-4 py-3 text-sm text-gray-300">
                      Onchain chats by this address:{" "}
                      <span className="font-mono text-gray-100">{selectedParticipantOnchainCount}</span>
                    </div>

                    <a
                      href={addressUrl(selectedParticipant.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-2xl border border-ritual-green/25 bg-ritual-green/10 px-4 py-3 text-sm text-ritual-green transition hover:bg-ritual-green/15"
                    >
                      View address on Ritual Explorer:{" "}
                      <span className="font-mono">{shorten(selectedParticipant.address)}</span>
                    </a>

                    {selectedParticipantShareHref ? (
                      <a
                        href={selectedParticipantShareHref}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-2xl border border-ritual-pink/30 bg-ritual-pink/10 px-4 py-3 text-sm text-ritual-pink transition hover:bg-ritual-pink/15"
                      >
                        Share this profile to X
                      </a>
                    ) : null}

                    <Link
                      href={selectedParticipantProfilePath ?? "/"}
                      className="block rounded-2xl border border-gray-700 bg-black/30 px-4 py-3 text-sm text-gray-200 transition hover:border-gray-600 hover:bg-black/45"
                    >
                      Open full profile page
                    </Link>
                  </div>
                ) : null}
              </div>
            ) : null}

            {wrongChain ? (
              <p className="mt-4 rounded-xl border border-ritual-gold/40 bg-ritual-gold/10 px-4 py-3 text-sm text-ritual-gold">
                Switch the connected wallet to chain ID 1979 before submitting.
              </p>
            ) : null}
          </div>
        </aside>
      </section>

      <footer className="pb-2 text-center">
        <p className="text-xs uppercase tracking-[0.24em] text-gray-500">
          Vibecoded by{" "}
          <a
            href="https://x.com/orpheuskaze"
            target="_blank"
            rel="noreferrer"
            className="text-ritual-green transition hover:text-ritual-lime"
          >
            @orpheuskaze
          </a>
        </p>
      </footer>
    </main>
  );
}

function shorten(value: string) {
  if (!value || value.length < 12) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

function txUrl(hash: string) {
  return `${ritualChain.blockExplorers?.default.url}/tx/${hash}`;
}

function addressUrl(address: string) {
  return `${ritualChain.blockExplorers?.default.url}/address/${address}`;
}

function Pill({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: "green" | "pink" | "gold";
}) {
  const tones = {
    green: "border-ritual-green/30 text-ritual-green",
    pink: "border-ritual-pink/30 text-ritual-pink",
    gold: "border-ritual-gold/30 text-ritual-gold"
  };

  return (
    <div className={`rounded-full border bg-black/30 px-3 py-1.5 ${tones[tone]}`}>
      <p className="text-[10px] uppercase tracking-[0.24em]">{label}: {value}</p>
    </div>
  );
}

function StatusRow({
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
    <div className="rounded-xl border border-gray-800 bg-black/30 px-4 py-3">
      <p className="text-xs uppercase tracking-[0.22em] text-gray-500">{label}</p>
      <p className={`mt-2 font-mono text-sm ${color}`}>{value}</p>
    </div>
  );
}

function TipCard({
  title,
  body,
  tone
}: {
  title: string;
  body: string;
  tone: "green" | "pink" | "gold";
}) {
  const toneClass = {
    green: "border-ritual-green/25 text-ritual-green",
    pink: "border-ritual-pink/25 text-ritual-pink",
    gold: "border-ritual-gold/25 text-ritual-gold"
  }[tone];

  return (
    <div className={`rounded-2xl border bg-black/30 p-4 ${toneClass}`}>
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-2 text-sm leading-6 text-gray-300">{body}</p>
    </div>
  );
}
