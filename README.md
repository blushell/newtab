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
| `ACCESS_TOKEN` | Recommended | If set, the page must send this token to read Claude usage, your calendar and qBittorrent. Enter the same value in **Settings → Server → Access token**. |
| `CALENDAR_ICS` | For the calendar | Your Google Calendar's secret iCal address (see below). For several calendars, separate them with commas. |
| `CALENDAR_COLORS` | No | Colours for those calendars, in the same order, e.g. `#7AA2F7,#2FD25A`. |
| `QBIT_URL` | For qBittorrent | Address of the qBittorrent Web UI as the container can reach it, e.g. `http://10.0.0.135:8090`. |
| `QBIT_USERNAME` / `QBIT_PASSWORD` | For qBittorrent | The Web UI login. Leave both empty if qBittorrent skips login for this address (see below). |
| `QBIT_PUBLIC_URL` | No | Where the card's **Open ↗** link goes, if different from `QBIT_URL` (e.g. `http://qbit.home`). |
| `ICON_CACHE_DIR` | No | Where shortcut icons are kept. Default `/tmp/newtab-icons`; map it to a volume if you want them to survive image updates. |
| `PORT` | No | Port inside the container. Default `8080`. |
| `CACHE_SECONDS` | No | How long one usage reading is reused. Default `60`. |
| `CLAUDE_ORG_ID` | No | Skip the organisation lookup if you have several. |
| `TZ` | No | Time zone for the container's logs. |

### Getting your `sessionKey`

