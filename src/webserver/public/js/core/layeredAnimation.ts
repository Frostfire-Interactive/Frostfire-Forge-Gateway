

import { poseFor } from "./posefallback.js";
import {
  extractFramesFromSpriteSheet,
  buildAnimationFrames,
  preloadSpriteSheetImage,
  validateSpriteSheetTemplate
} from './spritesheetParser.js';
import { FAILED_SHEET_MS, NO_SHEET_MS, isUndrawn, nameLayerSheets, noteUndrawn, noteUndrawnLayers } from './layersheets.ts';
import { switchLayers } from './layerswitch.ts';

const spriteSheetCache: SpriteSheetCache = {};
/** The sheets being loaded now (createAnimationLayer), by cache key. */
const sheetsLoading = new Map<string, Promise<void>>();

const animationFrameCache: Map<string, AnimationFrame[]> = new Map();

const pendingAnimationFrameBuilds: Map<string, Promise<AnimationFrame[]>> = new Map();

const spriteSheetTemplateCache: Map<string, Promise<any>> = new Map();

// Fetch sprite sheet template from asset server with caching
async function fetchSpriteSheetTemplate(templateUrl: string): Promise<any> {
  // Return cached template if available
  if (spriteSheetTemplateCache.has(templateUrl)) {
    return spriteSheetTemplateCache.get(templateUrl)!;
  }

  // Create fetch promise and cache it immediately to prevent duplicate requests
  const fetchPromise = (async () => {
    try {
      const response = await fetch(templateUrl);
      if (!response.ok) {
        throw Object.assign(new Error(`Failed to fetch sprite template: ${response.statusText}`), { status: response.status });
      }
      return await response.json();
    } catch (error) {
      // Remove from cache on error so it can be retried
      spriteSheetTemplateCache.delete(templateUrl);
      throw error;
    }
  })();

  spriteSheetTemplateCache.set(templateUrl, fetchPromise);
  return fetchPromise;
}

// Helper to convert SpriteUrl to SpriteSheetTemplate
export async function resolveSpriteUrl(spriteUrl: any): Promise<any> {
  // If it's already a template, return it
  if (spriteUrl.frameWidth) {
    return spriteUrl;
  }

  // If it has templateUrl, fetch the template
  if (spriteUrl.templateUrl) {
    const template = { ...(await fetchSpriteSheetTemplate(spriteUrl.templateUrl)) };

    // Extract base URL from templateUrl
    const baseUrl = spriteUrl.templateUrl.substring(0, spriteUrl.templateUrl.indexOf('?'));
    const assetServerUrl = baseUrl.substring(0, baseUrl.lastIndexOf('/'));

    if (spriteUrl.imageUrl) {
      // Equipment sprite with shared template - use the equipment's specific image
      template.imageSource = spriteUrl.imageUrl;
    } else if (template.imageSource) {
      // Body/head sprite - convert imageSource relative path to full asset server URL
      const baseName = template.imageSource.split('/').pop()?.replace('.png', '');
      if (baseName) {
        template.imageSource = `${assetServerUrl}/sprite-sheet-image?name=${encodeURIComponent(baseName)}`;
      } else {
        template.imageSource = `${assetServerUrl}/sprite-sheet-image?name=${encodeURIComponent(template.name)}`;
      }
    } else {
      template.imageSource = `${assetServerUrl}/sprite-sheet-image?name=${encodeURIComponent(template.name)}`;
    }

    return template;
  }

  if (spriteUrl.imageUrl) {
    const createDirections = (frameDuration: number, loop: boolean) => ({
      down: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      up: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      left: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      right: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      downleft: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      downright: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      upleft: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } },
      upright: { frames: [0], frameDuration, loop, offset: { x: 0, y: 0 } }
    });

    return {
      name: spriteUrl.name,
      imageSource: spriteUrl.imageUrl,
      frameWidth: 64,
      frameHeight: 64,
      columns: 1,
      rows: 1,
      animations: {
        idle: { directions: createDirections(1000, false) },
        walk: { directions: createDirections(150, true) },
        mount_idle: { directions: createDirections(1000, false) },
        mount_walk: { directions: createDirections(200, true) },
        cast_idle: { directions: createDirections(1000, false) },
        cast_walk: { directions: createDirections(150, true) }
      }
    };
  }

  throw new Error(`Invalid sprite data: ${JSON.stringify(spriteUrl)}`);
}

