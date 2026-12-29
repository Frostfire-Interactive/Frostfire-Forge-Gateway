export const DEFAULT_BRAND_NAME = "Frostfire Forge";
const BRAND_NAME_MAX = 40;

export const BRANDED_PAGES: ReadonlySet<string> = new Set([
  "/",
  "/registration",
  "/game",
  "/forgot-password",
  "/realm-selection",
  "/manage-profile",
  "/2fa-challenge",
  "/map-editor",
  "/zone-map",
  "/particle-editor",
  "/npc-editor",
  "/creature-editor",
  "/item-editor",
  "/item-preview",
  "/mount-editor",
  "/game-settings",
  "/cutscene-editor",
  "/spell-editor",
  "/weather-editor",
  "/class-editor",
  "/instance-editor",
  "/mailbox-editor",
  "/world-map-editor",
  "/profession-editor",
  "/achievement-editor",
  "/character",
  "/player-editor",
  "/control-panel",
  "/quest-editor",
  "/loot-editor",
  "/animator",
]);

export function cleanBrandName(raw: string | null | undefined): string {
  if (!raw) return "";
  const flat = raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return Array.from(flat).slice(0, BRAND_NAME_MAX).join("").trim();
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Read once, when the process starts. Without its own BRAND_NAME the pages carry the game's name (GAME_NAME, as the
// emails do); a name that is the engine's own changes nothing, so the pages are then served as they are.
export function brandNameFrom(brand: string | undefined, game: string | undefined): string {
  const name = cleanBrandName(brand) || cleanBrandName(game);
  return name === DEFAULT_BRAND_NAME ? "" : name;
}

export const BRAND_NAME = brandNameFrom(process.env.BRAND_NAME, process.env.GAME_NAME);

/** The logo of the game: a path on this site ("/img/my-logo.png") or a web address. Anything else is no logo. */
export function cleanBrandLogo(raw: string | null | undefined): string {
  const logo = (raw ?? "").trim();
  return /^\/(?!\/)[^\s"'<>\\]+$/.test(logo) || /^https?:\/\/[^\s"'<>\\]+$/i.test(logo) ? logo : "";
}

/** Empty: the pages keep the engine's own logo. */
export const BRAND_LOGO = cleanBrandLogo(process.env.BRAND_LOGO);

function nameSwap(name: string) {
  let pending = "";
  return {
    text(chunk: HTMLRewriterTypes.Text) {
      pending += chunk.text;
      if (chunk.lastInTextNode) {
        chunk.replace(pending.split(DEFAULT_BRAND_NAME).join(name));
        pending = "";
      } else {
        chunk.remove();
      }
    },
  };
}

export function brandHtml(source: Response, name: string, logo = ""): Response {
  const page = logo ? withLogo(source, logo) : source;
  if (!name) return page;
  const attribute = escapeHtml(name);
  return new HTMLRewriter()
    .on("html", {
      element(el) {
        el.setAttribute("data-brand-name", attribute);
      },
    })
    .on("title, .site-brand-name, .tl-brand-name, .register-subtitle, .loading-brand span", nameSwap(name))
    .on("[aria-label]", {
      element(el) {
        const label = el.getAttribute("aria-label");
        if (label && label.includes(DEFAULT_BRAND_NAME)) el.setAttribute("aria-label", label.split(DEFAULT_BRAND_NAME).join(attribute));
      },
    })
    .transform(page);
}

/** The tools that draw their own frame read the logo from the page (toolkit.ts, brandLogo). */
function withLogo(source: Response, logo: string): Response {
  const src = escapeHtml(logo);
  return new HTMLRewriter()
    .on("html", { element(el) { el.setAttribute("data-brand-logo", src); } })
    .on(".site-brand img, .loading-brand img, .tl-brand-mark img", { element(el) { el.setAttribute("src", src); } })
    .transform(source);
}

export async function brandHtmlText(html: string): Promise<string> {
  if (!BRAND_NAME && !BRAND_LOGO) return html;
  return await brandHtml(new Response(html), BRAND_NAME, BRAND_LOGO).text();
}

