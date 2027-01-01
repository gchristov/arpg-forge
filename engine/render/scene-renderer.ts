import * as THREE from 'three';
import { clamp, hash2, type Vec2 } from '../core/math';
import type { Level, LevelLight } from '../world/level';
import { inBounds, tileIndex } from '../world/tile-map';
import { ActorFigure, type ActorPose } from './actor-figure';
import { cornerArms } from './corner-arms';
import { Effects } from './effects';
import { errorMarker, errorMarkers, type MarkerSize } from './error-marker';
import { kitBuilding, type StoreyGlass } from './kit-building';
import { elevationOf } from './camera-angle';
import { fitLens, lensFor, TILE_PIXELS, viewDirectionOf, type Lens } from './camera-lens';
import { CameraRig } from './camera-rig';
import { flickerOf } from './glow-flicker';
import { LightMap } from './light-map';
import type { CameraLook, Look, ModelledProp, PrimitiveProp, Surroundings, WallFixture, WallLook } from './look';
import { fitMatrix, instancedModel, modelSize } from './model-instancing';
import { ModelLibrary, texturesOf, type ModelTemplate } from './models';
import { playDistances, shadeArea, shadeAt } from './shade-map';
import { Spatter } from './spatter';
import { isWallTile, kitPartitions, kitWalls, wallFaces, type KitCorner, type KitOpening } from './wall-panels';

/** How far the moon stands from where the camera looks, so the shadow box (`near` to `far`) takes in what's in view. */
const MOON_DISTANCE = Math.hypot(8, 18, 4);
/** The turn about the vertical that points a kit corner's two arms, +x and +z, along the given map directions. */
const KIT_CORNER_TURN: Record<string, number> = { '1,1': 0, '1,-1': Math.PI / 2, '-1,-1': Math.PI, '-1,1': (3 * Math.PI) / 2 };
/** The error markers standing where a prop's or a wall's model is missing: most of a tile, and a whole one. */
const PROP_MARKER: MarkerSize = { width: 0.8, height: 0.8, depth: 0.8 };
const WALL_MARKER: MarkerSize = { width: 1, height: 1, depth: 1 };

/** Something a game draws itself and moves every frame, such as its own effects (`SceneRenderer.animate`). */
export interface Animated {
  /** Moves it on to the frame drawn at `seconds` on the render clock, `frameSeconds` after the last. */
  update(seconds: number, frameSeconds: number): void;
  /** Shows or hides all of it at once, so its shaders compile with a level's before play rather than mid-fight. */
  setAllVisible?(visible: boolean): void;
}

/** Draws a level and its actors with Three.js under the game's fixed camera. World tile (x, y) is at (x, 0, y). */
/** Worn by an actor the game puts nothing on. */
const NOTHING_WORN: readonly string[] = [];

