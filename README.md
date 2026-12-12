# Friday Tunes

[fridaytunes.xyz](https://fridaytunes.xyz/) currently publishes from the root of `master` in `darajava/FT` using GitHub Pages. Pushing that branch updates the static site. Pages alone cannot run the import API.

## One-time setup

Use Node 24 and run `npm ci`. Put only `OPENAI_API_KEY=...` in an ignored file named `.dev.vars` at the project root. Keep this key out of the browser and Git. Run `npm run dev` for the local app. The library and import preview work without a key. Local imports use local storage in the Cloudflare simulator and real API calls when a key is set.

To publish the app and API together on Cloudflare Workers, run these commands from the project root.

```sh
npx cf auth login
npm run deploy -- --secrets-file .dev.vars
```

This deploys `friday-tunes` and creates the SQLite-backed Archive Durable Object. Use the resulting workers.dev URL for both the library and `/admin`. The deployment leaves DNS and the current GitHub Pages site alone. Keep the Worker name, Archive class and object name stable across deploys to retain imports.

To keep the existing domain on GitHub Pages, set `pagesApi` in `app/api.js` to the deployed Worker URL without a trailing slash and publish the frontend on `master`. The API allows requests from `https://fridaytunes.xyz`. Until connected, the library serves the original songs and the admin page can preview imports.

## Updating the library

Open `/admin`, paste the entire WhatsApp text export or choose a text file, check the count, then select **Import tunes**. Keep the tab open. If a batch fails, retry or paste the export again. No rebuild or Git push is needed for imports.

- The original 748 tracks and themes are in `app/seed.js`. New tracks and changed weekly themes are stored separately and merged when the library loads.
- Day-first iOS and Android dates use Europe/Dublin time. Posts must be strictly newer than the latest song. A later repost is a new share. The importer remembers rejected links after the cutoff.
- The browser sends new YouTube IDs, posting details and up to five comments including the caption. YouTube supplies the title and channel. OpenAI receives metadata and comment text, then song lists for affected weeks. Both calls use `gpt-6.3-astra` with low reasoning and storage disabled. Only the selected reaction is published with each song.
- The public endpoint accepts ten links per batch and 500 link attempts per UTC day. Anyone can spend API credit and publish songs or comments. The cap limits attempts, not cost.

## Privacy and checks

The old raw export and intermediate JSON files are tracked in the original public repository. The new Worker build omits them and `_config.yml` excludes them from future Pages builds. Neither action removes existing copies on GitHub or in history. Keep new exports out of Git. Avoid staging unrelated files from this folder.

Run `npm test` for parser and local Worker tests with mocked upstream calls. Run `npm run build` then `npx cf deploy --dry-run --prebuilt` to inspect packaging without publishing.
