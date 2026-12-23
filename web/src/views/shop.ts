import { count } from "../words";
import { renderSVG } from "uqr";
import { passCard } from "../card";
import { dollars, parseDollars, price as toPay } from "../chain/money";
import { heldFor, readOffersOf, readShop, readSold, readVisits, type OfferView, type PassView, type Visit } from "../chain/read";
import type { Wallet } from "../chain/wallets";
import type { Shop, Terms } from "../generated/unused/types";
import { confirm, during, every, h, notice, uid, type Screen } from "../dom";
import { appLink, short, txLink } from "../links";
import { purse, withAccount } from "./account";
import { shopReason } from "./reason";

const DAY = 86_400n;

export function shop(): Screen {
  const body = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Looking for your account."));
  const why = shopReason();
  let stopPolling = () => {};
  const render = () => {
    stopPolling();
    return withAccount(body, "Your shop runs from your own account", seated);
  };
  void render();

  async function seated(wallet: Wallet) {
    const seat = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Reading your shop from Stellar."));
    body.replaceChildren(purse(wallet, render), seat);
    try {
      const mine = await readShop(wallet.address);
      why.hidden = mine !== null && mine !== undefined;
      seat.replaceChildren(mine ? counter(wallet, mine) : openForm(wallet));
    } catch (cause) {
      seat.replaceChildren(
        h("p", { class: "notice", "data-kind": "fail" }, (cause as Error).message),
        h("button", { type: "button", onclick: render }, "Try again"));
    }
  }

  function openForm(wallet: Wallet) {
    const say = notice();
    const id = uid("name");
    const name = h("input", { id, required: true, maxlength: 40, autocomplete: "organization" });
    name.addEventListener("input", () => tooLong(name));
    const open = h("button", { class: "primary" }, "Open the shop");
    return h("form", { class: "panel", onsubmit: async (event: Event) => {
      event.preventDefault();
      let there = false;
      const opened = await during(open, say, "Opening your shop.", () =>
        wallet.send(({ unused }) => unused.open_shop({ shop: wallet.address, name: name.value.trim() })),
        (code) => { there = code === "ShopExists"; });
      if (opened || there) await render();
    } },
      h("h2", {}, "Open your shop"),
      h("label", { for: id }, "Shop name, as members know it"), name,
      h("div", { class: "row" }, open), say.el);
  }

  function counter(wallet: Wallet, mine: Shop) {
    const say = notice();
    const adding = newPass(wallet, mine.name, async () => {
      adding.open = false;
      say.done("On sale. Show members the code below, or send them the link. The code can take a few seconds to appear.");
      await load().catch(() => undefined); // the page looks again every few seconds
      saleSection.scrollIntoView({ block: "start" });
    });
    const sold = h("div", {}, h("p", { class: "quiet" }, "Reading your members’ passes."));
    const offers = h("div", { class: "offers" });
    const visits = h("div", {}, h("p", { class: "quiet" }, "Reading today’s check-ins."));
    let shown = 20;
    const older = h("button", { type: "button", hidden: true, onclick: () => { shown += 20; void load(); } }, "Show older passes");

    const saleSection = h("section", {}, h("h3", {}, "On sale"), say.el, offers, adding);
    let fresh = true;
    let listedIds = "";
    const cards = new Map<bigint, HTMLElement>();
    const newCard = (o: OfferView) => {
      const card = onSale(wallet, o, load);
      cards.set(o.id, card);
      return card;
    };

    async function load() {
      const latest = await readShop(wallet.address);
      if (!latest) return;
      const [listed, passes, recent] = await Promise.all([
        readOffersOf(wallet.address),
        readSold(wallet.address, latest.passes_sold, Math.min(shown, 50)),
        readVisits(wallet.address),
      ]);
      // A shop with nothing on sale has one job, so put that first.
      if (fresh && !listed.length && !mine.closed) {
        adding.open = true;
        saleSection.parentElement?.querySelector(".shophead")?.after(saleSection);
      }
      fresh = false;
      // Redraw only when the list changes, or a poll would wipe what a card is saying.
      const ids = listed.map((o) => o.id).join();
      if (ids !== listedIds) {
        listedIds = ids;
        offers.replaceChildren(...listed.reverse().map((o) => cards.get(o.id) ?? newCard(o)));
      }
      dispatchEvent(new Event("money"));
      visits.replaceChildren(desk(recent));
      sold.replaceChildren(members(passes));
      older.hidden = shown >= Math.min(latest.passes_sold, 50);
    }
    void load().catch((cause) => sold.replaceChildren(h("p", { class: "notice", "data-kind": "fail" }, cause.message)));
    stopPolling = every(6, load);

    return h("div", { class: "stackwide" },
      h("div", { class: "shophead" }, h("h2", {}, mine.name), mine.closed && h("p", {}, "Closed for good")),
      h("section", {}, h("h3", {}, "At the desk"), visits),
      h("section", {}, h("h3", {}, "Passes sold"), sold, older),
      !mine.closed && saleSection,
      !mine.closed && lifeSigns(wallet, render));
  }

  return {
    title: "My shop",
    el: h("div", {}, h("h1", {}, "My shop"), why, body),
    stop: () => stopPolling(),
  };
}

