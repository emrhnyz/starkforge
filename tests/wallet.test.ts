import assert from "node:assert/strict";
import { test } from "node:test";
import { Signer, ec, hash, type Signature, type TypedData } from "starknet";
import {
  ARGENT_ACCOUNT_CLASS_HASH,
  RawHashSigner,
  accountAddress,
  deploymentData,
  padHash,
  parseRawSignature,
} from "../src/lib/chain/account";
import { MAX_CALLS, checkPaymasterRequest } from "../src/lib/chain/paymaster-policy";
import { GAME_REGISTRY_ADDRESS, publishGameCall, submitScoreCall, type Call } from "../src/lib/chain/registry";

const PRIVATE_KEY = "0x1234";
const PUBLIC_KEY = "0x26da8d11938b76025862be14fdb8b28438827f73e75e86f7bfa38b196951fa7";
// Computed with starkzap@4.0.1 (ArgentXV050Preset + AccountProvider) for the key above.
const STARKZAP_ADDRESS = "0x00ca594581e6c83930f7e23545e1102b19c4fbfffd811206978e33f1d3b3c2b3";
const GAME = "e67c4342-b9a5-42b8-b5fd-44c9a5083515";
const CONTENT = "1d59d9c14bfb41869fffe997a7d30ac048e8b9a06d890e18805fef989d14079b";

test("account address and deployment data match Starkzap's Argent preset", () => {
  assert.equal(ec.starkCurve.getStarkKey(PRIVATE_KEY), PUBLIC_KEY);
  assert.equal(accountAddress(PUBLIC_KEY), STARKZAP_ADDRESS);
  assert.deepEqual(deploymentData(PUBLIC_KEY), {
    address: STARKZAP_ADDRESS,
    class_hash: ARGENT_ACCOUNT_CLASS_HASH,
    salt: PUBLIC_KEY,
    calldata: ["0x0", PUBLIC_KEY, "0x1"],
    version: 1,
  });
});

test("raw signatures split into r and s, and hashes are padded to 32 bytes", () => {
  const r = "11".repeat(32);
  const s = "22".repeat(32);
  assert.deepEqual(parseRawSignature("0x" + r + s), ["0x" + r, "0x" + s]);
  assert.throws(() => parseRawSignature("0x" + r), /İmza/);
  assert.throws(() => parseRawSignature("0x" + "zz".repeat(64)), /İmza/);
  assert.equal(padHash("0x2a"), "0x" + "0".repeat(62) + "2a");
});

const toPair = (signature: Signature) =>
  Array.isArray(signature)
    ? signature.map((part) => BigInt(part))
    : [(signature as { r: bigint }).r, (signature as { s: bigint }).s];

test("a remote raw-hash signer signs exactly like a local key", async () => {
  const seen: string[] = [];
  const remote = new RawHashSigner(PUBLIC_KEY, async (msgHash) => {
    seen.push(msgHash);
    const signature = ec.starkCurve.sign(msgHash, PRIVATE_KEY);
    return "0x" + signature.r.toString(16).padStart(64, "0") + signature.s.toString(16).padStart(64, "0");
  });
  const typedData: TypedData = {
    types: {
      StarknetDomain: [
        { name: "name", type: "shortstring" },
        { name: "version", type: "shortstring" },
        { name: "chainId", type: "shortstring" },
        { name: "revision", type: "shortstring" },
      ],
      Message: [{ name: "value", type: "felt" }],
    },
    primaryType: "Message",
    domain: { name: "StarkForge", version: "1", chainId: "SN_SEPOLIA", revision: "1" },
    message: { value: "0x2a" },
  };
  assert.equal(await remote.getPubKey(), PUBLIC_KEY);
  const expected = await new Signer(PRIVATE_KEY).signMessage(typedData, STARKZAP_ADDRESS);
  const actual = await remote.signMessage(typedData, STARKZAP_ADDRESS);
  assert.deepEqual(toPair(actual), toPair(expected));
  assert.equal(seen.length, 1);
  assert.match(seen[0], /^0x[0-9a-f]{64}$/);
});

const asPaymasterCall = (call: Call) => ({
  to: call.contractAddress,
  selector: hash.getSelectorFromName(call.entrypoint),
  calldata: call.calldata,
});

