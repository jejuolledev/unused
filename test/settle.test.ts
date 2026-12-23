import { afterEach, expect, test, vi } from "vitest";
import { server, settle } from "../web/src/chain/wallets";

afterEach(() => { vi.restoreAllMocks(); });
const network = (status: string) =>
  vi.spyOn(server, "pollTransaction").mockResolvedValue({ status } as never);

test("a transaction that failed in its ledger is not reported as done", async () => {
  network("FAILED");
  await expect(settle("abc")).rejects.toThrow("nothing changed");
});

test("a transaction nobody has seen yet warns against paying twice", async () => {
  network("NOT_FOUND");
  await expect(settle("abc")).rejects.toMatchObject({ code: "Unsure" });
});

test("a hash comes back only after success", async () => {
  network("SUCCESS");
  await expect(settle("abc")).resolves.toBe("abc");
});

test("losing the connection after sending also warns against paying twice", async () => {
  vi.spyOn(server, "pollTransaction").mockRejectedValue(new TypeError("fetch failed"));
  await expect(settle("abc")).rejects.toMatchObject({ code: "Unsure" });
});