export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly shakeListeners: Array<(amount: number) => void> = [];
  private camera: Lens;
  /** The camera look it frames with, its own copy, changed by `setCamera`. */
  private readonly cameraLook: CameraLook;
  /** From where the camera looks towards where it stands. */
  private readonly viewDirection = new THREE.Vector3();
  /** How far the camera stands back from where it looks. */
  private cameraDistance = 0;
  private readonly ambient = new THREE.AmbientLight();
  private readonly fill = new THREE.HemisphereLight();
  private readonly moon = new THREE.DirectionalLight();
  /** From where the camera looks to where the moon stands. */
  private readonly moonOffset = new THREE.Vector3();
  private readonly viewerLight = new THREE.PointLight(0xffffff, 0, 0, 1);
  private viewerLightHeight = 0;
  private viewerLightIntensity = 0;
  private viewerLightShare = 1;
  private readonly lightMap: LightMap;
  private readonly glowColour = new THREE.Color();
  /** Kit corner pieces split into their arms, by model name, split once and kept for every level. */
  private readonly cornerArmsByModel = new Map<string, ReturnType<typeof cornerArms>>();
  /** Glows added for this frame only, such as a flying fireball. */
  private readonly extraGlows: Array<{ x: number; y: number; radius: number; colour: number; intensity: number }> = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly rig: CameraRig;
  private readonly actors = new Map<string, ActorFigure>();
  private readonly boneAt = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private frame = 0;
  readonly effects: Effects;
  readonly spatter: Spatter;
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private markerAge = Infinity;
  /** Set when a level is shown; the next render compiles every shader the level can need. */
  private warmUpPending = false;
  private levelGroup = new THREE.Group();
  private structures: THREE.Object3D[] = [];
  private levelLights: LevelLight[] = [];
  /** Draws a kit building's windows apart storey by storey and gives their glass, by its index in the level's structures. */
  private readonly windowGlassOf = new Map<number, () => StoreyGlass[]>();
  /** The kit buildings whose windows are drawn a storey at a time. */
  private readonly windowsApart = new Set<number>();
  /** What games draw themselves and move every frame. */
  private readonly animated: Animated[] = [];
  private width = 1;
  private height = 1;
  private pixelsPerUnit = TILE_PIXELS / Math.SQRT2;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly look: Look,
    private readonly models: ModelLibrary,
    cameraLook: CameraLook,
  ) {
    this.cameraLook = { ...cameraLook };
    this.camera = lensFor(this.cameraLook);
    viewDirectionOf(this.cameraLook, this.viewDirection);
    this.lightMap = new LightMap(look.glows.height);
    this.rig = new CameraRig(this.cameraLook, this.viewDirection);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.add(this.ambient, this.fill, this.moon, this.moon.target, this.viewerLight, this.levelGroup);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const s = this.moon.shadow.camera;
    s.left = -16;
    s.right = 16;
    s.top = 16;
    s.bottom = -16;
    s.near = 1;
    s.far = 80;
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(look.effects.marker.inner, look.effects.marker.outer, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    this.marker.visible = false;
    this.scene.add(this.marker);
    if (look.environment) {
      // Made once: it costs a texture, not a light.
      const reflections = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = reflections.fromScene(look.environment.scene(), look.environment.blur).texture;
      reflections.dispose();
    }
    const lit = (material: THREE.Material): void => this.lightMap.light(material);
    this.effects = new Effects(this.scene, look.effects, lit);
    this.spatter = new Spatter(this.scene, look.effects.spatter, lit);
  }

  /** How much the view is zoomed, 1 when a tile is 64 pixels wide, leaving out a push-in (`punchIn`), which is brief. */
  get zoom(): number {
    return (this.pixelsPerUnit * Math.SQRT2) / TILE_PIXELS;
  }

  /** How far above the ground the camera looks down, in radians. */
  get elevation(): number {
    return elevationOf(this.cameraLook);
  }

  /** The camera look it frames with now. */
  get cameraSettings(): Readonly<CameraLook> {
    return this.cameraLook;
  }

  /**
   * Changes how the camera looks at the world while playing, such as from a game's tuning panel, and frames it afresh
   * at once: each setting given takes the place of the one it had, `portrait` as a whole. A field of view going from 0
   * to above it, or back, switches between drawing without perspective and with it.
   */
  setCamera(changes: Partial<CameraLook>): void {
    Object.assign(this.cameraLook, changes);
    this.camera = lensFor(this.cameraLook, this.camera);
    viewDirectionOf(this.cameraLook, this.viewDirection);
    this.fitCamera();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(2, pixelRatio));
    this.renderer.setSize(width, height, false);
    this.fitCamera();
  }

  private fitCamera(): void {
    const { distance, pixelsPerUnit } = fitLens(this.camera, this.cameraLook, this.width, this.height);
    this.cameraDistance = distance;
    this.pixelsPerUnit = pixelsPerUnit;
  }

  showLevel(level: Level): void {
    this.scene.remove(this.levelGroup);
    disposeTree(this.levelGroup);
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.levelLights = [...level.lights];
    this.windowGlassOf.clear();
    this.windowsApart.clear();
    this.lightMap.setArea(level.map.width, level.map.height);

    const mood = this.look.mood(level.id);
    this.scene.background = new THREE.Color(mood.background);
    this.scene.environmentIntensity = mood.reflections ?? 0;
    this.spatter.shine(mood.spills?.roughness ?? 1, mood.spills?.reflectivity ?? 0.5);
    this.ambient.color.set(mood.ambient);
    this.ambient.intensity = mood.ambientIntensity;
    this.moon.visible = Boolean(mood.moon);
    if (mood.moon) {
      this.moon.color.set(mood.moon.colour);
      this.moon.intensity = mood.moon.intensity;
      this.moonOffset.fromArray(mood.moon.direction).setLength(MOON_DISTANCE);
    }
    const { viewerLight } = mood;
    this.viewerLight.color.set(viewerLight.colour);
    this.viewerLightIntensity = viewerLight.intensity;
    this.viewerLight.intensity = viewerLight.intensity * this.viewerLightShare;
    this.viewerLight.distance = viewerLight.distance;
    this.viewerLightHeight = viewerLight.height;
    this.fill.visible = Boolean(mood.fill);
    if (mood.fill) {
      this.fill.color.set(mood.fill.sky);
      this.fill.groundColor.set(mood.fill.ground);
      this.fill.intensity = mood.fill.intensity;
    }

    this.warmUpPending = true;
    const surroundings = this.look.surroundings?.(level) ?? null;
    this.lightMap.setShade(surroundings && this.shadeOf(level, surroundings));
    this.lightMap.setCutaway(null);
    const walls = this.buildWalls(level);
    // A framed doorway's own tile lies in the wall's line, outside the room; its floor would poke out past the wall.
    const doorways = walls ? this.doorwayTiles(level, walls.kinds) : new Set<number>();
    this.levelGroup.add(this.buildGround(level, walls?.kinds, surroundings, doorways));
    for (const mesh of this.buildScenery(level, surroundings)) this.levelGroup.add(mesh);
    for (const mesh of this.buildFloors(level, walls?.kinds, doorways)) this.levelGroup.add(mesh);
    for (const mesh of walls?.meshes ?? []) this.levelGroup.add(mesh);
    for (const mesh of this.buildProps(level, walls?.kinds)) this.levelGroup.add(mesh);
    this.structures = this.buildStructures(level);
    for (const mesh of this.structures) this.levelGroup.add(mesh);
    this.levelGroup.traverse((o) => this.lightUp(o, true));
  }

  /**
   * Adds something a game draws itself to the level shown now, such as its own fires on the level's props; it's freed
   * with the level when another is shown. It isn't lit by the light map, as something giving its own light needn't be.
   */
  addToLevel(object: THREE.Object3D): void {
    this.levelGroup.add(object);
  }

  /**
   * The glass of a building's windows, storey by storey from the ground up, by the building's index in the level's
   * structures, for a game to change how they glow; empty for a building not put together from a kit with lit glass.
   * From the first time it's asked for, the building's windows are drawn a storey at a time, a draw or so more each.
   */
  windowGlass(structureIndex: number): readonly StoreyGlass[] {
    const split = this.windowGlassOf.get(structureIndex);
    if (!split) return [];
    const drawnTogether = !this.windowsApart.has(structureIndex);
    const glass = split();
    if (drawnTogether) {
      this.windowsApart.add(structureIndex);
      this.structures[structureIndex]!.traverse((o) => this.lightUp(o, true));
    }
    return glass;
  }

  /** Adds lights to the level shown now, until another is shown, such as extra ones to check what lighting costs. */
  addLights(lights: readonly LevelLight[]): void {
    this.levelLights.push(...lights);
  }

  /** Adds a light for the coming frame only, such as one carried by a fireball or an explosion's flash. */
  glow(x: number, y: number, radius: number, colour: number, intensity: number): void {
    this.extraGlows.push({ x, y, radius, colour, intensity });
  }

  /**
   * Makes an object's materials take light from the light map. Of the level's own surfaces, those marked to cut away
   * get their own copies that do.
   */
  private lightUp(o: THREE.Object3D, ofLevel = false): void {
    if (!(o instanceof THREE.Mesh)) return;
    const fade = ofLevel && o.userData.cutaway ? 'cutaway' : 'none';
    if (fade !== 'none') {
      const own = (m: THREE.Material) => {
        const copy = m.clone();
        copy.userData = { ownCopy: true };
        // A see-through material showing both sides would be drawn twice, back faces first; walls don't need that.
        copy.forceSinglePass = true;
        return copy;
      };
      o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
    }
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.lightMap.light(m, fade);
  }

  /**
   * Places an actor and sets its pose; creates its figure the first time an id is seen. `flash` is light added to its
   * colours, such as when it's hit, `fade` (1 to 0) fades it out, `holding` is what the game put in its hand, by the
   * game's name for it, `wearing` the look's `worn` models it has on, and `lift` how far above the ground it's placed,
   * in tiles, such as something the game floats itself. Figures not placed in a frame are removed at render.
   */
  setActor(
    id: string,
    kind: string,
    x: number,
    y: number,
    facingX: number,
    facingY: number,
    pose: ActorPose & { flash: number; fade: number; holding?: string | null; wearing?: readonly string[]; lift?: number },
  ): void {
    let figure = this.actors.get(id);
    if (!figure) {
      figure = new ActorFigure(this.look.actor(kind), this.models);
      // Named by its id, so what a game puts on it, such as a worn model's dressing, can tell whose it is.
      figure.root.name = id;
      figure.root.traverse((o) => this.lightUp(o));
      this.actors.set(id, figure);
      this.scene.add(figure.root);
    }
    figure.seen = this.frame;
    figure.root.position.set(x, pose.lift ?? 0, y);
    if (facingX || facingY) figure.root.rotation.y = Math.atan2(facingX, facingY);
    figure.hold(pose.holding ?? null);
    figure.wear(pose.wearing ?? NOTHING_WORN);
    figure.pose(pose);
    figure.setLookOf(pose.flash, pose.fade);
  }

  /**
   * Where an actor's bone named `bone` is, such as a hand something comes out of, in tiles along the ground (`x`, `y`)
   * and up (`h`), as of the last frame drawn; false if the actor isn't shown or has no such bone.
   */
  actorBone(id: string, bone: string, out: { x: number; y: number; h: number }): boolean {
    const figure = this.actors.get(id);
    if (!figure?.bonePosition(bone, this.boneAt)) return false;
    out.x = this.boneAt.x;
    out.y = this.boneAt.z;
    out.h = this.boneAt.y;
    return true;
  }

  /**
   * An actor's bone named `bone` as a transform into the world, in the scene's own axes (`y` up), as of the last frame
   * drawn, into `out`, for placing something on the part the bone carries, turning and tilting with it; false if the
   * actor isn't shown or has no such bone.
   */
  actorBoneMatrix(id: string, bone: string, out: THREE.Matrix4): boolean {
    return this.actors.get(id)?.boneMatrix(bone, out) ?? false;
  }

  /** Plays a one-off clip on an actor, by the game's name for it (`ActorFigure.play`). */
  playActor(id: string, name: string, seconds?: number, options?: { clip?: string; yields?: boolean }): void {
    this.actors.get(id)?.play(name, seconds, options);
  }

  /** Stretches the one-off clip playing on an actor so the rest of it lasts `seconds` (`ActorFigure.retime`). */
  retimeActor(id: string, seconds: number): void {
    this.actors.get(id)?.retime(seconds);
  }

  /** Removes every actor's figure, for example when a different level is shown. */
  clearActors(): void {
    for (const figure of this.actors.values()) this.removeFigure(figure);
    this.actors.clear();
  }

  private removeFigure(figure: ActorFigure): void {
    this.scene.remove(figure.root);
    figure.dispose();
  }

  /** Where a world point, `height` tiles above the ground, appears on screen. Writes into `out`. */
  screenPosition(x: number, y: number, height: number, out: Vec2): Vec2 {
    this.projected.set(x, height, y).project(this.camera);
    out.x = ((this.projected.x + 1) / 2) * this.width;
    out.y = ((1 - this.projected.y) / 2) * this.height;
    return out;
  }

  /** Draw calls and triangles in the last frame, for the debug overlay. */
  stats(): { calls: number; triangles: number } {
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
  }

  /** Shakes the view, 1 at full strength, as far as the camera look's `shake` allows. */
  shake(amount: number): void {
    this.rig.shake(amount);
    for (const listener of this.shakeListeners) listener(amount);
  }

  /** Calls `listener` with each shake's amount, for a game to follow shakes with something of its own, such as rumble. */
  onShake(listener: (amount: number) => void): void {
    this.shakeListeners.push(listener);
  }

  /** Pushes the view `tiles` along (`dx`, `dy`) on the ground at once, easing back over `seconds` (`CameraRig.kick`). */
  kick(dx: number, dy: number, tiles: number, seconds: number): void {
    this.rig.kick(dx, dy, tiles, seconds);
  }

  /** Draws the view `amount` bigger at once, easing back over `seconds` (`CameraRig.punchIn`). */
  punchIn(amount: number, seconds: number): void {
    this.rig.punchIn(amount, seconds);
  }

  /**
   * What's under a screen position: a structure (by its index in the level), with the point on the ground it hides
   * there, or else a point on the ground.
   */
  pick(screenX: number, screenY: number): { structure: number; ground: Vec2 | null } | { ground: Vec2 } | null {
    this.ndc.set((screenX / this.width) * 2 - 1, -(screenY / this.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.structures, true)[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.structureIndex === undefined) o = o.parent;
      if (o) return { structure: o.userData.structureIndex as number, ground: this.groundPointAt(screenX, screenY) };
    }
    const ground = this.groundPointAt(screenX, screenY);
    return ground ? { ground } : null;
  }

  showMarker(x: number, y: number, colour: number): void {
    this.marker.position.set(x, 0.02, y);
    this.marker.material.color.set(colour);
    this.markerAge = 0;
  }

  /** Moves the camera towards a point, easing in; `snap` jumps straight there, for example on entering a level. */
  follow(x: number, y: number, frameSeconds: number, snap = false): void {
    this.rig.follow(x, y, frameSeconds, snap);
  }

  /**
   * Dims the light the viewer carries to `share` (0, out, to 1) of the mood's brightness, for a game whose viewer's light
   * changes with them, such as one that goes out when they fall.
   */
  dimViewerLight(share: number): void {
    this.viewerLightShare = share;
    this.viewerLight.intensity = this.viewerLightIntensity * share;
  }

  /** Moves the light the viewer carries to where they stand. */
  lightViewer(x: number, y: number): void {
    this.viewerLight.position.set(x, this.viewerLightHeight, y);
    this.lightMap.setViewer(x, y);
  }

  render(seconds: number, frameSeconds: number): void {
    if (this.warmUpPending) this.warmUp();
    this.placeCamera(frameSeconds);
    for (const thing of this.animated) thing.update(seconds, frameSeconds);
    this.updateLightMap(seconds);
    this.updateMarker(frameSeconds);
    this.effects.update(frameSeconds);
    this.spatter.update(frameSeconds);
    this.removeUnseenActors();
    for (const figure of this.actors.values()) figure.update(frameSeconds);
    this.renderer.render(this.scene, this.camera);
    this.frame++;
  }

  /**
   * Compiles the shaders a level can need before play, so the first fireball, explosion or fading corpse doesn't
   * stall a frame mid-fight while the GPU compiles them. Effects are briefly shown and actors briefly see-through
   * (a dying actor's fade uses a different shader) for the compile only.
   */
  private warmUp(): void {
    this.warmUpPending = false;
    this.effects.setAllVisible(true);
    this.spatter.setAllVisible(true);
    for (const thing of this.animated) thing.setAllVisible?.(true);
    for (const figure of this.actors.values()) figure.setLookOf(0, 0.5);
    this.renderer.compile(this.scene, this.camera);
    // Textures are sent to the GPU the first time they're drawn; a level's and every model's go now, so a big one
    // doesn't stall the frame it first comes into view, such as an actor arriving mid-fight.
    const textures = new Set(this.models.textures());
    this.scene.traverse((o) => texturesOf(o, textures));
    for (const texture of textures) this.renderer.initTexture(texture);
    for (const figure of this.actors.values()) figure.setLookOf(0, 1);
    this.renderer.compile(this.scene, this.camera);
    this.effects.setAllVisible(false);
    this.spatter.setAllVisible(false);
    for (const thing of this.animated) thing.setAllVisible?.(false);
  }

  private removeUnseenActors(): void {
    for (const [id, figure] of this.actors) {
      if (figure.seen === this.frame) continue;
      this.removeFigure(figure);
      this.actors.delete(id);
    }
  }

  /** The ground point under a screen position, in tiles. */
  private groundPointAt(screenX: number, screenY: number): Vec2 | null {
    this.ndc.set((screenX / this.width) * 2 - 1, -(screenY / this.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, this.hit) ? { x: this.hit.x, y: this.hit.z } : null;
  }

  private placeCamera(frameSeconds: number): void {
    this.rig.place(this.camera, this.cameraDistance, this.pixelsPerUnit, frameSeconds);
    const { target } = this.rig;
    this.moon.position.copy(target).add(this.moonOffset);
    this.moon.target.position.copy(target);
  }

  /** Adds something a game draws itself, such as its own effects, to the scene for good. */
  add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  /** Moves something a game draws itself every frame from now on, before the frame's lights are drawn. */
  animate(thing: Animated): void {
    this.animated.push(thing);
  }

  /** Draws every level light, with its flicker, and this frame's extra glows into the light map. */
  private updateLightMap(seconds: number): void {
    this.lightMap.begin();
    const { reach, strength, flicker } = this.look.glows;
    for (const l of this.levelLights) {
      this.glowColour.set(this.look.lightColour(l.colour));
      this.lightMap.add(l.x, l.y, l.radius * reach * flickerOf(l, seconds, flicker), this.glowColour, l.intensity * strength);
    }
    for (const g of this.extraGlows) this.lightMap.add(g.x, g.y, g.radius, g.colour, g.intensity);
    this.extraGlows.length = 0;
    this.lightMap.render(this.renderer);
  }

  private updateMarker(frameSeconds: number): void {
    this.markerAge += frameSeconds;
    const { seconds, growth } = this.look.effects.marker;
    const t = this.markerAge / seconds;
    this.marker.visible = t < 1;
    if (t < 1) {
      this.marker.material.opacity = 1 - t;
      this.marker.scale.setScalar(1 + t * (growth - 1));
    }
  }

  /** How lit each tile of a level and its surroundings is, by how far it lies from the playable world. */
  private shadeOf(level: Level, surroundings: Surroundings) {
    const area = shadeArea(level.map, surroundings.margin);
    const inside = (tx: number, ty: number) =>
      level.structures.some((s) => tx >= s.x && ty >= s.y && tx < s.x + s.width && ty < s.y + s.depth);
    return { values: playDistances(level.map, area, inside).map((d) => shadeAt(d, surroundings)), ...area };
  }

  /**
   * Ground tiles, except under walls drawn as panels, where the room ends at the panel. With surroundings, the ground
   * carries on under the walls too, and past the map's edges.
   */
  private buildGround(
    level: Level, walls: ReadonlySet<number> = new Set(), surroundings: Surroundings | null = null, holes: ReadonlySet<number> = new Set(),
  ): THREE.Mesh {
    const { map } = level;
    const margin = surroundings?.margin ?? 0;
    const kindAt = (tx: number, ty: number): number => {
      const i = clamp(ty, 0, map.height - 1) * map.width + clamp(tx, 0, map.width - 1);
      if (surroundings?.ground !== undefined) return map.ground[i] || surroundings.ground;
      const onMap = tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
      return !onMap || walls.has(map.prop[i]!) || holes.has(i) ? 0 : map.ground[i]!;
    };
    const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(tile, new THREE.MeshLambertMaterial(), (map.width + margin * 2) * (map.height + margin * 2));
    const matrix = new THREE.Matrix4();
    const colour = new THREE.Color();
    let n = 0;
    for (let ty = -margin; ty < map.height + margin; ty++) {
      for (let tx = -margin; tx < map.width + margin; tx++) {
        const kind = kindAt(tx, ty);
        if (!kind) continue;
        matrix.makeTranslation(tx + 0.5, 0, ty + 0.5);
        mesh.setMatrixAt(n, matrix);
        mesh.setColorAt(n, colour.set(this.look.groundColour(kind, tx, ty, level.id)));
        n++;
      }
    }
    mesh.count = n;
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Walls from the look's kit along the edges where wall tiles meet the floor, if the look draws walls. Returns the
   * walls and the prop kinds they stand in for. Until the panel has loaded there are none, and if it never does, each
   * wall tile facing the floor is an error marker.
   */
  private buildWalls(level: Level): { meshes: THREE.InstancedMesh[]; kinds: ReadonlySet<number> } | null {
    const look = this.look.walls?.(level.id);
    if (!look) return null;
    const kinds = new Set(look.props);
    const panel = this.models.get(look.panel);
    if (panel) return { meshes: this.buildKitWalls(level, look, panel, kinds), kinds };
    if (!this.models.loaded) return { meshes: [], kinds };
    const { map } = level;
    const isWall = isWallTile(map, kinds);
    const tiles: Vec2[] = [];
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        if (isWall(tx, ty) && wallFaces(map, isWall, tx, ty).length) tiles.push({ x: tx + 0.5, y: ty + 0.5 });
      }
    }
    return { meshes: tiles.length ? [errorMarkers(tiles, WALL_MARKER)] : [], kinds };
  }

  /** The crown along the top of the back walls: each piece picks a model and shares its wall panel's placement and fit. */
  private buildCrown(look: WallLook, fit: THREE.Matrix4, backs: readonly THREE.Matrix4[]): THREE.InstancedMesh[] {
    const crowns = (look.crown ?? []).map((name) => (name === null ? undefined : this.models.get(name)));
    const placements = crowns.map(() => [] as THREE.Matrix4[]);
    const at = new THREE.Vector3();
    for (const placement of backs) {
      at.setFromMatrixPosition(placement);
      const pick = Math.floor(hash2(Math.floor(at.x * 2), Math.floor(at.z * 2), 47) * crowns.length);
      if (crowns[pick]) placements[pick]!.push(placement);
    }
    return crowns.flatMap((template, i) => (template && placements[i]!.length ? instancedModel(template, fit, placements[i]!) : []));
  }

  /**
   * Walls from a modular kit, each piece in the kit's own frame: a straight panel's face stands on the edge of its
   * cell, `kit.cell` units long, and a corner piece is an L across one cell, so the pieces meet as the kit was made to.
   * Walls between the room and the camera face the room like the rest; with a cutaway they turn see-through round the
   * viewer.
   */
  private buildKitWalls(level: Level, look: WallLook, panel: ModelTemplate, kinds: ReadonlySet<number>): THREE.InstancedMesh[] {
    const { map } = level;
    const { kit } = look;
    const isWall = isWallTile(map, kinds);
    // Openings in a wall's line, between wall tiles: doorways, and anything solid set into it, such as a statue or a pillar.
    const isOpening = (tx: number, ty: number) => {
      if (isWall(tx, ty)) return false;
      const doorway = level.portals.some((p) => p.tx === tx && p.ty === ty);
      if (!doorway && !map.solid[tileIndex(map, tx, ty)]) return false;
      const wallAt = (x: number, y: number) => inBounds(map, x, y) && isWall(x, y);
      return (wallAt(tx - 1, ty) && wallAt(tx + 1, ty)) || (wallAt(tx, ty - 1) && wallAt(tx, ty + 1));
    };
    const { panels, corners, openings } = kitWalls(map, isWall, look.span, isOpening);
    const k = look.span / kit.cell;
    const scale = new THREE.Matrix4().makeScale(k, k, k);
    const straight = (p: { x: number; y: number; facing: Vec2 }) => new THREE.Matrix4()
      .makeTranslation(p.x, 0, p.y)
      .multiply(new THREE.Matrix4().makeRotationY(Math.atan2(-p.facing.y, p.facing.x)))
      .multiply(scale)
      .multiply(new THREE.Matrix4().makeTranslation(kit.cell / 2, 0, 0));
    // Both kinds of corner piece have their corner a cell back from the origin and arms running along +x and +z; an inner
    // piece's walls face in between its arms, an outer one's out. Moved a cell over, they're turned to run along `arms`.
    const turnOf = (c: KitCorner) => KIT_CORNER_TURN[`${c.arms.x},${c.arms.y}`]!;
    // Whether the arm along the piece's own x (or else its z) lies on a front wall, once the piece is turned into place.
    const armIsFront = (c: KitCorner, pieceX: boolean) => {
      const runsAlongMapX = Math.abs(Math.cos(turnOf(c))) > 0.5 === pieceX;
      return runsAlongMapX ? c.front.alongX : c.front.alongY;
    };
    const cornerAt = (c: KitCorner) => new THREE.Matrix4()
      .makeTranslation(c.x, 0, c.y)
      .multiply(new THREE.Matrix4().makeRotationY(turnOf(c)))
      .multiply(scale)
      .multiply(new THREE.Matrix4().makeTranslation(kit.cell, 0, kit.cell));
    const pieces: Array<{ template: ModelTemplate | undefined; placements: THREE.Matrix4[]; front: boolean }> = [];
    for (const front of [false, true]) {
      pieces.push({ template: panel, placements: panels.filter((p) => p.front === front).map(straight), front });
    }
    // A corner's two arms are placed apart, so the one along a front wall cuts away and the one along a back wall doesn't.
    for (const inner of [true, false]) {
      const arms = this.cornerArmsOf(inner ? kit.inner : kit.outer);
      for (const alongX of [true, false]) {
        for (const front of [false, true]) {
          const placements = corners.filter((c) => c.inner === inner && armIsFront(c, alongX) === front).map(cornerAt);
          pieces.push({ template: arms && (alongX ? arms.alongX : arms.alongZ), placements, front });
        }
      }
    }
    this.lightMap.setCutaway(look.cutaway ?? null, { x: this.viewDirection.x, y: this.viewDirection.z });
    const meshes = pieces.flatMap(({ template, placements, front }) => {
      if (!template || !placements.length) return [];
      const made = instancedModel(template, new THREE.Matrix4(), placements);
      if (front && look.cutaway) for (const mesh of made) mesh.userData.cutaway = true;
      return made;
    });
    const partitionKinds = new Set(look.partitions ?? []);
    const isPartition = (tx: number, ty: number) => partitionKinds.has(map.prop[tileIndex(map, tx, ty)]!);
    const inner = kitPartitions(map, isPartition, isWall, look.span);
    const doorways = openings.filter((o) => level.portals.some((p) => p.tx === o.tx && p.ty === o.ty));
    // A doorway in a front wall cuts away with it, rather than standing alone round the viewer.
    const inFront = (o: KitOpening) => o.facing.x < 0 || o.facing.y < 0;
    return [
      ...meshes,
      ...this.buildCrown(look, new THREE.Matrix4(), panels.filter((p) => !p.front).map(straight)),
      ...instancedModel(panel, new THREE.Matrix4(), inner.panels.map(straight)),
      ...this.kitDoors(kit, [...doorways.filter((d) => !inFront(d)), ...inner.doorways], k),
      ...this.kitDoors(kit, doorways.filter(inFront), k).map((mesh) => {
        if (look.cutaway) mesh.userData.cutaway = true;
        return mesh;
      }),
      ...(look.fixtures ?? []).flatMap((f) => this.buildFixtures(level, f, isWall, k)),
    ];
  }

  private cornerArmsOf(name: string): ReturnType<typeof cornerArms> | undefined {
    const template = this.models.get(name);
    if (!template) return undefined;
    let arms = this.cornerArmsByModel.get(name);
    if (!arms) this.cornerArmsByModel.set(name, (arms = cornerArms(template)));
    return arms;
  }

  /**
   * A door frame in each doorway of kit walls, centred on the wall's line across its cell, as wide and tall as the
   * kit's frame at the kit's scale, so it reads as the way through.
   */
  private kitDoors(kit: WallLook['kit'], doorways: ReadonlyArray<{ x: number; y: number; facing: Vec2 }>, k: number): THREE.InstancedMesh[] {
    const frame = kit.door ? this.models.get(kit.door.name) : undefined;
    if (!frame || !kit.door || !doorways.length) return [];
    const size = modelSize(frame);
    const fit = fitMatrix(frame, { type: 'box', width: size.x * k, height: kit.door.height * k, depth: size.z * k });
    // The frame's width lies along its x, so it's turned a quarter more than a panel, to run along the wall.
    return instancedModel(frame, fit, doorways.map((o) => new THREE.Matrix4()
      .makeTranslation(o.x, 0, o.y)
      .multiply(new THREE.Matrix4().makeRotationY(Math.atan2(-o.facing.y, o.facing.x) + Math.PI / 2))));
  }

  private buildFixtures(level: Level, fixture: WallFixture, isWall: (tx: number, ty: number) => boolean, scale: number): THREE.InstancedMesh[] {
    const template = this.models.get(fixture.name);
    if (!template) return [];
    const { map } = level;
    const kinds = new Set(fixture.props);
    const placements: THREE.Matrix4[] = [];
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        if (!kinds.has(map.prop[tileIndex(map, tx, ty)]!)) continue;
        for (const face of wallFaces(map, isWall, tx, ty)) {
          if (face.front) continue;
          placements.push(new THREE.Matrix4()
            .makeTranslation(face.x, fixture.height, face.y)
            .multiply(new THREE.Matrix4().makeRotationY(Math.atan2(-face.facing.y, face.facing.x))));
        }
      }
    }
    const fit = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeRotationZ(fixture.tilt ?? 0))
      .multiply(new THREE.Matrix4().makeRotationY(fixture.turn ?? 0));
    return placements.length ? instancedModel(template, fit, placements) : [];
  }

  /** Scenery standing in the dark round a level, grouped by kind and drawn like props of that kind. */
  private buildScenery(level: Level, surroundings: Surroundings | null): THREE.InstancedMesh[] {
    const byKind = new Map<number, Vec2[]>();
    for (const piece of surroundings?.scenery ?? []) {
      let list = byKind.get(piece.prop);
      if (!list) byKind.set(piece.prop, (list = []));
      list.push(piece);
    }
    return [...byKind].flatMap(([kind, points]) => {
      const model = this.look.prop(kind, level.id)?.model;
      return model ? this.modelledProps(points, model, kind) : [];
    });
  }

  private buildProps(level: Level, skip: ReadonlySet<number> = new Set()): THREE.InstancedMesh[] {
    const { map } = level;
    const tilesByKind = new Map<number, number[]>();
    for (let i = 0; i < map.prop.length; i++) {
      const kind = map.prop[i]!;
      if (!kind || skip.has(kind) || !this.look.prop(kind, level.id)) continue;
      let list = tilesByKind.get(kind);
      if (!list) tilesByKind.set(kind, (list = []));
      list.push(i);
    }
    const meshes: THREE.InstancedMesh[] = [];
    for (const [kind, tiles] of tilesByKind) {
      const look = this.look.prop(kind, level.id)!;
      const points = tiles.map((i) => ({ x: (i % map.width) + 0.5, y: Math.floor(i / map.width) + 0.5 }));
      meshes.push(...(look.model ? this.modelledProps(points, look.model, kind) : [primitiveProps(points, look)]));
    }
    return meshes;
  }

  /**
   * Props drawn from models at `points`, each picking one of the variants and a turn from the map's stable hash of its
   * tile, so a level looks the same on every visit. A variant not loaded yet draws nothing, and one that never will is
   * an error marker.
   */
  private modelledProps(points: readonly Vec2[], model: ModelledProp['model'], salt: number): THREE.InstancedMesh[] {
    const variants = model.names.map((name) => this.models.get(name));
    const picked = variants.map(() => [] as Vec2[]);
    const placements = variants.map(() => [] as THREE.Matrix4[]);
    for (const p of points) {
      const tx = Math.floor(p.x);
      const ty = Math.floor(p.y);
      const v = Math.floor(hash2(tx, ty, 31 + salt) * variants.length);
      const turn = model.turn === 'random' ? hash2(tx, ty, 37 + salt) * Math.PI * 2 : (model.turn ?? 0);
      picked[v]!.push(p);
      placements[v]!.push(new THREE.Matrix4().makeTranslation(p.x, 0, p.y).multiply(new THREE.Matrix4().makeRotationY(turn)));
    }
    return variants.flatMap((template, v) => {
      if (!placements[v]!.length) return [];
      if (template) return instancedModel(template, fitMatrix(template, model.fit), placements[v]!);
      return this.models.loaded ? [errorMarkers(picked[v]!, PROP_MARKER)] : [];
    });
  }

  /** Tiles of the level's doorways set into a wall's line, between wall tiles, as indexes. */
  private doorwayTiles(level: Level, kinds: ReadonlySet<number>): Set<number> {
    const { map } = level;
    const wallAt = (x: number, y: number) => inBounds(map, x, y) && kinds.has(map.prop[tileIndex(map, x, y)]!) && map.solid[tileIndex(map, x, y)] === 1;
    return new Set(level.portals
      .filter((p) => (wallAt(p.tx - 1, p.ty) && wallAt(p.tx + 1, p.ty)) || (wallAt(p.tx, p.ty - 1) && wallAt(p.tx, p.ty + 1)))
      .map((p) => tileIndex(map, p.tx, p.ty)));
  }

  /** Floor models over the ground, except under walls drawn as panels and in doorways, like the ground itself. */
  private buildFloors(level: Level, walls: ReadonlySet<number> = new Set(), holes: ReadonlySet<number> = new Set()): THREE.InstancedMesh[] {
    const { map } = level;
    const byName = new Map<string, THREE.Matrix4[]>();
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        if (walls.has(map.prop[ty * map.width + tx]!) || holes.has(ty * map.width + tx)) continue;
        const name = this.look.floorModel?.(map.ground[ty * map.width + tx]!, level.id);
        if (!name || !this.models.get(name)) continue;
        let list = byName.get(name);
        if (!list) byName.set(name, (list = []));
        list.push(new THREE.Matrix4().makeTranslation(tx + 0.5, 0.001, ty + 0.5));
      }
    }
    return [...byName].flatMap(([name, placements]) => {
      const template = this.models.get(name)!;
      return instancedModel(template, fitMatrix(template, { type: 'width', width: 1 }), placements);
    });
  }

  /**
   * Each structure from its kit or its model. Until they have loaded it draws nothing, and if they never do, it's an
   * error marker over its lot.
   */
  private buildStructures(level: Level): THREE.Object3D[] {
    return level.structures.map((s, index) => {
      const look = this.look.structure(s.kind);
      const built = look.kit && kitBuilding(s, look.kit, this.models);
      if (built) {
        built.group.userData.structureIndex = index;
        this.levelLights.push(...built.lights);
        this.windowGlassOf.set(index, built.windowGlass);
        return built.group;
      }
      const group = new THREE.Group();
      group.position.set(s.x + s.width / 2, 0, s.y + s.depth / 2);
      group.userData.structureIndex = index;
      const template = look.model && this.models.get(look.model.name);
      if (template && look.model) {
        const { margin } = look.model;
        const fit = fitMatrix(template, { type: 'footprint', width: s.width + margin, depth: s.depth + margin }, look.model.rotation);
        for (const mesh of instancedModel(template, fit, [new THREE.Matrix4()])) group.add(mesh);
      } else if (this.models.loaded) {
        group.add(errorMarker({ width: s.width, height: Math.min(s.width, s.depth), depth: s.depth }));
      }
      return group;
    });
  }
}

