import { expect, test } from "vitest";
import { Error as Codes } from "../web/src/generated/unused/types";
import { readable, Refusal, refusal } from "../web/src/chain/problems";

test("every error the contract can raise has a plain explanation", () => {
  for (const [number, { message }] of Object.entries(Codes as Record<string, { message: string }>)) {
    expect(refusal(message).message, `error ${number}`).not.toContain("The contract refused this");
  }
});

test("reads the contract's error number out of a simulation failure", () => {
  const number = Object.entries(Codes as Record<string, { message: string }>)
    .find(([, { message }]) => message === "WrongVisitNumber")![0];
  const found = readable(new Error(`HostError: Error(Contract, #${number}) event log`));
  expect(found).toBeInstanceOf(Refusal);
  expect((found as Refusal).code).toBe("WrongVisitNumber");
});

test("a closed passkey prompt says the step wasn't done", () => {
  expect(readable(new DOMException("x", "NotAllowedError")).message).toContain("this step wasn’t done");
});

test("a network fault is not blamed on the contract", () => {
  const found = readable(new TypeError("Failed to fetch"));
  expect(found).not.toBeInstanceOf(Refusal);
  expect(found.message).toContain("did not answer");
});

test("a slow confirmation is not mistaken for a dead network", () => {
  expect(readable(new Error("Waited 30 seconds, ledger 5021429")).message).not.toContain("did not answer");
});

test("a plain object is never shown as [object Object]", () => {
  expect(readable({ code: 7 }).message).not.toContain("[object");
  expect(readable({ message: "bad thing" }).message).toContain("bad thing");
});
