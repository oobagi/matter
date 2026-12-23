import { useCallback, useRef } from "react";
import { StickyNote } from "lucide-react";
import { toScreen } from "../../shared/geometry.ts";
import { closeOffer, takeOffer } from "../app/actions.ts";
import { arrowRoute, boxFinder } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { IconButton, Popover, Separator } from "../ui/index.ts";
import { SHAPE_OPTIONS } from "./kinds.ts";

/** How far past the point of the line the choices open. */
const PAST = 12;

/** The side of the point a line that arrives heading `angle` goes on to. */
function sideAhead(angle: number): "top" | "right" | "bottom" | "left" {
  const turn = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (turn < Math.PI / 4 || turn >= (Math.PI * 7) / 4) return "right";
  if (turn < (Math.PI * 3) / 4) return "bottom";
  if (turn < (Math.PI * 5) / 4) return "left";
  return "top";
}

/**
 * What goes at the end of a connector that was drawn off the side of something and let go on empty board:
 * a note or a shape, picked from a row just past its point. Escape, or a press anywhere else, takes the connector away again.
 */
export function Offer() {
  const offer = useStore((state) => state.offer);
  const items = useStore((state) => state.items);
  const camera = useStore((state) => state.camera);
  const point = useRef<HTMLSpanElement>(null);
  const giveUp = useCallback(() => closeOffer(true), []);
  if (!offer) return null;
  const arrow = items.find((item) => item.id === offer.arrow);
  const line = arrow?.type === "arrow" ? arrowRoute(arrow, boxFinder(items), measure) : undefined;
  const at = toScreen(camera, offer);
  const side = sideAhead(line?.endAngle ?? 0);
  return (
    <>
      <span ref={point} className="m-offer-point" style={{ left: at.x, top: at.y }} />
      <Popover open onClose={giveUp} anchor={point} label="Add at the end" size="compact" side={side} align="center" gap={PAST} follow={`${Math.round(at.x)} ${Math.round(at.y)}`}>
        <IconButton icon={StickyNote} label="Note" onClick={() => takeOffer("note")} />
        <Separator direction="vertical" />
        {SHAPE_OPTIONS.map((shape) => (
          <IconButton key={shape.value} icon={shape.icon} label={shape.label} onClick={() => takeOffer(shape.value)} />
        ))}
      </Popover>
    </>
  );
}
