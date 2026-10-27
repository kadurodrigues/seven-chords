import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
import { sampleSong } from "./lib/sample-song";
import { SongView } from "./pages/SongView";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SongView song={sampleSong} />
  </StrictMode>,
);
