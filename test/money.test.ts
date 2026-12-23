import { expect, test } from "vitest";
import { dollars, parseDollars } from "../web/src/chain/money";

test("shows whole dollars without cents and cents when there are any", () => {
  expect(dollars(100_0000000n)).toBe("$100");
  expect(dollars(12_5000000n)).toBe("$12.50");
  expect(dollars(1_234_567_0500000n)).toBe("$1,234,567.05");
});

test("rounds down, so nobody is shown money they will not get", () => {
  expect(dollars(9_9999999n)).toBe("$9.99");
});

test("reads a typed price and refuses everything else", () => {
  expect(parseDollars(" 12.5 ")).toBe(12_5000000n);
  expect(parseDollars("45")).toBe(45_0000000n);
  for (const bad of ["", "0", "0.00", "-5", "1,000", "1.234", "1e3", "$5", "12345678"]) {
    expect(parseDollars(bad), bad).toBeNull();
  }
});
