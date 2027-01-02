<p align="center"><img src="docs/logo.svg" alt="Receivarr logo" width="120"></p>

<h1 align="center">Receivarr Companion</h1>

<h3 align="center">IPTV player, done right</h3>

A small optional server that runs beside Dispatcharr and makes [Receivarr](https://github.com/davidtvieira/project-receivarr) feel like one service on all your screens.

> **Beta.** Expect bugs and changes. You bring your own channels: Receivarr provides none.

**Receivarr:** [Overview](https://github.com/davidtvieira/project-receivarr) · [Android](https://github.com/davidtvieira/receivarr-android) · [Web](https://github.com/davidtvieira/receivarr-web) · **Companion**

[Why use it](#why-use-it) · [Features](#features) · [Requirements](#requirements) · [Install](#install) · [Settings](#settings) · [Recommended setup](#recommended-setup) · [How it works](#how-it-works) · [Development](#development)

## Why use it

| | Without it | With it |
|---|---|---|
| Favourites, history and look | On each device | The same on every device |
| Recordings | One shared list | Each person's own |
| Programme pictures | Channel logos instead | Downloaded once, through the network you choose |

- **Little to look after.** One small container that needs no admin key and never saves passwords to disk.
- **No lock-in.** Every app works without it. If you watch alone on one device, you can do without it.

## Features

- **Synced settings:** favourite channels and categories, watch history, recent searches, theme, accent colour, language, rewind step and stretched pictures.
- **Recordings per person:** each viewer sees their own, "every episode" rules included, and can make as many at once as their connection limit allows. Admins see all.
- **Programme pictures:** the guide's pictures from the last and next day, kept for every app. They load fast, still show when their site is down, and can go [through a VPN](#recommended-setup).

## Requirements

- Docker, or Node 20 or newer
- **Dispatcharr 0.35.x**
- A user with an XC password for each viewer. Recordings also need the user's **normal password to be the same**

## Install

### Docker

**Image:** `ghcr.io/davidtvieira/receivarr-companion:latest`

We recommend running it **next to Dispatcharr**: on the same server, in Dispatcharr's compose file. They start together, and it can share Dispatcharr's VPN. Add the service from this repository's [`docker-compose.yml`](docker-compose.yml) there, with your own Dispatcharr address:

```yaml
services:
  companion:
    image: ghcr.io/davidtvieira/receivarr-companion:latest
    # build: .    # or build it from this folder
    restart: unless-stopped
    ports:
      - "8998:8998"
    environment:
      DISPATCHARR_URL: http://192.168.1.10:9191
    volumes:
      - companion-data:/data

volumes:
  companion-data:
```

```sh
docker compose up -d companion
```

It also works from a compose file of its own, on any machine that reaches Dispatcharr.

To build the image yourself, use `build: .` in place of `image` and run `docker compose up -d --build`.

If Dispatcharr runs behind a VPN, use the example in [Recommended setup](#recommended-setup) instead.

### Without Docker

```sh
cp .env.example .env    # set DISPATCHARR_URL
npm start
```

Only this machine can reach it then. For the apps on your other devices, set `HOST=0.0.0.0` in `.env`. Docker needs nothing: the ports you open decide.

### Connect the apps

Give them its address (port 8998): at setup on Android, and as `COMPANION_URL` for the web app.

## Settings

Environment variables, or lines in `.env`. Only `DISPATCHARR_URL` has to be set; restart after changing them. These are the defaults, and [`.env.example`](.env.example) explains more:

```sh
DISPATCHARR_URL=http://127.0.0.1:9191
PORT=8998
HOST=127.0.0.1                       # only this machine; 0.0.0.0: your other devices too (the Docker image's default)
TRUSTED_PROXIES=                     # behind a reverse proxy: its address or range
DATA_DIR=./data                      # synced settings and pictures

THUMBNAILS=true                      # false: don't keep pictures
THUMBNAILS_MAX_MB=1024               # the most space they may take
THUMBNAILS_REFRESH_HOURS=2           # when Dispatcharr doesn't say its guide was updated
THUMBNAILS_ONLY=false                # only matters to older apps

RECORDINGS=true                      # false: no recordings
MAX_CONCURRENT_RECORDINGS=account    # each viewer's connection limit; a number: everyone together; 0: no limit
RECORDINGS_DIR=                      # Dispatcharr's recordings folder, to show the storage in use
RECORDINGS_STORAGE_GB=0              # the most it may hold; 0: no limit
```

**Keep it off the open internet:** use a VPN such as Tailscale, or a reverse proxy with HTTPS. Dispatcharr sees every request as coming from this server, so a rule that trusts your local network trusts everyone who can reach the companion.

## Recommended setup

If Dispatcharr runs behind a VPN, put the companion there too, so the sites the pictures come from never see your address. With [gluetun](https://github.com/qdm12/gluetun), add it to Dispatcharr's compose file:

```yaml
services:
  gluetun:
    ports:
      - "9191:9191"
      - "8998:8998"                        # the companion's port is opened here

  companion:
    image: ghcr.io/davidtvieira/receivarr-companion:latest
    restart: unless-stopped
    network_mode: "service:gluetun"
    environment:
      DISPATCHARR_URL: http://127.0.0.1:9191
    volumes:
      - companion-data:/data
    depends_on: [gluetun, dispatcharr]

volumes:
  companion-data:
```

This recreates gluetun and Dispatcharr, so streams stop for a moment.

## How it works

```mermaid
flowchart LR
    subgraph devices [Your devices]
        tv[TV app]
        mobile[Mobile app]
        browser[Browser]
    end

    subgraph home [Your server]
        dispatcharr[Dispatcharr<br/>channels, guide, catch-up, recordings]
        webserver[Receivarr web]
        companion[Companion<br/>optional]
    end

    tv --> dispatcharr
    mobile --> dispatcharr
    browser --> webserver --> dispatcharr

    tv -. extras .-> companion
    mobile -. extras .-> companion
    webserver -. extras .-> companion
    companion -- signs in as each viewer --> dispatcharr
    dispatcharr --> provider([Your IPTV provider])
```

- **Streams don't pass through it.** The apps use it only for the dotted lines, and still play if it is off.
- **It signs in as each viewer,** so Dispatcharr's permissions apply. Passwords are held in memory only.
- **Settings** are read when an app opens or comes back to the front, and sent when they change. The last change wins.
- **Pictures** come from each viewer's own guide. It is read when an app opens, on **Refresh now**, and within 15 minutes of Dispatcharr updating its guide (every `THUMBNAILS_REFRESH_HOURS` if the viewer's two passwords differ).

## Development

Node, with no dependencies.

| Folder | What is in it |
|---|---|
| `src/features` | One folder per feature, each with its own routes. List new ones in `src/app.js` |
| `src/dispatcharr`, `src/viewers` | Sign-in and calls to Dispatcharr, sessions and permissions |
| `src/http` | Router, responses, guards |
| `test` | End-to-end tests against a fake Dispatcharr |

```sh
npm test
```

## Disclaimer

Receivarr provides no channels, streams or content, and does not support piracy. Use it only with sources you have the right to watch. It is an independent project, not affiliated with Dispatcharr, and comes with no warranty.

## License

[MIT](LICENSE)
