import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { InstanceHandle } from "../../shared/bridge.ts";
import { startSize, type StartSize } from "../../shared/definitions.ts";
import { reportPlacingSize } from "../app/place.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { FILL_WIDTH, fillsWidth, INSTANCE_LAYOUT, knownToFill, rememberFill } from "../app/sizing.ts";
import { useStore, type Placing as PlacingState } from "../app/store.ts";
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
  const definition = useStore((state) => state.runtime.definitions.find((candidate) => candidate.id === placing.definition));
  const [fills, setFills] = useState(() => knownToFill(placing.definition, placing.state));
  const declared: StartSize = definition ? startSize(definition, placing.state) : {};
  const width = declared.width ?? (fills ? FILL_WIDTH : undefined);
  const props = useMemo(
    () => ({ component: placing.definition, ...(placing.state === undefined ? {} : { state: placing.state }), ...(placing.values ? { values: placing.values } : {}), ...(theme ? { theme } : {}) }),
    [placing.definition, placing.state, placing.values, theme],
  );
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  // One that names no width is looked at once it has drawn, as it would be on the board: if it takes the room it is given, it gets the width it would start at there.
  const widthKnown = useRef(declared.width !== undefined || fills !== undefined);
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
    let looked = widthKnown.current;
    const measure = () => {
      if (!looked) {
        const found = fillsWidth(element, frame);
        if (found === undefined) return;
        looked = true;
        rememberFill(placing.definition, placing.state, found);
        if (found) return setFills(true);
      }
      if (frame.offsetWidth > 0 && frame.offsetHeight > 0) reportPlacingSize({ w: frame.offsetWidth, h: frame.offsetHeight });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(frame);
    return () => {
      observer.disconnect();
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
    <div className="m-placing" data-held={placing.held} style={{ left: placing.x, top: placing.y, scale: String(zoom), "--m-zoom": zoom } as CSSProperties}>
      <div ref={box} className="m-placing-box" style={{ width: width ?? "max-content", height: declared.height }}>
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
