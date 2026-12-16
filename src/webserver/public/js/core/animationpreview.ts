import { frameAt, framesOf, roomFor, roundOf } from "./animationframes.js";
import { el } from "./toolkit.js";

// The character playing an animation, for a field that picks one: turning through the four directions, over and over.

/** Where a sheet of the character is: its frames (a template) and its picture. */
export interface SheetUrl { templateUrl: string | null; imageUrl: string | null }
interface Sheet { template: any; image: HTMLImageElement }

const DIRECTIONS = ["down", "left", "up", "right"];
/** The least time (ms) each direction is shown, in whole rounds of its frames. */
const TURN_MS = 1200;
const SCALE = 2;

const sheets = new Map<string, Promise<Sheet>>();

function sheetAt({ templateUrl, imageUrl }: SheetUrl): Promise<Sheet> {
  const key = String(imageUrl);
  let held = sheets.get(key);
  if (!held) {
    held = (async () => {
      const answer = await fetch(String(templateUrl));
      if (!answer.ok) throw new Error(`The sheet's frames could not be read (${answer.status})`);
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = String(imageUrl);
      await image.decode();
      return { template: await answer.json(), image };
    })();
    // asked for again by the next preview
    held.catch(() => sheets.delete(key));
    sheets.set(key, held);
  }
  return held;
}

/** Draws it while the page has it; it stops by itself once the page is drawn again. */
export function animationPreview(character: { body: SheetUrl | null; head: SheetUrl | null }, value: string): HTMLElement {
  const box = el("div", "tl-animation");
  const urls = [character.body, character.head].filter((url): url is SheetUrl => !!url?.templateUrl && !!url.imageUrl);
  if (!value || urls.length === 0) {
    box.appendChild(el("span", "tl-why", value ? "The character could not be loaded." : "The player just stands there."));
    return box;
  }
  const canvas = el("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "The character playing the animation");
  box.appendChild(canvas);
  Promise.all(urls.map(sheetAt)).then((drawn) => {
    const { frameWidth, frameHeight } = drawn[0]!.template;
    const facings = DIRECTIONS.filter((direction) => framesOf(drawn[0]!.template, value, direction));
    if (facings.length === 0) return box.replaceChildren(el("span", "tl-why", "The character has no such animation."));
    const poseIn = (template: any, direction: string) => framesOf(template, value, direction) ?? framesOf(template, "idle", direction);
    const room = roomFor(drawn.flatMap(({ template }) => facings.map((direction) => poseIn(template, direction) ?? [])));
    canvas.width = (room.left + frameWidth + room.right) * SCALE;
    canvas.height = (room.top + frameHeight + room.bottom) * SCALE;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    let facing = 0, turned = performance.now(), seen = false;
    const draw = (now: number) => {
      // Not on the page yet, or not any more.
      if (!canvas.isConnected) return seen ? undefined : void requestAnimationFrame(draw);
      seen = true;
      const round = roundOf(framesOf(drawn[0]!.template, value, facings[facing]!)!);
      if (now - turned >= Math.ceil(TURN_MS / round) * round) {
        facing = (facing + 1) % facings.length;
        turned = now;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const { template, image } of drawn) {
        const pose = poseIn(template, facings[facing]!);
        if (!pose) continue;
        const { frame, x, y } = frameAt(pose, Math.max(0, now - turned));
        const { frameWidth: w, frameHeight: h, columns } = template;
        ctx.drawImage(image, (frame % columns) * w, Math.floor(frame / columns) * h, w, h, (room.left + x) * SCALE, (room.top + y) * SCALE, w * SCALE, h * SCALE);
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }).catch(() => box.replaceChildren(el("span", "tl-why", "The character could not be loaded.")));
  return box;
}
