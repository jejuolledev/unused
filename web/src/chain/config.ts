import testnet from "../../../deployments/testnet.json" with { type: "json" };

export const NETWORK = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  passphrase: "Test SDF Network ; September 2015",
  friendbotUrl: "https://friendbot.stellar.org",
  explorerUrl: "https://stellar.expert/explorer/testnet",
} as const;

export const CONTRACTS = {
  unused: testnet.unused,
  practiceDollar: testnet.practiceDollar,
} as const;

/** A pass anyone can buy to try a real account. Its shop has 60 days of silence before the sale stops. */
export const PRACTICE_OFFER = testnet.practiceOffer;

/** Smart accounts signed by a passkey: OpenZeppelin account v0.8.0 on testnet. */
export const PASSKEY = {
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  verifier: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
} as const;

export const txUrl = (hash: string) => `${NETWORK.explorerUrl}/tx/${hash}`;
export const contractUrl = (id: string) => `${NETWORK.explorerUrl}/contract/${id}`;
