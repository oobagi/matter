// What Matter shows of this app: each component, the controls to play with, and how to draw it.
import type { ReactNode } from "react";
import { Box, Entry, Label, Pill } from "./ui";

const flows = ["down", "across"] as const;
const crosses = ["near", "mid", "far", "wide"] as const;
const mains = ["near", "mid", "far", "apart"] as const;
const tones = ["plain", "sunk", "raised"] as const;
const sizes = ["small", "normal", "large"] as const;

interface BoxValues {
  flow: (typeof flows)[number];
  room: number;
  edge: number;
  cross: (typeof crosses)[number];
  main: (typeof mains)[number];
  rest: boolean;
  whole: boolean;
  span: number;
  tone: (typeof tones)[number];
}

export default [
  {
    name: "Box",
    group: "Layout",
    about: "Runs what is put in it down or across. Every screen here is boxes in boxes.",
    controls: {
      flow: { type: "select", options: flows, value: "down" },
      room: { type: "number", value: 8, min: 0, max: 48, step: 4 },
      edge: { type: "number", value: 0, min: 0, max: 48, step: 4 },
      cross: { type: "select", options: crosses, value: "wide" },
      main: { type: "select", options: mains, value: "near" },
      rest: { type: "toggle", value: false },
      whole: { type: "toggle", value: false },
      span: { type: "number", value: 0, min: 80, max: 640, step: 8 },
      tone: { type: "select", options: tones, value: "plain" },
    },
    slots: ["children"],
    render: ({ flow, room, edge, cross, main, rest, whole, span, tone }: BoxValues, _set: unknown, slots: Record<string, ReactNode>, where: string) => (
      <Box flow={flow} room={room} edge={edge} cross={cross} main={main} rest={rest} whole={whole} span={span} tone={tone}>
        {slots.children ??
          (where === "board" ? null : (
            <>
              <Pill strong>Save</Pill>
              <Pill>Cancel</Pill>
            </>
          ))}
      </Box>
    ),
    props: { flow: "down | across", room: "number", edge: "number", cross: "near | mid | far | wide", main: "near | mid | far | apart", rest: "boolean", whole: "boolean", span: "number of pixels, 0 for none", tone: "plain | sunk | raised" },
  },
  {
    name: "Label",
    group: "Words",
    about: "A line of words in one of three sizes.",
    controls: { text: { type: "text", value: "Orders" }, size: { type: "select", options: sizes, value: "normal" } },
    render: ({ text, size }: { text: string; size: (typeof sizes)[number] }) => <Label size={size}>{text}</Label>,
    states: sizes.map((size) => ({ label: size, node: <Label size={size}>Orders</Label> })),
    props: { size: "small | normal | large", children: "the words" },
  },
  {
    name: "Pill",
    group: "Controls",
    about: "A button. The strong one is the main thing to do.",
    controls: { label: { type: "text", value: "Save" }, strong: { type: "toggle", value: false }, rest: { type: "toggle", value: false } },
    render: ({ label, strong, rest }: { label: string; strong: boolean; rest: boolean }) => (
      <Pill strong={strong} rest={rest}>
        {label}
      </Pill>
    ),
    states: [
      { label: "Plain", node: <Pill>Save</Pill> },
      { label: "Strong", node: <Pill strong>Save</Pill> },
    ],
    props: { strong: "boolean", rest: "boolean: takes the room left in its box", children: "the label" },
  },
  {
    name: "Entry",
    group: "Lists",
    about: "One row of a list: a title and a note under it.",
    width: 240,
    controls: { title: { type: "text", value: "Order 1042" }, note: { type: "text", value: "Packed, waiting for pickup" } },
    render: ({ title, note }: { title: string; note: string }) => <Entry title={title} note={note} />,
    props: { title: "string", note: "string" },
  },
];
