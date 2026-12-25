# Hosting the Bocal web app

Bocal's web build is a folder of static files. It needs no server code, account or database.

## Build

```bash
cd web-source
npm ci
npm run build:site     # writes web-source/site-dist/
npm run test:site      # optional: opens it in Chromium, then again with the server off
```

Every pull request also builds and tests it; the folder is the `bocal-web-site` download on the
run's page.

## Upload

Upload **everything inside `web-source/site-dist/`** (about 6 MB), keeping the folders. It works
at the root of a domain or in a sub-folder such as `/bocal/app/`; all its links are relative.
Give a sub-folder its closing slash.

## What the host must do

- **HTTPS.** Browsers give the microphone and the offline copy to secure pages only.
- **Send these headers.** `site-dist/_headers` holds them ready for Cloudflare Pages and Netlify,
  when the folder is the site's root. Elsewhere, or in a sub-folder, copy them into the host's own
  settings (nginx, Apache, `vercel.json`).

| Header | Value | Why |
|---|---|---|
| `Permissions-Policy` | `microphone=(self), camera=(), geolocation=()` | Lets the tuner ask for the microphone, and nothing else. A site-wide policy of `microphone=()` would stop the tuner. |
| `Content-Security-Policy` | the line in `_headers` | Only files from this folder may load. The page carries the same policy itself, so it holds even without the header; the header adds `frame-ancestors 'none'`. |
| `X-Content-Type-Options` | `nosniff` | |
| `X-Frame-Options` | `DENY` | Older browsers' version of `frame-ancestors`. |
| `Referrer-Policy` | `no-referrer` | Credit links do not say where the reader came from. |
| `Cache-Control` | `no-cache` for `/`, `index.html` and `sw.js`; one year, `immutable` for `assets/` | A new release is noticed at once. |

- **File types.** `.webmanifest` as `application/manifest+json`, `.glb` as `model/gltf-binary`.
  Most hosts already do this.
- Turn off anything the host injects into pages (analytics, "Rocket Loader", e-mail obfuscation).
  The policy blocks it, and Bocal promises none.

## How it behaves

- The first visit stores the whole app, so it then opens with no connection and can be installed
  from the browser's menu. An update is fetched in the background and used once every Bocal tab
  has been closed.
- It makes no request to any other site. Links the reader taps (privacy policy, model credits,
  reference sources) open normally.
- Practice data stays in that browser on that device. Clearing the site's data deletes it.
- `docs/store/privacy-policy.md` describes the Android app. Before the web app is public, add a
  line on what your host logs (usually IP addresses) to the privacy page.

`npm run build` is a different, server-rendered build for the older hosted-Sites setup; it is not
needed here.
