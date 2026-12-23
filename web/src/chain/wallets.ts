import { Keypair, TransactionBuilder, rpc, type Transaction } from "@stellar/stellar-sdk";
import { basicNodeSigner, type AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { Client as Dollar } from "../generated/practice_dollar/client";
import { Client as Unused } from "../generated/unused/client";
import { CONTRACTS, NETWORK } from "./config";
import { readable, Refusal, refusal } from "./problems";

export interface Clients {
  unused: Unused;
  dollar: Dollar;
}

/** Someone who can sign. The app never cares whether it is a passkey or a key. */
export interface Wallet {
  readonly address: string;
  /** Sign, send, and wait until the network has it. Resolves to the hash. */
  send(build: (clients: Clients) => Promise<AssembledTransaction<unknown>>): Promise<string>;
}

type Signing = Partial<ReturnType<typeof basicNodeSigner>> & { publicKey?: string };

export function clients(signing: Signing = {}): Clients {
  const shared = { rpcUrl: NETWORK.rpcUrl, networkPassphrase: NETWORK.passphrase, ...signing };
  return {
    unused: new Unused({ ...shared, contractId: CONTRACTS.unused }),
    dollar: new Dollar({ ...shared, contractId: CONTRACTS.practiceDollar }),
  };
}

export const server = new rpc.Server(NETWORK.rpcUrl);

/**
 * Throw the contract's reason if the simulated call was refused, before anyone
 * is asked to sign. The number is read from the simulation because the SDK's
 * own error object carries only the doc comment, not the name.
 */
export function refuseEarly(tx: AssembledTransaction<unknown>): void {
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
    throw readable(new Error(tx.simulation.error));
  }
}

/**
 * Wait until the network has decided. A hash only means the transaction was
 * sent: it can still fail, or take longer than we waited.
 */
export async function settle(hash: string, attempts = 60): Promise<string> {
  // Already sent, so losing the connection here is not a reason to say "try again".
  const { status } = await server.pollTransaction(hash, { attempts }).catch(() => ({ status: "NOT_FOUND" }));
  if (status === "FAILED") throw refusal("Rejected");
  if (status !== "SUCCESS") throw refusal("Unsure");
  return hash;
}

/** A new testnet key with test XLM in it, enough to pay network fees. */
export async function fundedKey(): Promise<Keypair> {
  const key = Keypair.random();
  const url = `${NETWORK.friendbotUrl}/?addr=${key.publicKey()}`;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return key;
    if (attempt === 4) {
      throw new Refusal("NoFaucet", "Testnet's faucet did not answer. Wait a minute and try again.");
    }
    await new Promise((next) => setTimeout(next, attempt * 1500));
  }
}

/**
 * Take today's 500 practice dollars. The two contracts number their errors
 * separately, so this one is translated here: error 1 means "already taken".
 */
export async function takeDollars(wallet: Wallet): Promise<string> {
  try {
    return await wallet.send(({ dollar }) => dollar.take({ to: wallet.address }));
  } catch (cause) {
    if (cause instanceof Refusal && cause.code === "ShopExists") {
      throw new Refusal("TakenToday", "This account already took its 500 for today. Come back tomorrow.");
    }
    throw cause;
  }
}

/** A testnet key that lives as long as the page, for trying both sides at once. */
export class ThrowawayWallet implements Wallet {
  readonly address: string;
  readonly #key: Keypair;
  readonly #clients: Clients;
  #queue: Promise<unknown> = Promise.resolve();

  private constructor(key: Keypair) {
    this.#key = key;
    this.address = key.publicKey();
    this.#clients = clients({
      publicKey: this.address,
      ...basicNodeSigner(key, NETWORK.passphrase),
    });
  }

  static async create(): Promise<ThrowawayWallet> {
    return new ThrowawayWallet(await fundedKey());
  }

  send(build: (clients: Clients) => Promise<AssembledTransaction<unknown>>): Promise<string> {
    // One at a time: each transaction needs the next sequence number.
    const sent = this.#queue.then(async () => {
      try {
        const tx = await build(this.#clients);
        refuseEarly(tx);
        await tx.sign();
        const { hash, status } = await server.sendTransaction(tx.signed!);
        if (status === "ERROR" || status === "TRY_AGAIN_LATER") {
          throw new Error("The network would not take the transaction.");
        }
        return await settle(hash);
      } catch (cause) {
        throw readable(cause);
      }
    });
    this.#queue = sent.catch(() => undefined);
    return sent;
  }

  /**
   * Send a transaction that needs somebody else's signature, without that
   * signature. The network takes it, runs it and throws it out. The hash is
   * proof of the refusal.
   */
  async sendUnauthorized(
    build: (clients: Clients) => Promise<AssembledTransaction<unknown>>,
  ): Promise<{ hash: string; refused: boolean }> {
    const attempt = this.#queue.then(async () => {
      try {
        const tx = await build(this.#clients);
        refuseEarly(tx);
        const envelope = TransactionBuilder.fromXdr(
          tx.built!.toXdr(),
          NETWORK.passphrase,
        ) as Transaction;
        envelope.sign(this.#key);
        const { hash, status } = await server.sendTransaction(envelope);
        if (status === "ERROR") throw new Error("The network would not take the transaction.");
        const outcome = await server.pollTransaction(hash, { attempts: 30 });
        if (outcome.status === "NOT_FOUND") throw new Error("The network did not answer in time.");
        return { hash, refused: outcome.status === "FAILED" };
      } catch (cause) {
        throw readable(cause);
      }
    });
    this.#queue = attempt.catch(() => undefined);
    return attempt;
  }
}