/** Props of a primitive shape the game chose, one at each of `points`. */
function primitiveProps(points: readonly Vec2[], look: PrimitiveProp): THREE.InstancedMesh {
  const material = new THREE.MeshLambertMaterial({ color: look.colour, emissive: look.emissive ?? 0 });
  const mesh = new THREE.InstancedMesh(propGeometry(look), material, points.length);
  const matrix = new THREE.Matrix4();
  points.forEach((p, n) => mesh.setMatrixAt(n, matrix.makeTranslation(p.x, look.height / 2, p.y)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function propGeometry(look: PrimitiveProp): THREE.BufferGeometry {
  const { width: w, height: h } = look;
  switch (look.shape) {
    case 'box':
      return new THREE.BoxGeometry(w, h, w);
    case 'cylinder':
      return new THREE.CylinderGeometry(w / 2, w / 2, h, 12);
    case 'cone':
      return new THREE.ConeGeometry(w / 2, h, 8);
    case 'sphere':
      return new THREE.SphereGeometry(w / 2, 12, 8).scale(1, h / w, 1);
  }
}

/** Frees a level's own geometry and materials. Model geometry belongs to the model library and stays. */
function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh && o.userData.fromModel) {
      o.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) if (m.userData.ownCopy) m.dispose();
      return;
    }
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) m.dispose();
    }
  });
}