async function resolveWornSprite(spriteUrl: any): Promise<any> {
  // An item without a picture is worn unseen, and its sheet is not asked for again at every step.
  if (isUndrawn(spriteUrl)) return null;
  try {
    return await resolveSpriteUrl(spriteUrl);
  } catch (error) {
    const none = (error as { status?: number })?.status === 404;
    noteUndrawn(spriteUrl, none ? NO_SHEET_MS : FAILED_SHEET_MS);
    if (!none) console.warn(`Worn sprite sheet "${spriteUrl?.name}" could not be loaded, so it is not drawn:`, error);
    return null;
  }
}

/** The same for a worn item's layer, whose image may fail to load. */
async function wornLayer(
  type: Exclude<AnimationLayer['type'], 'mount' | 'body' | 'head'>,
  spriteSheet: SpriteSheetTemplate,
  animationName: string,
  zIndex: number,
  isMounted: boolean
): Promise<AnimationLayer | null> {
  try {
    return await createAnimationLayer(type, spriteSheet, animationName, zIndex, isMounted);
  } catch (error) {
    console.warn(`Worn sprite sheet "${spriteSheet?.name}" could not be drawn:`, error);
    return null;
  }
}

/** The worn sheets added after the first eleven, by their packet field: passed together so older calls stay as they are. */
export interface WornExtras {
  armorOffHandWeaponSprite?: any;
  armorBeltSprite?: any;
  armorCapeSprite?: any;
  armorWristguardsSprite?: any;
}

/** A look's worn extras, read from a packet or sprite data object that carries them by field name. */
export function wornExtras(data: any): WornExtras {
  return {
    armorOffHandWeaponSprite: data?.armorOffHandWeaponSprite || null,
    armorBeltSprite: data?.armorBeltSprite || null,
    armorCapeSprite: data?.armorCapeSprite || null,
    armorWristguardsSprite: data?.armorWristguardsSprite || null,
  };
}

const WEAPON_Z = 9;
/** Wristguards over the chest, the belt over the legs, the cape behind the body (over it facing away: getVisibleLayersSorted). */
const WRISTGUARDS_Z = 3.5;
const BELT_Z = 5.5;
const CAPE_Z = -0.5;

/** A character's layers with the off hand item riding on the weapon layer, for every pass that advances or switches frames. */
export function withCompanions(layers: Array<AnimationLayer | null | undefined>): AnimationLayer[] {
  const out: AnimationLayer[] = [];
  for (const layer of layers) {
    if (!layer) continue;
    out.push(layer);
    if (layer.offHand) out.push(layer.offHand);
  }
  return out;
}

