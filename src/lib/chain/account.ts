import { CairoCustomEnum, CairoOption, CairoOptionVariant, CallData, Signer, hash, type Signature } from "starknet";
import { normalizeAddress } from "./registry";

/** Argent X v0.5.0 account class. Declared on Sepolia and mainnet, and accepted by the AVNU paymaster. */
export const ARGENT_ACCOUNT_CLASS_HASH = "0x073414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2";

const hex = (value: string | bigint) => "0x" + BigInt(value).toString(16);

/** Constructor calldata for an Argent account owned by one Stark key, with no guardian. */
export function argentConstructorCalldata(publicKey: string): string[] {
  return CallData.compile({
    owner: new CairoCustomEnum({ Starknet: { pubkey: publicKey } }),
    guardian: new CairoOption(CairoOptionVariant.None),
  }).map(hex);
}

/** Counterfactual address of the Argent account for a public key (salt = public key, deployer = 0). */
export function accountAddress(publicKey: string): string {
  return normalizeAddress(
    hash.calculateContractAddressFromHash(publicKey, ARGENT_ACCOUNT_CLASS_HASH, argentConstructorCalldata(publicKey), 0),
  );
}

/** Deployment data the paymaster needs to deploy the account in the same transaction as its first call. */
export function deploymentData(publicKey: string) {
  return {
    address: accountAddress(publicKey),
    class_hash: ARGENT_ACCOUNT_CLASS_HASH,
    salt: hex(publicKey),
    calldata: argentConstructorCalldata(publicKey),
    version: 1 as const,
  };
}

/** Splits a 64-byte r||s signature (as returned by Privy's raw sign) into [r, s]. */
export function parseRawSignature(signature: string): [string, string] {
  const body = signature.startsWith("0x") ? signature.slice(2) : signature;
  if (!/^[0-9a-fA-F]{128}$/.test(body)) throw new Error("İmza beklenen biçimde değil.");
  return ["0x" + body.slice(0, 64), "0x" + body.slice(64)];
}

/** Hash as a 32-byte 0x-prefixed hex string, the form raw-sign APIs expect. */
export const padHash = (msgHash: string) => "0x" + BigInt(msgHash).toString(16).padStart(64, "0");

/**
 * A starknet.js signer whose key lives elsewhere (here: a Privy embedded wallet).
 * Every transaction and typed-data signature reduces to signRaw(hash), so only that is delegated.
 */
export class RawHashSigner extends Signer {
  constructor(
    private readonly publicKey: string,
    private readonly signHash: (hash: `0x${string}`) => Promise<string>,
  ) {
    // The base class wants a private key; it is never used because signRaw and getPubKey are overridden.
    super("0x1");
  }

  async getPubKey() {
    return this.publicKey;
  }

  protected async signRaw(msgHash: string): Promise<Signature> {
    return parseRawSignature(await this.signHash(padHash(msgHash) as `0x${string}`));
  }
}