/** The contract counts bytes, and a Korean letter takes three. */
const tooLong = (input: HTMLInputElement) =>
  input.setCustomValidity(new TextEncoder().encode(input.value.trim()).length > 64 ? "That name is too long. Try a shorter one." : "");

/** Who has just walked in. The number matches the one on the member's screen. */
function desk(recent: Visit[]): HTMLElement {
  if (!recent.length) {
    return h("p", { class: "empty" }, "Nobody has checked in over the last few hours. A check-in shows up here within ten seconds or so, with the pass number from the member’s screen.");
  }
  const JUST_NOW = 3 * 60_000;
  return h("div", { class: "scroll" }, h("table", { class: "desk" },
    h("thead", {}, h("tr", {}, ["Pass", "Visit", "Time", "Record"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, recent.slice(0, 12).map((v) =>
      h("tr", { class: Date.now() - v.at.getTime() < JUST_NOW ? "fresh" : "" },
        h("td", {}, h("a", { href: `#/pass/${v.passId}` }, `Pass ${v.passId}`)),
        h("td", {}, v.visit),
        h("td", {}, v.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })),
        h("td", {}, txLink(v.hash)))))));
}

function members(passes: PassView[]): HTMLElement {
  if (!passes.length) {
    return h("p", { class: "empty" }, "No passes sold yet. Put one on sale and show members its code.");
  }
  return h("div", { class: "scroll" }, h("table", {},
    h("thead", {}, h("tr", {}, ["Pass", "Member", "Visits", "Held for them", "Now"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, passes.map((p) => {
      return h("tr", {},
        h("td", {}, h("a", { href: `#/pass/${p.id}` }, `${p.id}`)),
        h("td", {}, short(p.owner)),
        h("td", {}, `${p.used} of ${p.visits}`),
        h("td", {}, dollars(p.unusedMoney)),
        h("td", {}, { active: "Active", "used-up": "All used", returned: "Money returned" }[p.status]));
    }))));
}

function onSale(wallet: Wallet, o: OfferView, reload: () => Promise<void>): HTMLElement {
  const say = notice();
  const stop = h("button", { type: "button", class: "text", onclick: async () => {
    if (!(await confirm("Stop selling this pass?", "Members who already bought it keep it on the same terms.", "Stop selling", "Keep selling"))) return;
    if (await during(stop, say, "Taking it off sale.", () =>
      wallet.send(({ unused }) => unused.stop_offer({ shop: wallet.address, offer_id: o.id })))) await reload();
  } }, "Stop selling");
  const link = appLink(`/offer/${o.id}`);
  const code = h("div", { class: "qr", role: "img", "aria-label": `Code that opens ${link}` });
  code.innerHTML = renderSVG(link, { border: 2, whiteColor: "#ffffff", blackColor: "#14233b" });
  return h("article", { class: "panel sale" }, code,
    h("div", {},
      h("h4", {}, o.offer.terms.title),
      h("p", {}, `${toPay(o.price)} for ${count(o.offer.terms.visits, "visit")}`),
      h("p", { class: "copy" }, h("a", { href: link }, link)),
      stop, say.el));
}

/** Terms with a live preview of the card a member will get. */
function newPass(wallet: Wallet, shopName: string, added: () => Promise<void>): HTMLDetailsElement {
  const say = notice();
  const field = (label: string, props: Record<string, unknown>) => {
    const id = uid("f");
    const input = h("input", { id, required: true, ...props });
    const hint = h("p", { class: "quiet", id: `${id}-hint` });
    input.setAttribute("aria-describedby", hint.id);
    return { input, hint, el: h("div", { class: "field" }, h("label", { for: id }, label), input, hint) };
  };
  const title = field("What members call it", { value: "10 classes", maxlength: 40 });
  const visits = field("Visits", { type: "number", min: 1, max: 100, value: 10 });
  const price = field("Dollars per visit", { inputmode: "decimal", value: "10", pattern: "\\d{1,5}(\\.\\d{1,2})?", title: "A price like 12 or 12.50" });
  const upfront = field("Visits you are paid for on the day of the sale", { type: "number", min: 0, value: 0 });
  const valid = field("Days to use it", { type: "number", min: 2, max: 366, value: 90 });
  const quiet = field("Days of silence before anyone can return members’ money", { type: "number", min: 1, max: 60, value: 14 });
  valid.hint.textContent = "After that, the money for visits they didn’t take goes back to the member.";
  title.input.addEventListener("input", () => tooLong(title.input));
  const all = [title, visits, price, upfront, valid, quiet];
  const preview = h("div", {});
  const add = h("button", { class: "primary" }, "Put it on sale");

  function terms(): Terms | null {
    const n = Number(visits.input.value);
    const most = Math.floor(n * 0.3);
    upfront.input.max = String(most);
    const perVisit = parseDollars(price.input.value);
    upfront.hint.textContent = `Up to ${most}.${perVisit === null ? "" : ` You get ${dollars(perVisit * BigInt(Math.min(most, Math.max(0, Math.floor(Number(upfront.input.value) || 0)))))} at the sale and ${dollars(perVisit)} for each visit after that.`}`;
    upfront.input.setCustomValidity(Number(upfront.input.value) > most
      ? `The contract lets a shop take 30% on the day of the sale. For ${count(n, "visit")} that is ${most}.` : "");
    quiet.input.setCustomValidity(Number(quiet.input.value) >= Number(valid.input.value)
      ? "This must be shorter than the days to use the pass." : "");
    const each = parseDollars(price.input.value);
    if (each === null || !all.every(({ input }) => input.checkValidity())) return null;
    return {
      title: title.input.value.trim(), visits: n, per_visit: each,
      paid_at_sale: Number(upfront.input.value),
      valid_secs: BigInt(valid.input.value) * DAY, quiet_secs: BigInt(quiet.input.value) * DAY,
    };
  }
  function draw() {
    const t = terms();
    if (!t) return;
    preview.replaceChildren(passCard({
      shopName, seenByOthers: true, title: `${t.title}, ${dollars(t.per_visit * BigInt(t.visits))}`,
      visits: t.visits, used: 0, paidAtSale: t.paid_at_sale,
      unusedMoney: heldFor({ shop: "", terms: t, on_sale: true }, 0), status: "active",
    }));
  }
  draw();

  return h("details", { class: "newpass" }, h("summary", {}, "Put a new pass on sale"),
    h("div", { class: "offer" },
      h("form", { oninput: draw, onsubmit: async (event: Event) => {
        event.preventDefault();
        const t = terms();
        if (!t) return;
        if (await during(add, say, "Putting it on sale.", () =>
          wallet.send(({ unused }) => unused.add_offer({ shop: wallet.address, terms: t })))) await added();
      } }, all.map(({ el }) => el),
        h("p", { class: "quiet" }, "These terms can’t change later, for you or for anyone who bought. To change something, stop selling this pass and put a new one on sale."),
        h("div", { class: "row" }, add), say.el),
      preview));
}

function lifeSigns(wallet: Wallet, reload: () => Promise<void>): HTMLElement {
  const say = notice();
  const open = h("button", { type: "button", onclick: async () => {
    if (await during(open, say, "Telling the contract.", () =>
      wallet.send(({ unused }) => unused.still_open({ shop: wallet.address })))) say.done("Noted. The clock starts again from now.");
  } }, "We are still open");
  const close = h("button", { type: "button", class: "danger", onclick: async () => {
    if (!(await confirm("Close for good?", "Members can take back every visit you haven’t been paid for, starting now. You can’t reopen this shop.", "Close the shop", "Stay open"))) return;
    if (await during(close, say, "Closing the shop.", () =>
      wallet.send(({ unused }) => unused.close_shop({ shop: wallet.address })))) await reload();
  } }, "Close for good");
  return h("section", {}, h("h3", {}, "Holidays and closing"),
    h("p", {}, "Any check-in proves you are open. If you go quiet for a while, press the first button so members’ money stays put."),
    h("div", { class: "row" }, open, close), say.el);
}