export async function initializeLayeredAnimation(
  mountSprite: Nullable<SpriteSheetTemplate>,
  bodySprite: Nullable<SpriteSheetTemplate>,
  headSprite: Nullable<SpriteSheetTemplate>,
  armorHelmetSprite: Nullable<SpriteSheetTemplate>,
  armorShoulderguardsSprite: Nullable<SpriteSheetTemplate>,
  armorNeckSprite: Nullable<SpriteSheetTemplate>,
  armorHandsSprite: Nullable<SpriteSheetTemplate>,
  armorChestSprite: Nullable<SpriteSheetTemplate>,
  armorFeetSprite: Nullable<SpriteSheetTemplate>,
  armorLegsSprite: Nullable<SpriteSheetTemplate>,
  armorWeaponSprite: Nullable<SpriteSheetTemplate>,
  initialAnimation: string = 'idle',
  extra: WornExtras = {}
): Promise<LayeredAnimation> {

  // Resolve sprite URLs to full templates (handles both SpriteUrl and SpriteSheetTemplate)
  let resolvedMount = mountSprite;
  let resolvedBody = bodySprite;
  let resolvedHead = headSprite;
  let resolvedArmorHelmet = armorHelmetSprite;
  let resolvedArmorShoulderguards = armorShoulderguardsSprite;
  let resolvedArmorNeck = armorNeckSprite;
  let resolvedArmorHands = armorHandsSprite;
  let resolvedArmorChest = armorChestSprite;
  let resolvedArmorFeet = armorFeetSprite;
  let resolvedArmorLegs = armorLegsSprite;
  let resolvedArmorWeapon = armorWeaponSprite;

  // Resolve any SpriteUrl objects to full templates
  if (mountSprite && ((mountSprite as any).templateUrl || (mountSprite as any).imageUrl)) {
    resolvedMount = await resolveSpriteUrl(mountSprite);
  }
  if (bodySprite && ((bodySprite as any).templateUrl || (bodySprite as any).imageUrl)) {
    resolvedBody = await resolveSpriteUrl(bodySprite);
  }
  if (headSprite && ((headSprite as any).templateUrl || (headSprite as any).imageUrl)) {
    resolvedHead = await resolveSpriteUrl(headSprite);
  }
  if (armorHelmetSprite && ((armorHelmetSprite as any).templateUrl || (armorHelmetSprite as any).imageUrl)) {
    resolvedArmorHelmet = await resolveWornSprite(armorHelmetSprite);
  }
  if (armorShoulderguardsSprite && ((armorShoulderguardsSprite as any).templateUrl || (armorShoulderguardsSprite as any).imageUrl)) {
    resolvedArmorShoulderguards = await resolveWornSprite(armorShoulderguardsSprite);
  }
  if (armorNeckSprite && ((armorNeckSprite as any).templateUrl || (armorNeckSprite as any).imageUrl)) {
    resolvedArmorNeck = await resolveWornSprite(armorNeckSprite);
  }
  if (armorHandsSprite && ((armorHandsSprite as any).templateUrl || (armorHandsSprite as any).imageUrl)) {
    resolvedArmorHands = await resolveWornSprite(armorHandsSprite);
  }
  if (armorChestSprite && ((armorChestSprite as any).templateUrl || (armorChestSprite as any).imageUrl)) {
    resolvedArmorChest = await resolveWornSprite(armorChestSprite);
  }
  if (armorFeetSprite && ((armorFeetSprite as any).templateUrl || (armorFeetSprite as any).imageUrl)) {
    resolvedArmorFeet = await resolveWornSprite(armorFeetSprite);
  }
  if (armorLegsSprite && ((armorLegsSprite as any).templateUrl || (armorLegsSprite as any).imageUrl)) {
    resolvedArmorLegs = await resolveWornSprite(armorLegsSprite);
  }
  if (armorWeaponSprite && ((armorWeaponSprite as any).templateUrl || (armorWeaponSprite as any).imageUrl)) {
    resolvedArmorWeapon = await resolveWornSprite(armorWeaponSprite);
  }

  if (resolvedMount && !validateSpriteSheetTemplate(resolvedMount)) {
    throw new Error('Invalid mount sprite sheet template');
  }
  if (resolvedBody && !validateSpriteSheetTemplate(resolvedBody)) {
    throw new Error('Invalid body sprite sheet template');
  }
  if (resolvedHead && !validateSpriteSheetTemplate(resolvedHead)) {
    throw new Error('Invalid head sprite sheet template');
  }
  if (resolvedArmorHelmet && !validateSpriteSheetTemplate(resolvedArmorHelmet)) {
    throw new Error('Invalid armor helmet sprite sheet template');
  }
  if (resolvedArmorShoulderguards && !validateSpriteSheetTemplate(resolvedArmorShoulderguards)) {
    throw new Error('Invalid armor shoulderguards sprite sheet template');
  }
  if (resolvedArmorNeck && !validateSpriteSheetTemplate(resolvedArmorNeck)) {
    throw new Error('Invalid armor neck sprite sheet template');
  }
  if (resolvedArmorHands && !validateSpriteSheetTemplate(resolvedArmorHands)) {
    throw new Error('Invalid armor hands sprite sheet template');
  }
  if (resolvedArmorChest && !validateSpriteSheetTemplate(resolvedArmorChest)) {
    throw new Error('Invalid armor chest sprite sheet template');
  }
  if (resolvedArmorFeet && !validateSpriteSheetTemplate(resolvedArmorFeet)) {
    throw new Error('Invalid armor feet sprite sheet template');
  }
  if (resolvedArmorLegs && !validateSpriteSheetTemplate(resolvedArmorLegs)) {
    throw new Error('Invalid armor legs sprite sheet template');
  }
  if (resolvedArmorWeapon && !validateSpriteSheetTemplate(resolvedArmorWeapon)) {
    throw new Error('Invalid armor weapon sprite sheet template');
  }

  const isMounted = resolvedMount !== null;

  const mountLayer = resolvedMount
    ? await createAnimationLayer('mount', resolvedMount, initialAnimation, -1, false)
    : null;

  const bodyLayer = resolvedBody
    ? await createAnimationLayer('body', resolvedBody, initialAnimation, 0, isMounted)
    : null;

  const armorNeckLayer = resolvedArmorNeck
    ? await wornLayer('armor_neck', resolvedArmorNeck, initialAnimation, 1, isMounted)
    : null;

  const armorHandsLayer = resolvedArmorHands
    ? await wornLayer('armor_hands', resolvedArmorHands, initialAnimation, 2, isMounted)
    : null;

  const armorChestLayer = resolvedArmorChest
    ? await wornLayer('armor_chest', resolvedArmorChest, initialAnimation, 3, isMounted)
    : null;

  const armorFeetLayer = resolvedArmorFeet
    ? await wornLayer('armor_feet', resolvedArmorFeet, initialAnimation, 4, isMounted)
    : null;

  const armorLegsLayer = resolvedArmorLegs
    ? await wornLayer('armor_legs', resolvedArmorLegs, initialAnimation, 5, isMounted)
    : null;

  const headLayer = resolvedHead
    ? await createAnimationLayer('head', resolvedHead, initialAnimation, 6, isMounted)
    : null;

  const armorHelmetLayer = resolvedArmorHelmet
    ? await wornLayer('armor_helmet', resolvedArmorHelmet, initialAnimation, 8, isMounted)
    : null;

  const armorShoulderguardsLayer = resolvedArmorShoulderguards
    ? await wornLayer('armor_shoulderguards', resolvedArmorShoulderguards, initialAnimation, 7, isMounted)
    : null;

  const worn = async (sprite: any) => {
    if (!sprite) return null;
    const resolved = (sprite.templateUrl || sprite.imageUrl) ? await resolveWornSprite(sprite) : sprite;
    return resolved && validateSpriteSheetTemplate(resolved) ? resolved : null;
  };
  const [resolvedOffHand, resolvedBelt, resolvedCape, resolvedWristguards] = await Promise.all([
    worn(extra.armorOffHandWeaponSprite), worn(extra.armorBeltSprite), worn(extra.armorCapeSprite), worn(extra.armorWristguardsSprite),
  ]);

  // The off hand item (a shield) shares the weapon's layer: drawn in its place, just under it (getVisibleLayersSorted).
  const offHandLayer = resolvedOffHand
    ? await wornLayer('armor_weapon', resolvedOffHand, initialAnimation, WEAPON_Z, isMounted)
    : null;
  let armorWeaponLayer = resolvedArmorWeapon
    ? await wornLayer('armor_weapon', resolvedArmorWeapon, initialAnimation, WEAPON_Z, isMounted)
    : null;
  if (armorWeaponLayer) armorWeaponLayer.offHand = offHandLayer;
  else if (offHandLayer) {
    armorWeaponLayer = offHandLayer;
    armorWeaponLayer.offHandOnly = true;
  }

  const armorBeltLayer = resolvedBelt
    ? await wornLayer('armor_belt', resolvedBelt, initialAnimation, BELT_Z, isMounted)
    : null;
  const armorCapeLayer = resolvedCape
    ? await wornLayer('armor_cape', resolvedCape, initialAnimation, CAPE_Z, isMounted)
    : null;
  const armorWristguardsLayer = resolvedWristguards
    ? await wornLayer('armor_wristguards', resolvedWristguards, initialAnimation, WRISTGUARDS_Z, isMounted)
    : null;

  const layers = {
    mount: mountLayer as AnimationLayer,
    body: bodyLayer as AnimationLayer,
    head: headLayer as AnimationLayer,
    armor_helmet: armorHelmetLayer as AnimationLayer,
    armor_shoulderguards: armorShoulderguardsLayer as AnimationLayer,
    armor_neck: armorNeckLayer as AnimationLayer,
    armor_hands: armorHandsLayer as AnimationLayer,
    armor_chest: armorChestLayer as AnimationLayer,
    armor_feet: armorFeetLayer as AnimationLayer,
    armor_legs: armorLegsLayer as AnimationLayer,
    armor_weapon: armorWeaponLayer as AnimationLayer,
    armor_belt: armorBeltLayer,
    armor_cape: armorCapeLayer,
    armor_wristguards: armorWristguardsLayer,
  };
  // A worn item's template carries a base sheet's name; each layer keeps the sheet it was asked for (layersheets.ts).
  const asked = {
    mountSprite, bodySprite, headSprite, armorHelmetSprite, armorShoulderguardsSprite, armorNeckSprite,
    armorHandsSprite, armorChestSprite, armorFeetSprite, armorLegsSprite, armorWeaponSprite, ...extra,
  };
  nameLayerSheets(layers, asked);
  noteUndrawnLayers(layers, asked);

  return {
    layers,
    currentAnimationName: initialAnimation,
    _animAppliedAt: performance.now(),
    syncFrames: true
  };
}

