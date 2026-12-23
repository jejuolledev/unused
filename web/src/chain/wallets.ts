import { Keypair, TransactionBuilder, rpc, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";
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
 * sent: it can still fail, or take longer than we waited. A lost connection
 * is not an answer either, so keep looking. Once the ledgers have passed the
 * transaction's own deadline (`until`) without it, it can never go through.
 */
export async function settle(hash: string, until = 0, attempts = 60, pause = 1000): Promise<string> {
  for (let left = attempts; left > 0; left--) {
    const found = await server.getTransaction(hash).catch(() => null);
    if (found?.status === "SUCCESS") return hash;
    if (found?.status === "FAILED") throw refusal("Rejected");
    if (found && until && Number(found.latestLedgerCloseTime) > until) throw refusal("NotTaken");
    await new Promise((next) => setTimeout(next, pause));
  }
  throw refusal("Unsure");
}

/**
 * Note each transaction's hash before it leaves. Once one may have reached the
 * network, no error may tell the person to try again until the network has
 * said what happened to it: that is how somebody pays twice.
 */
export function watchSends(rpcServer: Pick<rpc.Server, "sendTransaction">) {
  let sent: { hash: string; until: number; refused: boolean } | null = null;
  const send = rpcServer.sendTransaction.bind(rpcServer);
  rpcServer.sendTransaction = async (tx) => {
    const mine = { hash: hex(tx.hash()), until: deadline(tx), refused: false };
    sent = mine;
    const answer = await send(tx);
    mine.refused = answer.status === "ERROR" || answer.status === "TRY_AGAIN_LATER";
    return answer;
  };
  const deliver = async (run: () => Promise<unknown>): Promise<string> => {
    sent = null;
    let cause: unknown;
    try {
      const done = await run();
      if (typeof done === "string") return done; // it already saw the network's yes
    } catch (thrown) {
      cause = thrown;
    }
    if (!sent) throw cause ?? new Error("Nothing was sent.");
    const { hash, until, refused } = sent as { hash: string; until: number; refused: boolean };
    if (refused) throw refusal("NotTaken");
    return settle(hash, until);
  };
  /**
   * Run something that sends one transaction, and returns its hash only if it
   * saw the network accept it. Resolves to its hash once it is in a ledger.
   * One at a time: two at once would take each other's hash and sequence number.
   */
  let line: Promise<unknown> = Promise.resolve();
  return (run: () => Promise<unknown>): Promise<string> => {
    const mine = line.then(() => deliver(run));
    line = mine.catch(() => undefined);
    return mine;
  };
}

/**
 * Passes and offers are numbered, so two people using the contract in the same
 * second can collide, and the network throws one of them out. That one is over,
 * so building it again is safe. A real refusal comes back with its reason.
 */
export const onceMore = <T>(run: () => Promise<T>): Promise<T> =>
  run().catch((cause) => {
    if (cause instanceof Refusal && cause.code === "Rejected") return run();
    throw cause;
  });

/** When the network stops accepting this transaction, in seconds. 0 if it never does. */
export const deadline = (tx: Transaction | FeeBumpTransaction) =>
  Number(("innerTransaction" in tx ? tx.innerTransaction : tx).timeBounds?.maxTime ?? 0);

export const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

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
  readonly #rpc = new rpc.Server(NETWORK.rpcUrl);
  readonly #deliver = watchSends(this.#rpc);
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
        return await onceMore(async () => {
          const tx = await build(this.#clients);
          refuseEarly(tx);
          await tx.sign();
          return this.#deliver(() => this.#rpc.sendTransaction(tx.signed!));
        });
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
