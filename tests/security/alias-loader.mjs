import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const baseTarget = path.join(rootDir, specifier.slice(2));
    const candidates = [
      baseTarget,
      `${baseTarget}.ts`,
      `${baseTarget}.tsx`,
      `${baseTarget}.mjs`,
      `${baseTarget}.js`,
      path.join(baseTarget, "index.ts"),
      path.join(baseTarget, "index.js"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return {
          shortCircuit: true,
          url: pathToFileURL(candidate).href,
        };
      }
    }
  }
  return nextResolve(specifier, context);
}