async function createAnimationLayer(
  type: AnimationLayer['type'],
  spriteSheet: SpriteSheetTemplate,
  animationName: string,
  zIndex: number,
  isMounted: boolean = false
): Promise<AnimationLayer> {

  const normalizedName = spriteSheet.name.toLowerCase();
  const imageSource = (spriteSheet as any).imageData || spriteSheet.imageSource;
  const cacheKey = `${normalizedName}:${imageSource}`;

  if (!spriteSheetCache[cacheKey]) {
    // One load of a sheet at a time, shared by everyone who asks for it while it loads: those in view as the world is
    // entered wear the same sheets, and each cut the whole sheet up again.
    let loading = sheetsLoading.get(cacheKey);
    if (!loading) {
      loading = (async () => {
        const image = await preloadSpriteSheetImage(imageSource);

        const extractedFramesMap = await extractFramesFromSpriteSheet(image, spriteSheet);

        const extractedFrames: { [frameIndex: number]: HTMLImageElement } = {};
        if (extractedFramesMap instanceof Map) {
          extractedFramesMap.forEach((value, key) => {
            extractedFrames[key] = value;
          });
        } else {
          Object.assign(extractedFrames, extractedFramesMap);
        }

        const clonedTemplate = JSON.parse(JSON.stringify(spriteSheet));

        spriteSheetCache[cacheKey] = {
          imageElement: image,
          template: clonedTemplate,
          extractedFrames,
          extractedFramesMap: new Map<number, HTMLImageElement>(Object.entries(extractedFrames).map(([k, v]) => [Number(k), v]))
        };
      })().finally(() => sheetsLoading.delete(cacheKey));
      sheetsLoading.set(cacheKey, loading);
    }
    await loading;
  }

  const cached = spriteSheetCache[cacheKey];

  let actualAnimationName = animationName;
  const isArmorLayer = type.startsWith('armor_');
  if (isMounted && (type === 'body' || type === 'head' || isArmorLayer)) {
    if (animationName.startsWith('idle_')) {

      actualAnimationName = animationName.replace('idle_', 'mount_idle_');
    } else if (animationName.startsWith('walk_')) {

      actualAnimationName = animationName.replace('walk_', 'mount_walk_');
    }
  }
  // One whose sheet lacks the pose, and has none to stand in for it, is built as before (buildAnimationFrames).
  actualAnimationName = poseFor(spriteSheet.animations, actualAnimationName) ?? actualAnimationName;

  const frameCacheKey = `${type}:${cacheKey}`;
  const frames = await getOrBuildAnimationFrames(
    frameCacheKey,
    actualAnimationName,
    spriteSheet,
    cached.extractedFramesMap
  );

  const layer: any = {
    type,
    spriteSheet,
    frames,
    currentFrame: 0,
    lastFrameTime: performance.now(),
    zIndex,
    visible: true,
    _cacheKey: cacheKey
  };
  return layer as AnimationLayer;
}