1. Sign in to [claude.ai](https://claude.ai) in Firefox.
2. Press `F12` → **Storage** → **Cookies** → `https://claude.ai`.
3. Copy the value of `sessionKey` (it starts with `sk-ant-sid01-`).

Treat it like a password: it's a full login to your Claude account. Keep it in `.env` or your homelab's secret store, never in the repo. When it expires or you sign out of claude.ai, the card says **Session key expired**. Copy a fresh one and restart the container.

### Adding your Google Calendar

1. Open [Google Calendar](https://calendar.google.com) → **Settings** (gear) → under **Settings for my calendars**, click your calendar → **Integrate calendar**.
2. Copy the **Secret address in iCal format** (it ends in `basic.ics`).
3. Set it as `CALENDAR_ICS` on the container and restart it. Repeat for other calendars, separated by commas.

The secret address lets anyone who has it read that calendar, so keep it in `.env` like the session key. If it ever leaks, use **Reset** next to it in Google Calendar to get a new one.

The page then shows your next event under the date (with a countdown) and a month card with dots on busy days and a **Coming up** list. Click a day to see its events, use ‹ › to change month, and set **Week starts on** in Settings. Repeating events, moved or skipped occurrences and time zones are all handled. The server re-reads the feed every 5 minutes; Google itself can take a few hours to update the secret address after you change an event.

### Adding qBittorrent

1. In qBittorrent, turn on **Tools → Options → Web UI** if it isn't already, and note the port.
2. On the newtab container, set `QBIT_URL` to that address (the IP, not `localhost`), plus `QBIT_USERNAME` and `QBIT_PASSWORD`. In Unraid, set the password variable's Display to **masked**.
3. Restart the container. The card shows up to four torrents with progress rings, total speeds, and an **Open ↗** link to the Web UI, and refreshes every 5 seconds while the tab is visible.

The password stays on the server; the browser only sees the list of torrents. If the card says **Login failed**, check the login, and in qBittorrent's Web UI options make sure *Enable Host header validation* allows the address you used (or turn it off), and that too many failed logins haven't banned the container's IP. If qBittorrent is set to *Bypass authentication for clients in whitelisted IP subnets* and the container is in that subnet, you can leave the username and password empty.

### Do I need `ACCESS_TOKEN`?

Your usage numbers aren't very sensitive, but anyone who can reach the server can read them. If the container is only reachable on your home network you can skip it. If you expose it through a reverse proxy or tunnel, set it, or put the whole site behind your proxy's login.

## Widgets and settings

| Widget | Source | Setup |
| --- | --- | --- |
| Weather | [OpenWeatherMap](https://openweathermap.org) current weather + 3-hour forecast (free plan) | Free API key and a location in Settings |
| GitHub activity | Contribution grid and streak from [github-contributions-api](https://github.com/grubersjoe/github-contributions-api); latest push from the GitHub REST API | Your username in Settings |
| Claude usage | The newtab server, which reads claude.ai's own usage endpoints with `CLAUDE_SESSION_KEY` | Container env vars, plus the access token in Settings if you set one |
| Calendar | Your Google Calendar's secret iCal address, read by the newtab server. Click a date to see that day's events; **Open ↗** goes to Google Calendar | `CALENDAR_ICS` on the container |
| qBittorrent | The qBittorrent Web UI API, read by the newtab server | `QBIT_URL`, `QBIT_USERNAME`, `QBIT_PASSWORD` on the container |
| Shortcuts | Edited in Settings. Each can have a custom icon (an image address or an upload); blank uses the site's favicon from Google's favicon service, which the newtab server fetches once and keeps (and your browser keeps for a week), so icons show instantly | — |

Settings (widgets on/off, logo, clock format, accent colour, search engine, weather, GitHub username, shortcuts) are saved in each browser. Use **Export** / **Import** in Settings to copy them between browsers.

Press `/` anywhere to jump to the search box.

### Background and particles

In **Settings → Background** choose the default dark background, a colour, an image from a web address, or an image uploaded from your computer. Uploaded images are shrunk to fit and saved in that browser only (they aren't included in Export). Use **Darken image** and **Blur image** to keep the text readable.

In **Settings → Particles** turn on an animated background: **Constellation** (dots in your accent colour that link up and reach toward the mouse), **Starfield** (twinkling stars with the odd shooting star), **Snow** or **Fireflies**, with an amount slider. Particles pause when the tab is hidden and stay still if your system asks for reduced motion.

### Turtle buddy

A little pixel turtle lives on top of the search bar. On its own it wanders along the bar, blinks, looks around, stretches, hops, finds and munches leaves, and falls asleep (with z's) if you leave the page alone for a while. Every so often it ducks behind the search bar and peeks out from behind the weather, the Claude or GitHub card, or the calendar, then scurries back. It reacts to you too:

- **Click in the search bar:** it looks up curiously; it nods along as you type, and gets excited about bangs.
- **Click a day in the calendar:** it hops and tells you what's on (or that the day is free).
- **Click the turtle:** it hides in its shell, sends hearts, or spins. Poke it three times quickly and it flips onto its back.

Turn it off under **Settings → Widgets → Turtle buddy**. It keeps still if your system asks for reduced motion, unless you turn on **Animate anyway**.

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

Click the weather box for the forecast. The free plan gives the next 5 days; to see 7, subscribe to [One Call 3.0](https://openweathermap.org/api/one-call-3) in your OpenWeatherMap account (1,000 calls a day are free, but it asks for a payment card). The page uses it automatically once it's on, with the same key.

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
public/            the page: index.html, style.css, app.js, particles.js, buddy.js, icon.svg
  fonts/           Inter, Space Grotesk, Pixelify Sans (self-hosted, OFL) so the page never waits on Google
  manifest.json    optional: load public/ as a Firefox/Chrome add-on instead
server/server.js   serves public/, /api/claude-usage, /api/calendar and /api/qbit
server/calendar.js reads iCal feeds (repeats, time zones, exceptions)
server/qbit.js     signs in to qBittorrent and summarises the torrent list
server/icons.js    fetches and caches shortcut icons
assets/logo.png    Docker / Unraid icon (logo.svg is the source)
Dockerfile
docker-compose.yml example for your homelab
.github/workflows/docker.yml  builds and publishes the image
```

### API

| Path | Returns |
| --- | --- |
| `GET /api/claude-usage` | `{ five_hour, seven_day, seven_day_opus, fetched_at }`. `401` if the access token is wrong, `502` with `error: session_expired` / `blocked` / `upstream` if claude.ai fails, `503` if `CLAUDE_SESSION_KEY` isn't set. |
| `GET /api/calendar?start=…&end=…` | `{ events: [{ title, location, allDay, start, end, color, calendar }] }` for ISO dates at most 120 days apart. Same access token and errors as above. |
| `GET /api/qbit` | `{ webui, dl_speed, up_speed, counts, torrents: [{ name, kind, progress, size, done, dlspeed, upspeed, eta }] }`. `502` with `error: auth` / `offline` / `upstream`, `503` if `QBIT_URL` isn't set. |
| `GET /api/icon?host=github.com` | The site's icon (cached), or `404` if it has none. Only a plain hostname is accepted. |
| `GET /api/config` | `{ claude, calendar, qbit, tokenRequired }` |
| `GET /healthz` | `{ ok: true }`, used by the Docker health check. |
