import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const from = path.resolve("src/rules");
const to = path.resolve("dist/rules");

function copyMarkdown(source, target) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source)) {
    const sourcePath = path.join(source, entry);
    const targetPath = path.join(target, entry);
    if (statSync(sourcePath).isDirectory()) copyMarkdown(sourcePath, targetPath);
    else if (entry.endsWith(".md")) cpSync(sourcePath, targetPath);
  }
}

if (existsSync(from)) copyMarkdown(from, to);
