// The desktop owner keeps stdin open. No session URL in argv, files, or a log.
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { start } from "./server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const windows = process.platform === "win32";
const program = join(here, windows ? "gardenctl.exe" : "gardenctl");
const root = windows ? resolve(here, "..") : resolve(process.argv[2]);
const workers = new Set();
let server, stopping = false;
function onChild(child) {
  workers.add(child);
  child.once("close", () => workers.delete(child));
}
function stop(code) {
  if (stopping) return;
  stopping = true;
  server?.close();
  server?.closeAllConnections();
  for (const child of workers) child.kill();
  process.exit(code);
}

process.stdin.on("end", () => stop(0)).on("error", () => stop(1));
process.stdout.on("error", () => stop(1));
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(0));
// No engine children until the owner has assigned the process to its job.
let command = "";
process.stdin.setEncoding("ascii");
function receive(text) {
  command += text;
  if (!"start\n".startsWith(command)) return stop(1);
  if (command === "start\n") {
    process.stdin.off("data", receive);
    process.stdin.resume();
    start({ root, program, onChild }).then(result => {
      server = result.server;
      process.stdout.write(result.url + "\n");
    }, () => stop(1));
  }
}
process.stdin.on("data", receive);
