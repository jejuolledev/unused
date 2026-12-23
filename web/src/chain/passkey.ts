import { TransactionBuilder } from "@stellar/stellar-sdk";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { NETWORK, PASSKEY } from "./config";
import { readable, Refusal } from "./problems";
import { clients, deadline, fundedKey, hex, onceMore, refuseEarly, server, settle, watchSends, type Wallet } from "./wallets";

/**
 * This browser's fee payer: a testnet key that opens the smart account and pays
 * network fees. It cannot touch the passes or the dollars, because those only
 * answer to the passkey. A public release would use a relayer here instead.
 */
const FEE_KEY = "unused.testnet-fee-key";
const NAME_KEY = "unused.name";
/** An account that was sent to the network and not seen there yet. */
const OPENING_KEY = "unused.opening";

const SIGNED_IN_MS = 7 * 24 * 3600 * 1000;
const storage = new IndexedDBStorage();

async function feeSecret(): Promise<string> {
  const saved = localStorage.getItem(FEE_KEY);
  if (saved) return saved;
  const secret = (await fundedKey()).secret();
  localStorage.setItem(FEE_KEY, secret);
  return secret;
}

/** What this person called themselves here. It never leaves the browser. */
export const savedName = () => localStorage.getItem(NAME_KEY) ?? "";

/** Whether an account was made in this browser before. */
export const hasAccountHere = () => localStorage.getItem(NAME_KEY) !== null;

interface Kit {
  account: SmartAccountKit;
  deliver: ReturnType<typeof watchSends>;
}

let loading: Promise<Kit> | null = null;

function kit(): Promise<Kit> {
  loading ??= feeSecret().then((deployerSecret) => {
    const account = new SmartAccountKit({
      rpcUrl: NETWORK.rpcUrl,
      networkPassphrase: NETWORK.passphrase,
      accountWasmHash: PASSKEY.accountWasmHash,
      webauthnVerifierAddress: PASSKEY.verifier,
      deployerSecret,
      storage,
    });
    return { account, deliver: watchSends(account.rpc) };
  });
  loading.catch(() => { loading = null; });
  return loading;
}

const reader = clients();

function wallet(address: string): Wallet {
  return {
    address,
    async send(build) {
      try {
        const { account, deliver } = await kit();
        return await onceMore(() => deliver(async () => {
          const tx = await build(reader);
          refuseEarly(tx);
          const sent = await account.signAndSubmit(tx);
          if (!sent.success) throw sent.error;
          return sent.hash;
        }));
      } catch (cause) {
        throw readable(cause);
      }
    },
  };
}

/**
 * The account already open in this browser, without asking for anything.
 * Throws when the network is down, so nobody is told to make a second account.
 */
export async function rememberedWallet(): Promise<Wallet | null> {
  if (!hasAccountHere()) return null;
  try {
    await finishOpening();
    const found = await (await kit()).account.connectWallet();
    return found ? wallet(found.contractId) : null;
  } catch (cause) {
    throw readable(cause);
  }
}

interface Opening { contractId: string; credentialId: string; hash: string; until: number; nameBefore: string | null }

/**
 * See an account through to the network and sign in to it. Works after a lost
 * answer or a reload too, so nobody has to make a second account.
 */
async function finishOpening(): Promise<string | null> {
  const saved = localStorage.getItem(OPENING_KEY);
  if (!saved) return null;
  const { contractId, credentialId, hash, until, nameBefore } = JSON.parse(saved) as Opening;
  try {
    await settle(hash, until);
  } catch (cause) {
    if (!(cause instanceof Refusal && cause.code === "Unsure")) forget(nameBefore); // it never opened and never will
    throw cause;
  }
  const { ledger } = (await server.getTransaction(hash)) as { ledger: number };
  await storage.update(credentialId, {
    deploymentStatus: "deployed", deploymentTransactionHash: hash, creationTransactionHash: hash, creationLedger: ledger,
  });
  // A node that hasn't caught up can't vouch for the account yet, so ask a few times.
  for (let left = 10; left > 0; left--) {
    const now = Date.now();
    await storage.saveSession({ contractId, credentialId, connectedAt: now, expiresAt: now + SIGNED_IN_MS });
    if (await (await kit()).account.connectWallet().catch(() => null)) {
      localStorage.removeItem(OPENING_KEY);
      return contractId;
    }
    await new Promise((next) => setTimeout(next, 1500));
  }
  throw new Refusal("NotReady", "Your account is open, but this page can’t reach it yet. Reload the page in a minute.");
}

/** Drop an account that never opened, and leave the way back in to an earlier one. */
function forget(nameBefore: string | null) {
  localStorage.removeItem(OPENING_KEY);
  if (nameBefore === null) localStorage.removeItem(NAME_KEY);
  else localStorage.setItem(NAME_KEY, nameBefore);
}

/** A new account on Stellar whose only key is this device's passkey. */
export async function createWallet(name: string): Promise<Wallet> {
  try {
    // An earlier try may have opened one already. Only make another if it is certain that it didn't.
    const earlier = await finishOpening().catch((cause) => {
      if (localStorage.getItem(OPENING_KEY)) throw cause;
      return null;
    });
    if (earlier) {
      localStorage.setItem(NAME_KEY, name);
      return wallet(earlier);
    }
    const { account, deliver } = await kit();
    const { contractId, credentialId, signedTransaction } = await account.createWallet("Unused", name);
    const tx = TransactionBuilder.fromXdr(signedTransaction!, NETWORK.passphrase);
    const nameBefore = localStorage.getItem(NAME_KEY);
    const opening: Opening = { contractId, credentialId, hash: hex(tx.hash()), until: deadline(tx), nameBefore };
    localStorage.setItem(OPENING_KEY, JSON.stringify(opening));
    localStorage.setItem(NAME_KEY, name);
    await deliver(() => account.rpc.sendTransaction(tx)).catch((cause) => {
      if (!(cause instanceof Refusal && cause.code === "Unsure")) forget(nameBefore);
      throw cause;
    });
    await finishOpening();
    return wallet(contractId);
  } catch (cause) {
    throw readable(cause);
  }
}

/** Sign back in with the passkey made in this browser. */
export async function openWallet(): Promise<Wallet> {
  try {
    await finishOpening();
    const found = await (await kit()).account.connectWallet({ prompt: true });
    if (!found) throw new Error("No account was found for that passkey.");
    return wallet(found.contractId);
  } catch (cause) {
    throw readable(cause);
  }
}

export const forgetWallet = () => kit().then((k) => k.account.disconnect());
