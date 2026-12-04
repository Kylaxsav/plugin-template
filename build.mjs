import { mkdir, readFile, writeFile } from "fs/promises";
import { extname } from "path";
import { createHash } from "crypto";

import { rollup } from "rollup";
import esbuild from "rollup-plugin-esbuild";
import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import swc from "@swc/core";

const extensions = [".js", ".jsx", ".mjs", ".ts", ".tsx", ".cts", ".mts"];

/** @type import("rollup").InputPluginOption */
const plugins = [
    nodeResolve(),
    commonjs(),
    {
        name: "swc",
        async transform(code, id) {
            const ext = extname(id);
            if (!extensions.includes(ext)) return null;

            const ts = ext.includes("ts");
            const tsx = ts ? ext.endsWith("x") : undefined;
            const jsx = !ts ? ext.endsWith("x") : undefined;

            const result = await swc.transform(code, {
                filename: id,
                jsc: {
                    externalHelpers: true,
                    parser: {
                        syntax: ts ? "typescript" : "ecmascript",
                        tsx,
                        jsx,
                    },
                },
                env: {
                    targets: "defaults",
                    include: [
                        "transform-classes",
                        "transform-arrow-functions",
                    ],
                },
            });
            return result.code;
        },
    },
    esbuild({ minify: true, target: "es2020" }),
];

const manifest = JSON.parse(await readFile("./manifest.json", "utf8"));
const outPath = "./dist/index.js";

try {
    await mkdir("./dist", { recursive: true });
    const bundle = await rollup({
        input: "./src/index.ts",
        external: (id) => id.startsWith("@vendetta/"),
        plugins,
    });

    await bundle.write({
        file: outPath,
        name: manifest.name,
        globals(id) {
            if (id.startsWith("@vendetta")) return id.substring(1).replace(/\//g, ".");
            const map = {
                react: "window.React",
            };

            return map[id] || null;
        },
        format: "iife",
        compact: true,
        exports: "named",
    });
    await bundle.close();

    const output = await readFile(outPath);
    manifest.hash = createHash("sha256").update(output).digest("hex");
    manifest.main = "index.js";
    await writeFile("./dist/manifest.json", JSON.stringify(manifest, null, 2) + "\n");

    console.log(`Successfully built ${manifest.name}!`);
} catch (error) {
    console.error("Failed to build plugin...", error);
    process.exitCode = 1;
}
