import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { followZoom } from "./canvas/zoom.ts";
import styles from "./styles/index.css?inline";

/**
 * Matter's UI lives in a shadow root on one element that covers the page.
 * The shadow boundary is what keeps styles apart: the project's CSS cannot
 * style anything inside it, and Matter's CSS cannot style anything outside.
 * The project's components are drawn as children of this same element, in the
 * page itself, and shown through slots at their places on the canvas.
 */
const host = document.createElement("matter-root");
const shadow = host.attachShadow({ mode: "open" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);
shadow.adoptedStyleSheets = [sheet];
followZoom(shadow);

const mount = document.createElement("div");
mount.className = "m-app";
shadow.append(mount);
document.body.append(host);

// The page itself never scrolls; the canvas pans instead.
document.documentElement.style.overflow = "hidden";

createRoot(mount).render(<App host={host} />);
