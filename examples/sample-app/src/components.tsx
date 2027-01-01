// This app's components, as Matter definitions. Each one is a plain object:
// a name, a group, controls to play with, a live `render`, and named states.
// One that takes other components inside it lists where in `slots`.
import type { ReactNode } from "react";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Composer } from "@/ui/Composer";
import { ConfirmDialog } from "@/ui/Dialog";
import { Field } from "@/ui/Field";
import { JOB_FILTERS, JOB_SORTS, JobList, type JobFilter, type JobSort } from "@/ui/JobList";
import { Menu } from "@/ui/Menu";
import { Select } from "@/ui/Select";
import { Sheet } from "@/ui/Sheet";
import { Stack, type Space } from "@/ui/Stack";
import { Switch } from "@/ui/Switch";
import { Text } from "@/ui/Text";
import { ToastButton } from "@/ui/Toast";
import { Tooltip } from "@/ui/Tooltip";
import { TopBar } from "@/ui/TopBar";

const kinds = ["primary", "secondary", "quiet"] as const;
const tones = ["neutral", "good", "warning"] as const;
const spaces = ["none", "small", "medium", "large"] as const;
const aligns = ["stretch", "start", "center", "end"] as const;
const justifies = ["start", "center", "end", "between"] as const;
const surfaces = ["none", "page", "card"] as const;
const widths = ["auto", "rail", "list"] as const;
const variants = ["title", "heading", "body", "small"] as const;
const textTones = ["default", "muted", "brand"] as const;
const sorts = ["Newest first", "Oldest first", "By customer"] as const;

/**
 * A prop at the value the component already starts from is left out. What
 * `render` returns is what an exported page says, so this keeps the page as
 * short as someone would have typed it.
 */
function unless<T>(value: T, start: T): T | undefined {
  return value === start ? undefined : value;
}

/** What a definition's `render` is handed after its values: a way to write one back, what was put in each slot, and where it is drawn. */
type Slots = Record<string, ReactNode>;
type Where = "board" | "details" | "tile";

interface StackValues {
  direction: "column" | "row";
  gap: Space;
  padding: Space;
  align: (typeof aligns)[number];
  justify: (typeof justifies)[number];
  surface: (typeof surfaces)[number];
  width: (typeof widths)[number];
  grow: boolean;
  fill: boolean;
}

