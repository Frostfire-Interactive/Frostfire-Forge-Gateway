// The spellbook and the collectables as books of two facing pages (game.html .slot-book, css/game.css). Their slots are
// still the slots socket.ts draws (with every handler it gives them); here each one that holds something gets its name
// and a line about it beside its icon, the slots flow page to page as CSS columns, and the pages are turned a spread
// (two pages) at a time with Prev and Next, the mouse wheel, or a search that finds something further on. The last two
// pages are filled out with empty slots (.book-filler, after every slot), and no page is made of them alone.

import Cache from "./cache.js";
import { castName } from "./castname.js";

const cache = Cache.getInstance();

type BookSpec = {
  id: string;
  /** What a slot holds: its id, or undefined for an empty slot. */
  nameOf: (slot: HTMLElement) => string | undefined;
  /** The line under the name. */
  detailOf: (name: string) => string;
  /** How many there are, in words: "1 spell", "3 spells". */
  counted: (count: number) => string;
};

function book(spec: BookSpec) {
  const root = document.getElementById(spec.id);
  const grid = root?.querySelector("#grid") as HTMLDivElement | null;
  const count = root?.querySelector(".book-count") as HTMLElement | null;
  const numbers = Array.from(root?.querySelectorAll<HTMLElement>(".book-page") || []);
  const prev = root?.querySelector(".book-prev") as HTMLButtonElement | null;
  const next = root?.querySelector(".book-next") as HTMLButtonElement | null;
  const search = root?.querySelector(".slot-search") as HTMLInputElement | null;
  if (!root || !grid || !prev || !next) return;

  let spread = 0;

  // A page is one column; a spread is the two on show and the gap (the spine) between them.
  const gap = () => parseFloat(getComputedStyle(grid).columnGap) || 0;
  const pageWidth = () => (grid.clientWidth - gap()) / 2;
  const step = () => grid.clientWidth + gap();
  const pages = () => {
    const width = pageWidth();
    if (width <= 0) return 1;
    return Math.max(1, Math.round((grid.scrollWidth + gap()) / (width + gap())));
  };
  const spreads = () => Math.ceil(pages() / 2);

  /** How many entries a page holds, from the height of the pages and of an entry. */
  function perPage(): number {
    const sample = grid!.querySelector<HTMLElement>(".slot:not(.empty), .book-filler");
    if (!sample) return 0;
    const margin = parseFloat(getComputedStyle(sample).marginBottom) || 0;
    const tall = sample.offsetHeight + margin;
    return tall > 0 ? Math.max(1, Math.floor((grid!.clientHeight + margin) / tall)) : 0;
  }

  /** Empty slots after the entries, to the foot of the last two pages; none when there is nothing in the book. */
  function fill() {
    if (grid!.clientHeight <= 0) return; // shut: filled when it opens
    const held = grid!.querySelectorAll(".slot:not(.empty)").length;
    const fillers = Array.from(grid!.querySelectorAll<HTMLElement>(":scope > .book-filler"));
    const rows = perPage();
    const spread = rows * 2;
    const want = held && spread ? spread * Math.ceil(held / spread) - held : 0;
    // (they stay after every slot: a slot drawn later is put before them)
    const last = grid!.lastElementChild;
    const inOrder = want === 0 ? fillers.length === 0 : last?.classList.contains("book-filler") &&
      fillers.every((filler) => !filler.nextElementSibling || filler.nextElementSibling.classList.contains("book-filler"));
    if (fillers.length === want && inOrder) return;
    fillers.forEach((filler) => filler.remove());
    for (let i = 0; i < want; i++) {
      const filler = document.createElement("div");
      filler.className = "book-filler ui";
      filler.setAttribute("aria-hidden", "true");
      grid!.appendChild(filler);
    }
    // Were the page height measured a row too generous, the last would start a page of their own: those are taken off.
    const needed = Math.ceil((held + want) / (rows || 1));
    while (pages() > needed && grid!.lastElementChild?.classList.contains("book-filler")) grid!.lastElementChild.remove();
  }

  function show() {
    if (grid!.clientWidth <= 0) return; // shut: it is laid out again when it opens
    fill();
    spread = Math.min(Math.max(spread, 0), spreads() - 1);
    grid!.scrollLeft = spread * step();
    const total = pages();
    numbers.forEach((number, i) => {
      const page = spread * 2 + i + 1;
      number.textContent = page <= total ? String(page) : "";
    });
    prev!.disabled = spread === 0;
    next!.disabled = spread >= spreads() - 1;
  }

  /** Each slot that holds something gets its name and line; the count is said again. */
  function label() {
    let held = 0;
    for (const slot of Array.from(grid!.querySelectorAll<HTMLElement>(".slot"))) {
      const name = spec.nameOf(slot);
      let entry = slot.querySelector(":scope > .book-entry") as HTMLElement | null;
      if (!name || slot.classList.contains("empty")) {
        entry?.remove();
        continue;
      }
      held++;
      if (entry && entry.dataset.for === name) continue;
      if (!entry) {
        entry = document.createElement("span");
        entry.className = "book-entry ui";
        slot.appendChild(entry);
      }
      entry.dataset.for = name;
      const title = document.createElement("span");
      title.className = "book-entry-name";
      title.textContent = castName(name);
      const detail = document.createElement("span");
      detail.className = "book-entry-detail";
      detail.textContent = spec.detailOf(name);
      entry.replaceChildren(title, detail);
    }
    if (count) count.textContent = held ? spec.counted(held) : "";
  }

  const refresh = () => {
    label();
    show();
  };
  // (its own labels change the slots too: label() leaves a slot alone once it is labeled, so that settles at once)
  new MutationObserver(refresh).observe(grid, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-spell-name", "data-collectable-item", "class"],
  });
  // Opening the window, or its size changing, lays the pages out again.
  new ResizeObserver(show).observe(grid);

  // A slot is a whole row here: what is dragged (to the hotbar) is shown as its icon alone, as it was.
  grid.addEventListener("dragstart", (event) => {
    const slot = (event.target as HTMLElement | null)?.closest?.(".slot");
    const icon = slot?.querySelector(":scope > img") as HTMLImageElement | null;
    if (icon && event.dataTransfer) event.dataTransfer.setDragImage(icon, icon.width / 2, icon.height / 2);
  });

  prev.addEventListener("click", () => { spread--; show(); });
  next.addEventListener("click", () => { spread++; show(); });
  // The wheel turns the pages: one spread a notch.
  let wheelAt = 0;
  grid.addEventListener("wheel", (event) => {
    event.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 180 || Math.abs(event.deltaY) < 1) return;
    wheelAt = now;
    spread += event.deltaY > 0 ? 1 : -1;
    show();
  }, { passive: false });
  // A search turns to the first page with something it finds (slotsearch.ts greys the rest out first).
  search?.addEventListener("input", () => {
    queueMicrotask(() => {
      if (!search.value.trim()) return;
      const found = grid.querySelector<HTMLElement>(".slot:not(.empty):not(.search-miss)");
      if (!found) return;
      // (on screen the window may be drawn larger or smaller than its own size: that is taken out)
      const box = grid.getBoundingClientRect();
      const scale = box.width / (grid.offsetWidth || 1) || 1;
      const left = (found.getBoundingClientRect().left - box.left) / scale + grid.scrollLeft;
      spread = Math.floor(left / step());
      show();
    });
  });

  refresh();
}

const words = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`;

book({
  id: "spell-book-container",
  nameOf: (slot) => slot.dataset.spellName,
  detailOf: (name) => {
    const spell = cache.spells?.[name];
    if (!spell) return "";
    const cast = Number(spell.cast_time) > 0 ? `${spell.cast_time}s cast` : "Instant";
    const cooldown = Number(spell.cooldown) > 0 ? `${spell.cooldown}s cooldown` : "";
    return [cast, cooldown].filter(Boolean).join(", ");
  },
  counted: words("spell", "spells"),
});

book({
  id: "collectables-container",
  nameOf: (slot) => slot.dataset.collectableItem,
  detailOf: (name) => {
    const held = (cache.collectables || []).find((c: any) => c?.item === name);
    return held?.type ? castName(String(held.type)) : "";
  },
  counted: words("collectable", "collectables"),
});

export {};
