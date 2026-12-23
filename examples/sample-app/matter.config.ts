// Tells Matter where this app's components are. A plain object: nothing to install.
export default {
  // The file that exports the component definitions.
  components: "./src/components.tsx",
  // What the app's entry file loads for its effect: here, the stylesheet.
  setup: ["./src/index.css"],
  // Draws each component on the surface it lives on, in its details and its tile.
  wrapper: "./src/matter-wrapper.tsx",
  // The app's themes, and the class that turns each one on. The first is the one a board starts in.
  themes: [
    { name: "Light", class: "" },
    { name: "Dark", class: "dark" },
  ],
  // The stylesheet that holds the design tokens, for the Tokens panel.
  tokens: "./src/tokens.css",
};
