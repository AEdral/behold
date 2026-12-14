# Playing online

The DM plays from their own Behold (Docker, Helm or `node server.js`), where campaigns, maps, heroes and the
5etools data live. For an online game the DM's app sends the fight to a small **session server** on Cloudflare; the
players open a link to the **players' page** on GitHub Pages and play from any computer or phone, with nothing to
install.

```
 DM's app (your computer)            session server (Cloudflare, free)          players (browser / phone)
 campaigns · maps · heroes   ──────►  one game per session:                ◄────  the players' page (GitHub Pages) ?…
 5etools data · art pack     ◄──────  rules, AI, who sees what                     name → pick a hero → play
 (builds fights, saves the            deleted when the DM ends it
  party back into the campaign)       or after 6 hours unused
```

- The session server keeps **only the game in progress**: the map, the creatures, the heroes and the pictures they
  use. No accounts, no campaigns. When the DM ends the session (or nobody uses it for 6 hours, or after 48 hours)
  it is deleted.
- Hit points, spell slots and won fights go back into the campaign on the DM's computer a few seconds after every
  change, and once more when the session ends.
- Monsters are moved by the session server (AI), so the game goes on even if the DM's computer sleeps; adding
  creatures or heroes, *Next fight* and *Reset* need the DM's app (it has the bestiary and the library).

## What Cloudflare is (in two lines)

Cloudflare runs small programs ("Workers") on its servers around the world. A **Durable Object** is a Worker with a
memory of its own: here, one per online game. The free plan is enough for a group of friends: 100,000 requests and
13,000 GB-s of running time a day (a game uses a few thousand of each per evening), and the objects sleep while
nobody acts.

## Which server? (menu top right of the DM home → Online play…)

| Way | For whom | What you need |
|---|---|---|
| **Play on someone's server** | you just want to play | the owner of a server says yes to your request |
| **Create your own server** | you want your own, free | a Cloudflare account (free) |
| **Advanced** | you already have an address | the address (and the create key, if the server has one) |

### Play on someone's server

Choose the server and press *Ask for access*. The list comes from the file **`servers.json`** next to `server.js`;
the first one is the default (in this repository: AEdral's server). *Another server…* lets you write any address,
the one its owner gave you. The request goes out with your DM account (name and e-mail): the owner gets an e-mail
with *Allow* / *Refuse*, and as soon as they allow it your app connects by itself (the window shows it). If the
server is open to everyone, the app tells you to write its address under *Advanced* instead.

`servers.json` is plain data, not code:

```json
{"servers": [
	{"name": "AEdral", "url": "https://dnd-tactics-sessions.aedral.workers.dev", "playPage": "https://aedral.github.io/behold/play/"},
	{"name": "Marco",  "url": "https://dnd-tactics-sessions.marco.workers.dev"}
]}
```

In your own copy you can change it, add servers or leave the list empty (`"servers": []`: then every DM writes an
address). The environment variable `OFFICIAL_SERVER` puts another default first without touching the file.
`playPage` is optional: the players' page works with any server (the link carries the server's address).

## Create your own server, step by step

A session server is the code in `worker/`, published on your Cloudflare account. Three ways, from the easiest:

### A. From the app (two clicks)

1. *Online play → Create your own server → Create my server*.
2. A browser window opens: log in to Cloudflare, or create a free account there (confirm the e-mail).
3. The app publishes the server and saves its address: your online games now use it. Done.

*Publish again (update)* does the same with the new code. If your server asks for a key (`ACCESS = approval` or a
`CREATE_KEY`) and this app has none that works, the app gives itself an owner key of its own: a secret
`OWNER_KEY_<COMPUTER NAME>` on the server, which does not touch `CREATE_KEY` or the keys of the other DMs. Each
computer you publish from gets its own; delete that secret in the Cloudflare dashboard to take one back.

Needs internet and Node's `npx` (it comes with Node). If Cloudflare says your account has no `workers.dev` address
yet: open *Workers & Pages* in the dashboard once (it makes one, e.g. `<you>.workers.dev`) and press the button again.

### B. From a terminal

