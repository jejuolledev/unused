import "@fontsource-variable/archivo/wdth.css";
import "./style.css";
import { CONTRACTS, contractUrl } from "./chain/config";
import { dollars } from "./chain/money";
import { readBooks } from "./chain/read";
import { every, h, type Screen } from "./dom";
import { home } from "./views/home";
import { offer } from "./views/offer";
import { pass } from "./views/pass";
import { passes } from "./views/passes";
import { shop } from "./views/shop";
import { tryBoth } from "./views/try";

const main = document.getElementById("main")!;
let current: Screen | null = null;

function route(path: string): Screen {
  const id = /^\/(offer|pass)\/(\d{1,18})$/.exec(path);
  if (id) return id[1] === "offer" ? offer(BigInt(id[2])) : pass(BigInt(id[2]));
  if (path === "/try") return tryBoth();
  if (path === "/passes") return passes();
  if (path === "/shop") return shop();
  if (path === "/" || path === "") return home();
  return {
    title: "Not found",
    el: h("div", {}, h("h1", {}, "There is nothing at this address"), h("p", {}, h("a", { href: "#/" }, "Go to the start"))),
  };
}

function show(first = false) {
  const path = location.hash.slice(1);
  current?.stop?.();
  current = route(path);
  document.title = current.title.startsWith("Unused") ? current.title : `${current.title} | Unused`;
  main.replaceChildren(current.el);
  document.querySelectorAll<HTMLAnchorElement>(".top nav a").forEach((link) => {
    if (link.hash === location.hash) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (!first) {
    main.focus({ preventScroll: true });
    scrollTo(0, 0);
  }
}

/** The skip link shares the hash with the router, so handle it here. */
document.querySelector(".skip")!.addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});
addEventListener("hashchange", () => show());
show(true);

const foot = document.getElementById("foot")!;
const books = h("p", {}, "Reading the contract.");
foot.append(books, h("p", {},
  "Stellar testnet, practice dollars only. ",
  h("a", { href: contractUrl(CONTRACTS.unused), target: "_blank", rel: "noreferrer" }, "The contract")));
const showBooks = () => readBooks().then(
  ({ owed, balance }) => {
    books.textContent = owed
      ? `Across everyone testing Unused, the contract owes members ${dollars(owed)} and holds ${dollars(balance)}.`
      : "";
  },
  () => { books.textContent = "Stellar testnet is not answering right now."; },
);
void showBooks();
every(15, showBooks);
addEventListener("sent", () => void showBooks());
