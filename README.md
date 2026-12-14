# Behold

*(formerly D&D Tactics; the repository, the container image and the Helm chart keep the name `dnd-tactics`)*

Turn-based tactical combat with the D&D 5e (2014) rules, in the style of Baldur's Gate, played in the browser.
Rules data (monsters, spells, items, classes) comes from [5etools](https://5e.tools); characters come from the
**5etools Characters** extension and are computed by the same rules engine.

![A fight on the forest road](docs/assets/game.webp)

| | |
|---|---|
| Project page (latest release) | https://aedral.github.io/dnd-tactics/ |
| Players' page of online games | https://aedral.github.io/dnd-tactics/play/ |
| Online session server | Cloudflare Worker `dnd-tactics-sessions` (`worker/`, see [docs/online.md](docs/online.md)) |
| Container image | `ghcr.io/aedral/dnd-tactics` (`:vX.Y.Z`, `:X.Y.Z`, `:latest`; amd64 + arm64) |
| Helm chart | `oci://ghcr.io/aedral/dnd-tactics/dnd-tactics` |
| Docker Compose | http://localhost:3080 |
| Node | http://localhost:3000 |

## Run it

With Docker (everything the game saves goes into the `/data` volume):

```bash
docker run -d --name dnd-tactics -p 3080:80 -v dnd-tactics-data:/data ghcr.io/aedral/dnd-tactics:latest
# or, from this folder:
docker compose up --build        # http://localhost:3080, data in ./data
```

On Kubernetes:

```bash
helm install dnd-tactics oci://ghcr.io/aedral/dnd-tactics/dnd-tactics --version <X.Y.Z>
kubectl port-forward svc/dnd-tactics 3080:80
```

The chart runs one replica (games live in the server's memory) with a 2 Gi volume for `/data`; see
`helm/dnd-tactics/values.yaml` for the ingress (WebSocket timeouts already set for ingress-nginx), `persistence.*` and
`app.dmSignup`. In the container the art pack goes into `/data/assets` (`./data/assets` with Compose).

Folders, all changeable with environment variables: `LIBRARY_DIR` (accounts, campaigns, maps, characters),
`SAVES_DIR` (games), `CACHE_DIR` (5etools data), `ASSETS_DIR` (art pack). `GET /health` answers `{ok, version}`.

## Release

Commits on `main` publish nothing. A tag publishes everything (`.github/workflows/release.yml`):

```bash
git tag v0.16.0          # the same version as package.json
git push origin v0.16.0
```

1. checks that the code parses, then builds and pushes the image to GHCR: `:v0.16.0`, `:0.16.0`, `:latest` (amd64 + arm64)
2. lints, packages and pushes the Helm chart to GHCR (`--version 0.16.0`, image tag `v0.16.0`)
3. deploys the online session server (`worker/`) to Cloudflare Workers, if the `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` secrets are set ([docs/online.md](docs/online.md))
4. publishes on GitHub Pages `pages/` (the project page, with the commands of that release) and `play/`, the players'
   page of online games (`node tools/build-play.js`)

GitHub Pages can't run the game (it needs the Node server): it shows the project page with the install commands of the
latest release. One-time setup: **Settings → Pages → Source: GitHub Actions** (if the first run fails with *Get Pages site
failed*, set it and re-run the workflow); to pull without logging in, make the two GHCR packages (`dnd-tactics` and
`dnd-tactics/dnd-tactics`) public in their *Package settings*. Method: [docs/repo-org.md](docs/repo-org.md).

## Online games

Players don't need to be on your network: the DM's app sends a fight to a small session server on Cloudflare (free
plan) and the players open a link to the players' page on GitHub Pages, from any computer or phone. The session
server keeps only the game in progress and deletes it when the DM ends the session (or after 6 hours unused); the
party's status goes back into the campaign on the DM's computer. On the campaign board, **Online** plays a fight online,
▷ on your own server.

Which server: ask for access to someone's server (the list is in `servers.json`, the first one is the default; any
other address can be written), or create your own, free, from the app in two clicks, from a terminal or with GitHub
releases. The step-by-step guide, letting other DMs ask for access by e-mail and managing who has access:
**[docs/online.md](docs/online.md)**.

## DM from an Android phone

The DM's server also runs on an Android phone, with **Termux** (a free Linux terminal for Android):

1. Install Termux from F-Droid (https://f-droid.org/packages/com.termux/) or from its GitHub releases
   (https://github.com/termux/termux-app/releases).
2. In Termux:
   ```bash
   pkg update && pkg install -y git
   git clone https://github.com/AEdral/dnd-tactics.git
   cd dnd-tactics
   bash start.sh
   ```
   The first time `start.sh` installs Node.js; then it starts the server, keeps it running with the screen off
   (wake lock) and opens the browser on `http://localhost:3000`. Next times: `cd dnd-tactics && bash start.sh`
   (`git pull` first to update). Stop it with CTRL + C (the CTRL key is above the keyboard).
3. Players: on the same Wi-Fi, or connected to the **phone's hotspot**, with the address `start.sh` prints
   (`http://<phone-ip>:3000`); from anywhere with the **Online** games (Cloudflare session server).

The art pack is not in the repository: copy its images into `dnd-tactics/assets` on the phone (e.g. with
`termux-setup-storage` and `cp -r ~/storage/downloads/assets ~/dnd-tactics/`), or play with the plain tokens.
If the players' address is not shown (recent Android versions hide it from apps), read the phone's IP in
*Settings → Wi-Fi → network details* and start with `LAN_IP=<that ip> bash start.sh`.
`start.sh` works on Linux and macOS too.

## Start from source

Requires **Node.js 18+** and nothing else (no `npm install`).

```
node server.js          # or start.bat (Windows, double-click) / bash start.sh (Linux, macOS, Android)
```

Open <http://localhost:3000>. The first start downloads the 5etools data it needs into `cache/`
(to use a local copy instead: `DATA_DIR=path/to/5etools-src/data node server.js`).

On Windows the first double-click on `start.bat` also adds a **Behold** shortcut, with the Behold icon,
to the desktop and the Start menu (`public/behold.ico`). If you move the folder, delete the shortcuts
and start `start.bat` again to recreate them.

## Art: tokens and map assets (Forgotten Adventures)

The game can use the tokens and mapmaking assets of [Forgotten Adventures](https://www.forgotten-adventures.net/live-gallery/).
They are free for personal use but may not be redistributed, so they are **not included**: download them yourself and put
them in the `assets/` folder (any sub-folders; `assets/` is git-ignored).

1. From the live gallery / *Tokens* download the creature token packs you want (e.g. humanoids, undead, beasts, celestials),
   and from *Mapmaking* the textures and props (grass, dirt, stone floors, water, wood planks, trees, rocks, pillars,
   sarcophagi, crates, rubble, bushes, doors, stairs).
2. Unzip them into `dnd-tactics/assets/` and restart the server (it prints how many images it found).

Monsters, summons and pre-generated heroes get the token whose file name matches their name, using the FA naming
(`Goblin_Fighter_D1_Sword_Shield`, `Owlbear_A1_Large_Scale130`...): the creature name, its weapons (a goblin with a scimitar
prefers a sword token), its size and type. Creatures of the same kind get different variants (A1, A2...). The `Large`/`Huge`
and `ScaleNNN` parts of the file name set how big the token is drawn, so big art overflows its squares as in the VTTs.
Imported characters keep their own portrait.

The DM, clicking a creature:
- sees its **stat block** from the 5e manual (only the DM; players see name, HP bar and conditions);
- **Size**: changes the creature's size category (Tiny → Gargantuan), i.e. the squares it occupies;
- **Token** slider: resizes only the picture (25%–300%), without changing the rules;
- **Upload…**: uses your own PNG / JPEG / WebP for that creature (imported characters too), in this game only: the picture is
  shrunk to 512 px and kept with the game's save (`saves/uploads/<game>/`); **Default** goes back to the original token or portrait;
- **Token…**: picks another picture; a fixed choice can be saved in `assets/overrides.json`
  (`{"goblin boss": "Tokens/…/Goblin_Boss_B1.png"}`).

*Add creature* (DM) lists the whole 5etools bestiary (2014 books) grouped by creature type and sorted by CR, with a name filter:
click one to put it on the map (enemy, ally or neutral) with its stat block and token; during combat it rolls initiative and
joins the order. Monsters that FA renames for licensing get their FA token from a table checked against the art (`FA_ALIAS` in
`lib/assets.js`): Mind Flayer → Ceremorph (Arcanist → Ceremorph Warlock, Ulitharid → Sovereign, Alhoon → Lich), Beholder → Eye Monster,
Spectator → Lesser Eye Monster, Gauth → Eye Freak, Nothic → Evil Eye, Grell → Tentacle Brain, Intellect Devourer → Brain Devourer,
Neogi → Neonid, Githyanki → Astralfolk (Githzerai → Astralfolk Monk), Yuan-ti → Serpentfolk, Kuo-toa → Fishfolk, Slaad → Limbo Frog,
Modrons → Unidron/Bidron/Tridron/Tetradron/Quintadron, Quaggoth → Deep Bear, Aarakocra/Kenku → Birdfolk, Bullywug/Grung → Froglin,
Thri-kreen → Bugfolk, Tabaxi → Catfolk, Tortle → Turtlefolk, Displacer Beast → Phase Panther, Hook Horror → Hook Monster,
Abishai → Dragon Devil, Nycaloth → Hulking Fiend, Graz'zt → Dark Prince Demon, Zariel → Fallen Archangel, Juiblex → Slime Demon,
Dracolich → Dragon Skeleton Spirit, the specialist wizards, giant scions, deathlocks... Anything else: put the file you want in
`assets/overrides.json` (`{"mind flayer": "Adversaries/Ceremorphs/Ceremorph_A2_….png"}`) or use *Token…* in game. Matching uses the
creature's head word (Ogre Skeleton → skeleton, Goblin Boss → goblin, Vistana Assassin → Humanoid Assassin) and the type in the
file name (an undead never gets a beast token). When no token fits, the creature keeps the plain disc rather than a wrong picture.

Water is always drawn by the game (one pool with banks), not with art textures. Maps are textured
with the matching textures and props; without assets the built-in drawn style is used. A credit to Forgotten Adventures is shown
on the map, as their license requires.

## Playing

- **DM**: choose a scenario and *Create game*. Copy the *player link* and send it to the players
  (on the same network: `http://<your-ip>:3000`; over the internet you need port forwarding or a tunnel such as ngrok / Cloudflare Tunnel).
- **Players**: open the link, enter a name and *Join*. Take a hero of the fight with *Play this hero*, or bring their own:
  the JSON exported from 5etools Characters (*My Characters → ⋯ → Export*), with *Bring my character* (on the join page
  of an online game, or in the game) or *Upload a character* (campaign link). A character a player brings does not
  appear by itself: it waits for the DM.
- **Before the fight (setup)** the DM prepares the map: *Heroes waiting (n)* in the header lists the characters the
  players brought (*Place* puts one on the map, played by whoever brought it, and in a campaign it stays in the party
  and the Characters library; *Decline* leaves it out); *Add character* adds any hero of the Characters page, *+ Creature*
  monsters and NPCs. The DM drags the tokens where they start, decides which creatures are **automatic** (AI) or
  **manual** (the DM moves them), then *Start combat*. Party heroes nobody plays are automatic too.

### The battle screen

- **Header**: the fight and the round, whose turn it is; for the DM the combat tools (Start, Pause AI, Confirm turns,
  undo, + Creature, Next fight), *Heroes waiting* when players brought characters, **Copy player link** always in
  view, and the others under **⋯** (home, board, new link, rests, reset, add / import a character).
- **Combat log** on the left: *☰ Log* or « hides it (remembered). Newest first, in blocks by turn; every action is one
  entry with what it did in a few words on top (“Goblin 1 shoots Lyra Swiftarrow! Miss.”, “Mordai Vex casts Eldritch
  Blast! Hits Bandit 2! 12 force damage. Bandit 2 is defeated.”) and all the data under it (attack rolls, damage dice, saves).
- **Turn order** over the map: a translucent bar with each creature's token, name, initiative and health; it scrolls
  sideways, follows the turn, and a click selects the creature.
- **Details** on the right, for the selected creature. The DM sees everything (stat block, HP, conditions, controls).
  A player sees all of their own hero; of the others only the name, how they are doing (healthy / bloodied / down),
  their conditions and the **description**: for monsters the text of the bestiary (5etools), for heroes race, appearance
  and notes of the character sheet. The DM can write their own description for the players, and sees the notes of the
  NPC folder.
- **Action bar** at the bottom: the hero whose turn it is, what is left (**Move · Action · Bonus · Reaction**) and the
  actions in groups (attacks, spells by level, special, actions…). The four pills are filters: *Bonus* shows only what
  uses the bonus action, *Move* what moves you, *Reaction* the automatic reactions; tap again to see everything.
  A spell's options (slot, metamagic, targets) open over the map.

### Confirm turns (for narrating)

**Confirm turns** (DM, before or during the fight) changes how the creatures with *Auto: on* play: they still choose
and do everything by themselves, but when they are done they stop, and the action bar shows **what they did** this
turn with a pulsing **End turn ▶**. The DM reads it, tells the table what happens, and ends the turn (or Space); the
next creature goes on. The players see “… has finished — the DM is telling what happens”. Switch it off and the
automatic creatures end their turns by themselves again. It works in online games too.

### On your turn

The bar shows only what you can still do: once the action is spent, only bonus actions and what else is left remain
(and after a bonus-action spell only cantrips, as the rules say). Casting an action spell as a sorcerer with Quickened Spell
asks every time *Cast with: Action / Bonus action (2 SP)*; summons with forms (Summon Celestial: Avenger or Defender) ask
for the form, and the Defender's Radiant Mace gives temporary HP.

- **Movement**: click a lit square (the cost in feet is shown; difficult terrain costs double, prone halves movement).
  Leaving an enemy's reach provokes an **opportunity attack** unless you Disengaged.
- **Action**: Attack (with Extra Attack / Multiattack), Cast a Spell, Dash, Disengage, Dodge, Help, special abilities.
- **Bonus action**: bonus-action spells (Healing Word...), Cunning Action, Second Wind, Nimble Escape...
- **Reaction**: opportunity attacks are taken automatically when available.
- Spells: attack rolls, saving throws with half damage, areas (sphere, cone, line, cube) with a template that follows the mouse,
  upcasting, cantrip scaling, healing, conditions with repeated saves, concentration (CON saves when damaged).
  Spells without automation (summons, utility) can still be cast: the DM resolves the effect.
- Rules handled: advantage/disadvantage (prone, Dodge, conditions, Pack Tactics, ranged attacks in melee, long range, Help),
  half cover from trees, pillars and creatures, critical hits, Sneak Attack, resistances/immunities/vulnerabilities,
  monster recharge abilities and on-hit effects (ghoul paralysis, wolf trip, grapples), Undead Fortitude,
  death saving throws, massive damage, concentration.

### Vision and animations

The map is redrawn only when something changes (nothing runs while the game is still); pictures are shrunk once to 512 px,
the vision shading is a single image, so even big art packs stay light for the browser and the graphics card.

Tokens have no coloured ring: art tokens are drawn as they are and turn to face where the creature walks or what it
attacks. You can turn a token yourself (the DM any creature, a player their own): select it and press Q / E (45°, with
Shift 15°), Shift + mouse wheel, or the ⟲ ⟳ buttons on its card. Portraits of imported characters don't turn.

Creatures walk square by square along their path (also the AI and the other players' moves); teleports (Misty Step) fade out
in silver mist and reappear at the arrival square.

Each hero sees up to 120 ft. in daylight; in the dark (the crypt) as far as its darkvision, or 40 ft. with a torch.
Walls, pillars and trees block the line of sight. Squares your heroes can't see are shaded darker (never black). The DM can
show what any creature sees with *Vision* in its card. Attacks, spells and abilities are animated: bolts and rays coloured
by damage type, arrows, sword arcs, explosions shaped like the spell area (sphere, cone, line, cube), healing, Shield,
Misty Step, summons, Stinking Cloud and Spirit Guardians stay visible while they last.

### Spells, metamagic and reactions

- **Casting**: choose the slot (or a free casting, e.g. Fey Touched), the Metamagic and the targets in the cast panel.
  Multi-target spells collect targets on the map: Eldritch Blast beams (click the same creature again for another beam),
  Scorching Ray, Magic Missile, upcast Hold Person / Invisibility / Bless, Twinned Spell.
- **Metamagic** (sorcery points = sorcerer level): Careful, Distant, Empowered, Extended, Heightened, Quickened, Subtle,
  Twinned, Seeking, Transmuted. Only one option per spell except Empowered. **Font of Magic** converts slots and points
  (bonus action). The bonus-action spell rule is enforced (after a leveled bonus-action spell only an action cantrip).
- **Concentration**: one spell at a time, CON save (DC 10 or half the damage) when hurt, lost when incapacitated or at 0 HP;
  when it ends its effects end too (Haste → lethargy, Dominate → the creature returns to its side, summons vanish).
- Spells with their exact rules: Haste (double speed, +2 AC, advantage on DEX saves, extra action limited to one weapon attack,
  Dash, Disengage; lethargy when it ends), Invisibility (ends when the creature attacks or casts) and Greater Invisibility,
  Hex / Hunter's Mark (+1d6 on every hit, move the curse with a bonus action), Shield, Counterspell (ability check above its level),
  Sanctuary, Hypnotic Pattern (ends on damage, "Shake awake" action), Stinking Cloud (lose the action on a failed CON save),
  Aura of Vitality (bonus-action 2d6 healing), Dominate Person (advantage in combat, new save when damaged), Suggestion,
  Misty Step, Bless, Bane, Shield of Faith, Mage Armor, Blur, Faerie Fire, Sleep, Command, Slow, Spiritual Weapon,
  Spirit Guardians, Mass Healing Word, TCE summons (Summon Celestial, Fey, Undead…: stat block scaled to the slot, acts after you).
  Every attack/save/area/healing spell is automated from its 5etools data; utility spells are logged for the DM.
- **Reactions are automatic**, set per character in its card: opportunity attacks, Shield when it turns a hit into a miss,
  Counterspell for enemy spells of a chosen level or higher, Favored by the Gods (Divine Soul) on a failed save or a missed attack.
- More spells with their PHB rules: Blade Ward, True Strike, Resistance, Spare the Dying, Thorn Whip (pull), Shillelagh,
  Armor of Agathys, False Life, Heroism, Color Spray, Compelled Duel, Expeditious Retreat, Longstrider, Protection from Evil
  and Good, Divine Favor, Chromatic Orb (damage type), Guiding Bolt (advantage on the next attack), Witch Bolt (1d12 each turn),
  Hellish Rebuke (automatic reaction), Thunderwave (push), Enlarge/Reduce, Flame Blade, Heat Metal, Melf's Acid Arrow,
  Aid, Barkskin, Enhance Ability, Lesser Restoration, Magic Weapon, Mirror Image, Ray of Enfeeblement, Warding Bond,
  See Invisibility, Beacon of Hope, Bestow Curse, Call Lightning, Crusader's Mantle, Elemental Weapon, Vampiric Touch,
  Dispel Magic, Protection from Energy, Revivify, Conjure Animals, Banishment, Dimension Door, Fire Shield, Phantasmal Killer.
  **Lingering areas**: Cloud of Daggers, Moonbeam (moved with an action), Flaming Sphere (moved and rammed with a bonus action),
  Spike Growth (damage for every 5 ft. walked), Hunger of Hadar, Evard's Black Tentacles, Cloudkill, Sleet Storm.
  **Smites and strikes** are readied with the bonus action and hit with the next weapon attack: Searing, Thunderous, Wrathful,
  Branding, Blinding, Staggering and Banishing Smite, Ensnaring Strike, Hail of Thorns, Lightning Arrow.
- Other features: Genie's Wrath, Agonizing Blast, Second Wind, Cunning Action, Tabaxi Feline Agility and Cat's Claws.

### Class features

Every PHB class plays its features in the **Class features** group of the action bar (uses left are shown next to the
action pills, and come back with a short or long rest as the rules say):

| Class | What the game plays |
|---|---|
| Barbarian | Rage (+damage, resistance to B/P/S, advantage on STR saves), Reckless Attack, Danger Sense; Berserker: Frenzy (bonus attack) |
| Bard | Bardic Inspiration (the die is added by itself to a failed save or a missed attack when it can change it); Lore: Cutting Words (reaction) |
| Cleric | Channel Divinity: Turn Undead and Destroy Undead; Life: Disciple of Life, Preserve Life |
| Druid | Wild Shape into a beast (CR and movement limits; back to the druid at 0 HP, extra damage carries over); Moon: bonus action, Combat Wild Shape healing |
| Fighter | Second Wind, Action Surge, Extra Attack; Champion: critical hits on 19-20 |
| Monk | Martial Arts (DEX, martial arts die, bonus unarmed strike), Ki: Flurry of Blows, Patient Defense, Step of the Wind, Stunning Strike; Deflect Missiles; Open Hand Technique |
| Paladin | Lay on Hands, Divine Smite (never / on critical hits / on every hit: *On hit* in the bar), Devotion: Sacred Weapon, Turn the Unholy |
| Ranger | Hunter: Colossus Slayer |
| Rogue | Sneak Attack, Cunning Action, Steady Aim, Uncanny Dodge (reaction), Evasion |
| Sorcerer | Font of Magic and every Metamagic |
| Warlock | Agonizing Blast; Fiend: Dark One's Blessing |
| Wizard | Arcane Recovery (on a short rest); Evocation: Sculpt Spells (allies in your evocation areas are spared) |

The automatic heroes use them too (rage before charging, Flurry with ki to spare, Lay on Hands on a fallen friend...).
`node tools/playtest.js [class] [fights]` plays every class at levels 1, 3 and 5 next to a fighter and reports what was used
and any error.

### DM tools

- **↶ Undo** (DM only): if something happened in the current turn, it goes back to the start of this turn (*↶ Undo turn*);
  if nothing happened yet, to the start of the previous creature's turn (*↶ Previous turn*). Press it again to keep going
  back (up to 12 turns). After an undo the automatic creatures are paused (*Resume AI*). It also works after the server
  restarts and in online games.
- Select any token to change HP, toggle conditions, switch it between automatic and manual, hide it, assign it to a player or remove it.
- *Reset* restarts the scenario (imported characters are kept).

## Logging in: Dungeon Master or player

The start page is a title screen (a living scene: the frozen peaks, the Nine Hells, the deep forest, the endless dunes,
the Underdark)
with the DM's login only: players never need an account, they come with a link. **Background** at the bottom changes the
scene (one of the five, or Off). The first visit draws one at random, then it stays on every page and every visit
until you change it; the choice is remembered in that browser and the same
backdrop stays, dimmed, behind the DM home and the campaign board.
- **Dungeon Master** — *Create a DM account* (a user name, an e-mail and a password of at least 6 characters), then *Enter*.
  The e-mail is the one used when you ask for access to a session server (*Online play → Play on someone's server*). Accounts
  are kept in `library/accounts.json` (passwords as scrypt hashes; a login lasts 30 days on that device). Every DM has the
  **DM home**: campaigns, characters, maps and quick battles. Campaigns and maps belong to the DM who made them (other DMs
  don't see them); the examples are shared by every DM; characters are shared by everybody. Only a DM can change maps and
  campaigns, start games and delete characters. *Change password* (it logs out your other devices) and *Log out* are in the
  menu at the top right. To stop new sign-ups once your account exists, start the server with `DM_SIGNUP=off`.
  The **Characters** list of the DM home has a search box, filters (class, level range, *Ready-made* or *Yours*) and
  sorting (name, level, class, recently changed), remembered in the browser; *+ Ready-made hero* makes a hero of any
  class and level. The **map editor** (*Maps*): your maps with their pictures on the left, *+ New* to start from a
  generated cave, crypt or forest, an empty room or a scenario; the map's name, look, light and size in the header; the
  tools (Terrain, Pictures, Move, Party start) float over the board, and the palette of the tool is on the right.
  Coming from v0.12–0.14: the old DM password still works, with the user name `dm`.
- **Join a campaign** — players open the link of a campaign (`http://<dm-computer>:3000/join/<id>/<key>`, *Copy* on the
  DM home, *Player link* on the board and *Copy player link* in the game; it uses the computer's network address when the DM
  is on `localhost`). On the campaign page they write their name and pick their hero: one of the campaign's party, one they
  made before, a `.json` of the 5etools Characters builder, or a new one made in the builder; they can also upload its
  top-down token. They enter the fight the DM is running, or wait for it and go in by themselves when it starts; when the DM
  moves on to another fight, they follow. Quick battles use a link with a game code (`/?room=CODE`): the player only writes a name.
- **A new link keeps unwanted players out** — **↻** next to the link on the DM home (or *↻ New link* on the board) makes a new
  player link. The old one stops working at once: whoever is in the campaign's game with it is sent out (their heroes go
  back to the DM) and can't come back with it. Send the new link only to the players you want.

## Phones and tablets

Every page works on a phone. In the game the turn order stays over the map, the map takes the screen (one finger pans,
two fingers zoom, a tap is a click; the DM drags tokens during setup) and the action bar is at the bottom; the combat log
(*☰ Log*) and the details (ⓘ, or a tap on a creature) slide in from the sides. The DM's other tools are under ⋯.
On the board, the fights scroll sideways in each level and the *Level* menu of a card moves it to another level (drag & drop
needs a mouse); the map editor and the Fight manager draw and place with one finger and pan / zoom with two.

## Examples

The first time the server starts with an empty `library/`, it copies in the examples of `examples/` (also later with
*Restore the examples* in the DM menu, which puts back the example files you changed and leaves the rest alone):

| What | Files | What it shows |
|---|---|---|
| **Campaign** "Example — Shadows over Millbrook" | `examples/dungeons/ex-campaign.json` | 4 fights on 3 levels (level 2 has two alternative fights), the party, the NPC folder, difficulty per fight |
| **Fights** | inside the campaign (`fights`) | level 1 *The cave mouth* (medium); level 2 *Ambush on the road* (hard, with a neutral NPC) or *Wolves in the woods* (hard); level 3 *The Bone Priest* (hard, rest before) |
| **NPCs** | inside the campaign (`npcs`) | Grik the Boss (Goblin Boss), Captain Vex (Bandit Captain), The Bone Priest (Cult Fanatic), Old Hask (Commoner, neutral) |
| **Maps** | `examples/maps/ex-map-*.json` | a dark goblin cave (water, rubble, stairs), a lit forest road (trees, brush, a stream with a wooden bridge), a dark ruined chapel (wooden floor, pews, doors, side rooms) |
| **Characters** (level 3, 5etools Characters format) | `examples/characters/ex-pc-*.json` | Thorin Ashbeard (Dwarf Paladin, Devotion), Lyra Swiftarrow (Wood Elf Ranger, Hunter), Mordai Vex (Tiefling Warlock, Fiend, Pact of the Tome), Wren Tumblefoot (Gnome Bard, Lore) |

**Templates and ready-made heroes** (`tools/make-templates.js`, copied into the library at the next start of the server):

| Campaign template | Party | Fights |
|---|---|---|
| **The Kobold Warren** | 4 × level 1: fighter, cleric, rogue, wizard | kobolds in the tunnels, giant rats in the nest, Chief Snagtooth and his centipede |
| **Arena of Trials** | 4 × level 3: barbarian, monk, druid, bard | a goblin pack, the bone gate (undead: Turn Undead), the arena champion |
| **The Sunken Temple** | 4 × level 5: paladin, ranger, sorcerer, warlock | sahuagin raiders, ghouls and ghasts, Vithrax the young black dragon |

Plus a ready-made hero of level 3 for every class (*Characters*): Kael Stonefist (Half-Orc Barbarian), Lirael Songweaver
(Halfling Bard), Sister Maren (Dwarf Cleric), Thistle Greenbough (Wood Elf Druid), Sir Aldric Vane (Human Fighter),
Kiri Windstep (Human Monk), Seraphine Dawnshield (Human Paladin), Oren Thorne (Wood Elf Ranger), Sable Quickfingers
(Halfling Rogue), Ignis Varr (Tiefling Sorcerer), Corvin Ashe (Human Warlock), Elara Quill (Gnome Wizard). Swap any of
them into a campaign's party on its board. An example you deleted does not come back by itself (only with *Restore the examples*).

They are made by `node tools/make-examples.js`, which also checks that every creature stands on a free square: change it
to make your own starting set. In a map, each row of `tiles` is a line of squares:
`.` floor, `,` dirt, `=` wooden floor, `#` wall, `D` door, `~` shallow water, `W` deep water, `r` rubble, `x` brush,
`s` stairs, `T` tree, `p` pillar/boulder, `c` crate/coffin/low wall; `partySpawns` are the squares where the heroes start.

**Online play** (*Online play…* in the DM's menu): ask for access to a session server (the first of `servers.json` by
default, or any address: its owner gets an e-mail and says yes or no), or create your own free server on Cloudflare in a few clicks. The whole process, the owner's setup of the
e-mail approval and what to do when the e-mail doesn't arrive are in [docs/online.md](docs/online.md).

**Effects**: spells and attacks are drawn with particles (projectiles with trails, explosions that fill the area, cones and
lines, sword swings with sparks, healing motes, casting runes), coloured by damage type; lingering areas (Moonbeam, Flaming
Sphere, Cloud of Daggers, clouds, darkness, Spirit Guardians) keep moving while they last.

**Tokens for everyone**: a creature with no token of its own in your art packs gets a stand-in of the same type and size
(a priest for a priest, an archer for a bowman, a fiend for a fiend), always the same one for the same name.
`node tools/token-report.js [sources]` lists who uses a stand-in; a fixed choice goes in `assets/overrides.json`.

## The DM's tools: Maps, Characters, Dungeons

The pages at the top of the tools (`/maps.html`, `/characters.html`, `/dungeons.html`, also linked from the start page)
save into the `library/` folder of the game (one JSON per map, character and dungeon; uploaded pictures in `library/tokens/`).

**How maps look.** The rules work on squares, but the map is painted, in the style of Inkarnate: grass, dirt, cave
floor, flagstones and planks are painted textures that blend into each other along soft, uneven borders; tufts,
flowers, pebbles, cracks, moss and bones are scattered on the ground; water has a wet bank, depth, ripples and foam
along the shore; walls and cliffs are rock with a lit rim and a soft shadow on the floor (built walls in courses of
blocks, caves rounded and rough); trees (leafy or firs), bushes, boulders, pillars, rubble, crates, coffins, doors and
stairs are drawn with their shadows. Where the art pack has map pictures (textures, trees, rocks…) they are used as
stamps instead. The picture is painted once per map (a 30×20 map in about a quarter of a second) and kept: moving a
picture or playing does not repaint it; while you paint terrain the editor shows a quick preview, then the full map.

**Maps** — draw a battle map square by square:
- *Terrain* paints what the rules use: floor, dirt, wooden floor, wall, door, shallow water (difficult), deep water (blocks),
  rubble, brush, stairs (difficult), tree (blocks, half cover), pillar/boulder (blocks movement and sight), crate/coffin/low wall
  (half cover). Brush 1×1, 3×3, 5×5; Shift+drag fills a rectangle; Alt+click fills an area.
- *Shapes* folder: *Path* (key T) and *Area* (key Z), in the spirit of Canvas of Kings: click the points of a line (double-click or Enter
  to finish) or of an outline (click the first point to close it) and the squares fill themselves, with random details.
  Paths: road, river (shallow banks, deep middle), stream, wall with towers (a tower every N squares), low wall / fence,
  line of trees, hedge, corridor. Areas: forest (trees in clumps with glades), thicket, lake (shallow shore), marsh,
  rubble field, rocky ground, field / clearing, building (walls, wooden, stone or earth floor, a door on the longest side,
  furniture along the walls) and cave room. Width, density and tower spacing are set on the right. The shapes stay on the
  map: select one to drag its points, click its line to add a point, Alt+click a point to remove it, change its kind or
  settings, *Reroll* the random details, *Delete* it (what was under it comes back) or *Keep as painted* (the squares stay,
  the shape goes). Squares painted by hand over a shape stay as painted.
- *Pictures* places any image of the `assets` folder on the map (furniture, statues, trees… from map packs): only decoration,
  what blocks is the terrain under it. Move / edit: drag, Q/E rotate, +/- size, Del delete.
- *Party start* marks where the heroes appear. Look (dungeon stone or outdoor grass), light (bright or darkness), size up to 80×80.
- Ctrl+Z / Ctrl+Y undo and redo, Ctrl+S save. A new map can be **generated** ready to use (a cave, dungeon rooms with
  doors, a forest clearing, a road with a stream and a bridge: the heroes' starting squares included), or start empty or
  from one of the two scenarios.

**Characters** — the character builder and sheet of the *5etools Characters* extension, the same code, running on the game
server (5etools data and look are downloaded from 5e.tools once and cached in `cache/`). Rules default to 2014 only.
Each character can have a **top-down token** (*Token…*): it is the picture used on the battle map. In a game, *Add character*
brings one of them in (DM or players).

**Guided creation** — *+ New campaign* asks how to start: from a **template** (your own copy of it, ready to play) or empty.
An empty campaign shows the **first steps** on its board until it is ready: choose the heroes, add a fight, check the
creatures, send the link. In the *Character manager*, **Add a ready-made hero** makes a hero of any class at any level
(1-20) with its choices, spells and equipment filled in. **+ Fight** asks three things: the map, how hard (easy, medium,
hard, deadly for the party, with the DMG 2014 rules) and who (goblins, undead, bandits, a dragon…): the creatures are
chosen and placed on the far side of the map, then the Fight manager opens to adjust them. Every fight shows its
**difficulty** for the party (on the card and in the Fight manager).

**Dungeons** — a board per dungeon:
- at the top, the **party status**: every hero of the party with hit points, temporary HP and hit dice left, as they were
  at the end of their last fight (saved by the game every second). Click a hero for slots, sorcery points and hit dice;
  *Short rest* (pact slots, Second Wind, Favored by the Gods back; then spend hit dice from each hero's card), *Long rest*,
  *Reset to fresh*;
- the **fights by level**: a dungeon is a list of levels, and each level holds one or more fights in parallel (alternative
  paths, or rooms the party can clear in any order). Each level has a name, *+ Fight*, and ✕ to remove it when empty;
  *+ Add a level* at the bottom. Each fight card shows a preview of the map with its creatures, name, map, light,
  which heroes take part (click a hero to leave them out of that fight) and ✓ *won*; drag ⋮⋮ to move a fight inside
  its level or to another level; **▷** plays that fight with the party as it is now. A fight won in the game is
  ticked by itself. In the game, *⌂ Board* goes back, and *Next fight ▶* lets the DM choose among the fights of the same
  level not won yet and those of the next level;
- the **NPC folder**: named creatures of this dungeon (a stat block of the bestiary, a name, your own token or the art
  pack's, notes); they are placed in fights like any creature and keep their picture;
- at the bottom, the **Character manager** (who is in the party, token upload, sheet / edit / create / delete in the
  5etools builder), the **Maps manager** (thumbnails, edit / duplicate / delete, draw a new one) and the
  **Fight manager** (every fight: map, light, creatures from the bestiary or the NPC folder placed on the map).
Everything is saved as you go. The rules of the rests are those of the PHB (2014), chapter 8.

## Scenarios

| | Level | |
|---|---|---|
| **Ambush at Hollow Bend** | 4 × level 3 | Forest road: goblin archers in the trees, skulkers in the thicket, the goblin boss and two wolves at the bridge. |
| **The Drowned Crypt** | 4 × level 5 | Flooded hall with pillars: skeletons, zombies in the water, two ghouls, a wight and the Bone Priest (cult fanatic). |

Scenarios are JSON files in `scenarios/` (map as rows of characters, enemies by 5etools name and source, pre-generated heroes).
Map legend: `.` floor/grass, `,` road, `#` wall, `T` tree, `p` pillar/boulder, `x` brush, `r` rubble, `~` shallow water,
`W` deep water, `=` bridge, `c` crate/sarcophagus (cover), `s` stairs, `D` door. `tools/make-scenarios.py` generates the two included ones.

`npm run sim -- crypt 50` plays a scenario 50 times with every creature on AI (useful to check balance).

## Project layout

```
server.js            http + WebSocket server, rooms, roles, undo history, AI scheduling
lib/engine.js        rules engine: turns, movement, attacks, spells, conditions, damage, death saves
lib/ai.js            AI for automatic creatures
lib/units.js         monsters from 5etools statblocks, heroes from 5etools Characters, spell models
lib/data.js          5etools data loader with cache
lib/cs5e/            rules libraries of the 5etools Characters extension
lib/ws.js            minimal WebSocket implementation
lib/library.js       the DM's library: maps, dungeons, characters (./library)
lib/auth.js          DM accounts and login sessions
public/home.css      start page, DM home (dm.html / dm.js), campaign page for players (join.html / join.js)
public/              browser client (canvas top-down map); maprender.js draws maps for the game and the editors
public/touch.js      touch on the map canvases (pan, pinch-zoom, tap, drag) for phones and tablets
public/maps.*        map editor          public/dungeons.*   dungeon board, managers, fight manager
public/mapshapes.js  paths and areas of the map editor (roads, rivers, walls, forests, lakes, buildings)
lib/dungeon.js       the party's status saved in a dungeon, rests on the board
public/characters.html + public/cs5e/   character builder: files of the 5etools Characters extension
                     (store-web.js, ui-app-web.js, main-web.js replace its Chrome-only parts)
scenarios/           scenarios and pre-generated heroes
examples/            the example campaign, the campaign templates, maps and heroes (copied into the library)
lib/heroes.js      the ready-made heroes of every class   tools/playtest.js   the class playtest
Dockerfile           the server image (/data volume)       docker-compose.yml   local container on port 3080
helm/dnd-tactics/    Kubernetes chart (deployment, service, ingress, volume)
.github/workflows/   release.yml: tag v* → image + chart on GHCR, project page on GitHub Pages
pages/               the project page published on GitHub Pages (__TAG__ etc. filled in by the workflow)
worker/              the online session server: Cloudflare Worker + Durable Object (index.js), Node runner (dev.js)
lib/session.js       a game in progress (views, undo, AI turns, commands): shared by server.js and worker/
lib/online.js        the DM's side of online games: builds fights, saves the party back; public/online.js in the browser
tools/build-play.js  builds the players' page of online games
docs/                release method, screenshots
```

The map renderer is isolated in `public/maprender.js` and `public/app.js` (`draw`), so an isometric view can be added later
without touching the rules engine.
