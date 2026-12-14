/* Playing online: the DM's app builds the fights here (it has the 5etools data, the library and the art pack) and the
 * online session server (worker/, on Cloudflare) runs them. This module prepares a game state for a session and does
 * on a state what only the DM's app can do (add creatures and heroes, next fight, reset); the browser of the DM carries
 * the states between the two. The settings say where the session server and the players' page are. */
"use strict";
const fs = require("fs");
const path = require("path");
const LIB = require("./library");
const SC = require("./scenario");
const DGN = require("./dungeon");
const ASSETS = require("./assets");

const FILE = path.join(LIB.DIR, "settings.json");
const DEFAULTS = {
	server: process.env.SESSION_SERVER || "",                                   // e.g. https://dnd-tactics-sessions.<you>.workers.dev
	createKey: process.env.SESSION_CREATE_KEY || "",                            // only if the server has a CREATE_KEY
	playPage: process.env.PLAY_PAGE || "",                                      // the players' page (GitHub Pages); else the one of servers.json
};
/* The public servers this copy offers to ask for access (servers.json next to server.js; the first is the default).
 * Nothing is written in the code: a fork changes that file, or OFFICIAL_SERVER (and PLAY_PAGE) when starting the app. */
const SERVERS_FILE = path.join(__dirname, "..", "servers.json");
const clean = u => String(u || "").trim().replace(/\/+$/, "");
function knownServers () {
	let list = [];
	try { list = JSON.parse(fs.readFileSync(SERVERS_FILE, "utf8")).servers || []; } catch (e) { list = []; }
	list = list.filter(x => x && /^https?:\/\//.test(x.url || "")).map(x => ({name: String(x.name || x.url), url: clean(x.url), playPage: x.playPage || ""}));
	if (process.env.OFFICIAL_SERVER) list = [{name: "Default", url: clean(process.env.OFFICIAL_SERVER), playPage: ""}, ...list.filter(x => x.url !== clean(process.env.OFFICIAL_SERVER))];
	return list;
}
const nameOf = url => (knownServers().find(x => x.url === url) || {}).name || url.replace(/^https?:\/\//, "");
function settings () {
	let o = {};
	try { o = JSON.parse(fs.readFileSync(FILE, "utf8")).online || {}; } catch (e) { o = {}; }
	const out = {...DEFAULTS, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v))};
	// the repository was renamed dnd-tactics -> behold: GitHub Pages moved with it (the old address gives 404)
	if (/^https:\/\/aedral\.github\.io\/dnd-tactics\//i.test(out.playPage || "")) out.playPage = out.playPage.replace(/\/dnd-tactics\//i, "/behold/");
	if (!out.playPage) out.playPage = ((knownServers().find(x => x.url === out.server) || knownServers()[0] || {}).playPage) || "";
	return out;
}
function saveSettings (s) {
	let all = {};
	try { all = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) { all = {}; }
	const prev = all.online || {};
	all.online = {server: clean(s.server), createKey: String(s.createKey || "").trim(), playPage: String(s.playPage || "").trim(), request: s.request === undefined ? prev.request || null : s.request};
	fs.mkdirSync(LIB.DIR, {recursive: true}); fs.writeFileSync(FILE, JSON.stringify(all, null, 1));
	return settings();
}

/* ---- someone else's session server (by default the first of servers.json): the DM asks, its owner says yes by e-mail ---- */
async function requestAccess ({server, name, contact, note}) {
	const url = clean(server || (knownServers()[0] || {}).url);
	if (!/^https?:\/\/[^\s/]+/.test(url)) throw new Error("Write the address of the server (https://…)");
	const hr = await fetch(`${url}/health`).catch(() => null);
	if (!hr) throw new Error(`${url} can't be reached (the address, or the internet connection?)`);
	const hj = await hr.json().catch(() => ({}));
	if (!hj.ok) throw new Error("That address is not a Behold session server");
	if (!hj.access || hj.access.mode !== "approval") throw new Error(hj.access && hj.access.mode === "open"
		? "That server is open to everyone: no need to ask, write its address under Advanced"
		: "That server does not take access requests: ask its owner for the address and the create key");
	const r = await fetch(`${url}/api/access/request`, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({name, contact, note})}).catch(() => null);
	if (!r) throw new Error("The server can't be reached (internet connection?)");
	const j = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(j.error || `The server answered ${r.status}`);
	const cur = settings();
	saveSettings({...cur, request: {server: url, id: j.id, poll: j.poll, name, at: Date.now(), mailed: !!j.mailed, why: j.why || null}});
	return {status: "pending", mailed: j.mailed, why: j.why || null};
}
/** where the request stands; once the owner said yes, this app is connected to that server by itself */
async function accessStatus () {
	const cur = settings();
	const rq = cur.request;
	const servers = knownServers();
	if (!rq) {
		if (!cur.server) return {status: "none", server: null, servers};
		// is this app really allowed there? an address alone is not enough when the server asks for a key
		const base = {server: cur.server, serverName: nameOf(cur.server), servers};
		const k = await fetch(`${cur.server}/api/key-check`, {headers: {"x-create-key": cur.createKey || ""}, signal: AbortSignal.timeout(6000)}).catch(() => null);
		const kj = k && k.ok ? await k.json().catch(() => null) : null;
		if (kj && !kj.ok) return {...base, status: cur.createKey ? "badkey" : "needkey"};
		if (!kj) {
			// an older server (no key check): its /health says whether it asks for a key
			const hj = await fetch(`${cur.server}/health`, {signal: AbortSignal.timeout(6000)}).then(r => r.json()).catch(() => null);
			if (!hj) return {...base, status: "unreachable"};
			if (!cur.createKey && hj.access && hj.access.mode !== "open") return {...base, status: "needkey"};
		}
		return {...base, status: "connected"};
	}
	const r = await fetch(`${rq.server}/api/access/status?id=${encodeURIComponent(rq.id)}&poll=${encodeURIComponent(rq.poll)}`).catch(() => null);
	const j = r && r.ok ? await r.json().catch(() => ({})) : {};
	if (j.status === "approved" && j.key) {
		const known = servers.find(x => x.url === rq.server);
		saveSettings({...cur, server: rq.server, createKey: j.key, playPage: known && known.playPage ? known.playPage : cur.playPage, request: null});
		return {status: "connected", server: rq.server, serverName: nameOf(rq.server), servers};
	}
	if (j.status === "denied") { saveSettings({...cur, request: null}); return {status: "denied", server: rq.server, serverName: nameOf(rq.server), servers}; }
	return {status: "pending", since: rq.at, name: rq.name, server: rq.server, serverName: nameOf(rq.server), mailed: rq.mailed !== false, why: rq.why || null, servers};
}

