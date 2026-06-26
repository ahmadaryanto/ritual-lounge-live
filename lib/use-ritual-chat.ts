"use client";

import { useMemo, useState } from "react";
import {
  type PublicClient,
  decodeAbiParameters,
  encodeFunctionData,
  parseAbiParameters,
  type Hex
} from "viem";
import { usePublicClient, useSendTransaction, useSignTypedData } from "wagmi";
import { ritualChatAbi } from "@/lib/contracts";
import { ritualConfig } from "@/lib/ritual-config";

const streamDomain = {
  name: "Ritual Streaming Service",
  version: "1",
  chainId: 1979
} as const;

const promptDomain = {
  name: "Ritual Lounge Prompt",
  version: "1",
  chainId: 1979
} as const;

const streamTypes = {
  StreamRequest: [
    { name: "txHash", type: "bytes32" },
    { name: "timestamp", type: "uint256" }
  ]
} as const;

const promptTypes = {
  PromptIntent: [
    { name: "room", type: "string" },
    { name: "aliasName", type: "string" },
    { name: "prompt", type: "string" },
    { name: "timestamp", type: "uint256" }
  ]
} as const;

type HookOptions = {
  alias: string;
  onLocalUserMessage(message: string, txHash: Hex, signature: Hex, signedAt: string, mode: "room" | "oracle"): void;
  onAssistantSettled(result: string, txHash: Hex): void;
};

export function useRitualChat({ alias, onLocalUserMessage, onAssistantSettled }: HookOptions) {
  const publicClient = usePublicClient();
  const { sendTransactionAsync } = useSendTransaction();
  const { signTypedDataAsync } = useSignTypedData();

  const [status, setStatus] = useState<
    "idle" | "authorizing" | "submitting" | "waiting" | "signing" | "streaming" | "settled" | "error"
  >("idle");
  const [streamedText, setStreamedText] = useState("");
  const [txHash, setTxHash] = useState<Hex | null>(null);
  const [promptSignature, setPromptSignature] = useState<Hex | null>(null);

  async function submit(prompt: string) {
    try {
      if (!publicClient) {
        throw new Error("Wallet client is not ready.");
      }

      if (ritualConfig.chatContract === "0x0000000000000000000000000000000000000000") {
        throw new Error("NEXT_PUBLIC_RITUAL_CHAT_CONTRACT is not configured.");
      }

      setStatus("authorizing");
      setStreamedText("");
      setPromptSignature(null);

      const promptTimestamp = BigInt(Math.floor(Date.now() / 1000));
      const intentSignature = await signTypedDataAsync({
        domain: promptDomain,
        types: promptTypes,
        primaryType: "PromptIntent",
        message: {
          room: ritualConfig.roomSlug,
          aliasName: alias,
          prompt,
          timestamp: promptTimestamp
        }
      });

      setPromptSignature(intentSignature);
      setStatus("submitting");

      const invokesOracle = /\britual bot\b/i.test(prompt);
      const data = encodeFunctionData({
        abi: ritualChatAbi,
        functionName: invokesOracle ? "sendPrompt" : "postMessage",
        args: invokesOracle
          ? [ritualConfig.roomSlug, ritualConfig.executor, 300n, true, alias, prompt]
          : [ritualConfig.roomSlug, alias, prompt]
      });

      const hash = await sendTransactionAsync({
        to: ritualConfig.chatContract,
        data,
        gas: 2_500_000n
      });

      onLocalUserMessage(
        prompt,
        hash,
        intentSignature,
        new Date(Number(promptTimestamp) * 1000).toISOString(),
        invokesOracle ? "oracle" : "room"
      );
      setTxHash(hash);
      setStatus("waiting");

      await publicClient.waitForTransactionReceipt({ hash });

      if (!invokesOracle) {
        setStatus("settled");
        return;
      }

      setStatus("signing");

      const timestamp = BigInt(Math.floor(Date.now() / 1000));
      const signature = await signTypedDataAsync({
        domain: streamDomain,
        types: streamTypes,
        primaryType: "StreamRequest",
        message: {
          txHash: hash,
          timestamp
        }
      });

      setStatus("streaming");

      let finalText = "";

      try {
        finalText = await connectToStream(hash, signature, timestamp, (token) => {
          setStreamedText((current) => current + token);
        });
      } catch {
        finalText = await resolveFromReceipt(publicClient, hash);
        setStreamedText(finalText);
      }

      setStatus("settled");
      onAssistantSettled(finalText, hash);
    } catch (error) {
      setStatus("error");
      throw error;
    }
  }

  const states = useMemo(
    () => [
      { label: "SUBMITTING", active: status === "submitting" },
      { label: "AUTHORIZED", active: status === "authorizing" || status === "submitting" || status === "waiting" || status === "signing" || status === "streaming" || status === "settled" },
      { label: "PENDING_COMMITMENT", active: status === "waiting" },
      { label: "STREAMING", active: status === "streaming" },
      { label: "SETTLED", active: status === "settled" },
      { label: "FAILED", active: status === "error" }
    ],
    [status]
  );

  return {
    submit,
    states,
    txHash,
    promptSignature,
    streamedText,
    isBusy: status !== "idle" && status !== "settled" && status !== "error",
    statusLabel: status.toUpperCase()
  };
}

async function connectToStream(
  txHash: Hex,
  signature: Hex,
  timestamp: bigint,
  onToken: (token: string) => void
) {
  const response = await fetch(`${ritualConfig.streamUrl}/v1/stream/${txHash}`, {
    headers: {
      Accept: "text/event-stream",
      Authorization: `Bearer ${signature}`,
      "X-Timestamp": timestamp.toString()
    }
  });

  if (!response.ok || !response.body) {
    throw new Error(`Unable to stream response: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;
      const raw = trimmed.slice(6);

      if (raw === "[DONE]") {
        return fullText;
      }

      const event = JSON.parse(raw) as { token?: string; done?: boolean };
      if (event.token) {
        fullText += event.token;
        onToken(event.token);
      }
      if (event.done) {
        return fullText;
      }
    }
  }

  return fullText;
}

async function resolveFromReceipt(publicClient: PublicClient, hash: Hex) {
  const receipt = (await publicClient.getTransactionReceipt({ hash })) as {
    spcCalls?: Array<{ output: Hex }>;
  };

  const spcOutput = receipt.spcCalls?.[0]?.output;
  if (!spcOutput) return "";

  const [hasError, completionData, , errorMessage] = decodeAbiParameters(
    parseAbiParameters("bool, bytes, bytes, string, (string,string,string)"),
    spcOutput
  );

  if (hasError) {
    throw new Error(errorMessage);
  }

  const [, , , , , , , choicesData] = decodeAbiParameters(
    parseAbiParameters("string, string, uint256, string, string, string, uint256, bytes[], bytes"),
    completionData
  );

  if (!choicesData.length) return "";

  const [, , messageData] = decodeAbiParameters(parseAbiParameters("uint256, string, bytes"), choicesData[0]);
  const [, content] = decodeAbiParameters(
    parseAbiParameters("string, string, string, uint256, bytes[]"),
    messageData
  );

  return content as string;
}
