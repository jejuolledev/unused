import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { NETWORK, PASSKEY } from "./config";
import { readable, Refusal } from "./problems";
import { clients, fundedKey, refuseEarly, settle, watchSends, type Wallet } from "./wallets";

/**
 * This browser's fee payer: a testnet key that opens the smart account and pays
 * network fees. It cannot touch the passes or the dollars, because those only
 * answer to the passkey. A public release would use a relayer here instead.
 */
const FEE_KEY = "unused.testnet-fee-key";
const NAME_KEY = "unused.name";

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
    storage: new IndexedDBStorage(),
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
        return await deliver(async () => {
          const tx = await build(reader);
          refuseEarly(tx);
          const sent = await account.signAndSubmit(tx);
          if (!sent.success) throw sent.error;
        });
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
    const found = await (await kit()).account.connectWallet();
    return found ? wallet(found.contractId) : null;
  } catch (cause) {
    throw readable(cause);
  }
}

/** A new account on Stellar whose only key is this device's passkey. */
export async function createWallet(name: string): Promise<Wallet> {
  try {
    const { account } = await kit();
    const { contractId, submitResult } = await account.createWallet("Unused", name, { autoSubmit: true });
    if (submitResult && !submitResult.success) {
      if (!submitResult.hash) throw submitResult.error;
      await settle(submitResult.hash).catch((cause) => {
        // The account may exist by the time they come back, so leave them the way to sign in.
        if (cause instanceof Refusal && cause.code === "Unsure") localStorage.setItem(NAME_KEY, name);
        throw cause;
      });
    }
    localStorage.setItem(NAME_KEY, name);
    return wallet(contractId);
  } catch (cause) {
    throw readable(cause);
  }
}

/** Sign back in with the passkey made in this browser. */
export async function openWallet(): Promise<Wallet> {
  try {
    const found = await (await kit()).account.connectWallet({ prompt: true });
    if (!found) throw new Error("No account was found for that passkey.");
    return wallet(found.contractId);
  } catch (cause) {
    throw readable(cause);
  }
}

export const forgetWallet = () => kit().then((k) => k.account.disconnect());