/** `now`: the time on the layers' own clock, for a preview that is paused, stepped or slowed. */
export function updateLayeredAnimation(
  layeredAnim: LayeredAnimation,
  deltaTime: number,
  now: number = performance.now()
): void {
  const layers = withCompanions(Object.values(layeredAnim.layers));

  if (layers.length === 0) return;

  // Update each layer's animation independently based on its frame duration
  for (const layer of layers) {
    if (layer.frames.length === 0) continue;

    // Initialize lastFrameTime if not set
    if (!layer.lastFrameTime) {
      layer.lastFrameTime = now;
      layer.currentFrame = 0;
    }

    if (!layer.frames[layer.currentFrame]) continue;

    // Advance every frame whose time has passed; after a long gap (hidden tab)
    // drop the backlog instead of replaying it one frame per tick.
    for (let steps = 0; ; steps++) {
      const frameDuration = layer.frames[layer.currentFrame]?.delay || 125;
      if (now - layer.lastFrameTime < frameDuration) break;
      if (steps >= layer.frames.length) { layer.lastFrameTime = now; break; }
      layer.currentFrame = (layer.currentFrame + 1) % layer.frames.length;
      layer.lastFrameTime += frameDuration;
    }
  }
}

async function getOrBuildAnimationFrames(
  spriteName: string,
  animationName: string,
  spriteSheet: SpriteSheetTemplate,
  extractedFrames: Map<number, HTMLImageElement>
): Promise<AnimationFrame[]> {
  const cacheKey = `${spriteName}:${animationName}`;

  // Return cached frames if available
  if (animationFrameCache.has(cacheKey)) {
    return animationFrameCache.get(cacheKey)!;
  }

  // Check if this animation is already being built by another request
  if (pendingAnimationFrameBuilds.has(cacheKey)) {
    return pendingAnimationFrameBuilds.get(cacheKey)!;
  }

  // Build and cache the frames
  const buildPromise = buildAnimationFrames(spriteSheet, animationName, extractedFrames)
    .then(frames => {
      animationFrameCache.set(cacheKey, frames);
      pendingAnimationFrameBuilds.delete(cacheKey);
      return frames;
    })
    .catch(err => {
      pendingAnimationFrameBuilds.delete(cacheKey);
      throw err;
    });

  pendingAnimationFrameBuilds.set(cacheKey, buildPromise);
  return buildPromise;
}

