"use client";

import { useState } from "react";
import { LogOut, Wallet } from "lucide-react";
import { shortAddress } from "@/lib/chain/registry";
import { useWallet } from "./WalletProvider";

export function WalletButton() {
  const wallet = useWallet();
  const [error, setError] = useState(false);

  if (wallet.status === "connected" && wallet.address) {
    return (
      <span className="wallet">
        <span className="wallet-label" title={wallet.address}>
          {wallet.username ?? shortAddress(wallet.address)}
        </span>
        <button aria-label="Çıkış yap" title="Çıkış yap" onClick={() => void wallet.disconnect()}>
          <LogOut size={15} />
        </button>
      </span>
    );
  }
  const unavailable = wallet.status === "unavailable";
  return (
    <button
      className="wallet"
      aria-label="Giriş yap"
      onPointerEnter={wallet.prepare}
      onFocus={wallet.prepare}
      onTouchStart={wallet.prepare}
      disabled={unavailable || wallet.status === "connecting"}
      title={
        unavailable
          ? "Giriş bu sunucuda henüz yapılandırılmadı."
          : error
            ? "Giriş tamamlanamadı. Tekrar dene."
            : "E-posta ile giriş yap (Starknet Sepolia)"
      }
      onClick={() => {
        setError(false);
        wallet.connect().catch(() => setError(true));
      }}
    >
      <Wallet size={15} />
      <span className="wallet-label">
        {wallet.status === "connecting" ? "Bağlanıyor…" : error ? "Tekrar dene" : "Giriş yap"}
      </span>
    </button>
  );
}
