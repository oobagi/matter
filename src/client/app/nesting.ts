/**
 * Components inside pages and inside other components: which things hold
 * them, and what is under the pointer among them.
 * `shared/tree.ts` has the rules; this is the part that reads the board and
 * the screen.
 */
import { isBox, isPage, itemsById, type Item } from "../../shared/board.ts";
import { definitionsById } from "../../shared/definitions.ts";
import type { Point } from "../../shared/geometry.ts";
import { hasPoint } from "../../shared/geometry.ts";
import { clickPick, drillPick, floorOf, pathOf, pathsOf } from "../../shared/pick.ts";
import { deepOrder, FIRST_SLOT, heldTrees, isHeld, type TreeNode } from "../../shared/tree.ts";
import { boundsOf, hasPlace, lockedIn } from "./items.ts";
import { get, measure } from "./store.ts";

const PAGE_SLOTS: readonly string[] = [FIRST_SLOT];
/**
 * The slots of something components can be put in: one with no name for a
 * page, and its definition's for a live component that lists any. Nothing,
 * for what holds none. A component held in one of its states is a fixed
 * picture, and takes nothing.
 */
export function slotsFor(item: Item | undefined): readonly string[] | undefined {
  if (isPage(item)) return PAGE_SLOTS;
  if (item?.type !== "component" || item.state !== undefined) return undefined;
  const slots = definitionsById(get().runtime.definitions).get(item.component)?.slots;
  return slots && slots.length > 0 ? slots : undefined;
}

/** True for something components can be put in. */
export function takesComponents(item: Item): boolean {
  return slotsFor(item) !== undefined;
}

/** The deepest thing `root` holds that is under a point of the board. */
export function heldAt(root: string, point: Point): string | undefined {
  const { items } = get();
  const top = itemsById(items).get(root);
  if (!top || !isBox(top)) return undefined;
  // What is locked takes no press: the press is on what is behind it.
  const locked = lockedIn(items, measure);
  return deepOrder(items, [top]).findLast((item) => item.id !== root && !locked.has(item.id) && hasPlace(item, measure) && hasPoint(boundsOf(item, measure), point))?.id;
}

/**
 * What a press picks inside `root`, a page or a component on the board itself, when `deepest` is the deepest
 * thing of its under the pointer. A click picks the outer layer first and a double click goes one level in
 * (see `shared/pick.ts`). With `how` "deepest", the deepest thing whatever is selected. `root` itself, when the
 * press is on nothing it holds, or on the page behind its components.
 */
export function pickUnder(root: string, deepest: string | undefined, how: "click" | "drill" | "deepest"): string {
  if (how === "deepest") return deepest ?? root;
  const { items, selection } = get();
  const path = pathOf(items, deepest ?? root);
  if (path.length === 0) return root;
  const pick = how === "drill" ? drillPick : clickPick;
  const picked = pick(path, floorOf(items, path, takesComponents), pathsOf(items, selection)) ?? root;
  // A screen that is a file is one thing with its frame: a click on it picks the frame.
  return how === "click" && isFileScreen(items, root, picked) ? root : picked;
}

/** True when `id` is the file a screen's frame shows: the one thing `root` holds, and a screen by its definition. */
export function isFileScreen(items: readonly Item[], root: string, id: string): boolean {
  const item = itemsById(items).get(id);
  return item?.type === "component" && item.parent === root && definitionsById(get().runtime.definitions).get(item.component)?.screen !== undefined;
}

const kept = new Map<string, { key: string; tree: Record<string, TreeNode[]> }>();

/** What the trees were last made from: everything held, in order, and what kind of thing each holder of theirs is. */
let made: { held: readonly Item[]; holders: ReadonlyMap<string, string | undefined>; trees: Map<string, Record<string, TreeNode[]>> } | undefined;

/** What a holder is, as far as a tree goes by it: nothing when it is not there. */
function kindOf(item: Item | undefined): string | undefined {
  return item && (isHeld(item) ? "held" : item.type);
}

/**
 * What each thing on the board holds, for the project's React to draw. A
 * tree is the very same object from one change of the board to the next
 * unless it is what changed, so a drag elsewhere draws no page again. A
 * change to nothing that is held, as each step of a drag is, has the same
 * trees, and none of them is looked into.
 */
export function keptTrees(items: readonly Item[]): ReadonlyMap<string, Record<string, TreeNode[]>> {
  const held = items.filter(isHeld);
  const byId = itemsById(items);
  if (made && made.held.length === held.length && held.every((item, index) => item === made?.held[index]) && [...made.holders].every(([id, kind]) => kindOf(byId.get(id)) === kind)) return made.trees;
  const trees = heldTrees(items);
  made = { held, holders: new Map(held.map((item) => [item.parent, kindOf(byId.get(item.parent))])), trees };
  for (const id of kept.keys()) if (!trees.has(id)) kept.delete(id);
  for (const [id, tree] of trees) {
    const key = JSON.stringify(tree);
    const before = kept.get(id);
    if (before?.key === key) trees.set(id, before.tree);
    else kept.set(id, { key, tree });
  }
  return trees;
}
