/**
 * How large a thing would be drawn at each of its named sizes. Only the
 * project's own CSS knows what "rail" comes to, so each size is drawn: in a
 * copy of what the thing is in, with the one value changed, where nobody
 * sees it. Nothing is written to the board for it and nothing on the board
 * is drawn again, so an edge can show where it would stop before it moves.
 */
import type { ComponentItem, Item } from "../../shared/board.ts";
import { heldSelector, type InstanceCallbacks, type TreeCallbacks } from "../../shared/bridge.ts";
import type { SizedSide } from "../../shared/layout.ts";
import { sizePatch, type Sizing } from "../../shared/size.ts";
import { heldTrees, rootOf, type TreeNode } from "../../shared/tree.ts";
import { withValues } from "../app/layout.ts";
import { getRuntime } from "../app/runtime.ts";
import { get, measure } from "../app/store.ts";
import { currentBoardTheme, themeFinder } from "../app/themes.ts";
import { drawnBy } from "./held.ts";

/** How long a copy has to draw before its size is given up on. */
const PATIENCE_MS = 700;

/** What a copy says is said to nobody: it is never used, and what could not be drawn in it has no size. */
const QUIET_TREE: TreeCallbacks = { onChange: () => {}, onStatus: () => {} };
const QUIET: InstanceCallbacks = { onChange: () => {}, onStatus: () => {}, held: QUIET_TREE };

let probes = 0;

/** The tree with every id given a prefix, so the runtime keeps what the copy drew apart from what the board drew, and with the values of `target` changed. */
function copied(nodes: readonly TreeNode[], prefix: string, target: string, values: Record<string, unknown> | undefined): TreeNode[] {
  return nodes.map((node) => {
    const { values: own, slots, ...rest } = node;
    const next = node.id === target ? values : own;
    return {
      ...rest,
      id: prefix + node.id,
      ...(next ? { values: next } : {}),
      ...(slots ? { slots: Object.fromEntries(Object.entries(slots).map(([slot, list]) => [slot, copied(list, prefix, target, values)])) } : {}),
    };
  });
}

/** How large the marked thing is drawn along one side, or nothing while it is not drawn. */
function drawnSize(within: Element, id: string, side: SizedSide): number | undefined {
  const boxes: DOMRect[] = [];
  for (const marker of within.querySelectorAll(heldSelector(id))) drawnBy(marker, [], boxes);
  const drawn = boxes.filter((box) => box.width > 0 || box.height > 0);
  if (drawn.length === 0) return undefined;
  return side === "width" ? Math.max(...drawn.map((box) => box.right)) - Math.min(...drawn.map((box) => box.left)) : Math.max(...drawn.map((box) => box.bottom)) - Math.min(...drawn.map((box) => box.top));
}

export interface Probe {
  /** How large the thing is drawn with each value, in the board's own units. Nothing for a value it could not be drawn with. */
  sizes: Promise<{ value: string; size: number | undefined }[]>;
  /** Take the copies away. They are taken away by themselves once every size is known. */
  stop(): void;
}

/**
 * Draw the thing with each of `values` and say how large it came out along
 * `side`. `shadow` is Matter's own root, where the copies are given room,
 * and the copies themselves are in the page beside the real ones, where the
 * project's CSS applies.
 */
export function probeSizes(shadow: ShadowRoot, target: ComponentItem, sizing: Sizing, values: readonly string[]): Probe {
  const state = get();
  const runtime = getRuntime();
  const items: readonly Item[] = state.items;
  const rootId = rootOf(items, target.id);
  const root = items.find((item) => item.id === rootId);
  const held = heldTrees(items).get(rootId);
  const real = shadow.querySelector<HTMLElement>(`.m-item[data-item="${CSS.escape(rootId)}"]`);
  const drawn = shadow.host.querySelector<HTMLElement>(`:scope > [slot="${CSS.escape(`matter-${rootId}`)}"]`);
  if (!runtime || !held || !real || !drawn || (root?.type !== "frame" && root?.type !== "component")) return { sizes: Promise.resolve(values.map((value) => ({ value, size: undefined }))), stop: () => {} };

  const theme = themeFinder(items, state.info?.themes ?? [], currentBoardTheme(state), measure)(root);
  const cleanups: (() => void)[] = [];
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const cleanup of cleanups) cleanup();
  };

  const one = (value: string) =>
    new Promise<{ value: string; size: number | undefined }>((resolve) => {
      const patch = sizePatch(sizing, { kind: "named", value });
      if (!patch) return resolve({ value, size: undefined });
      probes += 1;
      const prefix = `probe${probes}:`;
      const slot = `matter-probe-${probes}`;
      // As large as the real one, at the corner of the window and not zoomed, so what the browser says is in the board's own units. Hidden, and out of the pointer's way.
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;left:0;top:0;display:block;visibility:hidden;opacity:0;pointer-events:none;z-index:-1";
      box.style.width = real.style.width;
      box.style.height = real.style.height;
      const live = document.createElement("div");
      live.style.cssText = "display:block;width:100%;height:100%";
      const place = document.createElement("slot");
      place.name = slot;
      live.append(place);
      box.append(live);
      const element = document.createElement("div");
      element.slot = slot;
      element.style.cssText = drawn.style.cssText;
      element.className = drawn.className;
      element.inert = true;
      shadow.append(box);
      shadow.host.append(element);

      const patched = withValues(target, patch).values;
      const slots = Object.fromEntries(Object.entries(held).map(([name, list]) => [name, copied(list, prefix, target.id, patched)]));
      const handle =
        root.type === "frame"
          ? runtime.mountTree(element, { nodes: Object.values(slots).flat(), ...(theme ? { theme } : {}) }, QUIET_TREE)
          : runtime.mount(element, { component: root.component, where: "board", ...(root.state === undefined ? {} : { state: root.state }), ...(root.values ? { values: root.values } : {}), ...(theme ? { theme } : {}), slots }, QUIET);

      let frame = 0;
      let done = false;
      const finish = (size: number | undefined) => {
        if (done) return;
        done = true;
        cancelAnimationFrame(frame);
        handle.unmount();
        element.remove();
        box.remove();
        resolve({ value, size });
      };
      cleanups.push(() => finish(undefined));
      const started = performance.now();
      let seen = false;
      const look = () => {
        const size = drawnSize(element, prefix + target.id, sizing.side);
        // The frame after it is first there, so the browser has laid out everything around it too.
        if (size !== undefined && seen) return finish(size);
        seen = size !== undefined;
        if (performance.now() - started > PATIENCE_MS) return finish(undefined);
        frame = requestAnimationFrame(look);
      };
      frame = requestAnimationFrame(look);
    });

  const sizes = Promise.all(values.map(one));
  void sizes.then(stop);
  return { sizes, stop };
}
