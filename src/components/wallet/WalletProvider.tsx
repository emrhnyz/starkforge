"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import type { Call } from "@/lib/chain/registry";
import type { BridgeApi, BridgeState } from "./PrivyBridge";

type Status = "unavailable" | "idle" | "connecting" | "connected";

type Wallet = {
  status: Status;
  address: string | null;
  username: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  /** Starts loading the sign-in code ahead of a likely sign-in (hover/focus on a chain button). */
  prepare: () => void;
  /** Sends calls from the user's Starknet account with sponsored gas and returns the transaction hash. */
  execute: (calls: Call[]) => Promise<string>;
};

const WalletContext = createContext<Wallet | null>(null);
const REMEMBER = "starkforge:wallet";
const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";
const READY_TIMEOUT_MS = 20_000;

const PrivyBridge = dynamic(() => import("./PrivyBridge"), { ssr: false });

// Privy (and starknet.js with it) is loaded only for visitors who sign in or signed in before:
// it contacts auth.privy.io and is a large download.
let wanted = false;
const listeners = new Set<() => void>();
const want = () => {
  if (wanted) return;
  wanted = true;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const bridgeWanted = () => {
  if (!wanted && localStorage.getItem(REMEMBER) === "1") wanted = true;
  return wanted;
};

const initial: BridgeState = { ready: false, authenticated: false, label: null, account: null };

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const load = useSyncExternalStore(subscribe, bridgeWanted, () => false);
  const api = useRef<BridgeApi>(null);
  const ready = useRef(false);
  const waiters = useRef<Array<() => void>>([]);
  const attempt = useRef(0);
  const [bridge, setBridge] = useState<BridgeState>(initial);
  const [connecting, setConnecting] = useState(false);

  const onState = useCallback((next: BridgeState) => {
    setBridge(next);
    ready.current = next.ready;
    if (!next.ready) return;
    if (!next.authenticated) localStorage.removeItem(REMEMBER);
    waiters.current.splice(0).forEach((wake) => wake());
  }, []);

  /** Loads the bridge if needed and waits until Privy has restored or ruled out a session. */
  const whenReady = useCallback(async () => {
    want();
    if (!ready.current || !api.current) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Giriş servisine ulaşılamadı.")), READY_TIMEOUT_MS);
        waiters.current.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (!api.current) throw new Error("Giriş servisine ulaşılamadı.");
    return api.current;
  }, []);

  const prepare = useCallback(() => {
    if (APP_ID) want();
  }, []);

  const connect = useCallback(async () => {
    if (!APP_ID) throw new Error("Giriş bu sunucuda yapılandırılmadı.");
    const current = ++attempt.current;
    setConnecting(true);
    try {
      const bridgeApi = await whenReady();
      if (!(await bridgeApi.login()) || current !== attempt.current) return null;
      const address = await bridgeApi.ensureAccount();
      if (current !== attempt.current) return null;
      localStorage.setItem(REMEMBER, "1");
      return address;
    } finally {
      if (current === attempt.current) setConnecting(false);
    }
  }, [whenReady]);

  const disconnect = useCallback(async () => {
    attempt.current++;
    setConnecting(false);
    localStorage.removeItem(REMEMBER);
    await api.current?.logout().catch(() => undefined);
  }, []);

  const execute = useCallback(async (calls: Call[]) => {
    if (!api.current) throw new Error("Starknet hesabı bağlı değil.");
    return api.current.execute(calls);
  }, []);

  const status: Status = !APP_ID
    ? "unavailable"
    : connecting
      ? "connecting"
      : bridge.authenticated && bridge.account
        ? "connected"
        : "idle";
  const address = status === "connected" ? bridge.account : null;
  const username = status === "connected" ? bridge.label : null;

  const value = useMemo(
    () => ({ status, address, username, connect, disconnect, prepare, execute }),
    [status, address, username, connect, disconnect, prepare, execute],
  );
  return (
    <WalletContext.Provider value={value}>
      {children}
      {APP_ID && load ? <PrivyBridge appId={APP_ID} onState={onState} apiRef={api} /> : null}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("useWallet must be used inside WalletProvider");
  return wallet;
}
