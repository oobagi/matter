import { createRoot } from "react-dom/client";
import styles from "../client/styles/index.css?inline";
import { Home } from "./Home.tsx";
import own from "./home.css?inline";

/**
 * The hub's home page: every project it knows, their boards, and what is running. It is drawn with the same
 * stylesheet and the same controls as a board's page, in a shadow root like it, so the two cannot drift apart.
 */
const host = document.createElement("matter-root");
const shadow = host.attachShadow({ mode: "open" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles + own);
shadow.adoptedStyleSheets = [sheet];

const mount = document.createElement("div");
mount.className = "m-app";
shadow.append(mount);
document.body.append(host);

createRoot(mount).render(<Home />);
