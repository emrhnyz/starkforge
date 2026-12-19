/**
 * Encoding helpers for the GameRegistry contract (contracts/src/game_registry.cairo).
 * Shared by the browser (building calls) and the server (verifying them).
 */

export const SEPOLIA_CHAIN_ID = "0x534e5f5345504f4c4941"; // "SN_SEPOLIA"
export const SEPOLIA_RPC_URL = "https://api.cartridge.gg/x/starknet/sepolia/rpc/v0_9";
export const EXPLORER_URL = "https://sepolia.voyager.online";

/** Deployed on Sepolia; see contracts/deployments/sepolia.json. */
export const GAME_REGISTRY_ADDRESS = normalizeAddress(
  process.env.NEXT_PUBLIC_GAME_REGISTRY_ADDRESS ??
    "0x078cd96bcd4f6ab7060224405c506fed454069811b5eeb92efcb8e14cfab5a9a",
);

/** Mirrors MAX_SCORE in the contract and the score cap in the game runtime. */
export const MAX_SCORE = 9_999_999;

/** starknet_keccak("GamePublished"), checked against starknet.js in tests/chain.test.ts. */
export const GAME_PUBLISHED_SELECTOR =
  "0x16ce5c3ea22fac823bba805051ccd7c915b84071712fc052440ff2539db270e";

export type Call = { contractAddress: string; entrypoint: string; calldata: string[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/i;
const B128 = BigInt(128);
const U128 = (BigInt(1) << B128) - BigInt(1);

export function normalizeAddress(value: string): string {
  if (!/^0x[0-9a-f]{1,64}$/i.test(value)) throw new Error("Invalid Starknet address");
  return `0x${BigInt(value).toString(16).padStart(64, "0")}`;
}

/** Catalog UUID → felt252: the 128-bit UUID as one number. */
export function gameIdFelt(uuid: string): string {
  if (!UUID.test(uuid)) throw new Error("Invalid game id");
  return `0x${uuid.replace(/-/g, "").toLowerCase()}`;
}

/** Catalog SHA-256 contentHash (64 hex) → u256 calldata (low, high). */
export function contentHashU256(contentHash: string): { low: string; high: string } {
  if (!HASH.test(contentHash)) throw new Error("Invalid content hash");
  const value = BigInt(`0x${contentHash}`);
  return { low: `0x${(value & U128).toString(16)}`, high: `0x${(value >> B128).toString(16)}` };
}

export function publishGameCall(uuid: string, contentHash: string): Call {
  const { low, high } = contentHashU256(contentHash);
  return {
    contractAddress: GAME_REGISTRY_ADDRESS,
    entrypoint: "publish_game",
    calldata: [gameIdFelt(uuid), low, high],
  };
}

export function submitScoreCall(uuid: string, score: number): Call {
  if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) throw new Error("Invalid score");
  return {
    contractAddress: GAME_REGISTRY_ADDRESS,
    entrypoint: "submit_score",
    calldata: [gameIdFelt(uuid), `0x${score.toString(16)}`],
  };
}

export const txUrl = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const contractUrl = (address: string) => `${EXPLORER_URL}/contract/${address}`;
export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
