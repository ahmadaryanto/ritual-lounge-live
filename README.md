# Ritual Lounge Live

Ritual Lounge Live is the production-target copy of the Ritual-native social chat app:

- user prompts are submitted on-chain through a consumer contract that calls the LLM precompile `0x0802`
- token streaming comes from Ritual's SSE streaming service with EIP-712 auth
- the public lounge feed is mirrored through a lightweight Next.js API so multiple users can share one room view

## Architecture

### On-chain

- `contracts/src/RitualLoungeChat.sol`
- `sendPrompt(room, executor, ttl, stream, aliasName, prompt)` wraps the Ritual LLM precompile
- emits `PromptRegistered`, `CompletionSettled`, and `CompletionFailed`
- expects RitualWallet funding on the sending EOA before async settlement

### Frontend

- `app/page.tsx` renders the Ritual-branded dual-pane UI
- `lib/use-ritual-chat.ts` uses `useSendTransaction`, not `writeContractAsync`, to avoid precompile simulation failures
- streaming auth signs the official EIP-712 payload for `https://streaming.ritualfoundation.org/v1/stream/{txHash}`

### Backend

- `app/api/lounge` stores a shared feed in `data/lounge.json`
- `app/api/lounge/stream` mirrors the room with simple SSE
- this keeps the public lounge social while the bot response still comes from the Ritual chain flow

## Environment

Copy `.env.example` to `.env.local` and set:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_RITUAL_CHAT_CONTRACT`
- `NEXT_PUBLIC_RITUAL_EXECUTOR`
- `NEXT_PUBLIC_FUNDING_WALLET`

Optional:

- `NEXT_PUBLIC_RITUAL_RPC_URL`
- `NEXT_PUBLIC_RITUAL_WS_URL`
- `NEXT_PUBLIC_RITUAL_STREAM_URL`
- `NEXT_PUBLIC_ROOM_SLUG`
- `LOUNGE_STORE_FILE`

## Funding

The target funding wallet for the contract flow is:

- `0x6444420C915d7ab64bf32e814767c0f57536902a`

Before calling the chatbot, fund the EOA that will submit `sendPrompt(...)` through `RitualWallet.deposit(...)` with enough lock duration to cover the LLM TTL.

## Local workflow

### Frontend

```bash
npm install
npm run dev
```

For the live copy, replace `NEXT_PUBLIC_APP_URL` with the real public domain before sharing profile links to X.

### Contracts

```bash
cd contracts
forge build
forge test -vv
forge script script/Deploy.s.sol:DeployScript --rpc-url $RITUAL_RPC_URL --broadcast -vvvv
```

## Current limits

- `data/lounge.json` is a lightweight file-backed store for development, not a production database
- the frontend assumes a deployed contract and a valid streaming-capable executor
- receipt fallback decoding is included, but production should also index `PromptRegistered` and `CompletionSettled`

## Live notes

- this folder is meant for deployment-oriented changes without disturbing the localhost build
- share links now depend on `NEXT_PUBLIC_APP_URL`
- if you move beyond file-backed storage, point `LOUNGE_STORE_FILE` at a separate mounted path or replace the store implementation
