import { build, context } from "esbuild";
import * as sass from "sass";
import { mkdirSync, watch as fsWatch, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const watch = process.argv.includes("--watch");

const styleEntry = resolve(root, "styles/talent-points.scss");
const styleDir = resolve(root, "styles");
const cssOut = resolve(root, "dist/talent-points.css");

function compileStyles() {
  const result = sass.compile(styleEntry, {
    style: "expanded",
    sourceMap: true,
    loadPaths: [styleDir],
    quietDeps: true,
  });

  mkdirSync(dirname(cssOut), { recursive: true });

  if (result.sourceMap) {
    writeFileSync(`${cssOut}.map`, JSON.stringify(result.sourceMap), "utf8");
    writeFileSync(cssOut, `${result.css}\n/*# sourceMappingURL=talent-points.css.map */\n`, "utf8");
  } else {
    writeFileSync(cssOut, result.css, "utf8");
  }
}

const options = {
  entryPoints: ["src/main.ts"],
  outfile: "dist/talent-points.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  sourcemap: true,
  minify: false,
  logLevel: "info",
};

if (watch) {
  compileStyles();

  const ctx = await context(options);
  await ctx.watch();

  fsWatch(styleDir, { recursive: true }, (_event, filename) => {
    if (typeof filename === "string" && filename.endsWith(".scss")) {
      try {
        compileStyles();
        console.log("Talent Points: rebuilt dist/talent-points.css");
      } catch (error) {
        console.error("Talent Points: SCSS build failed", error);
      }
    }
  });

  console.log("Talent Points: watching src/main.ts and styles/**/*.scss");
} else {
  await build(options);
  compileStyles();
  console.log("Talent Points: built dist/talent-points.js and dist/talent-points.css");
}