export default [
  {
    name: "Button",
    group: "Controls",
    about: "The main action on a surface is primary. Everything else is secondary or quiet.",
    controls: {
      kind: { type: "select", options: kinds, value: "primary" },
      label: { type: "text", value: "Send quote" },
      disabled: { type: "toggle", value: false },
    },
    render: ({ kind, label, disabled }: { kind: (typeof kinds)[number]; label: string; disabled: boolean }) => (
      <Button kind={unless(kind, "primary")} disabled={unless(disabled, false)}>
        {label}
      </Button>
    ),
    states: [...kinds.map((kind) => ({ label: kind, node: <Button kind={kind}>Label</Button> })), { label: "Disabled", node: <Button disabled>Label</Button> }],
    props: { kind: "primary | secondary | quiet", disabled: "boolean", children: "the label" },
  },
  {
    name: "Badge",
    group: "Controls",
    about: "A status in one or two words.",
    controls: { tone: { type: "select", options: tones, value: "good" }, label: { type: "text", value: "Paid" } },
    render: ({ tone, label }: { tone: (typeof tones)[number]; label: string }) => <Badge tone={unless(tone, "neutral")}>{label}</Badge>,
    states: tones.map((tone) => ({ label: tone, node: <Badge tone={tone}>Label</Badge> })),
    props: { tone: "neutral | good | warning" },
  },
  {
    name: "Switch",
    group: "Controls",
    about: "Turns one thing on or off, at once.",
    controls: { checked: { type: "toggle", value: true }, label: { type: "text", value: "Text me new leads" } },
    // `set` writes a control back, so clicking the switch on the canvas switches it.
    render: ({ checked, label }: { checked: boolean; label: string }, set: (patch: { checked: boolean }) => void) => <Switch checked={checked} label={label} onChange={(next) => set({ checked: next })} />,
    states: [
      { label: "On", node: <Switch checked label="Label" onChange={() => {}} /> },
      { label: "Off", node: <Switch checked={false} label="Label" onChange={() => {}} /> },
    ],
    props: { checked: "boolean", label: "string", onChange: "(checked) => void" },
  },
  {
    name: "Field",
    group: "Forms",
    about: "One line of text with its label above.",
    // A field sits on a card in this app, so its tile and its examples are painted with the card's color, in light and in dark.
    background: "var(--color-card)",
    width: 320,
    controls: { label: { type: "text", value: "Email" }, placeholder: { type: "text", value: "you@example.com" } },
    render: ({ label, placeholder }: { label: string; placeholder: string }) => <Field label={label} placeholder={placeholder} />,
    states: [{ label: "Empty", width: 320, node: <Field label="Email" placeholder="you@example.com" /> }],
    props: { label: "string", placeholder: "string", value: "string", onChange: "(value) => void" },
  },
  {
    name: "Composer",
    group: "Forms",
    about: "Where a reply is written. It fills the box it is put in, so drag its edges to see it reflow.",
    background: "var(--color-card)",
    // No width: Matter sees that it takes the room it is given, and starts it at 480.
    // A height of 0 is no height of its own. In a column on a board, the edge under it drags the height in these steps.
    controls: { placeholder: { type: "text", value: "Write a reply" }, height: { type: "number", value: 0, min: 112, max: 480, step: 8 } },
    render: ({ placeholder, height }: { placeholder: string; height: number }) => <Composer placeholder={placeholder} height={unless(height, 0)} />,
    props: { placeholder: "string", height: "number of pixels" },
  },
  {
    name: "Card",
    group: "Layout",
    about: "Groups a few related things on a surface of its own.",
    width: 360,
    controls: { title: { type: "text", value: "Maple removal" }, body: { type: "text", value: "Quote sent Tuesday. No reply yet." }, action: { type: "toggle", value: true }, grow: { type: "toggle", value: false } },
    // Two places take components on a board: below the text, in place of the sample action, and along the bottom.
    slots: ["children", "footer"],
    render: ({ title, body, action, grow }: { title: string; body: string; action: boolean; grow: boolean }, _set: unknown, slots: Slots) => (
      <Card title={title} body={body} grow={unless(grow, false)} footer={slots.footer}>
        {slots.children ?? (action && <Button kind="secondary">Follow up</Button>)}
      </Card>
    ),
    states: [{ label: "No action", width: 360, node: <Card title="Maple removal" body="Quote sent Tuesday." /> }],
    props: { title: "string", body: "string", grow: "boolean", children: "anything below the text", footer: "actions along the bottom" },
  },
  {
    name: "Top Bar",
    group: "Layout",
    about: "The bar across the top of every screen.",
    width: 1440,
    controls: { title: { type: "text", value: "Sample app" } },
    render: ({ title }: { title: string }) => <TopBar title={title} />,
    props: { title: "string" },
  },
  {
    name: "Stack",
    group: "Layout",
    about: "Lays what is put in it out one after the other, down or across, with this app's own spacing. Screens are built from stacks.",
    controls: {
      direction: { type: "select", options: ["column", "row"], value: "column" },
      gap: { type: "select", options: spaces, value: "medium" },
      padding: { type: "select", options: spaces, value: "none" },
      align: { type: "select", options: aligns, value: "stretch" },
      justify: { type: "select", options: justifies, value: "start" },
      surface: { type: "select", options: surfaces, value: "none" },
      // The widths a column can be dragged to on a board. "auto" is no width of its own.
      width: { type: "select", options: widths, value: "auto" },
      grow: { type: "toggle", value: false },
      fill: { type: "toggle", value: false },
    },
    slots: ["children"],
    // On a board it holds what was put in it, and nothing until then. In its tile and its details it shows a sample.
    render: ({ direction, gap, padding, align, justify, surface, width, grow, fill }: StackValues, _set: unknown, slots: Slots, where: Where) => (
      <Stack direction={unless(direction, "column")} gap={unless(gap, "medium")} padding={unless(padding, "none")} align={unless(align, "stretch")} justify={unless(justify, "start")} surface={unless(surface, "none")} width={unless(width, "auto")} grow={unless(grow, false)} fill={unless(fill, false)}>
        {slots.children ??
          (where === "board" ? null : (
            <>
              <Badge tone="good">Paid</Badge>
              <Button kind="secondary">Follow up</Button>
            </>
          ))}
      </Stack>
    ),
    props: { direction: "column | row", gap: "none | small | medium | large", padding: "none | small | medium | large", align: "stretch | start | center | end", justify: "start | center | end | between", surface: "none | page | card", width: "auto | rail | list", grow: "boolean", fill: "boolean", children: "what it lays out" },
  },
  {
    name: "Text",
    group: "Layout",
    about: "Words in one of this app's type styles.",
    controls: { text: { type: "text", value: "Maple removal" }, variant: { type: "select", options: variants, value: "body" }, tone: { type: "select", options: textTones, value: "default" } },
    render: ({ text, variant, tone }: { text: string; variant: (typeof variants)[number]; tone: (typeof textTones)[number] }) => (
      <Text variant={unless(variant, "body")} tone={unless(tone, "default")}>
        {text}
      </Text>
    ),
    states: variants.map((variant) => ({ label: variant, node: <Text variant={variant}>Maple removal</Text> })),
    props: { variant: "title | heading | body | small", tone: "default | muted | brand", children: "the words" },
  },
  // A component built from the others. On a board it is one thing, and a double click goes in to look at the Text, the Select, the Buttons and the Cards it draws.
  {
    name: "Job List",
    group: "Lists",
    about: "The jobs that need an answer, newest first.",
    width: 360,
    controls: {
      title: { type: "text", value: "Inbox" },
      sort: { type: "select", options: JOB_SORTS, value: "Newest first" },
      filter: { type: "select", options: JOB_FILTERS, value: "All" },
      grow: { type: "toggle", value: false },
    },
    // `set` writes the choices back, so sorting or narrowing the list on the canvas does it.
    render: ({ title, sort, filter, grow }: { title: string; sort: JobSort; filter: JobFilter; grow: boolean }, set: (patch: { sort?: JobSort; filter?: JobFilter }) => void) => (
      <JobList title={title} sort={unless(sort, "Newest first")} filter={unless(filter, "All")} grow={unless(grow, false)} onSort={(next) => set({ sort: next })} onFilter={(next) => set({ filter: next })} />
    ),
    props: { title: "string", sort: "Newest first | Oldest first | By job", filter: "All | Unpaid | Booked", grow: "boolean", onSort: "(sort) => void", onFilter: "(filter) => void" },
  },
  // Things that open over the page. Each is opened the way a real app does it: on <body>, placed from the
  // window's corner, or in the browser's own top layer. Try them on a screen under Interact.
  {
    name: "Menu",
    group: "Overlays",
    about: "A button that opens a short list of actions under it.",
    controls: { label: { type: "text", value: "More" } },
    render: ({ label }: { label: string }) => <Menu label={label} items={["Duplicate", "Archive", "Delete"]} />,
    props: { label: "string", items: "string[]" },
  },
  {
    name: "Select",
    group: "Overlays",
    about: "A choice of one from a list that opens under it.",
    controls: { label: { type: "text", value: "Sort" }, value: { type: "select", options: sorts, value: "Newest first" } },
    // `set` writes the choice back, so picking one on the canvas picks it.
    render: ({ label, value }: { label: string; value: (typeof sorts)[number] }, set: (patch: { value: string }) => void) => <Select label={label} options={sorts} value={value} onChange={(next) => set({ value: next })} />,
    props: { label: "string", options: "string[]", value: "string", onChange: "(value) => void" },
  },
  {
    name: "Tooltip",
    group: "Overlays",
    about: "A few words about what the pointer is on.",
    // It is around a button in every card of the Job List. It is no part of one: a look inside goes from the Card straight to the Button.
    part: false,
    controls: { text: { type: "text", value: "Sends the quote by email" }, label: { type: "text", value: "Send" } },
    render: ({ text, label }: { text: string; label: string }) => (
      <Tooltip text={text}>
        <Button>{label}</Button>
      </Tooltip>
    ),
    props: { text: "string", children: "what it is about" },
  },
  {
    name: "Toast",
    group: "Overlays",
    about: "A button whose press is answered by a short message at the bottom of the window.",
    controls: { label: { type: "text", value: "Save" }, message: { type: "text", value: "Saved" } },
    render: ({ label, message }: { label: string; message: string }) => <ToastButton label={label} message={message} />,
    props: { label: "string", message: "string" },
  },
  {
    name: "Dialog",
    group: "Overlays",
    about: "A button that asks before it acts, in the middle of the window.",
    controls: { label: { type: "text", value: "Delete job" }, title: { type: "text", value: "Delete this job?" }, body: { type: "text", value: "The quote and its photos go with it." } },
    render: ({ label, title, body }: { label: string; title: string; body: string }) => <ConfirmDialog label={label} title={title} body={body} />,
    props: { label: "string", title: "string", body: "string" },
  },
  {
    name: "Sheet",
    group: "Overlays",
    about: "A button that opens a panel down the side of the window, over a shade that covers the rest.",
    controls: { label: { type: "text", value: "Filters" }, title: { type: "text", value: "Filters" } },
    render: ({ label, title }: { label: string; title: string }) => (
      <Sheet label={label} title={title}>
        <Switch checked label="Only unpaid" onChange={() => {}} />
      </Sheet>
    ),
    props: { label: "string", title: "string", children: "what the panel holds" },
  },
];
