import { expect, test } from "vitest";
import { dollars, price } from "../web/src/chain/money";
import { count } from "../web/src/words";
import { days } from "../web/src/views/offer";

test("a price rounds up and a refund rounds down", () => {
  expect(price(99_999n)).toBe("$0.01");
  expect(dollars(99_999n)).toBe("$0");
  expect(price(10_0000000n)).toBe("$10");
});

test("a time limit is never shown as longer than it is", () => {
  expect(days(43_200)).toBe("12 hours");
  expect(days(129_600)).toBe("1 day");
  expect(days(90)).toBe("1 minute");
  expect(days(14n * 86_400n)).toBe("14 days");
});

test("one of something is never written as many", () => {
  expect(count(1, "class")).toBe("1 class");
  expect(count(10, "class")).toBe("10 classes");
  expect(count(1n, "visit")).toBe("1 visit");
  expect(count(0, "second")).toBe("0 seconds");
});
