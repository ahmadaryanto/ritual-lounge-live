import type { Address } from "viem";

export const RITUAL_WALLET_ADDRESS = "0x532F0dF0896F353d8C3DD8cc134e8129DA2a3948" as Address;
export const LLM_PRECOMPILE_ADDRESS = "0x0000000000000000000000000000000000000802" as Address;

export const ritualWalletAbi = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [{ type: "uint256" }]
  }
] as const;

export const ritualChatAbi = [
  {
    name: "postMessage",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "room", type: "string" },
      { name: "aliasName", type: "string" },
      { name: "content", type: "string" }
    ],
    outputs: [{ type: "uint256" }]
  },
  {
    name: "sendPrompt",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "room", type: "string" },
      { name: "executor", type: "address" },
      { name: "ttl", type: "uint256" },
      { name: "stream", type: "bool" },
      { name: "aliasName", type: "string" },
      { name: "prompt", type: "string" }
    ],
    outputs: [{ type: "uint256" }]
  },
  {
    name: "getRoomSnapshot",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "room", type: "string" }],
    outputs: [
      { name: "messageCount", type: "uint256" },
      { name: "promptCount", type: "uint256" },
      { name: "completionCount", type: "uint256" }
    ]
  },
  {
    name: "RoomMessagePosted",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "messageId", type: "uint256" },
      { indexed: true, name: "sender", type: "address" },
      { indexed: false, name: "room", type: "string" },
      { indexed: false, name: "aliasName", type: "string" },
      { indexed: false, name: "content", type: "string" }
    ]
  },
  {
    name: "PromptRegistered",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "requestId", type: "uint256" },
      { indexed: true, name: "sender", type: "address" },
      { indexed: false, name: "room", type: "string" },
      { indexed: false, name: "aliasName", type: "string" },
      { indexed: false, name: "prompt", type: "string" }
    ]
  },
  {
    name: "CompletionSettled",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "requestId", type: "uint256" },
      { indexed: false, name: "room", type: "string" },
      { indexed: false, name: "aliasName", type: "string" },
      { indexed: false, name: "content", type: "string" },
      { indexed: false, name: "model", type: "string" }
    ]
  }
] as const;
