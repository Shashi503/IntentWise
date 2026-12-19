import React, { useSyncExternalStore } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { packaged } from "./lib/android";
import { snapshot, subscribe } from "./lib/journal";
import { startCloud } from "./lib/cloud";
import "./styles.css";
import "./v16.css";
import "./moments.css";
import "./kanban.css";
import "./polish.css";
import "./insights.css";
import "./support.css";
import "./account.css";

function Root({ unavailable }: { unavailable: boolean }) {
  const { account, revision } = useSyncExternalStore(subscribe, snapshot);
  return <App key={account?.uid ?? "guest"} revision={revision} unavailable={unavailable}/>;
}

const root = ReactDOM.createRoot(document.getElementById("root")!);
function render(unavailable: boolean) {
  root.render(<React.StrictMode><Root unavailable={unavailable}/></React.StrictMode>);
}
if (packaged) root.render(<div role="status" className="journal-start">Opening your journal…</div>);
startCloud().then(() => render(false), () => render(true));