// A layer's frames for a pose: given as they are when built already (to switch at once: layerswitch.ts), else built.
function layerFramesFor(layer: AnimationLayer, newAnimationName: string, isMounted: boolean): AnimationFrame[] | null | Promise<AnimationFrame[] | null> {
  const cacheKey = (layer as any)._cacheKey;
  const cached = spriteSheetCache[cacheKey];
  let actualAnimationName = newAnimationName;
  const isArmorLayer = layer.type.startsWith('armor_');
  if (isMounted && (layer.type === 'body' || layer.type === 'head' || isArmorLayer)) {
    if (newAnimationName.startsWith('idle_')) {
      actualAnimationName = newAnimationName.replace('idle_', 'mount_idle_');
    } else if (newAnimationName.startsWith('walk_')) {
      actualAnimationName = newAnimationName.replace('walk_', 'mount_walk_');
    }
  }
  const pose = poseFor(cached.template.animations, actualAnimationName);
  if (!pose) return null;
  actualAnimationName = pose;
  const built = animationFrameCache.get(`${layer.type}:${cacheKey}:${actualAnimationName}`);
  if (built) return built;
  return getOrBuildAnimationFrames(`${layer.type}:${cacheKey}`, actualAnimationName, cached.template, cached.extractedFramesMap);
}

