// This app's components, as Matter definitions. Each one is a plain object:
// a name, a group, controls to play with, a live `render`, and named states.
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Composer } from "@/ui/Composer";
import { Field } from "@/ui/Field";
import { Switch } from "@/ui/Switch";
import { TopBar } from "@/ui/TopBar";

const kinds = ["primary", "secondary", "quiet"] as const;
const tones = ["neutral", "good", "warning"] as const;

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
      <Button kind={kind} disabled={disabled}>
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
    render: ({ tone, label }: { tone: (typeof tones)[number]; label: string }) => <Badge tone={tone}>{label}</Badge>,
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
    // This app's own field, read by src/matter-wrapper.tsx: in its details and its tile, show it on the page's color.
    surface: "page",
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
    surface: "page",
    // No width: Matter sees that it takes the room it is given, and starts it at 480.
    controls: { placeholder: { type: "text", value: "Write a reply" } },
    render: ({ placeholder }: { placeholder: string }) => <Composer placeholder={placeholder} />,
    props: { placeholder: "string" },
  },
  {
    name: "Card",
    group: "Layout",
    about: "Groups a few related things on a surface of its own.",
    surface: "page",
    width: 360,
    controls: { title: { type: "text", value: "Maple removal" }, body: { type: "text", value: "Quote sent Tuesday. No reply yet." }, action: { type: "toggle", value: true } },
    render: ({ title, body, action }: { title: string; body: string; action: boolean }) => (
      <Card title={title} body={body}>
        {action && <Button kind="secondary">Follow up</Button>}
      </Card>
    ),
    states: [{ label: "No action", width: 360, node: <Card title="Maple removal" body="Quote sent Tuesday." /> }],
    props: { title: "string", body: "string", children: "anything below the text" },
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
];
