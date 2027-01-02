# Receivarr Companion: guide for contributors and coding agents

This file explains how the companion is built, why it is built that way, and how to change it. It is written for language models and for people who are new to the code. `README.md` is for the people who install it.

## Every change updates its documentation

**A change is not finished until everything that describes it is true again.** In the same change, update:

- [ ] This file: architecture, routes, features, defaults, file names, commands
- [ ] `README.md`, when someone installing or using it would notice the change
- [ ] `.env.example`, for a setting. It is the one place where every setting is explained
- [ ] `docker-compose.yml`, and the same example in the README, when running it changes
- [ ] Tests: a new one for new behaviour, a corrected one for changed behaviour
- [ ] The Android and web apps, when a route or a synced setting changes (see [The other repositories](#the-other-repositories))

If this file and the code disagree, the code is right: fix the file. Don't describe plans here, only what exists.

## What it is

Receivarr is an IPTV player for TV, phone and browser. The apps play straight from the viewer's [Dispatcharr](https://github.com/Dispatcharr/Dispatcharr) server. The companion is a **small optional server beside Dispatcharr** that adds what Dispatcharr has no place for:

| Feature | The problem it solves |
|---|---|
| **Synced settings** | Favourites, history and look would stay on each device |
| **Recordings per person** | Dispatcharr has one shared list |
| **Programme pictures** | Apps would have to ask unknown sites for them, one by one |

### What it is not

- **Not needed.** Every app must work without it, and keep working when it stops. Never add something that makes it required.
- **Not in the way of video.** Live TV and catch-up never pass through it. Only the file of a finished recording does.
- **Not an administrator.** It has no admin key. It acts as each viewer, so Dispatcharr's own permissions apply.
- **Not a proxy.** It fetches only pictures that a viewer's guide names, never an address someone sends it.

## Architecture

```mermaid
flowchart LR
    apps[TV and phone apps] --> router
    web[Receivarr web server] --> router
    subgraph companion [Companion, port 8998]
        router[http/router.js] --> features[features/]
        features --> viewers[viewers/<br/>sessions and permissions]
        features --> dapi[dispatcharr/<br/>API as the viewer]
        features --> disk[(DATA_DIR)]
    end
    dapi --> dispatcharr[(Dispatcharr)]
```

| Path | What is in it |
|---|---|
| `src/server.js` | Starts it. Stops with a clear reason if there is no Dispatcharr |
| `src/app.js` | Joins the routes of all features |
| `src/config.js`, `src/env.js` | Settings, from the environment or `.env` |
| `src/http/` | Router, JSON in and out, the "signed in only" guard, wrong passwords counted (`attempts.js`), whose request it is (`address.js`), asking the rest of the web (`outside.js`) |
| `src/dispatcharr/` | `auth.js` (tokens), `api.js` (calls), `xtream.js` (is this login right?), `check.js` |
| `src/viewers/` | `sessions.js`, `access.js` (what they may do), `account.js` |
| `src/features/` | One file or folder per feature |
| `test/` | Tests against a fake Dispatcharr |

### Why it is built this way

- **No dependencies.** Only Node, with its own HTTP server, `fetch` and test runner. There is nothing to update, little that can be attacked, and the image is small. Don't add a package without a very good reason.
- **One folder per feature.** Each brings its own `routes`, and `app.js` only lists them. A feature can be read, changed or removed alone.
- **Files instead of a database.** A few kilobytes of JSON per person don't need one. Files are written to a temporary name and then renamed, so a power cut can't leave half a file.
- **Acting as the viewer.** Each call to Dispatcharr uses that person's own login. The companion never has to copy Dispatcharr's permissions, and can't give anyone more than they have.

## Principles

1. **Sign in as rarely as possible.** Dispatcharr allows 3 logins a minute per address, and here every viewer shares one. Tokens are kept and renewed without a new login. Nothing in the background may cause a login: `signedIn()` in `auth.js` says whether there is a token already.
2. **Passwords stay in memory.** They are never written to disk or to the log. Addresses that hold a password are not logged either.
3. **Text from the guide is not to be trusted.** Someone else wrote it. An address in it must not reach into the home network (`http/outside.js`).
4. **Answer, don't fall over.** A feature that fails answers with an error, and the server goes on.
5. **Old apps keep working.** People update their devices at different times. Add fields, and don't rename or remove them.
6. **Leave nothing behind.** A viewer nobody has seen for 48 hours is forgotten, and old pictures are deleted.

## Who is asking

There are two ways to check, on purpose:

| Check | Used by | Works for |
|---|---|---|
| **XC login** in the request (`validLogin`) | `/profile`, `/refresh` | Every account, also Streamers, who have no web login |
| **Session token** from `POST /session` | `/rec/…` | Accounts whose normal password is the same as the XC one |

The XC password is the one for players, and the only one that signs a viewer in. Recordings need Dispatcharr's own API, and so the normal password. When the two differ, the viewer still has synced settings and pictures, but no recordings.

- A right XC login is remembered for 10 minutes, and for up to 12 hours while Dispatcharr doesn't answer.
- A session lasts 12 hours, in memory. Restarting ends it, and the apps ask for a new one by themselves.
- A session's password is checked again every 10 minutes, so a changed one ends it.
- After 20 wrong passwords from one address, or 10 from it for one name, in 5 minutes, no unknown login from that address is checked for a while: 429, or `retry: true` from `/session`. **Never count by name alone:** anyone could then lock somebody else out. A login that was right before still gets in, because everyone who uses the web app comes from its server's address.
- The address is read by `http/address.js`. It believes `X-Forwarded-For` only from this machine and from `TRUSTED_PROXIES`, because anybody can write that header.
- The token is sent as `Authorization: Bearer`, never in an address, which ends up in logs. Only `/rec/:id/file` still takes `?t=`, for apps up to 0.1.2.
- A login that Dispatcharr refuses is asked about at most twice a minute, so one person can't use up the 3 a minute that everybody shares.

Dispatcharr's levels: **Streamer** (0) has no recordings, **Standard** (1) has what `dvr_access` says (`none`, `view` or `manage`, else `view`), and **Admin** (10) can do everything.

## Routes

| Route | Who | What it does |
|---|---|---|
| `GET /config.json` | Anyone | What is switched on |
| `GET /about.json` | Anyone | Dispatcharr's version and the supported one |
| `POST /session` `{u, p}` | XC login | `{token, level, dvr, account}`, or `{token: null, retry}` |
| `POST /profile` `{u, p, set?, add?}` | XC login | Changes and returns the synced settings |
| `POST /refresh` `{u, p}` | XC login | Reads the viewer's guide again, for new pictures |
| `GET /thumbnail?u=` | Anyone | A picture that some viewer's guide names. 404 for anything else |
| `GET /rec/list` | Session | Recordings this viewer may see |
| `GET /rec/storage` | Session | Space in use, and the limit |
| `POST /rec/schedule` | `manage` | `{channelId, start, end, from?, title, description}` |
| `GET`, `POST`, `DELETE /rec/series` | Session. Changes need `manage` | "Every episode" rules |
| `POST /rec/:id/stop`, `DELETE /rec/:id` | `manage`, own recordings | Stops or deletes one |
| `GET /rec/:id/file` | Session, own recordings | The file, with seeking. `?download=1` saves it |

`/thumbnail` needs no sign-in because an image tag in a page can't send one. It is safe because it answers only for addresses it found in a guide.

## Features in detail

### Synced settings (`features/profile`)

One JSON file per user in `DATA_DIR/profiles`: `{ schema, rev, updated, data }`.

Kept: `favs`, `favCats`, `recents`, `lastWatched`, `searches`, `theme`, `accent`, `lang`, `rewindStep`, `stretch`.

**What is about the person is kept. What is about the device is not**: decoder, buffer, local rewind, PIN, animations.

- `KEYS` in `store.js` lists every name and checks its value. Anything else is **ignored without an error**. That is why the companion must know a new name before the apps send it.
- `set` replaces values. `add` puts new items first in a history, so two devices don't erase each other's.
- `recents` keeps 12 and `searches` 8, without repeats.
- The last change wins. There are no conflicts to solve.
- When the file's shape changes, raise `SCHEMA` and add a step to `migrate()`. Never assume a new file.

### Recordings (`features/recordings`)

Dispatcharr records. The companion decides who sees what, and keeps the limits.

| File | What it does |
|---|---|
| `index.js` | The routes and who may use them |
| `dvr.js` | List, schedule, stop, delete |
| `series.js`, `ruleowners.js` | "Every episode" rules, and who asked for each |
| `ownership.js` | Who sees which recording |
| `limits.js` | How many at once |
| `storage.js` | Space in use |
| `shape.js` | Dispatcharr's recording, as the apps want it |
| `file.js` | Passes the file on |

- **Whose it is:** the companion writes `started_by` into the recording in Dispatcharr. A viewer sees their own and an admin sees all. Someone else's answers 404, as if it weren't there.
- **Rules** have no such place in Dispatcharr, so their owners are in `DATA_DIR/series.json`, by guide id, title and guide source, which is how Dispatcharr tells rules apart (never by channel). If two people ask for the same one, it is recorded once, and stopping it stops it only for the person who asked.
- **Limits:** `MAX_CONCURRENT_RECORDINGS=account` uses each viewer's own stream limit. A number is for everyone together. Requests that count against the same limit are handled one after another. Rules are not limited here.
- **Refusals:** 409 is too many at once, 507 is storage full, 403 is not allowed, 502 is no answer from Dispatcharr. The apps turn the **code** into words, so choose it with care.
- **Interrupted:** a recording still marked "recording" 30 minutes after its end is shown as interrupted.
- The MP4 copy that a browser plays is made by the web app's server, not here.

### Programme pictures (`features/thumbnails`)

```mermaid
flowchart LR
    hello[An app opens] --> guide["guide.js<br/>reads that viewer's guide"]
    guide --> store["store.js<br/>what is known and kept"]
    store --> download["download.js<br/>two at a time"]
    download --> disk[(DATA_DIR/thumbnails)]
    disk --> thumb["/thumbnail"]
```

**Intention:** each picture is downloaded once, by one machine, through the network the owner chose (often a VPN). The apps never contact those sites, and pictures still show when a site is down.

- Only pictures of programmes from the last and the next day. What is on now comes first.
- The guide is read as the viewer, when an app opens, on **Refresh now**, and when Dispatcharr has updated its own. That is checked every 15 minutes, only with a token that already exists. Otherwise it is read every `THUMBNAILS_REFRESH_HOURS`.
- `download.js` refuses private addresses at every redirect, by name and by the address the name leads to, SVG files (they can carry scripts) and files over 5 MB.
- A picture that fails is left alone for a while before it is asked for again.
- `THUMBNAILS_MAX_MB` limits the space.

## Settings

All are read in `src/config.js` and explained **only** in `.env.example`; the README has a short list. Only `DISPATCHARR_URL` has to be set. To add one: read it in `config.js` with a default, explain it in `.env.example`, and add it to the README's list.

What the apps must know goes in `clientConfig`, which is public. Never put a secret there.

## Running and testing

You need Node 20 or newer.

```sh
cp .env.example .env    # set DISPATCHARR_URL
npm start
npm test                # needs no Dispatcharr
```

The tests start the real server against `test/fake-dispatcharr.js`, which answers like Dispatcharr and keeps a list of the requests it got. Change its fields to set up a case, such as `fake.password`, `fake.level` or `fake.down`.

| Test | Covers |
|---|---|
| `server.test.js` | Sign-in, synced settings, recordings |
| `limits.test.js` | How many at once |
| `thumbnails.test.js`, `outside.test.js` | Pictures, and what may not be fetched |
| `router.test.js` | Routes |
| `check.test.js` | Finding Dispatcharr at start |

**Test what must not happen too:** a second login, another person's recording, an address in the home network.

### How it is meant to run

Next to Dispatcharr, in the **same compose file**. They start together, and it can use Dispatcharr's VPN by sharing the VPN container's network. With `network_mode: "service:gluetun"`, its port is opened on the VPN container, and Dispatcharr is at `127.0.0.1`. The README has the example.

Outside Docker it answers only this machine until `HOST` says otherwise. The image sets `HOST=0.0.0.0`, because there the opened ports decide. The Node image is pinned to an exact version and digest in the `Dockerfile`: change both together.

It is meant for a home network or a VPN, not for the open internet. Dispatcharr sees every request as coming from the companion.

## How to…

**Add a synced setting**

1. Add its name and a check to `KEYS` in `src/features/profile/store.js`, with a test.
2. Publish the companion **before** the apps.
3. Add it to `SyncedSettings.kt` in the Android repository and `src/lib/profile.js` in the web one.
4. Update the lists here and in all READMEs.

**Add a feature**

1. Make a folder in `src/features` that exports `routes`: `[method, path, handler]`.
2. Add it to `src/app.js`. A fixed path goes before one with `:id`.
3. Decide who may use it: `viewer()` in `http/guards.js`, or `validLogin`.
4. If it can be switched off, add a setting and tell the apps in `clientConfig`.
5. Check that the apps still work without it.

**Ask Dispatcharr for something new:** use `api(user, path)`. It signs in, renews the token and returns `null` when it fails or isn't allowed. Always handle `null`.

**Support a new Dispatcharr version:** change `"dispatcharr"` in `package.json` once it is tested, together with the web app, the Android apps and the READMEs.

## Branches and releases

`dev` collects finished work. `main` is what people run.

1. Start a branch from `dev`: `git switch -c short-name origin/dev`.
2. Make the change with its tests and documentation.
3. Push the branch and open a pull request against **`dev`**.
4. A pull request from `dev` to `main` makes a release.

**Never commit, merge or push to `dev` or `main` yourself, also not on your own machine.** Your local `dev` is only a copy of GitHub's: update it with `git pull` and leave it alone. Every change, however small, goes in through a pull request.

| Workflow | When | What it does |
|---|---|---|
| `.github/workflows/ci.yml` | Pull requests | To `dev`: the unit tests. To `main`: the Docker build too |
| `.github/workflows/dev.yml` | Code pushed to `dev` | Publishes the image as `:dev` and with its number, and replaces the **dev** pre-release, which says which one it is. `0.1.1-dev.4` is the fourth commit, on the way to 0.1.1 |
| `.github/workflows/release.yml` | Code pushed to `main` | Publishes the next version and `:latest`. It was tested in the pull request. **People who update get it** |

Changes to only `.md` files or `docs/` publish nothing.

Every image carries its version in the label `org.opencontainers.image.version`, which dashboards and update checkers read.

> The dev pre-release has a git **tag** called `dev`, the same name as the branch. Write `origin/dev` to start a branch, or Git may take the tag.

### Which tests run where

| Where | What runs |
|---|---|
| Your own branch, on your machine | Only the tests of what you changed: `node --test test/outside.test.js` |
| The pull request to `dev` | All unit tests |
| After the merge to `dev` | The image `:dev`, without tests |
| The pull request to `main` | All unit tests and the Docker build |
| After the merge to `main` | The release, without tests |

### Commit messages

Every commit, merges too, is written as `type: short description of what is done there`.

| Type | For |
|---|---|
| `feat` | Something new for the viewer |
| `fix` | A bug or a security problem |
| `refactor` | The same behaviour, better code |
| `perf` | The same behaviour, faster |
| `docs` | Only documentation |
| `test` | Only tests |
| `ci` | Workflows and publishing |
| `chore` | Anything else: dependencies, merges |

```
feat: add support for other processors
fix: bug on opening webpage on firefox
refactor: tailscale module
```

Lowercase, short and plain. One kind of change per commit. Pull request titles are written the same way: GitHub uses the title as the message of the merge.

## The other repositories

| Repository | What it uses from here |
|---|---|
| [receivarr-android](https://github.com/davidtvieira/receivarr-android) | All routes, from its `companion` module |
| [receivarr-web](https://github.com/davidtvieira/receivarr-web) | All routes, through its own server |
| [project-receivarr](https://github.com/davidtvieira/project-receivarr) | The overview page, which describes these features |

Changing a route or an answer means changing the Android and web apps too, with the old apps still working.

## Easy to get wrong

- Logging in from background work. A refused password would be tried again and again.
- Logging an address with a password in it. The guide's address has one.
- Fetching an address from a guide with `fetch` instead of `http/outside.js`.
- Reading a whole guide into memory. It can be tens of megabytes; `guide.js` reads it in pieces.
- Forgetting that Dispatcharr's lists come either whole or in pages. Use `rows()`.

## Before you open a pull request

- [ ] The apps still work with the companion switched off, and older apps with this one
- [ ] No password is written to disk or logged
- [ ] The tests of what you changed pass. GitHub runs the rest
- [ ] This file, `README.md` and `.env.example` are up to date
