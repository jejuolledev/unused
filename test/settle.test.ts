import { afterEach, expect, test, vi } from "vitest";
import { server, settle, onceMore, watchSends } from "../web/src/chain/wallets";
import { Refusal } from "../web/src/chain/problems";

afterEach(() => { vi.restoreAllMocks(); });

/** The network's answers to "what happened to this hash?", the last one repeating. */
function network(...answers: (string | Error)[]) {
  return vi.spyOn(server, "getTransaction").mockImplementation((async () => {
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next instanceof Error) throw next;
    return { status: next };
  }) as never);
}
const look = () => settle("abc", 0, 4, 0);

test("a transaction that failed in its ledger is not reported as done", async () => {
  network("FAILED");
  await expect(look()).rejects.toThrow("nothing changed");
});

test("a transaction nobody has seen yet warns against doing it twice", async () => {
  network("NOT_FOUND");
  await expect(look()).rejects.toMatchObject({ code: "Unsure" });
});

test("one lost connection while waiting does not end the wait", async () => {
  network(new TypeError("fetch failed"), "NOT_FOUND", "SUCCESS");
  await expect(look()).resolves.toBe("abc");
});

const tx = { hash: () => new Uint8Array([0xab, 0xcd]) } as never;
const node = (send: () => Promise<unknown>) => ({ sendTransaction: send }) as never;

test("the node took it but its answer got lost: find out, don't say try again", async () => {
  const looked = network("SUCCESS");
  const rpc = node(async () => { throw new TypeError("Failed to fetch"); }) as { sendTransaction(t: never): Promise<unknown> };
  const deliver = watchSends(rpc as never);
  await expect(deliver(() => rpc.sendTransaction(tx))).resolves.toBe("abcd");
  expect(looked).toHaveBeenCalledWith("abcd");
});

test("a library that throws after sending is checked against the network", async () => {
  network("FAILED");
  const rpc = node(async () => ({ status: "PENDING" })) as { sendTransaction(t: never): Promise<unknown> };
  const deliver = watchSends(rpc as never);
  await expect(deliver(async () => { await rpc.sendTransaction(tx); throw new TypeError("Failed to fetch"); }))
    .rejects.toMatchObject({ code: "Rejected" });
});

test("a transaction the node turned away is safe to try again", async () => {
  const looked = network("NOT_FOUND");
  const rpc = node(async () => ({ status: "ERROR" })) as { sendTransaction(t: never): Promise<unknown> };
  const deliver = watchSends(rpc as never);
  await expect(deliver(() => rpc.sendTransaction(tx))).rejects.toMatchObject({ code: "NotTaken" });
  expect(looked).not.toHaveBeenCalled();
});

test("a failure before anything was sent keeps its own reason", async () => {
  const deliver = watchSends(node(async () => ({ status: "PENDING" })));
  await expect(deliver(async () => { throw new Error("closed the prompt"); })).rejects.toThrow("closed the prompt");
});

/** Two presses that overlap, the way two buttons on one page can. */
function overlapping() {
  const looks: string[] = [];
  vi.spyOn(server, "getTransaction").mockImplementation((async (hash: string) => {
    looks.push(hash);
    await new Promise((next) => setTimeout(next, 5));
    return { status: "SUCCESS" };
  }) as never);
  const rpc = node(async () => ({ status: "PENDING" })) as { sendTransaction(t: never): Promise<unknown> };
  const deliver = watchSends(rpc as never);
  const one = (n: number) => ({ hash: () => new Uint8Array([n]) }) as never;
  return { deliver, send: (n: number) => rpc.sendTransaction(one(n)) };
}

test("two transactions at once each get their own hash", async () => {
  const { deliver, send } = overlapping();
  await expect(Promise.all([deliver(() => send(1)), deliver(() => send(2))])).resolves.toEqual(["01", "02"]);
});

test("closing the second prompt is not reported as the first one's success", async () => {
  const { deliver, send } = overlapping();
  const first = deliver(() => send(1));
  const second = deliver(async () => { throw new Error("closed the prompt"); });
  await expect(second).rejects.toThrow("closed the prompt");
  await expect(first).resolves.toBe("01");
});

test("a transaction past its deadline and in no ledger is over, not a mystery", async () => {
  vi.spyOn(server, "getTransaction").mockResolvedValue({ status: "NOT_FOUND", latestLedgerCloseTime: 101 } as never);
  await expect(settle("abc", 100, 4, 0)).rejects.toMatchObject({ code: "NotTaken" });
  await expect(settle("abc", 101, 4, 0)).rejects.toMatchObject({ code: "Unsure" });
});

test("a success already seen is not asked about again", async () => {
  const looked = network(new TypeError("fetch failed"));
  const deliver = watchSends(node(async () => ({ status: "PENDING" })));
  await expect(deliver(async () => "seen")).resolves.toBe("seen");
  expect(looked).not.toHaveBeenCalled();
});

test("only a transaction the network threw out is built again, and only once", async () => {
  const collided = vi.fn().mockRejectedValueOnce(new Refusal("Rejected", "")).mockResolvedValue("ok");
  await expect(onceMore(collided)).resolves.toBe("ok");
  const always = vi.fn().mockRejectedValue(new Refusal("Rejected", ""));
  await expect(onceMore(always)).rejects.toMatchObject({ code: "Rejected" });
  expect(always).toHaveBeenCalledTimes(2);
  const unsure = vi.fn().mockRejectedValue(new Refusal("Unsure", ""));
  await expect(onceMore(unsure)).rejects.toMatchObject({ code: "Unsure" });
  expect(unsure).toHaveBeenCalledTimes(1);
});
