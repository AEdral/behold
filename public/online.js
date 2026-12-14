/* Playing online, in the DM's browser: the DM's app (this server) builds the fights, the online session server runs
 * them. This module opens a session, sends it the pictures the game uses (tokens, map art: they live on the DM's
 * computer, the players couldn't reach them), does the DM's operations that need the app, and saves the party back
 * into the campaign. */
(function () {
	const j = r => r.json().then(o => { if (!r.ok) throw new Error(o.error || `HTTP ${r.status}`); return o; });
	const local = (path, body) => fetch(path, {method: "POST", body: JSON.stringify(body || {})}).then(j);

	let cfg = null;
	async function settings (fresh) {
		if (!cfg || fresh) cfg = await fetch("/api/settings/online").then(j);
		return cfg;
	}
	const api = (s, path, opt = {}) => fetch(`${s.server}/s/${s.id}${path}`, {...opt, headers: {"x-dm-key": s.dmKey, ...(opt.headers || {})}}).then(j);

	/* ---- pictures ---- */
	const isLocal = u => typeof u === "string" && u.startsWith("/") && !u.startsWith("//");
	/** every local picture a game state uses */
	function images (st) {
		const out = new Set();
		const add = u => { if (isLocal(u)) out.add(u); };
		for (const u of st.units || []) {
			add(u.token?.url || (typeof u.token === "string" ? u.token : null)); add(u.portrait);
			if (u.tokenDefault) { add(u.tokenDefault.token?.url); add(u.tokenDefault.portrait); }
		}
		for (const p of st.map?.props || []) add(p.src);
		for (const list of Object.values(st.mapArt || {})) for (const u of list || []) add(u);
		return [...out];
	}
	/** a picture, shrunk in the browser (max 512 px, WebP) */
	async function shrink (url, max = 512) {
		const blob0 = await fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.blob(); });
		const im = await createImageBitmap(blob0);
		const k = Math.min(1, max / Math.max(im.width, im.height));
		const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
		c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
		const blob = await new Promise(r => c.toBlob(r, "image/webp", .85));
		const buf = await blob.arrayBuffer();
		const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
		return {hash, blob};
	}
	const uploaded = new Map(); // local URL -> session URL (per session id)
	async function upload (s, urls, onProgress) {
		const map = {}; let done = 0;
		const todo = [...urls];
		const worker = async () => {
			while (todo.length) {
				const url = todo.shift(); const key = `${s.id}|${url}`;
				try {
					if (!uploaded.has(key)) {
						const {hash, blob} = await shrink(url, /\/(map|props?|tiles?|textures?)\//i.test(url) ? 1024 : 512);
						await fetch(`${s.server}/s/${s.id}/img/${hash}`, {method: "PUT", headers: {"x-dm-key": s.dmKey, "content-type": "image/webp"}, body: blob}).then(j);
						uploaded.set(key, `${s.server}/s/${s.id}/img/${hash}`);
					}
					map[url] = uploaded.get(key);
				} catch (e) { /* a missing picture: the game draws a plain token */ }
				onProgress?.(++done, urls.length);
			}
		};
		await Promise.all([worker(), worker(), worker(), worker()]);
		return map;
	}
	/** the state with its local pictures replaced by the session's */
	function rewrite (st, map) {
		const walk = o => {
			if (Array.isArray(o)) return o.map(walk);
			if (o && typeof o === "object") { for (const k of Object.keys(o)) o[k] = walk(o[k]); return o; }
			return typeof o === "string" && map[o] ? map[o] : o;
		};
		return walk(st);
	}
	async function ship (s, st, onProgress) { return rewrite(st, await upload(s, images(st), onProgress)); }

	/* ---- sessions ---- */
	/** opens an online session for a fight of a campaign; returns the session */
	async function start (dungeonId, fight, onProgress) {
		const c = await settings(true);
		if (!c.server) throw new Error("No session server yet: set it in the DM home, menu → Online play");
		onProgress?.("Building the fight…");
		const {state, title} = await local("/api/online/build", {dungeon: dungeonId, fight});
		onProgress?.("Opening the online session…");
		const r = await fetch(`${c.server}/api/sessions`, {method: "POST", headers: {"content-type": "application/json", ...(c.createKey ? {"x-create-key": c.createKey} : {})}, body: JSON.stringify({title, state: {...state, units: []}, paused: false})}).then(j);
		const s = {server: c.server, id: r.id, dmKey: r.dmKey, invite: r.invite, started: Date.now(), title};
		const shipped = await ship(s, state, (n, t) => onProgress?.(`Sending the pictures… ${n}/${t}`));
		await api(s, "/load", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({state: shipped, title})});
		await local("/api/online/attach", {dungeon: dungeonId, session: s});
		return s;
	}
	/** what only the DM's app can do (spawn, import, nextFight, reset): on the session's state, then back */
	async function op (s, o) {
		const {state} = await api(s, "/state");
		const r = await local("/api/online/op", {...o, state});
		const shipped = await ship(s, r.state);
		await api(s, "/load", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({state: shipped, title: r.title})});
		return r;
	}
	/** a picture for one creature (the DM's own upload or the art pack): to the session, then its URL */
	async function picture (s, urlOrBlob) {
		if (typeof urlOrBlob === "string") return (await upload(s, [urlOrBlob]))[urlOrBlob] || null;
		const url = URL.createObjectURL(urlOrBlob);
		try { const {hash, blob} = await shrink(url, 512); await fetch(`${s.server}/s/${s.id}/img/${hash}`, {method: "PUT", headers: {"x-dm-key": s.dmKey, "content-type": "image/webp"}, body: blob}).then(j); return `${s.server}/s/${s.id}/img/${hash}`; }
		finally { URL.revokeObjectURL(url); }
	}
	/** the party's status goes back into the campaign */
	async function sync (s, dungeonId) {
		const {state} = await api(s, "/state");
		await local("/api/online/sync", {dungeon: dungeonId, state});
		return state;
	}
	async function end (s, dungeonId) {
		try { await sync(s, dungeonId); } catch (e) { /* the session may be gone already */ }
		try { await api(s, "", {method: "DELETE"}); } catch (e) { /* gone */ }
		await local("/api/online/attach", {dungeon: dungeonId, session: null});
	}
	async function newInvite (s, dungeonId) {
		const r = await api(s, "/invite", {method: "POST"});
		s.invite = r.invite;
		await local("/api/online/attach", {dungeon: dungeonId, session: s});
		return r;
	}
	/** is the session still there? */
	async function alive (s) {
		try { const r = await fetch(`${s.server}/s/${s.id}/info?k=${encodeURIComponent(s.invite)}`); return r.ok; } catch (e) { return false; }
	}
	async function playerLink (s) {
		const c = await settings();
		// the repository was renamed dnd-tactics -> behold: the old GitHub Pages address gives 404
		const page = (c.playPage || "").replace(/^(https:\/\/aedral\.github\.io)\/dnd-tactics\//i, "$1/behold/");
		if (!page) { const m = "No players' page is set: Online play, Advanced, Players' page"; if (window.UI && UI.toast) UI.toast(m); throw new Error(m); }
		return `${page}${page.includes("?") ? "&" : "?"}srv=${encodeURIComponent(s.server)}&s=${s.id}&k=${s.invite}`;
	}
	const gameUrl = (s, dungeonId) => `/?online=${s.id}&dm=${encodeURIComponent(s.dmKey)}&srv=${encodeURIComponent(s.server)}&dungeon=${encodeURIComponent(dungeonId)}`;

	window.DTOnline = {settings, start, op, picture, sync, end, newInvite, alive, playerLink, gameUrl, images, rewrite};
})();