/* ---- your own session server, published from this computer with Cloudflare's wrangler ---- */
const job = {state: "idle", step: "", log: [], url: null, hint: null};
function deployStatus () { return {...job, log: job.log.slice(-40)}; }
function run (cmd, args, cwd, input = null) {
	return new Promise(resolve => {
		const {spawn} = require("child_process");
		const p = spawn(cmd, args, {cwd, shell: process.platform === "win32", env: {...process.env, CI: "", FORCE_COLOR: "0"}});
		if (input != null) { p.stdin.write(input + "\n"); p.stdin.end(); }
		let out = "";
		const add = d => { const t = String(d); out += t; for (const line of t.split(/\r?\n/)) if (line.trim()) job.log.push(line.replace(/\x1b\[[0-9;]*m/g, "")); };
		p.stdout.on("data", add); p.stderr.on("data", add);
		p.on("error", e => { job.log.push(String(e.message)); resolve({code: 1, out}); });
		p.on("close", code => resolve({code, out}));
	});
}
async function deploy () {
	if (job.state === "running") return deployStatus();
	Object.assign(job, {state: "running", step: "Checking your Cloudflare account", log: [], url: null, hint: null});
	const dir = path.join(__dirname, "..", "worker");
	const npx = process.platform === "win32" ? "npx.cmd" : "npx";
	(async () => {
		let r = await run(npx, ["--yes", "wrangler@4", "whoami"], dir);
		if (/not authenticated|login/i.test(r.out) && !/associated with the email/i.test(r.out)) {
			job.step = "Log in to Cloudflare in the browser window that opens (create a free account there if you have none)";
			r = await run(npx, ["--yes", "wrangler@4", "login"], dir);
			if (r.code) { Object.assign(job, {state: "error", step: "The Cloudflare login did not finish"}); return; }
		}
		job.step = "Publishing the session server on your account (about a minute)";
		r = await run(npx, ["--yes", "wrangler@4", "deploy"], dir);
		const url = (r.out.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i) || [])[0];
		if (r.code || !url) {
			const sub = /workers\.dev subdomain|register a workers\.dev/i.test(r.out);
			Object.assign(job, {state: "error", step: sub ? "Your Cloudflare account has no workers.dev address yet" : "Publishing failed (see the messages)",
				hint: sub ? "Open the Cloudflare dashboard, go to Workers & Pages once (it gives your account its workers.dev address), then press Create again." : null});
			return;
		}
		// this app must be able to open games there: keep its key, or give it an owner key of its own (a secret
		// OWNER_KEY_<computer> on the server: the other keys, CREATE_KEY included, are not touched)
		const cur = settings();
		let key = cur.server === url ? cur.createKey : "";
		const check = k => fetch(`${url}/api/key-check`, {headers: {"x-create-key": k || ""}, signal: AbortSignal.timeout(8000)}).then(x => x.ok ? x.json() : null).catch(() => null);
		const kc = await check(key);
		if (kc && kc.needKey && !kc.ok) {
			job.step = "Giving this app its own owner key on your server";
			key = `o-${require("crypto").randomBytes(18).toString("hex")}`;
			const name = `OWNER_KEY_${(require("os").hostname() || "APP").toUpperCase().replace(/[^A-Z0-9]/g, "_").slice(0, 30)}`;
			r = await run(npx, ["--yes", "wrangler@4", "secret", "put", name], dir, key);
			if (r.code) { Object.assign(job, {state: "error", step: "The server is online, but this app could not get its key (see the messages)", url}); saveSettings({...cur, server: url, request: null}); return; }
			for (let i = 0; i < 15; i++) { const c2 = await check(key); if (c2 && c2.ok) break; await new Promise(ok => setTimeout(ok, 2000)); }
		}
		saveSettings({...cur, server: url, createKey: key, request: null});
		Object.assign(job, {state: "done", step: "Your session server is online and this app can open games on it", url});
	})().catch(e => Object.assign(job, {state: "error", step: e.message}));
	return deployStatus();
}

