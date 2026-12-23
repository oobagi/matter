// A second app to try Matter on, with plain CSS and a layout component that names things its own way.
export default {
  components: "./src/components.tsx",
  setup: ["./src/app.css"],
  // The component screens are laid out with. "flow" and its two values are found by name.
  // The rest is spelled out, because this app calls them something Matter would not guess.
  layout: {
    component: "Box",
    gap: "room",
    padding: "edge",
    align: { control: "cross", start: "near", center: "mid", end: "far", stretch: "wide" },
    justify: { control: "main", start: "near", center: "mid", end: "far" },
    grow: "rest",
    fill: "whole",
    // How wide a box is, in pixels. It starts at 0, which Matter reads as no width of its own.
    width: "span",
  },
};
