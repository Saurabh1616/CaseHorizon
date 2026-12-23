// Runs the site and refreshes the news every 5 minutes, so an open page keeps filling with new items.
import { spawn } from "node:child_process";

const python = process.platform === "win32" ? "python" : "python3";
let warned = false;
function sync() {
  spawn(python, ["../pipeline/sync_live_intelligence.py"], { stdio: "inherit" }).on("error", () => {
    if (!warned) console.warn("Python was not found, so news will not update. The site still works.");
    warned = true;
  });
}
sync();
setInterval(sync, 5 * 60_000);

const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
});
next.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => next.kill(signal));
