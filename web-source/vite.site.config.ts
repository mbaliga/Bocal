// The hosted static web build (npm run build:site -> site-dist/). It mounts the
// same app as the Android bundle (preview/main.tsx) but keeps scripts, images
// and models as separate files, so a browser loads the 3D models only when a
// lab opens and a strict content security policy can apply. See HOSTING.md.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  root: path.resolve(__dirname, "preview"),
  // Relative URLs: the folder can sit at a domain root or under a path.
  base: "./",
  publicDir: false,
  plugins: [react(), {
    // CSS and JSX name public files by absolute path ("/images/..."), which
    // only resolves at a domain root. Make them relative: images are copied
    // next to index.html, one level above the built CSS in assets/.
    name: "bocal-relative-public-files",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") file.code = file.code.replace(/(["'`(])\/(images|models)\//g, "$1./$2/");
        else if (file.fileName.endsWith(".css")) file.source = String(file.source).replace(/url\((["']?)\/images\//g, "url($1../images/");
      }
    },
  }],
  resolve: { alias: { "next/dynamic": path.resolve(__dirname, "preview/dynamic-shim.tsx") } },
  build: {
    outDir: path.resolve(__dirname, "site-dist"),
    emptyOutDir: true,
    // Same floor as the Android bundle, so both ship the same lowered syntax.
    target: ["chrome69", "safari14", "firefox78"],
    chunkSizeWarningLimit: 1500,
  },
});
