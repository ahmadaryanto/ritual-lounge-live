export type LoungeMessage = {
  id: string;
  author: string;
  body: string;
  kind: "user" | "assistant";
  senderAddress?: string;
  txHash?: string;
  signature?: string;
  signedAt?: string;
  createdAt: string;
};
