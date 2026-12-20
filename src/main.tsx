import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource/unbounded/cyrillic-700.css";
import "@fontsource/unbounded/latin-700.css";
import "@fontsource/unbounded/cyrillic-900.css";
import "@fontsource/unbounded/latin-900.css";
import "@fontsource/manrope/cyrillic-500.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/cyrillic-700.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/manrope/cyrillic-800.css";
import "@fontsource/manrope/latin-800.css";

import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
