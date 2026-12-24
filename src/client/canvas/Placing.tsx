import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { InstanceHandle } from "../../shared/bridge.ts";
import { startSize } from "../../shared/definitions.ts";
import { reportPlacingSize } from "../app/place.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { boardSize, fillsBox, INSTANCE_LAYOUT, knownLook, rememberLook } from "../app/sizing.ts";
import { get, useStore, type Placing as PlacingState } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";

const SLOT = "matter-placing";

/**
 * The component being placed, drawn the way one on the board is: by the
 * project's React, into an element in the page, shown here through a slot.
 * It is the size it will have on the board, at the board's zoom, with its
 * middle under the pointer, and it never takes the pointer itself.
 */
function Ghost({ host, placing }: { host: HTMLElement; placing: PlacingState }) {
  const box = useRef<HTMLDivElement>(null);
  const instance = useRef<HTMLDivElement>(undefined);
  const handle = useRef<InstanceHandle>(undefined);
  const zoom = useStore((state) => state.camera.z);
  const theme = useStore(currentBoardTheme);
  // While something would take it, it steps out of the way of the line that shows where.
  const taken = useStore((state) => state.overlay.taking);
  const definition = useStore((state) => state.runtime.definitions.find((candidate) => candidate.id === placing.definition));
  // Whether it has been looked at. Until it has, it is its own size; after, it is the size it will have on the board.
  const [looked, setLooked] = useState(() => definition !== undefined && knownLook(definition, placing.state) !== undefined);
  const size = (looked && definition && boardSize(definition, placing.state)) || {};
  const props = useMemo(
    () => ({ component: placing.definition, where: "board" as const, ...(placing.state === undefined ? {} : { state: placing.state }), ...(placing.values ? { values: placing.values } : {}), ...(theme ? { theme } : {}) }),
    [placing.definition, placing.state, placing.values, theme],
  );
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  // It is looked at once it has drawn, as it would be on the board: a side it takes the room on gets the size it would start at there.
  const lookedAtFirst = useRef(looked);
  useEffect(() => {
    const frame = box.current;
    if (!frame) return;
    const element = document.createElement("div");
    element.slot = SLOT;
    element.inert = true;
    element.style.cssText = `${INSTANCE_LAYOUT};width:100%;height:100%`;
    element.className = latest.current.theme?.class ?? "";
    instance.current = element;
    host.append(element);
    const stopWaiting = whenRuntime(() => {
      handle.current = getRuntime()?.mount(element, latest.current, { onChange: () => {}, onStatus: () => {} });
    });
    let seen = lookedAtFirst.current;
    const measure = () => {
      if (!seen) {
        const info = get().runtime.definitions.find((candidate) => candidate.id === placing.definition);
        const found = info && fillsBox(element, frame, startSize(info, placing.state));
        if (!info || !found) return;
        seen = true;
        rememberLook(info, placing.state, found);
        setLooked(true);
        // It is about to take another size, and is measured again once it has.
        const start = boardSize(info, placing.state);
        if (start?.w !== undefined || start?.h !== undefined) return;
      }
      if (frame.offsetWidth > 0 && frame.offsetHeight > 0) reportPlacingSize({ w: frame.offsetWidth, h: frame.offsetHeight });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(frame);
    // One with no size of its own never changes size as it draws, so what it draws is watched for as well.
    const drew = new MutationObserver(measure);
    drew.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      drew.disconnect();
      stopWaiting();
      handle.current?.unmount();
      handle.current = undefined;
      instance.current = undefined;
      element.remove();
    };
  }, [host, placing.definition, placing.state]);

  useEffect(() => {
    handle.current?.update(props);
    if (instance.current) instance.current.className = props.theme?.class ?? "";
  }, [props]);

  return (
    <div className="m-placing" data-held={placing.held} data-taken={taken || undefined} style={{ left: placing.x, top: placing.y, scale: String(zoom), "--m-zoom": zoom } as CSSProperties}>
      <div ref={box} className="m-placing-box" style={{ width: size.w ?? "max-content", height: size.h }}>
        <slot name={SLOT} />
      </div>
    </div>
  );
}

/** What is on its way to the board. */
export function Placing({ host }: { host: HTMLElement }) {
  const placing = useStore((state) => state.placing);
  if (!placing) return null;
  return <Ghost key={`${placing.definition}\u0000${placing.state ?? ""}`} host={host} placing={placing} />;
}
