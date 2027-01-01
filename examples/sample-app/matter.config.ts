// Tells Matter where this app's components are. A plain object: nothing to install.
export default {
  // The folder the app's components are in. Each one a file exports is listed, with controls read from its props.
  components: "./src/ui",
  // The folder the app's own screens are in. Each is shown live on a board, and so is every draft in .matter/drafts.
  screens: "./src/screens",
  // What the app's entry file loads for its effect: here, the stylesheet.
  setup: ["./src/index.css"],
  // What goes around every component: the place for the app's providers.
  wrapper: "./src/matter-wrapper.tsx",
  // The app's themes, and the class that turns each one on. The first is the one a board starts in.
  themes: [
    { name: "Light", class: "" },
    { name: "Dark", class: "dark" },
  ],
  // The stylesheet that holds the design tokens, for the Tokens tab.
  tokens: "./src/tokens.css",
};
