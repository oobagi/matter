// Tells Matter where this app's components are. A plain object: nothing to install.
export default {
  // The file that exports the component definitions.
  components: "./src/components.tsx",
  // What the app's entry file loads for its effect: here, the stylesheet.
  setup: ["./src/index.css"],
};
