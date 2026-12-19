export type OnchainInfo = {
  creator: string;
  txHash: string;
  blockNumber: number;
  verifiedAt: number;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks the server to verify a publish transaction, retrying until Starknet accepts it. */
export async function recordPublication(gameId: string, txHash: string): Promise<OnchainInfo> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(`/api/catalog/${gameId}/chain`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txHash }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok && response.status !== 202) return body.onchain as OnchainInfo;
    if (response.status !== 202 && response.status !== 502) {
      throw new Error(body.error ?? "Starknet kaydı doğrulanamadı.");
    }
    await wait(3000);
  }
  throw new Error("Starknet onayı çok uzun sürdü. Biraz sonra tekrar dene.");
}
