import { h } from "../dom";

const SURVEY = "https://www.asiae.co.kr/en/article/2025062714425528515";

/** Why a shop would sell this way. The number and its source stay together. */
export function shopReason(): HTMLElement {
  return h("p", { class: "reason" },
    h("strong", {}, "“What if you close?” Your pass already answers that. "),
    "In a 2025 Korea Consumer Agency survey, 124 of 300 people with a gym or studio contract of six months or longer worried it would shut down. ",
    h("a", { href: SURVEY, rel: "noreferrer" }, "Read the report"));
}