function buildRequest(calls: Call[], overrides: { type?: string; deployment?: unknown; mode?: string; user?: string } = {}) {
  const deployment = "deployment" in overrides ? overrides.deployment : deploymentData(PUBLIC_KEY);
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "paymaster_buildTransaction",
    params: {
      transaction: {
        type: overrides.type ?? "deploy_and_invoke",
        ...(deployment === undefined ? {} : { deployment }),
        invoke: { user_address: overrides.user ?? STARKZAP_ADDRESS, calls: calls.map(asPaymasterCall) },
      },
      parameters: { version: "0x1", fee_mode: { mode: overrides.mode ?? "sponsored" } },
    },
  };
}

function executeRequest(calls: Array<{ To: string; Selector: string; Calldata: string[] }>) {
  return {
    jsonrpc: "2.0",
    id: 2,
    method: "paymaster_executeTransaction",
    params: {
      transaction: {
        type: "invoke",
        invoke: {
          user_address: STARKZAP_ADDRESS,
          typed_data: { message: { Caller: "0x0", Nonce: "0x1", Calls: calls } },
          signature: ["0x1", "0x2"],
        },
      },
      parameters: { version: "0x1", fee_mode: { mode: "sponsored" } },
    },
  };
}

const publish = publishGameCall(GAME, CONTENT);
const score = submitScoreCall(GAME, 1200);
const transfer: Call = {
  contractAddress: "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d",
  entrypoint: "transfer",
  calldata: [STARKZAP_ADDRESS, "0x1", "0x0"],
};

test("the paymaster proxy sponsors registry calls and the account's first deployment", () => {
  assert.deepEqual(checkPaymasterRequest(buildRequest([publish])), { ok: true });
  assert.deepEqual(checkPaymasterRequest(buildRequest([score], { type: "invoke", deployment: undefined })), { ok: true });
  assert.deepEqual(checkPaymasterRequest({ jsonrpc: "2.0", id: 3, method: "paymaster_isAvailable" }), { ok: true });
  const registryCall = asPaymasterCall(publish);
  assert.deepEqual(
    checkPaymasterRequest(
      executeRequest([{ To: registryCall.to, Selector: registryCall.selector, Calldata: registryCall.calldata }]),
    ),
    { ok: true },
  );
});

test("the paymaster proxy refuses anything else", () => {
  const reason = (body: unknown) => {
    const result = checkPaymasterRequest(body);
    return result.ok ? "ok" : result.reason;
  };
  assert.equal(reason(buildRequest([transfer])), "foreign-contract");
  assert.equal(
    reason(buildRequest([{ ...publish, entrypoint: "set_owner" }])),
    "foreign-entrypoint",
  );
  assert.equal(reason(buildRequest(Array(MAX_CALLS + 1).fill(score))), "too-many-calls");
  assert.equal(reason(buildRequest([])), "no-calls");
  assert.equal(reason(buildRequest([publish], { mode: "default" })), "not-sponsored");
  assert.equal(reason(buildRequest([publish], { type: "deploy" })), "bad-transaction-type");
  assert.equal(reason(buildRequest([publish], { user: GAME_REGISTRY_ADDRESS })), "bad-deployment");
  assert.equal(
    reason(buildRequest([publish], { deployment: { ...deploymentData(PUBLIC_KEY), class_hash: "0x1" } })),
    "foreign-account-class",
  );
  assert.equal(
    reason(buildRequest([publish], { deployment: { ...deploymentData(PUBLIC_KEY), calldata: ["0x0", PUBLIC_KEY, "0x0", "0x1"] } })),
    "bad-deployment",
  );
  assert.equal(reason(buildRequest([publish], { type: "invoke" })), "bad-request");
  const foreign = asPaymasterCall(transfer);
  assert.equal(
    reason(executeRequest([{ To: foreign.to, Selector: foreign.selector, Calldata: foreign.calldata }])),
    "foreign-contract",
  );
  assert.equal(reason({ jsonrpc: "2.0", id: 4, method: "starknet_call", params: {} }), "method-not-allowed");
  assert.equal(reason([buildRequest([publish])]), "bad-request");
});
