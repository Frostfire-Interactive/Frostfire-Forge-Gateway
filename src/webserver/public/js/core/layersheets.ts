/** The packet field that names each layer's sheet. */
export const LAYER_SPRITE_KEYS = {
  mount: "mountSprite",
  body: "bodySprite",
  head: "headSprite",
  armor_helmet: "armorHelmetSprite",
  armor_shoulderguards: "armorShoulderguardsSprite",
  armor_neck: "armorNeckSprite",
  armor_hands: "armorHandsSprite",
  armor_chest: "armorChestSprite",
  armor_feet: "armorFeetSprite",
  armor_legs: "armorLegsSprite",
  armor_weapon: "armorWeaponSprite",
  armor_belt: "armorBeltSprite",
  armor_cape: "armorCapeSprite",
  armor_wristguards: "armorWristguardsSprite",
} as const;

type LayerType = keyof typeof LAYER_SPRITE_KEYS;

const LAYER_TYPES = Object.keys(LAYER_SPRITE_KEYS) as LayerType[];

/** A sheet's name: the server's sprite entry ({name, templateUrl, imageUrl}), a template, or a bare name. */
function sheetName(sheet: any): string | null {
  if (typeof sheet === "string") return sheet || null;
  return sheet && typeof sheet.name === "string" ? sheet.name : null;
}

/** Worn items without a picture of their own, and until when they are taken to have none (performance.now()). */
const undrawn = new Map<string, number>();
/** How long an item whose sheet the asset server does not know goes without one, and one that failed to load for another reason. */
export const NO_SHEET_MS = 600_000, FAILED_SHEET_MS = 10_000;

/** A worn sheet that could not be drawn: until it is tried again, a look that names it is the same as one that does not. */
export function noteUndrawn(sheet: any, forMs: number, now = performance.now()): void {
  const name = sheetName(sheet);
  if (name) undrawn.set(name, Math.max(now + forMs, undrawn.get(name) ?? 0));
}

export function isUndrawn(sheet: any, now = performance.now()): boolean {
  const name = sheetName(sheet), until = name === null ? undefined : undrawn.get(name);
  if (until === undefined) return false;
  if (now < until) return true;
  undrawn.delete(name!);
  return false;
}

/** The sheet a look asks a layer to draw: none for a worn item that has no picture. */
const askedSheet = (sheet: any): string | null => (isUndrawn(sheet) ? null : sheetName(sheet));

/** Notes the worn sheets of a look that got no layer. */
export function noteUndrawnLayers(layers: Partial<Record<LayerType, any>>, sprites: Partial<Record<string, any>>): void {
  for (const type of LAYER_TYPES) {
    if (!type.startsWith("armor_")) continue;
    const layer = layers[type], sheet = sprites[LAYER_SPRITE_KEYS[type]];
    if (sheet && (!layer || (type === "armor_weapon" && layer.offHandOnly))) noteUndrawn(sheet, FAILED_SHEET_MS);
  }
  const weapon = layers.armor_weapon;
  if (sprites.armorOffHandWeaponSprite && !(weapon?.offHandOnly || weapon?.offHand)) noteUndrawn(sprites.armorOffHandWeaponSprite, FAILED_SHEET_MS);
}

/** Marks each built layer with the name of the sheet it was asked to draw (a template given directly keeps its own). */
export function nameLayerSheets(layers: Partial<Record<LayerType, any>>, sprites: Partial<Record<string, any>>): void {
  for (const type of LAYER_TYPES) {
    const layer = layers[type];
    if (layer) layer.sheetName = sheetName(sprites[LAYER_SPRITE_KEYS[type]]) ?? sheetName(layer.spriteSheet);
  }
  // The weapon layer also carries the off hand item (layeredAnimation.ts): alone, its own sheet is the off hand's.
  const weapon = layers.armor_weapon;
  if (weapon?.offHandOnly) weapon.sheetName = null;
  const offHand = weapon?.offHandOnly ? weapon : weapon?.offHand;
  if (offHand) offHand.offHandSheetName = sheetName(sprites.armorOffHandWeaponSprite) ?? sheetName(offHand.spriteSheet);
}

/** Whether a look names other sheets than the layers draw (a layer that is not there draws none). */
export function layerSheetsChanged(layeredAnim: any, sprites: any): boolean {
  if (!layeredAnim?.layers) return true;
  const weapon = layeredAnim.layers.armor_weapon;
  const offHand = weapon?.offHandOnly ? weapon : weapon?.offHand;
  const offHandDrawn = offHand ? offHand.offHandSheetName ?? sheetName(offHand.spriteSheet) : null;
  if (offHandDrawn !== (offHand ? sheetName : askedSheet)(sprites?.armorOffHandWeaponSprite)) return true;
  return LAYER_TYPES.some((type) => {
    const layer = layeredAnim.layers[type];
    const drawn = !layer || (type === "armor_weapon" && layer.offHandOnly) ? null : layer.sheetName ?? sheetName(layer.spriteSheet);
    return drawn !== (drawn === null ? askedSheet : sheetName)(sprites?.[LAYER_SPRITE_KEYS[type]]);
  });
}
