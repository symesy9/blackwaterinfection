import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/ratzilla2.css";
import "./styles/infection.css";
import "./styles/containment.css";
import "./styles/whitelist.css";
import "./styles/fcfs.css";
import "./styles/homepage.css";
import "./styles/site.css";
import "./styles/facility-lockdown.css";
import "./styles/rattober.css";
import "./styles/reveal.css";
import "./styles/flex-rats.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