```
cd worker
npx wrangler@4 login      # opens the browser: log in to (or create) your Cloudflare account
npx wrangler@4 deploy     # publishes the server and prints its address: https://dnd-tactics-sessions.<you>.workers.dev
```

Then in the app: *Online play → Advanced → Session server* = that address → *Test the server* → *Save*.
To update the server after a new version of Behold, run `npx wrangler@4 deploy` again.

### C. With GitHub (updates by itself at every release; also publishes your own players' page)

For a fork of the repository on your GitHub account (about 10 minutes, once):

1. **Cloudflare account** (free): <https://dash.cloudflare.com/sign-up>. Confirm the e-mail.
2. Open **Workers & Pages** in the dashboard once: your account gets a `workers.dev` subdomain (e.g. `<you>.workers.dev`).
3. **Account ID**: copy it from *Workers & Pages* (or the account's home page).
4. **API token**: top right → *My Profile* → *API Tokens* → *Create Token* → template **Edit Cloudflare Workers** →
   *Use template* → *Account Resources*: your account (and *All zones*) → *Continue to summary* → *Create Token*.
   Copy it: it is shown once.
5. On GitHub: **`<you>/behold` → Settings → Secrets and variables → Actions → New repository secret**, twice:
   `CLOUDFLARE_API_TOKEN` = the token, `CLOUDFLARE_ACCOUNT_ID` = the account ID.
6. **Settings → Pages → Source: GitHub Actions** (for the players' page).
7. Push a tag: `git tag v1.0.0 && git push origin v1.0.0`. The *Release* workflow deploys the session server (job
   **sessions**; its summary shows the address) and the players' page (job **pages**:
   `https://<you>.github.io/behold/play/`).
8. In the app: *Online play → Advanced*: session server and players' page = those two addresses → *Save*. Or put
   them in your `servers.json` (first line), so every copy of your fork offers your server.

Without the two secrets the release still works and simply skips the session server. Settings you add in the
Cloudflare dashboard (the secrets below) stay there across releases.

### Who may use your server

A new server is **open**: anyone who knows the address can open games on it. To close it:

- **Only you**: add a secret `CREATE_KEY` (Cloudflare dashboard → *Workers & Pages* → `dnd-tactics-sessions` →
  *Settings* → *Variables and Secrets* → *Add*, type *Secret*, then *Deploy*) and put the same value in the app under
  *Online play → Advanced → Create key*.
- **You, plus the DMs you allow by e-mail**: the next section.

## Letting other DMs ask for access (by e-mail), step by step

Other DMs choose your server and press *Ask for access*; you get an e-mail with **Allow** / **Refuse**; when you allow
it, their app connects by itself with a key of its own. To turn it on (once, about 10 minutes):

1. **Your session server must be v0.26 or later** (better v0.31+: older ones send broken *Allow* links). Open
   `https://<your server>/health` in the browser: it must show `"access": {… "registry": true …}`. If not, publish
   it again (way A, B or C above).
2. **An account on [Resend](https://resend.com)** (free, 100 e-mails a day), the service that sends the e-mails.
   Sign up **with the address that must receive the requests** (e.g. your Gmail): without a domain of your own,
   Resend's test sender (`onboarding@resend.dev`) only delivers to the address of the Resend account itself.
   Then *API Keys → Create API Key* (permission *Sending access*, *All domains*) and copy the key (`re_…`): it is
   shown only once.
3. **The settings of the session server.** Cloudflare dashboard → *Workers & Pages* → `dnd-tactics-sessions` →
   *Settings* → *Variables and Secrets* → *Add*. For each: environment *Production*, type **Secret**, then *Deploy*:

   | Name | Value |
   |---|---|
   | `ACCESS` | `approval` |
   | `ADMIN_KEY` | a long random text (e.g. from a password generator): it signs the Allow / Refuse links and lets you manage the keys |
   | `OWNER_EMAIL` | the address of the Resend account (where the requests arrive) |
   | `RESEND_API_KEY` | the `re_…` key of step 2 |
   | `CREATE_KEY` | your own key, so that your app doesn't have to ask: another long random text |

   (Or from a terminal, in `worker/`: `npx wrangler@4 secret put ACCESS` and so on.)
4. **Your own app:** *Online play → Advanced*: session server `https://<your server>`, *Create key* = the `CREATE_KEY`
   of step 3. Save. (With `ACCESS = approval` even your app needs a key.)
5. **Check:** `https://<your server>/health` must show `"mode": "approval"` and `"mail": true`. If a setting is
   missing, the DM who asks sees which one (*the e-mail could not be sent: the server is missing …*), and the
   request is saved anyway.
6. **Try it** from another DM account (another computer, or a second account on yours): choose *Another server…*,
   write your address, *Ask for access*. The e-mail arrives in a few seconds; look in *Spam* the first time and mark
   it as *Not spam*. *Allow* opens a page *Access granted*.
7. **Tell the others your address** (or put it in `servers.json` in your copy).

### Managing who has access

On Windows, **`manage-access.bat`** (double-click): it asks for the server address (remembered) and the
`ADMIN_KEY` (never saved), lists the allowed DMs and the requests still waiting, and revokes the one you pick by
number. Elsewhere, with `curl`:

```
curl -H "x-admin-key: $ADMIN_KEY" https://<your server>/api/access/list                                 # requests and keys
curl -H "x-admin-key: $ADMIN_KEY" -X POST -d '{"key":"u-…"}' https://<your server>/api/access/revoke    # take a key back
```

A revoked DM can no longer open games on your server; games already open go on until they end. To come back, they
ask again.

### Why doesn't the e-mail arrive?

| What you see | What to do |
|---|---|
| `/health` has no `access`, or `"registry": false` | the server is older than v0.26: publish it again |
| *This session server needs the owner's permission* when you play online, on your own server | your app has the address but no key: *Online play → Advanced → Create key* = the `CREATE_KEY` of step 3 (the window now says so) |
| *Allow* in the e-mail opens nothing (link to `https://registry/…`) | the server is older than v0.31: publish it again; meanwhile replace `https://registry` in the link with your server's address |
| *the server is missing: …* in the DM's window | add that secret (step 3) and *Deploy* |
| *Resend answered 403* | the Resend account is not on `OWNER_EMAIL`'s address, or the key has no sending access |
| *Resend answered 401* | the `RESEND_API_KEY` is wrong (copy it again: it starts with `re_`) |
| no error, no e-mail | look in Spam; on Resend → *Emails* you see every e-mail sent and whether it was delivered |

## Playing

1. Open the campaign board and press **Online** on a fight (▷ is still the game on your own server, for players on your
   network). The app builds the fight, sends it and its pictures to the session server and opens the game.
2. **Copy player link** (in the header) and send it to the players. They write their name, tap their hero (on the
   map or in the turn order) and *Play this hero*. A player can also **bring their own character** (*Bring my
   character*, a .json of the 5etools Characters builder) when joining or later: it waits under *Heroes waiting* in
   the DM's header until the DM places it (it stays in the campaign: party and Characters library) or declines it.
3. Play as usual. In the **⋯** menu:
   - **↻ New player link**: the old link stops working and whoever is in the game with it is sent out; send the
     new link only to the players you want.
   - **End online session**: the party is saved into the campaign and the session is deleted.
4. *Next fight ▶* continues in the same session (same link). The board shows a bar while a session is open
   (open the game, player link, new link, end).

## Options

- **Session lifetime**: `SESSION_IDLE_HOURS` (6) and `SESSION_MAX_HOURS` (48) in `worker/wrangler.jsonc`.
- **Without Cloudflare**: `node worker/dev.js` runs the same session server on Node (port 8787, sessions in memory).
  Put its public address in *Online play*. Players' page: any static copy of `node tools/build-play.js <folder>`.

## Notes

- The tokens and the map art of the game are sent to the session server shrunk (WebP, at most 512 px; map art
  1024 px) and are deleted with the session. The players see them only through the link.
- A character a player brings travels through the session server (at most 300 KB, a big portrait is dropped) and
  goes into the campaign only when the DM places it.
- The session server's code is `worker/index.js`; the rules and the AI are the same files as the DM's app
  (`lib/session.js`, `lib/engine.js`, `lib/ai.js`).
