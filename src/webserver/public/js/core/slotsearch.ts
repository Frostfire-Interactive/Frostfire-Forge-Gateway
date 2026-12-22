// The search boxes of the inventory, the spellbook and the collectables: a slot whose name does not hold what is typed
// is greyed out (css: .search-miss), the rest stay as they are. The slots are drawn again often (socket.ts rebuilds the
// bags and the spellbook, moves, loot, trades, a collectable gained), and an item's name only lands on its slot once its
// icon has loaded, so each grid is watched and its search applied again whenever its slots or their names change.

/** Lower case, with underscores read as spaces, so "iron ore" finds an item named iron_ore. */
const plain = (text: string) => text.toLowerCase().replace(/_/g, " ").trim();

/** One window's search: its box, its grid, and the name a slot holds (empty for an empty slot). */
function searchable(inputId: string, gridSelector: string, nameOf: (slot: HTMLElement) => string | undefined) {
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  const grid = document.querySelector(gridSelector) as HTMLDivElement | null;
  if (!input || !grid) return;

  const apply = () => {
    const term = plain(input.value);
    for (const slot of Array.from(grid.querySelectorAll<HTMLElement>(".slot"))) {
      const name = plain(nameOf(slot) || "");
      // An empty slot is never greyed: only what the slots hold is matched.
      const miss = term !== "" && name !== "" && !name.includes(term);
      if (slot.classList.contains("search-miss") !== miss) slot.classList.toggle("search-miss", miss);
    }
  };

  input.addEventListener("input", apply);
  // Enter leaves the box; Escape empties it, or leaves it when it is already empty. Neither reaches the game's own keys
  // (Enter would open the chat, Escape the menu).
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (input.value) {
        input.value = "";
        apply();
      } else {
        input.blur();
      }
    }
  });
  // Once per batch of changes. Class changes are not watched: the search's own greying would set it off again.
  new MutationObserver(apply).observe(grid, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-item-name", "data-spell-name", "data-collectable-item"],
  });
}

searchable("inventory-search", "#inventory #grid", (slot) => slot.dataset.itemName);
searchable("spellbook-search", "#spell-book-container #grid", (slot) => slot.dataset.spellName);
searchable("collectables-search", "#collectables-container #grid", (slot) => slot.dataset.collectableItem);

export {};