/** Characters drawn as ghosts: they only ever take their idle poses (setGhostPose). */
const ghostPoses = new WeakSet<LayeredAnimation>();

/** The idle pose a ghost takes in place of `name`, facing the same way ("walk_left" is "idle_left"). */
export function ghostPose(name: string): string {
  if (name.startsWith("idle")) return name;
  const at = name.lastIndexOf("_");
  return at >= 0 ? `idle${name.slice(at)}` : "idle";
}

/** Marks a character as a ghost or not; a ghost switches to its idle pose at once and keeps to idle poses after. */
export function setGhostPose(layeredAnim: LayeredAnimation | null | undefined, ghost: boolean): void {
  if (!layeredAnim || ghostPoses.has(layeredAnim) === ghost) return;
  if (!ghost) {
    ghostPoses.delete(layeredAnim);
    return;
  }
  ghostPoses.add(layeredAnim);
  const current = layeredAnim.currentAnimationName;
  if (current) void changeLayeredAnimation(layeredAnim, current);
}

export async function changeLayeredAnimation(
  layeredAnim: LayeredAnimation,
  newAnimationName: string
): Promise<void> {
  if (ghostPoses.has(layeredAnim)) newAnimationName = ghostPose(newAnimationName);
  if (layeredAnim.currentAnimationName === newAnimationName) return;

  layeredAnim.currentAnimationName = newAnimationName;
  layeredAnim._animAppliedAt = performance.now();
  const changeToken =
    ((layeredAnim as any)._animChangeToken = ((layeredAnim as any)._animChangeToken || 0) + 1);

  const isMounted = layeredAnim.layers.mount !== null;

  // Every layer's frames first, then all layers switch together from the same start: switched one at a time, the
  // layers drew different poses, or the same pose out of step, until each caught up.
  const layers = withCompanions(Object.values(layeredAnim.layers)).filter(
    (layer): layer is AnimationLayer => !!layer && !!layer.spriteSheet && !!spriteSheetCache[(layer as any)._cacheKey]
  );
  const framesFor = (layer: AnimationLayer) => layerFramesFor(layer, newAnimationName, isMounted);

  switchLayers(
    layers,
    framesFor,
    () => (layeredAnim as any)._animChangeToken === changeToken,
    () => performance.now()
  ).catch(err => console.error('Error updating animation layers:', err));
}

/** Builds a character's frames for `names` ahead of time, so a change to one of them switches at once (the walk out
 *  of a portal, built while its walk in goes on, is not drawn with the walk in's frames while built). */
export function warmPoses(layeredAnim: LayeredAnimation | null | undefined, names: string[]): void {
  if (!layeredAnim) return;
  const isMounted = layeredAnim.layers.mount !== null;
  for (const layer of withCompanions(Object.values(layeredAnim.layers))) {
    if (!layer || !layer.spriteSheet || !spriteSheetCache[(layer as any)._cacheKey]) continue;
    for (const name of names) {
      const frames = layerFramesFor(layer as AnimationLayer, name, isMounted);
      if (frames instanceof Promise) frames.catch(() => {});
    }
  }
}

