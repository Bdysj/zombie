// Explicit opt-in fallback if the native UI cannot start.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { start } from "./console/server.mjs";

const root = join(homedir(),"Library/Application Support/NightGardenConsoleWorkshop");
const program = resolve(".mac-build/release/gardenctl");
mkdirSync(root, {recursive:true});
if (!existsSync(join(root,"garden.json"))) {
  writeFileSync(join(root,"garden.json"),execFileSync(program,["factory"]),{flag:"wx"});
}
if (!existsSync(join(root,"data"))) cpSync(resolve("data"),join(root,"data"),{recursive:true});
const workers = new Set();
const {server,url} = await start({root,program,onChild(worker) {
  workers.add(worker); worker.once("close",()=>workers.delete(worker));
}});
console.log("请将下列一次性地址复制到本机浏览器，不要转发。关闭时按 Ctrl+C。\n"+url);
function exit() {
  server.close(); server.closeAllConnections();
  for (const worker of workers) worker.kill();
  process.exit(0);
}
for (const signal of ["SIGINT","SIGTERM","SIGHUP"]) process.on(signal,exit);
