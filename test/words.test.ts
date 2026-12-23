import { expect, test } from "vitest";
import { dollars, price } from "../web/src/chain/money";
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
