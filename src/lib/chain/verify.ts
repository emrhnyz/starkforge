import {
  GAME_PUBLISHED_SELECTOR,
  GAME_REGISTRY_ADDRESS,
  SEPOLIA_RPC_URL,
  contentHashU256,
  gameIdFelt,
  normalizeAddress,
} from "./registry";

export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

export type Rpc = (method: string, params: Record<string, unknown>) => Promise<unknown>;

/** Minimal JSON-RPC client; the server only needs to read receipts. */
export const starknetRpc: Rpc = async (method, params) => {
  const response = await fetch(process.env.STARKNET_RPC_URL ?? SEPOLIA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
  const body = (await response.json()) as { result?: unknown; error?: { code: number; message: string } };
  if (body.error) throw new RpcError(body.error.code, body.error.message);
  return body.result;
};

type Receipt = {
  execution_status?: string;
  finality_status?: string;
  block_number?: number;
  events?: Array<{ from_address: string; keys: string[]; data: string[] }>;
};

export type OnchainRecord = {
  creator: string;
  txHash: string;
  blockNumber: number;
  verifiedAt: number;
};

export type Verification =
  | { status: "verified"; onchain: OnchainRecord }
  | { status: "pending" }
  | { status: "rejected"; reason: "tx-failed" | "no-event" | "content-mismatch" };

const TXN_HASH_NOT_FOUND = 29;
const same = (a: string, b: string) => BigInt(a) === BigInt(b);

/**
 * Checks that `txHash` published this catalog game on the registry.
 * The contract is immutable and a game id can be published once, so a GamePublished
 * event in an accepted transaction fixes the game's creator and content hash for good.
 */
export async function verifyPublication(
  gameUuid: string,
  contentHash: string,
  txHash: string,
  rpc: Rpc = starknetRpc,
): Promise<Verification> {
  let receipt: Receipt;
  try {
    receipt = (await rpc("starknet_getTransactionReceipt", { transaction_hash: txHash })) as Receipt;
  } catch (error) {
    if (error instanceof RpcError && error.code === TXN_HASH_NOT_FOUND) return { status: "pending" };
    throw error;
  }
  if (receipt.execution_status === "REVERTED") return { status: "rejected", reason: "tx-failed" };
  if (
    receipt.execution_status !== "SUCCEEDED" ||
    !["ACCEPTED_ON_L2", "ACCEPTED_ON_L1"].includes(receipt.finality_status ?? "")
  ) {
    return { status: "pending" };
  }

  const id = gameIdFelt(gameUuid);
  const event = receipt.events?.find(
    (item) =>
      same(item.from_address, GAME_REGISTRY_ADDRESS) &&
      item.keys.length === 3 &&
      same(item.keys[0], GAME_PUBLISHED_SELECTOR) &&
      same(item.keys[1], id),
  );
  if (!event) return { status: "rejected", reason: "no-event" };

  const expected = contentHashU256(contentHash);
  if (event.data.length !== 2 || !same(event.data[0], expected.low) || !same(event.data[1], expected.high)) {
    return { status: "rejected", reason: "content-mismatch" };
  }
  return {
    status: "verified",
    onchain: {
      creator: normalizeAddress(event.keys[2]),
      txHash: normalizeAddress(txHash),
      blockNumber: receipt.block_number ?? 0,
      verifiedAt: Date.now(),
    },
  };
}
