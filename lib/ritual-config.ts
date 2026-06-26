import { defineChain, type Address } from "viem";

export const ritualChain = defineChain({
  id: 1979,
  name: "Ritual",
  nativeCurrency: { name: "RITUAL", symbol: "RITUAL", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_RITUAL_RPC_URL ?? "https://rpc.ritualfoundation.org"],
      webSocket: [process.env.NEXT_PUBLIC_RITUAL_WS_URL ?? "wss://rpc.ritualfoundation.org/ws"]
    }
  },
  blockExplorers: {
    default: { name: "Ritual Explorer", url: "https://explorer.ritualfoundation.org" }
  },
  contracts: {
    multicall3: { address: "0x5577Ea679673Ec7508E9524100a188E7600202a3" }
  }
});

export const ritualConfig = {
  rpcUrl: process.env.NEXT_PUBLIC_RITUAL_RPC_URL ?? "https://rpc.ritualfoundation.org",
  wsUrl: process.env.NEXT_PUBLIC_RITUAL_WS_URL ?? "wss://rpc.ritualfoundation.org/ws",
  streamUrl: process.env.NEXT_PUBLIC_RITUAL_STREAM_URL ?? "https://streaming.ritualfoundation.org",
  appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000").replace(/\/$/, ""),
  chatContract: (process.env.NEXT_PUBLIC_RITUAL_CHAT_CONTRACT ??
    "0x0000000000000000000000000000000000000000") as Address,
  executor: (process.env.NEXT_PUBLIC_RITUAL_EXECUTOR ??
    "0x0000000000000000000000000000000000000000") as Address,
  fundingWallet: (process.env.NEXT_PUBLIC_FUNDING_WALLET ??
    "0x6444420C915d7ab64bf32e814767c0f57536902a") as Address,
  roomSlug: process.env.NEXT_PUBLIC_ROOM_SLUG ?? "main-lounge"
};
