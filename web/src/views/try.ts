import { passCard } from "../card";
import { dollars } from "../chain/money";
import { readDollars, readOffer, readOffersOf, readPass, readPassesOf, type PassView } from "../chain/read";
import { Refusal } from "../chain/problems";
import { takeDollars, ThrowawayWallet } from "../chain/wallets";
import { confirm, during, every, h, notice, type Screen } from "../dom";
import { txLink } from "../links";
import { count } from "../words";

const VISITS = 10;
const PER_VISIT = 100_000_000n;
const QUIET_SECS = 60;
/** Ledgers close every few seconds, so allow the network's clock to catch up. */
const CLOCK_MARGIN = 7;
/** If the studio last spoke this long ago, let it speak before the sale. */
const SPEAK_AFTER = 30;

interface Cast {
  studio: ThrowawayWallet;
  member: ThrowawayWallet;
  stranger: ThrowawayWallet;
  offerId: bigint;
}

let kept: Screen | null = null;

/** Looking at another page must not throw the story away, so there is one screen until a reload. */
export const tryBoth = (): Screen => (kept ??= story());

/** One person plays the studio and the member. Every step is a real transaction. */
function story(): Screen {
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
    h("p", { class: "lead" }, "You play the studio and its member on Stellar’s test network. The transactions are real, and the list below links to every one."),
    start);
  const again = h("button", { type: "button", hidden: true, onclick: async () => {
    if (await confirm("Start again?", "This clears the card and the list of links.", "Start again", "Keep playing")) location.reload();
  } }, "Start again");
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
    // Look for the pass even when no purchase was reported, in case the news got lost.
    pass = pass ? await readPass(pass.id) : (await readPassesOf(cast.member.address))[0] ?? null;
    draw();
  }

  /** The step is on the network already, so failing to read it back must not look like the step failed. */
  async function catchUp() {
    for (let left = 5; left > 0; left--) {
      try {
        return await refresh();
      } catch {
        await new Promise((next) => setTimeout(next, 2000));
      }
    }
    stuck();
    throw new Error("That went through, but this page can’t reach Stellar to show it. Check your connection, then press “Check again”.");
  }

  /** Nobody may act on an old picture. Reading is the only way on, and reading sends nothing. */
  function stuck() {
    board.inert = true;
    look.hidden = false;
  }
  const look = h("button", { type: "button", class: "primary", hidden: true, onclick: async () => {
    const seen = await during(look, say, "Checking.", async () => { await refresh(); return true; });
    if (seen) {
      look.hidden = true;
      board.inert = false;
    }
  } }, "Check again");

  async function begin() {
    await during(start, say, "Setting up the studio. About 20 seconds.", async () => {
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
      again.hidden = false;
      await catchUp();
    });
  }

  const act = (button: HTMLButtonElement, text: string, run: (cast: Cast) => Promise<void>) =>
    during(button, say, text, async () => {
      board.inert = true; // one step at a time, on both sides
      try {
        await run(cast!);
        await catchUp();
      } catch (cause) {
        if (!(cause instanceof Refusal && cause.code === "Unsure")) throw cause;
        stuck();
        throw new Error("Stellar hasn’t confirmed this yet. Press “Check again” to see whether it went through.");
      } finally {
        board.inert = !look.hidden;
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
    // The pass goes silent after a minute, and people read. A real shop would press this itself.
    const { shop } = await readOffer(c.offerId);
    if (Date.now() / 1000 > Number(shop.last_seen) + SPEAK_AFTER) {
      record("The studio said it is still open", await c.studio.send(({ unused }) =>
        unused.still_open({ shop: c.studio.address })));
    }
    await refresh();
    if (pass) return; // an earlier press went through
    const hash = await c.member.send(({ unused }) =>
      unused.buy({ member: c.member.address, offer_id: c.offerId, holding: 0 }));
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
    const back = (await readPass(p.id)).unusedMoney;
    const hash = await c.member.send(({ unused }) => unused.quit({ pass_id: p.id }));
    record(`You stopped. ${dollars(back)} came back`, hash, "good");
  });

  const forge = (p: PassView) => button("Check in without the member", "Sending it without the member’s signature.", async (c) => {
    const { hash, refused } = await c.studio.sendUnauthorized(({ unused }) =>
      unused.check_in({ pass_id: p.id, visit_no: p.used + 1 }));
    forged = true;
    record(refused
      ? "The studio tried to check in without the member. Stellar rejected it"
      : "The studio checked in without the member", hash, refused ? "bad" : "");
  });

  const sendHome = (p: PassView) => button("Return the money, as a stranger", "A third account is returning the money.", async (c) => {
    const back = (await readPass(p.id)).unusedMoney;
    const hash = await c.stranger.send(({ unused }) => unused.send_home({ pass_id: p.id }));
    record(`A stranger returned the money. ${dollars(back)} went to the member`, hash, "good");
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
        live && !silent && [checkIn(p), h("p", {}, "Take a class or two, then make the studio disappear."), quit(p)],
        live && silent && h("p", {}, `The door is locked and nobody answers the phone. Where is my ${dollars(p.unusedMoney)}?`),
        over && h("p", { class: "result" },
          p.status === "returned"
            ? `You paid $100, took ${count(p.used, "class")} and got ${dollars(p.returnedMoney)} back.`
            : "You took every class you paid for."),
      ));

    const left = live && silent ? secondsLeft(p) : 0;
    const stranger = live && silent && left === 0;
    studioSide.replaceChildren(
      h("h2", { id: "studio-h" }, stranger ? "You, a stranger" : silent ? "The studio is gone" : "You, the studio"),
      stranger ? "" : h("p", { class: "purse" }, h("strong", {}, dollars(studioHas)), " earned so far"),
      h("div", { class: "stack" },
        !p && h("p", {}, "The pass is on sale. Buy it on the member’s side."),
        live && !silent && [
          forge(p),
          forged && h("p", { class: "blocked" }, "Blocked. Only the member can check in."),
          h("button", { type: "button", class: "danger", onclick: waitForQuiet }, "Lock up and disappear"),
        ],
        live && silent && left > 0 && h("p", { class: "clock" },
          h("strong", {}, count(left, "second")),
          " until anyone may return the money. Nothing was sent. The studio just stopped answering. A real pass would wait days."),
        stranger && [
          h("p", {}, "The studio has been silent for too long. Now you play a third account that has nothing to do with this pass. You can press the button, but the money can only go to the member."),
          sendHome(p),
        ],
        over && h("p", {}, p.status === "returned" ? "It keeps what it was paid for the classes you took." : "It was paid for every class."),
      ),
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
      intro, board, say.el, look, again,
      h("section", { class: "proof" },
        h("h2", {}, "What the network recorded"),
        log,
        h("p", { class: "quiet emptyledger" }, "Nothing yet."),
      ),
    ),
  };
}
