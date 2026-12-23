import { txUrl } from "./chain/config";
import { h } from "./dom";

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export const appLink = (path: string) => `${location.origin}${location.pathname}#${path}`;

export const txLink = (hash: string, text = "See it on Stellar") =>
  h("a", { href: txUrl(hash), target: "_blank", rel: "noreferrer" }, text);
