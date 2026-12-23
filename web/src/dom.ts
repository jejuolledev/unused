type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/**
 * Build an element. Strings always become text nodes, so a shop or pass name
 * read from the chain can never turn into markup.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) {
      el.addEventListener(name.slice(2), value as EventListener);
    } else {
      el.setAttribute(name, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      el.append(typeof child === "number" ? String(child) : child);
    }
  }
  return el;
}

let nextId = 0;
export const uid = (prefix: string) => `${prefix}-${++nextId}`;

/** A place for "working" and "that failed" messages, read out by screen readers. */
export interface Notice {
  el: HTMLElement;
  busy(text: string): void;
  fail(cause: unknown): void;
  done(text: string): void;
  clear(): void;
}

export function notice(): Notice {
  const el = h("p", { class: "notice", role: "status" });
  const set = (kind: string, text: string) => {
    el.dataset.kind = kind;
    el.textContent = text;
  };
  return {
    el,
    busy: (text) => set("busy", text),
    fail: (cause) => set("fail", cause instanceof Error ? cause.message : String(cause)),
    done: (text) => set("done", text),
    clear: () => set("", ""),
  };
}

/**
 * Run something once at a time, with the button and the others on the same card
 * locked while it runs. Fires "sent" when it worked. `failed` hears the reason.
 */
export async function during<T>(
  button: HTMLButtonElement,
  say: Notice,
  text: string,
  run: () => Promise<T>,
  failed?: (code?: string) => void,
): Promise<T | undefined> {
  if (button.disabled) return undefined;
  const locked = [button, ...(button.closest(".mine")?.querySelectorAll("button") ?? [])].filter((b) => !b.disabled);
  for (const b of locked) b.disabled = true;
  let unsure = false;
  say.busy(text);
  try {
    const result = await run();
    say.clear();
    dispatchEvent(new Event("sent"));
    return result;
  } catch (cause) {
    say.fail(cause);
    // It may have gone through, so a second press could do it twice.
    const { code } = cause as { code?: string };
    unsure = code === "Unsure";
    failed?.(code);
    return undefined;
  } finally {
    if (!unsure) for (const b of locked) b.disabled = false;
  }
}

/** Ask first. Resolves to true only if the person pressed the action. */
export function confirm(title: string, body: string, action: string, cancel = "Not now"): Promise<boolean> {
  const id = uid("dialog");
  const dialog = h(
    "dialog",
    { "aria-labelledby": id, closedby: "any" },
    h("form", { method: "dialog" },
      h("h1", { id }, title),
      h("p", {}, body),
      h("div", { class: "row" },
        h("button", { value: "yes", class: "primary" }, action),
        h("button", { value: "no", autofocus: true }, cancel),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((settle) => {
    dialog.addEventListener("close", () => {
      settle(dialog.returnValue === "yes");
      dialog.remove();
    });
  });
}

/** A route's screen. `stop` ends timers when the person moves on. */
export interface Screen {
  title: string;
  el: HTMLElement;
  stop?: () => void;
}

/** Repeat until stopped, never overlapping, and not while the tab is hidden. */
export function every(seconds: number, run: () => Promise<void> | void): () => void {
  let timer = 0;
  let live = true;
  const next = () => {
    timer = window.setTimeout(async () => {
      if (!document.hidden) await Promise.resolve(run()).catch(() => undefined);
      if (live) next();
    }, seconds * 1000);
  };
  next();
  return () => {
    live = false;
    clearTimeout(timer);
  };
}