module.exports = {settings, saveSettings, build, op, sync, attach, requestAccess, accessStatus, deploy, deployStatus, knownServers};

/** the players see the bestiary text of the monsters: online it travels with the game (no 5etools on the server) */
async function describe (st) {
	const {fluff} = require("./data");
	for (const u of st.units) {
		if (u.desc || !u.statName) continue;
		const paras = await fluff(u.statName, u.statblock?.source || "MM").catch(() => []);
		if (paras.length) { u.desc = paras.slice(0, 8).map(p => `${p.name ? `${p.name}. ` : ""}${p.text}`).join("\n\n"); u.descSrc = "bestiary"; }
	}
	return st;
}
/** the art pack's map textures travel with the game too (as their URLs, uploaded by the DM's browser) */
function dress (st) { st.mapArt = ASSETS.mapSet(); return st; }
const partyStart = st => JSON.stringify(st.units.filter(u => u.side === "party"));

function dungeonOf (id, mine) {
	const d = LIB.get("dungeons", id);
	if (!d || !mine(d)) throw new Error("No such campaign");
	DGN.normalize(d);
	return d;
}

/** a fight of a campaign, ready to be played online */
async function build (dungeonId, fight, mine) {
	const d = dungeonOf(dungeonId, mine);
	if (!d.fights?.length) throw new Error("This campaign has no fights");
	const i = DGN.fightIndex(d, fight);
	const party = (d.party || []).map(id => LIB.get("characters", id)).filter(Boolean);
	const st = await SC.buildFight(d, i, {party});
	st.onlineStart = partyStart(st);
	await describe(dress(st));
	return {state: st, title: `${d.name} · ${st.dungeon?.fight || ""}`};
}

/** what only the DM's app can do, on the state of an online game */
async function op (o, mine) {
	const st = o.state;
	if (!st?.units) throw new Error("No game state");
	switch (o.op) {
		case "spawn": await SC.spawn(st, o.name, o.source, {side: o.side || "enemy", x: o.x, y: o.y}); await describe(st); return {state: st};
		case "import": {
			let c = o.char;
			if (o.charId) { c = LIB.get("characters", o.charId); if (!c) throw new Error("Character not found"); c = {...c, libraryId: c.id}; }
			if (!c?.classes) throw new Error("Not a character of the 5etools Characters builder");
			// a hero a player brought: kept in the campaign (Characters library and party)
			if (o.keep && (st.dungeon?.id || o.dungeon)) c = DGN.adopt(dungeonOf(st.dungeon?.id || o.dungeon, mine), c);
			const u = SC.addPc(st, c, {owner: o.owner || null, auto: false});
			require("./engine").log(st, `${u.name} joins the party.`);
			return {state: st};
		}
		case "nextFight": {
			const d = dungeonOf(st.dungeon?.id || o.dungeon, mine);
			const i = o.fight != null ? DGN.fightIndex(d, o.fight) : (st.dungeon?.index ?? -1) + 1;
			if (i >= d.fights.length) throw new Error("That was the last fight");
			const next = await SC.buildFight(d, i, {from: st});
			next.onlineStart = partyStart(next);
			await describe(dress(next));
			return {state: next, title: `${d.name} · ${next.dungeon?.fight || ""}`};
		}
		case "reset": {
			const d = dungeonOf(st.dungeon?.id || o.dungeon, mine);
			const fresh = await SC.buildFight(d, Math.max(0, d.fights.findIndex(f => f.id === st.dungeon?.fightId)), {party: []});
			SC.carryParty({units: JSON.parse(st.onlineStart || "[]")}, fresh);
			fresh.onlineStart = st.onlineStart;
			await describe(dress(fresh));
			return {state: fresh};
		}
		default: throw new Error("Unknown operation");
	}
}

/** the party's hit points and resources go back into the campaign, and a won fight is ticked */
function sync (dungeonId, st, mine) {
	const d = dungeonOf(dungeonId, mine);
	DGN.save(d.id, st.units || []);
	if (st.phase === "ended" && st.winner === "party" && st.dungeon?.fightId) DGN.markWon(d.id, st.dungeon.fightId);
	return {ok: true};
}
/** the online session of a campaign, as the DM's app remembers it (the keys stay on the DM's computer) */
function attach (dungeonId, session, mine) {
	const d = dungeonOf(dungeonId, mine);
	d.online = session ? {server: String(session.server), id: String(session.id), dmKey: String(session.dmKey), invite: String(session.invite), started: session.started || Date.now(), title: session.title || ""} : undefined;
	LIB.put("dungeons", d.id, d);
	return {ok: true};
}

