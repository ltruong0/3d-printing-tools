# 3D printing tools

A small static site of browser-only tools for 3D printing. No backend: every tool runs entirely client-side.

| Tool | Path | What it does |
| --- | --- | --- |
| Hexify | `site/hexify/` | Cuts a honeycomb through a flat plate (STL / 3MF); meant for flat, board-like models such as Skadis mounts |
| Skadis mount generator | `site/skadis-mount-generator/` | Parametric IKEA Skadis backplates, exports STEP / STL |
| Photo Sheet | `site/photo-sheet/` | Lays out photos at exact print sizes on a sheet of paper for printing |

## Layout

    site/                         the published site, exactly as served
      index.html                  landing page listing the tools
      hexify/index.html           single self-contained file
      skadis-mount-generator/     index.html + built app.js + replicad_single.wasm
      photo-sheet/index.html      single self-contained file
    src/skadis-mount-generator/   source for the Skadis tool (builds into site/)
    deploy/                       optional self-hosting (Docker + nginx + k8s)
    .github/workflows/pages.yml   GitHub Pages deploy

## Run locally

    python3 -m http.server 8080 --directory site

Then open http://localhost:8080/. It has to be served over HTTP; opening the files directly
(`file://`) will not load the Skadis tool's WASM.

## Add a tool

1. Put it in its own folder: `site/<tool-name>/index.html` (plus any assets).
2. Copy a card in `site/index.html` and point it at `<tool-name>/`.
3. Use relative URLs only, so the site works under a sub-path such as `user.github.io/repo/`.
4. Optionally add a `<a href="../">← All tools</a>` link back to the index.

## Rebuild the Skadis tool

    cd src/skadis-mount-generator
    npm install
    npm run build        # writes app.js and the .wasm into site/skadis-mount-generator/

The built files are committed, so hosting needs no build step.

## Hosting

**GitHub Pages:** push to GitHub, then Settings → Pages → Source: *GitHub Actions*. The included
workflow publishes `site/` on every push to `main`.

**Anything else** (Cloudflare Pages, Netlify, a bucket, nginx): publish the `site/` folder with no
build command. The only requirement is that `.wasm` is served as `application/wasm`.

**Self-hosted container:** see `deploy/README.md`.

## Licenses of bundled libraries

- Hexify embeds Manifold (Apache-2.0).
- The Skadis tool bundles replicad and three.js (MIT) and replicad-opencascadejs / OpenCascade (LGPL-2.1).
