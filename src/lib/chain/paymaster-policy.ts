import { hash } from "starknet";
import { ARGENT_ACCOUNT_CLASS_HASH, accountAddress, argentConstructorCalldata } from "./account";
import { GAME_REGISTRY_ADDRESS } from "./registry";

/**
 * What the sponsored paymaster proxy forwards. The AVNU key pays real gas, so only
 * StarkForge's own registry calls (and the deployment of a plain Argent account in the same
 * transaction) are sponsored; anything else is refused before it reaches AVNU.
 */
const PASSTHROUGH = new Set(["paymaster_isAvailable", "paymaster_getSupportedTokens"]);
const SPONSORED = new Set(["paymaster_buildTransaction", "paymaster_executeTransaction"]);
export const MAX_CALLS = 2;

const ALLOWED_SELECTORS = new Set(["publish_game", "submit_score"].map((name) => BigInt(hash.getSelectorFromName(name))));

export type PolicyResult = { ok: true } | { ok: false; reason: string };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function felt(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  return BigInt(value);
}

const deny = (reason: string): PolicyResult => ({ ok: false, reason });

function checkCalls(calls: unknown, keys: { to: string; selector: string }): PolicyResult {
  if (!Array.isArray(calls) || calls.length === 0) return deny("no-calls");
  if (calls.length > MAX_CALLS) return deny("too-many-calls");
  const registry = BigInt(GAME_REGISTRY_ADDRESS);
  for (const call of calls) {
    if (!isObject(call)) return deny("bad-call");
    if (felt(call[keys.to]) !== registry) return deny("foreign-contract");
    const selector = felt(call[keys.selector]);
    if (selector === null || !ALLOWED_SELECTORS.has(selector)) return deny("foreign-entrypoint");
  }
  return { ok: true };
}

function checkDeployment(deployment: unknown, userAddress: unknown): PolicyResult {
  if (!isObject(deployment)) return deny("bad-deployment");
  if (felt(deployment.class_hash) !== BigInt(ARGENT_ACCOUNT_CLASS_HASH)) return deny("foreign-account-class");
  const salt = felt(deployment.salt);
  if (salt === null || salt === BigInt(0)) return deny("bad-deployment");
  const publicKey = "0x" + salt.toString(16);
  const expected = argentConstructorCalldata(publicKey).map(BigInt);
  const calldata = Array.isArray(deployment.calldata) ? deployment.calldata.map(felt) : [];
  if (calldata.length !== expected.length || calldata.some((value, i) => value !== expected[i])) {
    return deny("bad-deployment");
  }
  const address = BigInt(accountAddress(publicKey));
  if (felt(deployment.address) !== address || felt(userAddress) !== address) return deny("bad-deployment");
  return { ok: true };
}

/** Decides whether one JSON-RPC request may be forwarded to the sponsored paymaster. */
export function checkPaymasterRequest(body: unknown): PolicyResult {
  if (!isObject(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") return deny("bad-request");
  if (PASSTHROUGH.has(body.method)) return { ok: true };
  if (!SPONSORED.has(body.method)) return deny("method-not-allowed");

  const params = body.params;
  if (!isObject(params) || !isObject(params.transaction) || !isObject(params.parameters)) return deny("bad-request");
  const { transaction, parameters } = params;
  if (!isObject(parameters.fee_mode) || parameters.fee_mode.mode !== "sponsored") return deny("not-sponsored");
  if (transaction.type !== "invoke" && transaction.type !== "deploy_and_invoke") return deny("bad-transaction-type");

  const invoke = transaction.invoke;
  if (!isObject(invoke) || felt(invoke.user_address) === null) return deny("bad-request");

  if (transaction.type === "deploy_and_invoke") {
    const deployment = checkDeployment(transaction.deployment, invoke.user_address);
    if (!deployment.ok) return deployment;
  } else if ("deployment" in transaction) {
    return deny("bad-request");
  }

  if (body.method === "paymaster_buildTransaction") {
    return checkCalls(invoke.calls, { to: "to", selector: "selector" });
  }
  // On execute, the calls that will actually run are the ones inside the signed typed data.
  const typed = invoke.typed_data;
  if (!isObject(typed) || !isObject(typed.message)) return deny("bad-request");
  const message = typed.message;
  if ("Calls" in message === "calls" in message) return deny("bad-request");
  return "Calls" in message
    ? checkCalls(message.Calls, { to: "To", selector: "Selector" })
    : checkCalls(message.calls, { to: "to", selector: "selector" });
}
