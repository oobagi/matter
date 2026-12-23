/**
 * Components inside pages and inside other components: which things take
 * them, what is under the pointer among them, and where a drop would go.
 * `shared/tree.ts` has the rules; this is the part that reads the board and
 * the screen.
 */
import { isPage, type Item } from "../../shared/board.ts";
import type { Point } from "../../shared/geometry.ts";
import { hasPoint } from "../../shared/geometry.ts";
import { deepOrder, dropAt, FIRST_SLOT, heldTrees, type Drop, type TreeNode } from "../../shared/tree.ts";
import { boundsOf, everyBox, hasPlace } from "./items.ts";
import { get, measure, sitsInRow } from "./store.ts";

const PAGE_SLOTS: readonly string[] = [FIRST_SLOT];
/** How near the end of a container, on screen, a drop still goes beside it and not into it. */
const EDGE_REACH = 8;

/**
 * The slots of something components can be put in: one with no name for a
 * page, and its definition's for a live component that lists any. Nothing,
 * for what holds none. A component held in one of its states is a fixed
 * picture, and takes nothing.
 */
export function slotsFor(item: Item | undefined): readonly string[] | undefined {
  if (isPage(item)) return PAGE_SLOTS;
  if (item?.type !== "component" || item.state !== undefined) return undefined;
  const slots = get().runtime.definitions.find((definition) => definition.id === item.component)?.slots;
  return slots && slots.length > 0 ? slots : undefined;
}

/** True for something components can be put in. */
export function takesComponents(item: Item): boolean {
  return slotsFor(item) !== undefined;
}

/** The deepest thing `root` holds that is under a point of the board. */
export function heldAt(root: string, point: Point): string | undefined {
  const { items } = get();
  const top = items.find((item) => item.id === root);
  if (!top || top.type === "arrow") return undefined;
  return deepOrder(items, [top]).findLast((item) => item.id !== root && hasPlace(item, measure) && hasPoint(boundsOf(item, measure), point))?.id;
}

/** Where `moving` would go if it were let go at a point of the board, or nothing when it would land on the board itself. */
export function dropUnder(point: Point, moving: ReadonlySet<string>): Drop | undefined {
  const { items, camera } = get();
  return dropAt(items, point, moving, {
    order: everyBox(items),
    boxOf: (item) => (hasPlace(item, measure) ? boundsOf(item, measure) : undefined),
    slotsOf: slotsFor,
    inRow: sitsInRow,
    edge: EDGE_REACH / camera.z,
  });
}

const kept = new Map<string, { key: string; tree: Record<string, TreeNode[]> }>();

/**
 * What each thing on the board holds, for the project's React to draw. A
 * tree is the very same object from one change of the board to the next
 * unless it is what changed, so a drag elsewhere draws no page again.
 */
export function keptTrees(items: readonly Item[]): Map<string, Record<string, TreeNode[]>> {
  const trees = heldTrees(items);
  for (const id of kept.keys()) if (!trees.has(id)) kept.delete(id);
  for (const [id, tree] of trees) {
    const key = JSON.stringify(tree);
    const before = kept.get(id);
    if (before?.key === key) trees.set(id, before.tree);
    else kept.set(id, { key, tree });
  }
  return trees;
}
