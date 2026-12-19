import assert from "node:assert/strict";
import { test } from "node:test";
import { hash } from "starknet";
import {
  GAME_PUBLISHED_SELECTOR,
  GAME_REGISTRY_ADDRESS,
  MAX_SCORE,
  contentHashU256,
  gameIdFelt,
  publishGameCall,
  submitScoreCall,
} from "../src/lib/chain/registry";
import { RpcError, verifyPublication, type Rpc } from "../src/lib/chain/verify";

const GAME = "e67c4342-b9a5-42b8-b5fd-44c9a5083515";
const CONTENT = "1d59d9c14bfb41869fffe997a7d30ac048e8b9a06d890e18805fef989d14079b";
const CREATOR = "0x6cce4e17d339dfd56f226bc783f5dc038edfad2c966584dd6c5b5b72ad94691";
const TX = "0x1fabda8cc9e4edc342abbfd2362bd6ad7ebf99a15498210085c535a0085f125";

test("game id is the UUID as one 128-bit felt", () => {
  assert.equal(gameIdFelt(GAME), "0xe67c4342b9a542b8b5fd44c9a5083515");
  assert.ok(BigInt(gameIdFelt("ffffffff-ffff-ffff-ffff-ffffffffffff")) < BigInt(1) << BigInt(128));
  assert.throws(() => gameIdFelt("../../etc/passwd"));
});

test("content hash splits into u256 low/high halves", () => {
  const { low, high } = contentHashU256(CONTENT);
  assert.equal(BigInt(low) + (BigInt(high) << BigInt(128)), BigInt(`0x${CONTENT}`));
  assert.ok(BigInt(low) < BigInt(1) << BigInt(128));
  assert.throws(() => contentHashU256("abc"));
});

test("calls target the registry with the contract's argument order", () => {
  const { low, high } = contentHashU256(CONTENT);
  assert.deepEqual(publishGameCall(GAME, CONTENT), {
    contractAddress: GAME_REGISTRY_ADDRESS,
    entrypoint: "publish_game",
    calldata: [gameIdFelt(GAME), low, high],
  });
  assert.deepEqual(submitScoreCall(GAME, 1250).calldata, [gameIdFelt(GAME), "0x4e2"]);
  assert.throws(() => submitScoreCall(GAME, MAX_SCORE + 1));
  assert.throws(() => submitScoreCall(GAME, 1.5));
  assert.throws(() => submitScoreCall(GAME, -1));
});

test("event selector matches starknet_keccak", () => {
  assert.equal(BigInt(GAME_PUBLISHED_SELECTOR), BigInt(hash.getSelectorFromName("GamePublished")));
});

function receipt(overrides: Record<string, unknown> = {}, event: Record<string, unknown> = {}) {
  const { low, high } = contentHashU256(CONTENT);
  return {
    execution_status: "SUCCEEDED",
    finality_status: "ACCEPTED_ON_L2",
    block_number: 42,
    events: [
      { from_address: "0x49d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7", keys: ["0x1"], data: [] },
      {
        from_address: GAME_REGISTRY_ADDRESS,
        keys: [GAME_PUBLISHED_SELECTOR, gameIdFelt(GAME), CREATOR],
        data: [low, high],
        ...event,
      },
    ],
    ...overrides,
  };
}
const rpcReturning = (value: unknown): Rpc => async () => value;

test("verifies the creator from an accepted publish event", async () => {
  const result = await verifyPublication(GAME, CONTENT, TX, rpcReturning(receipt()));
  assert.equal(result.status, "verified");
  assert.ok(result.status === "verified");
  assert.equal(BigInt(result.onchain.creator), BigInt(CREATOR));
  assert.equal(result.onchain.creator.length, 66);
  assert.equal(result.onchain.blockNumber, 42);
});

test("waits while the transaction is unknown or not yet accepted", async () => {
  const notFound: Rpc = async () => {
    throw new RpcError(29, "Transaction hash not found");
  };
  assert.deepEqual(await verifyPublication(GAME, CONTENT, TX, notFound), { status: "pending" });
  assert.deepEqual(
    await verifyPublication(GAME, CONTENT, TX, rpcReturning(receipt({ finality_status: "PRE_CONFIRMED" }))),
    { status: "pending" },
  );
});

test("rejects reverted, unrelated and mismatching transactions", async () => {
  const check = (value: unknown) => verifyPublication(GAME, CONTENT, TX, rpcReturning(value));
  assert.deepEqual(await check(receipt({ execution_status: "REVERTED" })), { status: "rejected", reason: "tx-failed" });
  assert.deepEqual(await check(receipt({}, { from_address: "0x123" })), { status: "rejected", reason: "no-event" });
  assert.deepEqual(
    await check(receipt({}, { keys: [GAME_PUBLISHED_SELECTOR, "0x1", CREATOR] })),
    { status: "rejected", reason: "no-event" },
  );
  assert.deepEqual(await check(receipt({}, { data: ["0x1", "0x0"] })), {
    status: "rejected",
    reason: "content-mismatch",
  });
});

test("other RPC failures surface to the caller", async () => {
  const down: Rpc = async () => {
    throw new Error("network");
  };
  await assert.rejects(verifyPublication(GAME, CONTENT, TX, down), /network/);
});
