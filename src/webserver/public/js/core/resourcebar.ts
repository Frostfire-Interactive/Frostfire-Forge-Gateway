import { setupTextTooltip } from "./tooltip.js";
import { resourceView } from "./resourceview.js";

// A subclass's resource (RESOURCE) under the health and mana of the player's own frame: pips, or a bar when it holds many.

let hover = { name: "", type: "" };

export function showResource(data: any): void {
  const frame = document.getElementById("self-frame");
  const row = frame?.querySelector<HTMLElement>(".uf-resource");
  if (!frame || !row) return;
  const view = resourceView(data);
  frame.classList.toggle("has-resource", view !== null);
  if (!row.dataset.tip) {
    row.dataset.tip = "1";
    setupTextTooltip(row, () => hover);
  }
  if (!view) {
    row.replaceChildren();
    return;
  }
  hover = { name: view.name, type: view.text };
  row.setAttribute("aria-label", `${view.name}, ${view.text}`);
  row.style.setProperty("--resource-color", view.color);
  row.classList.toggle("as-bar", view.pips === null);
  if (view.pips) {
    while (row.children.length > view.pips.length || row.querySelector(".uf-resource-fill")) row.lastElementChild!.remove();
    while (row.children.length < view.pips.length) row.append(Object.assign(document.createElement("span"), { className: "uf-pip ui" }));
    view.pips.forEach((full, i) => row.children[i].classList.toggle("full", full));
  } else {
    let fill = row.querySelector<HTMLElement>(".uf-resource-fill");
    if (!fill) row.replaceChildren(fill = Object.assign(document.createElement("span"), { className: "uf-resource-fill ui" }));
    fill.style.setProperty("--resource-scale", String(view.share));
  }
}