export function getLayerStillFrame(
  layer: AnimationLayer | null | undefined,
  animationName: string = "idle_down"
): { image: HTMLImageElement; width: number; height: number } | null {
  if (!layer) return null;
  const cached = spriteSheetCache[(layer as any)._cacheKey];
  if (!cached) return null;
  const template: any = cached.template;
  const split = animationName.lastIndexOf("_");
  const base = split > 0 ? animationName.substring(0, split) : animationName;
  const direction = split > 0 ? animationName.substring(split + 1) : "down";
  const animation = template?.animations?.[base];
  const pose = animation?.directions?.[direction] ?? animation?.directions?.down ?? animation;
  const frameIndex = Array.isArray(pose?.frames) ? pose.frames[0] : undefined;
  if (frameIndex === undefined) return null;
  const image = cached.extractedFramesMap.get(Number(frameIndex));
  if (!image?.complete || !image.naturalWidth) return null;
  return {
    image,
    width: Number(template.frameWidth) || image.naturalWidth,
    height: Number(template.frameHeight) || image.naturalHeight,
  };
}

export function getVisibleLayersSorted(layeredAnim: LayeredAnimation): AnimationLayer[] {
  const layers = Object.values(layeredAnim.layers)
    .filter(l => !!l && l.visible) as AnimationLayer[];

  const animName = layeredAnim.currentAnimationName;
  const direction = animName.split('_').pop() || '';
  const isUpDirection = direction === 'up' || direction === 'upleft' || direction === 'upright';
  const isLeftDirection = direction === 'left' || direction === 'upleft';

  const placed = layers.map(layer => {

    if (isUpDirection) {
      // Facing away the cape hangs over the back, over the belt and legs and under the shoulderguards.
      if (layer.type === 'armor_shoulderguards') {

        return { ...layer, zIndex: 5.3 };
      }
      if (layer.type === 'armor_cape') {

        return { ...layer, zIndex: 5.2 };
      }
      if (layer.type === 'armor_belt') {

        return { ...layer, zIndex: 5.1 };
      }
      if (layer.type === 'armor_weapon') {

        return { ...layer, zIndex: -2 };
      }
    }

    if (isLeftDirection) {
      if (layer.type === 'armor_weapon') {

        return { ...layer, zIndex: -2 };
      }
    }
    return layer;
  });

  // The off hand item is drawn in the weapon layer's place, just under the weapon.
  const weapon = placed.find(layer => layer.type === 'armor_weapon');
  if (weapon?.offHand) placed.push({ ...weapon.offHand, zIndex: weapon.zIndex - 0.01, visible: weapon.visible, offHand: null });

  return placed.sort((a, b) => a.zIndex - b.zIndex);
}


/**
 * The layers as they would be drawn in the pose `animationName` (a reflection that shows the side the character turns
 * away from the camera), each at the frame it is on now, in that pose's draw order. Null while that pose's frames are
 * still being built (they are started here), or when a layer has no such pose.
 */
export function layersInPose(layeredAnim: LayeredAnimation, animationName: string): AnimationLayer[] | null {
  const isMounted = layeredAnim.layers.mount !== null;
  const out: AnimationLayer[] = [];
  for (const layer of getVisibleLayersSorted({ ...layeredAnim, currentAnimationName: animationName })) {
    if (!layer.spriteSheet || !spriteSheetCache[(layer as any)._cacheKey]) return null;
    const frames = layerFramesFor(layer, animationName, isMounted);
    if (frames instanceof Promise) {
      frames.catch(() => {});
      return null;
    }
    if (!frames?.length) return null;
    out.push({ ...layer, frames, currentFrame: (layer.currentFrame || 0) % frames.length });
  }
  return out;
}
