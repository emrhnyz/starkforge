"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { PrivyProvider, useLogin, usePrivy, type User } from "@privy-io/react-auth";
import { useCreateWallet, useSignRawHash } from "@privy-io/react-auth/extended-chains";
import { Account, PaymasterRpc, RpcError, RpcProvider } from "starknet";
import { RawHashSigner, accountAddress, deploymentData } from "@/lib/chain/account";
import { SEPOLIA_RPC_URL, type Call } from "@/lib/chain/registry";

/**
 * Everything that needs Privy or starknet.js lives in this module, which WalletProvider loads
 * lazily, so visitors who never sign in do not download either.
 */

export type BridgeState = {
  ready: boolean;
  authenticated: boolean;
  label: string | null;
  /** The user's Argent account address on Starknet, once their Privy Starknet key exists. */
  account: string | null;
};

export type BridgeApi = {
  /** Opens the Privy modal; resolves false if the user closes it. */
  login: () => Promise<boolean>;
  /** Returns the account address, creating the user's Privy Starknet key on first use. */
  ensureAccount: () => Promise<string>;
  /** Sends calls with AVNU-sponsored gas, deploying the account first if needed. */
  execute: (calls: Call[]) => Promise<string>;
  logout: () => Promise<void>;
};

type StarknetKey = { address: string; publicKey: string };

const RPC_URL = process.env.NEXT_PUBLIC_STARKNET_RPC_URL ?? SEPOLIA_RPC_URL;

function starknetKey(user: User | null): StarknetKey | null {
  for (const account of user?.linkedAccounts ?? []) {
    if (account.type === "wallet" && account.chainType === "starknet" && account.publicKey) {
      return { address: account.address, publicKey: account.publicKey };
    }
  }
  return null;
}

const userLabel = (user: User | null) => user?.email?.address ?? user?.google?.email ?? null;

async function isDeployed(provider: RpcProvider, address: string) {
  try {
    await provider.getClassHashAt(address);
    return true;
  } catch (error) {
    // Only "not found" means undeployed; a network error must not trigger a second deployment.
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return false;
    throw error;
  }
}

function Bridge({ onState, apiRef }: { onState: (state: BridgeState) => void; apiRef: Ref<BridgeApi> }) {
  const { ready, authenticated, user, logout } = usePrivy();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const pending = useRef<((ok: boolean) => void) | null>(null);
  const settle = (ok: boolean) => {
    pending.current?.(ok);
    pending.current = null;
  };
  const { login } = useLogin({ onComplete: () => settle(true), onError: () => settle(false) });

  const key = useMemo(() => starknetKey(user), [user]);
  const account = useMemo(() => (key ? accountAddress(key.publicKey) : null), [key]);
  const label = userLabel(user);
  // Callers run execute() right after connect(), before a re-render refreshes this component's
  // closures, so the key is read from a ref. Creating it twice would give the user a second account.
  const keyRef = useRef<StarknetKey | null>(null);
  const creating = useRef<Promise<StarknetKey> | null>(null);

  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  useEffect(() => {
    onState({ ready, authenticated, label, account });
  }, [onState, ready, authenticated, label, account]);

  useImperativeHandle(
    apiRef,
    () => {
      const ensureKey = async () => {
        if (keyRef.current) return keyRef.current;
        creating.current ??= createWallet({ chainType: "starknet" })
          .then(({ user: updated }) => {
            const found = starknetKey(updated);
            if (!found) throw new Error("Starknet anahtarı oluşturulamadı.");
            keyRef.current = found;
            return found;
          })
          .finally(() => {
            creating.current = null;
          });
        return creating.current;
      };
      return {
        login: () =>
          new Promise<boolean>((resolve) => {
            if (authenticated) return resolve(true);
            settle(false);
            pending.current = resolve;
            login();
          }),
        ensureAccount: async () => accountAddress((await ensureKey()).publicKey),
        execute: async (calls) => {
          const { address, publicKey } = await ensureKey();
          const signer = new RawHashSigner(publicKey, async (hash) => {
            const { signature } = await signRawHash({ address, chainType: "starknet", hash });
            return signature;
          });
          const provider = new RpcProvider({ nodeUrl: RPC_URL });
          const paymaster = new PaymasterRpc({ nodeUrl: `${window.location.origin}/api/paymaster` });
          const sender = new Account({ provider, address: accountAddress(publicKey), signer, paymaster });
          const deployed = await isDeployed(provider, sender.address);
          const { transaction_hash } = await sender.executePaymasterTransaction(calls, {
            feeMode: { mode: "sponsored" },
            ...(deployed ? {} : { deploymentData: deploymentData(publicKey) }),
          });
          return transaction_hash;
        },
        logout: async () => {
          keyRef.current = null;
          await logout();
        },
      };
    },
    [authenticated, createWallet, login, logout, signRawHash],
  );
  return null;
}

export default function PrivyBridge(props: {
  appId: string;
  onState: (state: BridgeState) => void;
  apiRef: Ref<BridgeApi>;
}) {
  return (
    <PrivyProvider
      appId={props.appId}
      config={{
        appearance: { theme: "dark", accentColor: "#72f2c6", landingHeader: "StarkForge'a giriş yap" },
        // Only the Starknet key is used; it is created on demand, never an EVM or Solana wallet.
        embeddedWallets: { ethereum: { createOnLogin: "off" }, solana: { createOnLogin: "off" } },
      }}
    >
      <Bridge onState={props.onState} apiRef={props.apiRef} />
    </PrivyProvider>
  );
}
