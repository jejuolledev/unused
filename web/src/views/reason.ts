import { h } from "../dom";

const SURVEY = "https://www.asiae.co.kr/en/article/2025062714425528515";

/** Why a shop would sell this way. The numbers and their source stay together. */
export function shopReason(): HTMLElement {
  return h("p", { class: "reason" },
    h("strong", {}, "Sell a ten-class pack to someone who doesn’t know you yet. "),
    "They can see that the money you haven’t been paid goes back to them if you close. In a 2025 Korea Consumer Agency survey of 509 gym and studio customers, 49 had been through a closure. Of the 300 on contracts of six months or longer, 124 worried about one. ",
    h("a", { href: SURVEY, rel: "noreferrer" }, "Read the article"));
}
