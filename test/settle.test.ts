import { afterEach, expect, test, vi } from "vitest";
import { server, settle, watchSends } from "../web/src/chain/wallets";

afterEach(() => { vi.restoreAllMocks(); });

/** The network's answers to "what happened to this hash?", the last one repeating. */
function network(...answers: (string | Error)[]) {
  return vi.spyOn(server, "getTransaction").mockImplementation((async () => {
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next instanceof Error) throw next;
    return { status: next };
  }) as never);
}
const look = () => settle("abc", 4, 0);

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
