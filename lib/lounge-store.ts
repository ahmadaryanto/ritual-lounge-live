import { promises as fs } from "fs";
import path from "path";
import { LoungeMessage } from "@/lib/types";

const configuredStoreFile = process.env.LOUNGE_STORE_FILE;
const dataFile = configuredStoreFile
  ? path.isAbsolute(configuredStoreFile)
    ? configuredStoreFile
    : path.join(process.cwd(), configuredStoreFile)
  : path.join(process.cwd(), "data", "lounge.json");
const dataDir = path.dirname(dataFile);

async function ensureStore() {
  await fs.mkdir(dataDir, { recursive: true });

  try {
    await fs.access(dataFile);
  } catch {
    await fs.writeFile(dataFile, "[]\n", "utf8");
  }
}

export async function listLoungeMessages(): Promise<LoungeMessage[]> {
  await ensureStore();
  const raw = await fs.readFile(dataFile, "utf8");
  return JSON.parse(raw) as LoungeMessage[];
}

export async function appendLoungeMessage(
  message: Omit<LoungeMessage, "id" | "createdAt">
): Promise<LoungeMessage> {
  const existing = await listLoungeMessages();
  const next: LoungeMessage = {
    ...message,
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    createdAt: new Date().toISOString()
  };

  const recent = [...existing, next].slice(-50);
  await fs.writeFile(dataFile, `${JSON.stringify(recent, null, 2)}\n`, "utf8");
  return next;
}
