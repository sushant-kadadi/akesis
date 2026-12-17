// Turns a finished run into one self-contained page.
import fs from "node:fs/promises";
import path from "node:path";
import { root } from "./util.mjs";
export async function buildReplay(runDir, out) {
  const events = JSON.parse(await fs.readFile(path.join(runDir, "events.json"), "utf8"));
  const page = await fs.readFile(path.join(root, "ui", "index.html"), "utf8");
  const slot = '<script id="run" type="application/json">null</script>';
  if (!page.includes(slot)) throw new Error("The page has no place for the run.");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, page.replace(slot, () => slot.replace("null", () => JSON.stringify(events).replace(/</g, "\\u003c"))));
}
