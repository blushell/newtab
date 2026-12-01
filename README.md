# newtab

A calm, dark new tab page: logo, weather, clock, search, shortcuts, **Claude usage** and **GitHub activity**. Everything is set from the gear button.

It ships as a small Docker image for your homelab. A tiny Node server (no dependencies) serves the page and fetches your Claude usage from claude.ai, so it works in any browser without an extension.

## Run it

```sh
docker run -d --name newtab --restart unless-stopped -p 8080:8080 \
  -e CLAUDE_SESSION_KEY='sk-ant-sid01-...' \
  -e ACCESS_TOKEN='a-long-random-string' \
  ghcr.io/blushell/newtab:latest
```

Or with Compose: copy [`docker-compose.yml`](docker-compose.yml), put the two values in a `.env` file next to it, and run `docker compose up -d`.

Then open `http://<homelab>:8080` and set it as your browser's homepage.

**Unraid:** the image carries Unraid's icon and WebUI labels. If you're filling in a template by hand, use
`https://raw.githubusercontent.com/blushell/newtab/main/assets/logo.png` as the **Icon URL** and `http://[IP]:[PORT:8080]/` as the **WebUI**. In Firefox: **Settings → Home → Homepage and new windows → Custom URLs**.

### Environment variables

| Variable | Required | What it does |
| --- | --- | --- |
| `CLAUDE_SESSION_KEY` | For Claude usage | Your claude.ai `sessionKey` cookie (see below). |
| `ACCESS_TOKEN` | Recommended | If set, the page must send this token to read Claude usage. Enter the same value in **Settings → Claude usage → Access token**. |
| `PORT` | No | Port inside the container. Default `8080`. |
| `CACHE_SECONDS` | No | How long one usage reading is reused. Default `60`. |
| `CLAUDE_ORG_ID` | No | Skip the organisation lookup if you have several. |
| `TZ` | No | Time zone for the container's logs. |

### Getting your `sessionKey`

1. Sign in to [claude.ai](https://claude.ai) in Firefox.
2. Press `F12` → **Storage** → **Cookies** → `https://claude.ai`.
3. Copy the value of `sessionKey` (it starts with `sk-ant-sid01-`).

Treat it like a password: it's a full login to your Claude account. Keep it in `.env` or your homelab's secret store, never in the repo. When it expires or you sign out of claude.ai, the card says **Session key expired**. Copy a fresh one and restart the container.

### Do I need `ACCESS_TOKEN`?

Your usage numbers aren't very sensitive, but anyone who can reach the server can read them. If the container is only reachable on your home network you can skip it. If you expose it through a reverse proxy or tunnel, set it, or put the whole site behind your proxy's login.

## Widgets and settings

| Widget | Source | Setup |
| --- | --- | --- |
| Weather | [OpenWeatherMap](https://openweathermap.org) current weather + 3-hour forecast (free plan) | Free API key and a location in Settings |
| GitHub activity | Contribution grid and streak from [github-contributions-api](https://github.com/grubersjoe/github-contributions-api); latest push from the GitHub REST API | Your username in Settings |
| Claude usage | The newtab server, which reads claude.ai's own usage endpoints with `CLAUDE_SESSION_KEY` | Container env vars, plus the access token in Settings if you set one |
| Shortcuts | Edited in Settings. Each can have a custom icon (an image address or an upload); blank uses the site's favicon from Google's favicon service | — |

Settings (widgets on/off, logo, clock format, accent colour, search engine, weather, GitHub username, shortcuts) are saved in each browser. Use **Export** / **Import** in Settings to copy them between browsers.

Press `/` anywhere to jump to the search box.

### Background and particles

In **Settings → Background** choose the default dark background, a colour, an image from a web address, or an image uploaded from your computer. Uploaded images are shrunk to fit and saved in that browser only (they aren't included in Export). Use **Darken image** and **Blur image** to keep the text readable.

In **Settings → Particles** turn on an animated background: **Constellation** (dots in your accent colour that link up and reach toward the mouse), **Starfield** (twinkling stars with the odd shooting star), **Snow** or **Fireflies**, with an amount slider. Particles pause when the tab is hidden and stay still if your system asks for reduced motion.

### Bangs

Search with a bang to jump straight to a site, like DuckDuckGo:

- `!yt lofi` searches YouTube; `lofi !yt` works too.
- A bang on its own, like `!gh`, opens the site.
- Type `!` to see matching bangs as you type (`↑` `↓` to choose, `Tab` or `Enter` to fill it in).
- Type `!bangs` to see the full list; add words after it to filter, e.g. `!bangs docker`.
- Any bang that isn't in the list goes to DuckDuckGo, which knows over 13,000 of them.
- Add your own in **Settings → Bangs** (use `%s` where the search terms go). Yours override the built-in ones with the same name.

### Weather (OpenWeatherMap)

1. Sign up at [openweathermap.org](https://home.openweathermap.org/users/sign_up) and copy your key from **API keys**. The free plan is enough.
2. Paste it into **Settings → Weather → OpenWeatherMap API key**.
3. Type a location such as `Toronto`, `Toronto, ON` or `London, GB`. Leaving it empty uses your browser's location, but browsers only share location with `https://` pages or `localhost`, so on a plain `http://` homelab address, type the city.

New keys can take up to two hours to start working.

### About the Claude usage endpoints

claude.ai doesn't have a public usage API. The server calls the same endpoints claude.ai's own **Settings → Usage** page uses (`/api/organizations` and `/api/organizations/<id>/usage`). Anthropic could change them at any time, so if the card stops working after a claude.ai update, that's the likely cause. claude.ai's bot protection could also occasionally block requests from your homelab; the card then says **claude.ai blocked the server** and keeps showing the last numbers.

## Building the image

Pushing to `main` runs [`.github/workflows/docker.yml`](.github/workflows/docker.yml), which builds for `amd64` and `arm64` and publishes to GitHub Container Registry:

- `ghcr.io/blushell/newtab:latest` from `main`
- `ghcr.io/blushell/newtab:1.2.3` and `:1.2` when you push a tag like `v1.2.3`
- `ghcr.io/blushell/newtab:sha-abc1234` for every build

The first time, the package is private. To pull it without logging in, open the package on GitHub (**your profile → Packages → newtab → Package settings**) and change its visibility to **Public**. Or run `docker login ghcr.io` on the homelab with a token that has `read:packages`.

## Run it without Docker

```sh
CLAUDE_SESSION_KEY='sk-ant-sid01-...' node server/server.js
```

Needs Node 18 or newer. Open <http://localhost:8080>.

## Files

```
public/            the page: index.html, style.css, app.js, particles.js, icon.svg
  manifest.json    optional: load public/ as a Firefox/Chrome add-on instead
server/server.js   serves public/ and /api/claude-usage
assets/logo.png    Docker / Unraid icon (logo.svg is the source)
Dockerfile
docker-compose.yml example for your homelab
.github/workflows/docker.yml  builds and publishes the image
```

### API

| Path | Returns |
| --- | --- |
| `GET /api/claude-usage` | `{ five_hour, seven_day, seven_day_opus, fetched_at }`. `401` if the access token is wrong, `502` with `error: session_expired` / `blocked` / `upstream` if claude.ai fails, `503` if `CLAUDE_SESSION_KEY` isn't set. |
| `GET /api/config` | `{ claude, tokenRequired }` |
| `GET /healthz` | `{ ok: true }`, used by the Docker health check. |
