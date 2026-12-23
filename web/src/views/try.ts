import { passCard } from "../card";
import { dollars } from "../chain/money";
import { readDollars, readOffersOf, readPass, readPassesOf, type PassView } from "../chain/read";
import { takeDollars, ThrowawayWallet } from "../chain/wallets";
import { during, every, h, notice, type Screen } from "../dom";
import { txLink } from "../links";

const VISITS = 10;
const PER_VISIT = 100_000_000n;
const QUIET_SECS = 60;
/** Ledgers close every few seconds, so allow the network's clock to catch up. */
const CLOCK_MARGIN = 7;

interface Cast {
  studio: ThrowawayWallet;
  member: ThrowawayWallet;
  stranger: ThrowawayWallet;
  offerId: bigint;
}

/** One person plays the studio and the member. Every step is a real transaction. */
export function tryBoth(): Screen {
  let cast: Cast | null = null;
  let pass: PassView | null = null;
  let studioHas = 0n;
  let memberHas = 0n;
  let forged = false;
  let silent = false;
  let punched = 0;
  let stopClock = () => {};

  const say = notice();
  const log = h("ol", { class: "ledger" });
  const table = h("div", { class: "cardspot" });
  const memberSide = h("section", { class: "side member", "aria-labelledby": "member-h" });
  const studioSide = h("section", { class: "side studio", "aria-labelledby": "studio-h" });
  const start = h("button", { type: "button", class: "primary big", onclick: begin }, "Open the studio");
  const intro = h("div", { class: "intro" },
    h("p", { class: "lead" }, "You play the studio and its member. Each button sends a real transaction on Stellar’s test network, and the list below links to every one of them."),
    start);
  const board = h("div", { class: "board", hidden: true }, memberSide, table, studioSide);

  function record(text: string, hash: string, kind = "") {
    log.prepend(h("li", { "data-kind": kind }, h("span", {}, text), " ", txLink(hash)));
  }

  async function refresh() {
    if (!cast) return;
    [studioHas, memberHas] = await Promise.all([
      readDollars(cast.studio.address),
      readDollars(cast.member.address),
    ]);
    if (pass) pass = await readPass(pass.id);
    draw();
  }

  async function begin() {
    await during(start, say, "Making three test accounts and opening the studio. About 20 seconds.", async () => {
      const [studio, member, stranger] = await Promise.all([
        ThrowawayWallet.create(), ThrowawayWallet.create(), ThrowawayWallet.create(),
      ]);
      const [gift, opened] = await Promise.all([
        takeDollars(member),
        studio.send(({ unused }) => unused.open_shop({ shop: studio.address, name: "Riverside Pilates" })),
      ]);
      record("You took 500 practice dollars", gift);
      record("Riverside Pilates opened", opened);
      record("The studio put 10 classes on sale for $100", await studio.send(({ unused }) =>
        unused.add_offer({
          shop: studio.address,
          terms: {
            title: "10 classes, $100",
            visits: VISITS,
            per_visit: PER_VISIT,
            paid_at_sale: 0,
            valid_secs: 86_400n,
            quiet_secs: BigInt(QUIET_SECS),
          },
        })));
      const [offer] = await readOffersOf(studio.address);
      cast = { studio, member, stranger, offerId: offer.id };
      intro.hidden = true;
      board.hidden = false;
      await refresh();
    });
  }

  const act = (button: HTMLButtonElement, text: string, run: (cast: Cast) => Promise<void>) =>
    during(button, say, text, async () => {
      board.inert = true; // one step at a time, on both sides
      try {
        await run(cast!);
        await refresh();
      } finally {
        board.inert = false;
      }
    });

  function button(label: string, text: string, run: (cast: Cast) => Promise<void>, primary = false) {
    const el: HTMLButtonElement = h("button", {
      type: "button",
      class: primary ? "primary" : "",
      onclick: () => act(el, text, run),
    }, label);
    return el;
  }

  const buy = () => button("Buy the pass for $100", "Sending $100 to the contract.", async (c) => {
    const hash = await c.member.send(({ unused }) =>
      unused.buy({ member: c.member.address, offer_id: c.offerId }));
    const [bought] = await readPassesOf(c.member.address);
    pass = bought;
    record("You paid $100. The contract holds all of it", hash);
  }, true);

  const checkIn = (p: PassView) => button(`Check in for class ${p.used + 1}`, "Checking in.", async (c) => {
    const visit = p.used + 1;
    const hash = await c.member.send(({ unused }) =>
      unused.check_in({ pass_id: p.id, visit_no: visit }));
    punched = visit;
    record(`Class ${visit}. $10 went to the studio`, hash);
  }, true);

  const quit = (p: PassView) => button(`Stop and take back ${dollars(p.unusedMoney)}`, "Taking your money back.", async (c) => {
    const back = p.unusedMoney;
    const hash = await c.member.send(({ unused }) => unused.quit({ pass_id: p.id }));
    record(`You stopped. ${dollars(back)} came back`, hash, "good");
  });

  const forge = (p: PassView) => button("Check in without the member", "Sending it without the member’s signature.", async (c) => {
    const { hash, refused } = await c.studio.sendUnauthorized(({ unused }) =>
      unused.check_in({ pass_id: p.id, visit_no: p.used + 1 }));
    forged = true;
    record(refused
      ? "The studio tried to check in without the member. Stellar threw it out"
      : "The studio checked in without the member", hash, refused ? "bad" : "");
  });

  const sendHome = (p: PassView) => button("Press it as a passing stranger", "A third account is sending the money home.", async (c) => {
    const back = p.unusedMoney;
    const hash = await c.stranger.send(({ unused }) => unused.send_home({ pass_id: p.id }));
    record(`A stranger pressed the button. ${dollars(back)} went to the member`, hash, "good");
  }, true);

  function waitForQuiet() {
    stopClock();
    silent = true;
    stopClock = every(1, () => {
      if (pass && secondsLeft(pass) <= 0) stopClock();
      drawSides();
    });
    draw();
  }

  const secondsLeft = (p: PassView) =>
    Math.max(0, p.quietAt + CLOCK_MARGIN - Math.floor(Date.now() / 1000));

  function drawSides() {
    if (!cast) return;
    const p = pass;
    const live = p?.status === "active";
    const over = p !== null && !live;

    memberSide.replaceChildren(
      h("h2", { id: "member-h" }, "You, the member"),
      h("p", { class: "purse" }, h("strong", {}, dollars(memberHas)), " in your account"),
      h("div", { class: "stack" },
        !p && buy(),
        live && !silent && [checkIn(p), quit(p)],
        live && silent && h("p", {}, "The door is locked and nobody answers the phone."),
        over && h("p", { class: "result" },
          p.status === "returned"
            ? `You paid for ${p.used} ${p.used === 1 ? "class" : "classes"} and took ${p.used}. The rest came back.`
            : "You took every class you paid for."),
      ));

    const left = live && silent ? secondsLeft(p) : 0;
    studioSide.replaceChildren(
      h("h2", { id: "studio-h" }, silent ? "The studio is gone" : "You, the studio"),
      h("p", { class: "purse" }, h("strong", {}, dollars(studioHas)), " earned so far"),
      h("div", { class: "stack" },
        !p && h("p", {}, "The pass is on sale. Buy it on the member’s side."),
        live && !silent && [
          forge(p),
          h("button", { type: "button", class: "danger", onclick: waitForQuiet }, "Lock up and disappear"),
        ],
        live && silent && left > 0 && h("p", { class: "clock" },
          h("strong", {}, `${left} seconds`),
          " until anyone may send the money home. A real pass would wait days. This one waits a minute."),
        live && silent && left === 0 && [
          h("p", {}, "The studio has been silent for too long. Anyone can press this now."),
          sendHome(p),
        ],
        over && h("button", { type: "button", onclick: () => location.reload() }, "Start again"),
      ),
      h("p", { class: "quiet", hidden: !(forged && live && !silent) }, "The card did not change. Only the member can check in."),
    );
  }

  function draw() {
    if (!pass) {
      table.replaceChildren(h("p", { class: "empty" }, "The card appears here when you buy the pass."));
    } else {
      table.replaceChildren(passCard(pass, punched));
      punched = 0;
    }
    drawSides();
  }

  return {
    title: "Play both sides",
    el: h("div", { class: "try" },
      h("h1", {}, "Play both sides"),
      intro, say.el, board,
      h("section", { class: "proof" },
        h("h2", {}, "What the network recorded"),
        log,
        h("p", { class: "quiet emptyledger" }, "Nothing yet."),
      ),
    ),
    stop: () => stopClock(),
  };
}
