/* DM home: the campaigns (dungeons) with the link players use to join, the characters, the maps, quick battles. */
(function () {
	const {h, $, fill, uid, api, toast, pickFile} = UI;
	let me = {lan: []}; let dungeons = []; let chars = []; let maps = []; let scenarios = [];

	/** the address players should use: this page's, or the computer's network address when the DM is on "localhost" */
	const base = () => /^(localhost|127\.|\[::1\])/.test(location.hostname) && me.lan?.length ? me.lan[0] : location.origin;
	const joinLink = d => `${base()}/join/${d.id}/${d.invite || ""}`;
	const copy = async (text, what = "Link") => {
		try { await navigator.clipboard.writeText(text); toast(`${what} copied`); }
		catch (e) { prompt("Copy this:", text); }
	};
	const av = c => c?.token || c?.portrait ? h("img", {src: c.token || c.portrait, alt: ""}) : h("div", {class: "ph"}, (c?.name || "?")[0]);

	async function load () {
		[me, dungeons, chars, maps, scenarios] = await Promise.all([
			fetch("/api/me").then(r => r.json()), api.list("dungeons"), api.list("characters"), api.list("maps"), fetch("/api/scenarios").then(r => r.json())]);
		$("#meBtn").textContent = `${me.user || "Dungeon Master"} ▾`;
		render();
	}


	/* ---- the characters: filters (search, class, level, ready-made or yours) and sorting, remembered in this browser ---- */
	const CF_KEY = "dndt:charFilter";
	let cf = (() => { try { return {q: "", cls: "", lv: "", origin: "", sort: "name", ...JSON.parse(localStorage.getItem(CF_KEY) || "{}")}; } catch (e) { return {q: "", cls: "", lv: "", origin: "", sort: "name"}; } })();
	const saveCf = () => { try { localStorage.setItem(CF_KEY, JSON.stringify(cf)); } catch (e) { /* private mode */ } };
	const levelOf = c => (c.classes || []).reduce((n, x) => n + (Number(x.level) || 0), 0);
	const classesOf = c => (c.classes || []).map(x => x.name).filter(Boolean);
	const mainClass = c => ([...(c.classes || [])].sort((a, b) => (b.level || 0) - (a.level || 0))[0] || {}).name || "";
	// ready-made: the heroes that come with the game (examples, templates) and the ones made from a class and a level
	const readyMade = c => c.origin === "ready-made" || /^(tpl-pc-|ex-pc-|pc-[a-z]+-\d+-)/.test(c.id || "");
	function charsSection () {
		const grid = h("div", {class: "grid grid--sm"});
		const count = h("span", {class: "cf__count"});
		const allCls = [...new Set(chars.flatMap(classesOf))].sort();
		const sel = (key, opts) => h("select", {class: "cf__sel", on: {change: e => { cf[key] = e.target.value; saveCf(); draw(); }}},
			opts.map(([v, t]) => h("option", {value: v, selected: cf[key] === v}, t)));
		const chip = (v, t) => h("button", {type: "button", class: `cf__chip ${cf.origin === v ? "on" : ""}`, on: {click: e => { cf.origin = v; saveCf(); e.target.parentNode.querySelectorAll(".cf__chip").forEach(b => b.classList.toggle("on", b === e.target)); draw(); }}}, t);
		const tile = c => {
			const lv = levelOf(c); const rm = readyMade(c);
			return h("div", {class: "tile chartile"},
				h("div", {class: "chartile__top"}, av(c), h("div", {class: "chartile__txt"}, h("b", null, c.name || "Unnamed"),
					h("span", {class: "tile__sub"}, (c.classes || []).map(x => `${x.name}${x.subclass?.shortName ? ` (${x.subclass.shortName})` : ""} ${x.level}`).join(" / ") || "no class yet"),
					h("span", {class: "chartile__tags"}, lv ? h("span", {class: "lvtag"}, `Level ${lv}`) : null, h("span", {class: `otag ${rm ? "otag--rm" : ""}`}, rm ? "Ready-made" : "Yours"),
						[c.subrace?.name, c.race?.name].filter(Boolean).length ? h("span", {class: "tile__sub"}, [c.subrace?.name, c.race?.name].filter(Boolean).join(" ")) : null))),
				h("div", {class: "tile__actions"},
					h("a", {class: "bigbtn bigbtn--sm bigbtn--ghost", href: `/characters.html?edit=${encodeURIComponent(c.id)}&back=/dm.html`}, "Edit"),
					h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", title: "Top-down token for the battle map", on: {click: () => tokenFor(c)}}, c.token ? "Token ✓" : "Token…"),
					h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", title: "Delete", on: {click: async () => { if (!confirm(`Delete ${c.name}?`)) return; await api.del("characters", c.id); load(); }}}, "✕")));
		};
		function draw () {
			const q = cf.q.trim().toLowerCase();
			const [lo, hi] = cf.lv ? cf.lv.split("-").map(Number) : [0, 99];
			let list = chars.filter(c => (!q || `${c.name} ${classesOf(c).join(" ")} ${c.race?.name || ""}`.toLowerCase().includes(q))
				&& (!cf.cls || classesOf(c).includes(cf.cls)) && levelOf(c) >= lo && levelOf(c) <= hi
				&& (!cf.origin || (cf.origin === "ready" ? readyMade(c) : !readyMade(c))));
			const by = {name: (a, b) => (a.name || "").localeCompare(b.name || ""), lvDesc: (a, b) => levelOf(b) - levelOf(a) || (a.name || "").localeCompare(b.name || ""),
				lvAsc: (a, b) => levelOf(a) - levelOf(b) || (a.name || "").localeCompare(b.name || ""), cls: (a, b) => mainClass(a).localeCompare(mainClass(b)) || levelOf(b) - levelOf(a),
				recent: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)}[cf.sort] || (() => 0);
			list = list.sort(by);
			count.textContent = list.length === chars.length ? `${chars.length} characters` : `${list.length} of ${chars.length}`;
			fill(grid, list.map(tile),
				!chars.length ? h("div", {class: "tile tile--new", on: {click: () => { location.href = "/characters.html?new=1&back=/dm.html"; }}}, h("b", null, "+"), "Create the first character") : null,
				chars.length && !list.length ? h("div", {class: "cf__none"}, "No character matches these filters. ", h("button", {class: "linkbtn", type: "button", on: {click: () => { cf = {q: "", cls: "", lv: "", origin: "", sort: cf.sort}; saveCf(); const ns = charsSection(); document.getElementById("characters").replaceWith(ns); }}}, "Show all")) : null);
		}
		const search = h("input", {class: "cf__q", type: "search", placeholder: "Search name, class, race", value: cf.q, on: {input: e => { cf.q = e.target.value; saveCf(); draw(); }}});
		const bar = chars.length ? h("div", {class: "cf"},
			search,
			sel("cls", [["", "All classes"], ...allCls.map(c => [c, c])]),
			sel("lv", [["", "Any level"], ["1-4", "Levels 1-4"], ["5-10", "Levels 5-10"], ["11-16", "Levels 11-16"], ["17-20", "Levels 17-20"]]),
			h("div", {class: "cf__chips"}, chip("", "All"), chip("ready", "Ready-made"), chip("mine", "Yours")),
			sel("sort", [["name", "Name A-Z"], ["lvDesc", "Level: high first"], ["lvAsc", "Level: low first"], ["cls", "Class"], ["recent", "Recently changed"]]),
			count) : null;
		draw();
		return h("section", {class: "sect", id: "characters"},
			h("div", {class: "sect__head"}, h("div", null, h("h2", null, "Characters"), h("p", null, "Made with the 5etools Characters builder, each with its top-down token.")),
				h("button", {class: "bigbtn bigbtn--sm", on: {click: readyHero}}, "+ Ready-made hero"),
				h("a", {class: "bigbtn bigbtn--sm bigbtn--ghost", style: {marginLeft: 0}, href: "/characters.html?new=1&back=/dm.html"}, "+ Create"),
				h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", style: {marginLeft: 0}, on: {click: importChar}}, "Import .json")),
			bar, grid);
	}

	/** a ready-made hero of any class and level, straight into the Characters library */
	let pregens = null;
	async function readyHero () {
		pregens = pregens || await fetch("/api/pregens").then(r => r.json()).catch(() => []);
		const lv = h("select", null, Array.from({length: 20}, (_, k) => h("option", {value: k + 1}, `Level ${k + 1}`)));
		dialog("Ready-made hero", [h("p", {class: "note", style: {margin: "0 0 8px"}}, "Every class at any level, ready to play: choices, spells and equipment filled in."),
			h("label", {class: "field"}, "Level", lv),
			h("div", {class: "pgrid"}, pregens.map(p => h("button", {type: "button", class: "pgcard", title: p.notes, on: {click: async e => {
				e.currentTarget.disabled = true;
				const r = await fetch("/api/pregens", {method: "POST", body: JSON.stringify({key: p.key, level: Number(lv.value) || 1})}).then(x => x.json()).catch(() => null);
				if (!r?.id) { toast("Could not make the hero"); return; }
				toast(`${r.name} (${p.cls} ${lv.value}) is in your characters`); $("#dlg").replaceChildren(); load();
			}}}, h("b", null, p.cls), h("small", null, `${p.name} · ${p.race}`), h("small", null, p.sub))))], "Close", () => true);
	}
	function render () {
		fill($("#main"),
			h("div", {class: "landing__head", style: {textAlign: "left", marginBottom: "0"}},
				h("h1", {style: {color: "var(--text)", fontSize: "30px", margin: "6px 0 2px"}}, `Welcome back, ${me.user || "Dungeon Master"}`),
				h("p", {class: "muted", style: {margin: 0}}, "Build a campaign (a series of fights), share its link with your players, and play.")),

			h("section", {class: "sect", id: "campaigns"},
				h("div", {class: "sect__head"}, h("div", null, h("h2", null, "Campaigns"), h("p", null, "Each campaign has its own link: players open it to join with their hero.")),
					h("button", {class: "bigbtn bigbtn--sm", on: {click: newCampaign}}, "+ New campaign")),
				h("div", {class: "grid"},
					dungeons.filter(d => !d.template).map(d => {
						const party = (d.party || []).map(id => chars.find(c => c.id === id)).filter(Boolean);
						const live = d.activeRoom && d.activeAt && Date.now() - d.activeAt < 12 * 3600e3;
						return h("div", {class: "tile"},
							h("div", {style: {display: "flex", gap: "8px", alignItems: "center"}}, h("h3", {class: "tile__title", style: {flex: 1}}, d.name || "Untitled"), d.id.startsWith("ex-") ? h("span", {class: "badge"}, "example") : null,
								d.online ? h("span", {class: "badge badge--live", title: "An online session is open"}, "online") : live ? h("span", {class: "badge badge--live", title: `Game ${d.activeRoom}`}, "live") : null),
							h("div", {class: "tile__sub"}, `${(d.fights || []).length} fights · ${party.length} heroes · ${(d.npcs || []).length} NPCs`),
							d.description ? h("div", {class: "tile__sub"}, d.description) : null,
							h("div", {class: "party"}, party.length ? party.map(c => {
								const s = d.status?.[c.id]; const pct = s ? Math.max(0, s.hp) / s.maxHp : 1;
								return h("span", {class: "hero", title: s ? `${s.hp}/${s.maxHp} HP` : "fresh"}, av(c), c.name, h("span", {class: "hpbar"}, h("span", {style: {width: `${pct * 100}%`, background: s?.dead ? "#555" : pct > .5 ? "#4caf50" : pct > .25 ? "#d7a548" : "#c0392b"}})));
							}) : h("span", {class: "note"}, "No heroes yet: players join with the link, or add them on the board.")),
							h("div", {class: "linkbox"}, h("code", null, joinLink(d)),
								h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", title: "Make a new link: the old one stops working and the players in the game are sent out", on: {click: () => newLink(d)}}, "↻"),
								h("button", {class: "bigbtn bigbtn--sm bigbtn--blue", on: {click: () => copy(joinLink(d), "Player link")}}, "Copy")),
							h("div", {class: "tile__actions"},
								h("a", {class: "bigbtn bigbtn--sm", href: `/dungeons.html?dungeon=${encodeURIComponent(d.id)}`}, "Open board"),
								d.online ? h("a", {class: "bigbtn bigbtn--sm bigbtn--blue", href: DTOnline.gameUrl(d.online, d.id)}, "Online game") : null,
								d.online ? h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", on: {click: async () => { const url = await DTOnline.playerLink(d.online); copy(url, "Online player link"); }}}, "Online link") : null,
								live && !d.online ? h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", on: {click: () => resume(d)}}, "Back to the fight") : null,
								h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", title: "Delete", on: {click: async () => { if (!confirm(`Delete the campaign “${d.name}”? Characters and maps stay.`)) return; await api.del("dungeons", d.id); load(); }}}, "Delete")));
					}),
					h("div", {class: "tile tile--new", on: {click: newCampaign}}, h("b", null, "+"), "New campaign"))),

			dungeons.some(d => d.template) ? h("section", {class: "sect", id: "templates"},
				h("div", {class: "sect__head"}, h("div", null, h("h2", null, "Campaign templates"), h("p", null, "Ready to play: maps, fights and a party of ready-made heroes. Use one to get your own copy, then change what you like."))),
				h("div", {class: "grid"}, dungeons.filter(d => d.template).map(d => {
					const party = (d.party || []).map(id => chars.find(c => c.id === id)).filter(Boolean);
					return h("div", {class: "tile"},
						h("div", {style: {display: "flex", gap: "8px", alignItems: "center"}}, h("h3", {class: "tile__title", style: {flex: 1}}, d.name.replace(/^Template — /, "")), h("span", {class: "badge"}, "template")),
						h("div", {class: "tile__sub"}, `${(d.fights || []).length} fights · ${party.length} heroes`),
						d.description ? h("div", {class: "tile__sub"}, d.description) : null,
						h("div", {class: "party"}, party.map(c => h("span", {class: "hero"}, av(c), c.name))),
						h("div", {class: "tile__actions"},
							h("button", {class: "bigbtn bigbtn--sm", on: {click: () => fromTemplate(d)}}, "Use this template"),
							h("a", {class: "bigbtn bigbtn--sm bigbtn--ghost", href: `/dungeons.html?dungeon=${encodeURIComponent(d.id)}`}, "Look inside")));
				}))) : null,

			charsSection(),

			h("section", {class: "sect", id: "maps"},
				h("div", {class: "sect__head"}, h("div", null, h("h2", null, "Maps"), h("p", null, "Battle maps drawn square by square, used by the fights of the campaigns.")),
					h("a", {class: "bigbtn bigbtn--sm", href: "/maps.html?new=1&back=/dm.html"}, "+ Draw a map")),
				h("div", {class: "grid grid--sm"},
					maps.map(m => {
						const cv = h("canvas", {class: "tile__thumb", width: 320, height: 200});
						thumb(cv, m);
						return h("div", {class: "tile"}, cv, h("b", null, m.name || "Untitled"), h("span", {class: "tile__sub"}, `${m.w}×${m.h} · ${m.theme === "crypt" ? "dungeon" : "outdoor"} · ${m.light === "dark" ? "dark" : "lit"}`),
							h("div", {class: "tile__actions"},
								h("a", {class: "bigbtn bigbtn--sm bigbtn--ghost", href: `/maps.html?map=${encodeURIComponent(m.id)}&back=/dm.html`}, "Edit"),
								h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", on: {click: async () => { await api.put("maps", {...JSON.parse(JSON.stringify(m)), id: uid(), name: `${m.name} (copy)`}); load(); }}}, "Duplicate"),
								h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", on: {click: async () => { if (!confirm(`Delete “${m.name}”?`)) return; await api.del("maps", m.id); load(); }}}, "✕")));
					}),
					!maps.length ? h("a", {class: "tile tile--new", href: "/maps.html?new=1&back=/dm.html", style: {textDecoration: "none"}}, h("b", null, "+"), "Draw the first map") : null)),

			h("section", {class: "sect", id: "quick"},
				h("div", {class: "sect__head"}, h("div", null, h("h2", null, "Quick battle"), h("p", null, "A ready-made fight with pre-generated heroes, outside any campaign; players join with its game code."))),
				h("div", {class: "grid"}, scenarios.map(sc => h("div", {class: "tile"},
					h("h3", {class: "tile__title"}, sc.name), h("div", {class: "tile__sub"}, `Level ${sc.level}`), h("div", {class: "tile__sub"}, sc.description || ""),
					h("div", {class: "tile__actions"}, h("button", {class: "bigbtn bigbtn--sm", on: {click: () => quick(sc.id)}}, "▶ Play")))))));
	}

	async function thumb (cv, m) {
		const layer = DTMap.build(m, {theme: m.theme, propImgs: await DTMap.loadProps(m), grid: false, T: 12});
		const g = cv.getContext("2d"); g.fillStyle = "#0d0b09"; g.fillRect(0, 0, cv.width, cv.height);
		const s = Math.min(cv.width / m.w, cv.height / m.h); g.drawImage(layer, (cv.width - m.w * s) / 2, (cv.height - m.h * s) / 2, m.w * s, m.h * s);
	}
	function dialog (title, body, okText, onOk) {
		const box = h("div", {class: "dlg", on: {click: e => { if (e.target === box) box.remove(); }}},
			h("form", {class: "dlg__box", novalidate: true, autocomplete: "off", on: {submit: async e => { e.preventDefault(); const r = await onOk(); if (r !== false) box.remove(); }}},
				h("h3", null, title), body,
				h("div", {class: "tile__actions"}, h("button", {class: "bigbtn", type: "submit"}, okText), h("button", {class: "bigbtn bigbtn--ghost", type: "button", on: {click: () => box.remove()}}, "Cancel"))));
		$("#dlg").append(box); box.querySelector("input")?.focus();
	}
	/** a new campaign: from a template (a copy, ready to play) or empty (the board then guides the first steps) */
	function newCampaign () {
		const tpls = dungeons.filter(d => d.template);
		const name = h("input", {placeholder: "e.g. The Sunken Keep"}); const desc = h("input", {placeholder: "One line for the players (optional)"});
		let pick = null;
		const cards = h("div", {class: "starts"});
		const drawCards = () => fill(cards,
			h("button", {type: "button", class: `start ${pick === null ? "on" : ""}`, on: {click: () => { pick = null; drawCards(); }}}, h("b", null, "Empty campaign"), h("small", null, "You choose the heroes and add the fights, step by step.")),
			tpls.map(t => h("button", {type: "button", class: `start ${pick === t ? "on" : ""}`, on: {click: () => { pick = t; if (!name.value) name.placeholder = t.name.replace(/^Template — /, ""); drawCards(); }}},
				h("b", null, t.name.replace(/^Template — /, "")), h("small", null, t.description || `${t.fights.length} fights`))));
		drawCards();
		dialog("New campaign", [h("div", {class: "note", style: {margin: "0 0 6px"}}, "How do you want to start?"), cards, h("label", {class: "field"}, "Name", name), h("label", {class: "field"}, "Description", desc)], "Create", async () => {
			if (pick) return fromTemplate(pick, name.value.trim());
			const d = {id: uid(), name: name.value.trim() || "New campaign", description: desc.value.trim(), party: [], fights: [], npcs: []};
			await api.put("dungeons", d); location.href = `/dungeons.html?dungeon=${encodeURIComponent(d.id)}`;
		});
	}
	async function fromTemplate (t, name = "") {
		const r = await fetch("/api/campaign/from-template", {method: "POST", body: JSON.stringify({template: t.id, name})}).then(x => x.json()).catch(() => ({}));
		if (!r.id) { toast(r.error || "Could not copy the template"); return false; }
		location.href = `/dungeons.html?dungeon=${encodeURIComponent(r.id)}`;
	}
	/** a new invite link: whoever had the old one (and is in the game now) is out, and comes back only with the new one */
	async function newLink (d) {
		if (!confirm(`Make a new player link for “${d.name}”?\n\nThe old link stops working and every player now in the game is sent out. Send the new link only to the players you want back.`)) return;
		const r = await fetch(`/api/campaign/${encodeURIComponent(d.id)}/invite`, {method: "POST"});
		const j = await r.json().catch(() => ({}));
		if (!r.ok) { toast(j.error || "Could not make a new link"); return; }
		d.invite = j.invite; render();
		await copy(joinLink(d), j.kicked ? `New link (${j.kicked} player${j.kicked > 1 ? "s" : ""} sent out)` : "New link");
	}
	async function resume (d) {
		const key = (() => { try { return localStorage.getItem(`dm:${d.activeRoom}`) || JSON.parse(localStorage.getItem(`dndt:dm:${d.activeRoom}`) || "null"); } catch (e) { return null; } })();
		if (key) location.href = `/?room=${d.activeRoom}&dm=${encodeURIComponent(key)}`;
		else location.href = `/dungeons.html?dungeon=${encodeURIComponent(d.id)}`;
	}
	async function quick (id) {
		const r = await fetch("/api/rooms", {method: "POST", body: JSON.stringify({scenario: id})});
		if (!r.ok) { toast(await r.text()); return; }
		const j = await r.json();
		try { localStorage.setItem(`dndt:dm:${j.code}`, JSON.stringify(j.dmKey)); } catch (e) { /* private mode */ }
		location.href = `/?room=${j.code}&dm=${j.dmKey}`;
	}
	async function importChar () {
		const f = await pickFile("application/json,.json"); if (!f) return;
		try {
			const c = JSON.parse(await f.text()); if (!c || typeof c !== "object" || !c.classes) throw new Error("Not a character of the 5etools Characters builder");
			c.id = c.id && /^[A-Za-z0-9_-]{1,64}$/.test(c.id) ? c.id : uid();
			await api.put("characters", c); toast(`${c.name} imported`); load();
		} catch (e) { toast(e.message); }
	}
	async function tokenFor (c) {
		const f = await pickFile("image/png,image/webp,image/jpeg"); if (!f) return;
		try { c.token = await api.image(f, c.name || "pc", 512); await api.put("characters", c); toast("Token saved"); load(); } catch (e) { toast(e.message); }
	}

	// account menu
	$("#meBtn").onclick = e => { e.stopPropagation(); $("#meMenu").classList.toggle("hidden"); };
	document.addEventListener("click", () => $("#meMenu").classList.add("hidden"));
	$("#exBtn").onclick = async () => {
		if (!confirm("Copy the examples (campaign “Shadows over Millbrook”, its 3 maps, 4 heroes and NPCs) into your library? Examples you changed go back to how they were; everything else stays.")) return;
		const r = await fetch("/api/examples", {method: "POST"}).then(x => x.json());
		toast(`${r.copied} example files restored`); load();
	};
	// playing online: someone's server (ask for access; the first of servers.json by default), your own server (made for you), or any address (advanced)
	async function onlineSettings () {
		const c = await fetch("/api/settings/online").then(r => r.json());
		const srv = h("input", {value: c.server || "", placeholder: "https://dnd-tactics-sessions.<your-name>.workers.dev"});
		const page = h("input", {value: c.playPage || "", placeholder: "https://<you>.github.io/behold/play/"});
		// not a password field: the browser would fill it with the DM's saved login (and the e-mail with the user name)
		const key = h("input", {value: c.createKey || "", placeholder: "only if your server has a CREATE_KEY", type: "text", class: "secret", autocomplete: "off", spellcheck: "false", "data-lpignore": "true", "data-1p-ignore": "true"});
		const res = h("div", {class: "note"});
		const accBox = h("div"); const ownBox = h("div");
		let timer = null; let closed = false;
		const stop = () => { closed = true; clearTimeout(timer); };
		// 1. someone's server
		const me = await fetch("/api/me").then(r => r.json()).catch(() => ({}));
		const em = h("input", {type: "text", inputmode: "email", autocomplete: "off", placeholder: "Your e-mail (the owner sees it)", value: me.email || ""});
		const nt = h("input", {placeholder: "A line for the owner (optional)"});
		// which server to ask: the ones this copy knows (servers.json, the first by default) or another address
		const other = h("input", {placeholder: "https://… (the address its owner gave you)"});
		const pick = h("select");
		const otherBox = h("label", {class: "field", style: {display: "none"}}, "Server address", other);
		pick.onchange = () => { otherBox.style.display = pick.value === "" ? "" : "none"; if (pick.value === "") other.focus(); };
		// the owner of the server: its CREATE_KEY, saved at once and checked
		function ownKeyBox (st) {
			const k = h("input", {type: "text", class: "secret", autocomplete: "off", spellcheck: "false", "data-lpignore": "true", "data-1p-ignore": "true", placeholder: "CREATE_KEY of the server"});
			return h("div", {class: "keyrow"}, k, h("button", {class: "bigbtn bigbtn--sm", type: "button", on: {click: async () => {
				if (!k.value.trim()) { k.focus(); toast("Paste the CREATE_KEY"); return; }
				const cur = await fetch("/api/settings/online").then(r => r.json());
				await fetch("/api/settings/online", {method: "PUT", body: JSON.stringify({...cur, server: st.server, createKey: k.value.trim()})});
				key.value = k.value.trim(); srv.value = st.server;
				const s2 = await fetch("/api/online/access").then(r => r.json()).catch(() => ({}));
				toast(s2.status === "connected" ? `Key saved: you can open online games on ${st.serverName}` : "That key does not open games on this server");
				drawAccess();
			}}}, "Use this key"));
		}
		async function drawAccess () {
			if (closed) return;
			const st = await fetch("/api/online/access").then(r => r.json()).catch(() => ({status: "none", servers: []}));
			const servers = st.servers || [];
			if (!pick.options.length) {
				for (const x of servers) pick.append(h("option", {value: x.url}, `${x.name}'s server`));
				pick.append(h("option", {value: ""}, "Another server…"));
				pick.onchange();
			}
			const askForm = () => [
				h("label", {class: "field"}, "Server", pick), otherBox,
				h("p", {class: "small"}, "The request goes out with your DM account: ", h("b", null, me.user || "?"), me.email ? ` (${me.email})` : ""),
				me.email ? null : em, nt,
				h("button", {class: "bigbtn bigbtn--sm", type: "button", on: {click: async () => {
					const server = pick.value || other.value.trim();
					if (!server) { other.focus(); toast("Write the address of the server"); return; }
					if (!me.email) {
						if (!em.value.trim()) { em.focus(); toast("Write your e-mail"); return; }
						const r0 = await fetch("/api/dm/email", {method: "POST", body: JSON.stringify({email: em.value.trim()})}).then(x => x.json()).catch(() => ({error: "No answer"}));
						if (r0.error) { toast(r0.error); return; }
						me.email = em.value.trim();
					}
					const r = await fetch("/api/online/access", {method: "POST", body: JSON.stringify({server, note: nt.value.trim()})}).then(x => x.json()).catch(() => ({error: "No answer"}));
					if (r.error) { toast(r.error); return; }
					drawAccess();
				}}}, "Ask for access")];
			// connected (maybe just now, by e-mail): the Advanced fields take the saved address and key, so that
			// pressing Save does not write back the empty key the dialog opened with
			if (st.status === "connected") {
				const c3 = await fetch("/api/settings/online").then(r => r.json()).catch(() => null);
				if (c3) { srv.value = c3.server || srv.value; key.value = c3.createKey || ""; if (c3.playPage) page.value = c3.playPage; }
			}
			if (st.status === "connected") fill(accBox, h("p", {class: "ok"}, `Connected to ${st.serverName}: you can open online games.`),
				h("details", null, h("summary", {class: "small"}, "Ask another server"), ...askForm()));
			else if (st.status === "pending") {
				fill(accBox, h("p", null, `Request sent to ${st.serverName} as ${me.user}: waiting for the owner's answer. This app connects by itself as soon as they allow it.`),
					st.mailed ? null : h("p", {class: "warn"}, `The request is saved on the server, but its e-mail could not be sent (${st.why || "the mail is not set up"}). The owner can still allow it from their list, or tell them.`),
					h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", type: "button", on: {click: async () => { await fetch("/api/online/access", {method: "DELETE"}); drawAccess(); }}}, "Cancel the request"));
				timer = setTimeout(drawAccess, 8000);
			}
			else {
				if (["needkey", "badkey", "denied"].includes(st.status)) { const det = accBox.closest("details"); if (det) det.open = true; }
				fill(accBox,
				st.status === "denied" ? h("p", {class: "warn"}, `${st.serverName} refused the last request.`) : null,
				st.status === "needkey" || st.status === "badkey" ? h("p", {class: "warn"}, st.status === "badkey" ? `The key of this app does not open games on ${st.serverName} (revoked, or a wrong Create key). ` : `This app has the address of ${st.serverName} but no key to open games there. `,
					"If it is your own server, paste its CREATE_KEY here; otherwise ask for access below.") : null,
				st.status === "needkey" || st.status === "badkey" ? ownKeyBox(st) : null,
				st.status === "unreachable" ? h("p", {class: "warn"}, `${st.serverName} does not answer right now (internet connection?).`) : null,
				...askForm());
			}
		}
		// 2. your own server, made for you with your Cloudflare account
		let lastOwn = null;
		async function drawOwn (start = false) {
			if (closed) return;
			const j = await fetch("/api/online/deploy", start ? {method: "POST"} : {}).then(r => r.json()).catch(() => ({state: "error", step: "No answer from the app"}));
			const steps = h("ol", {class: "ownsteps"},
				h("li", null, "A free Cloudflare account: ", h("a", {href: "https://dash.cloudflare.com/sign-up", target: "_blank", rel: "noopener"}, "sign up"), " (or log in when the browser asks)."),
				h("li", null, "Press ", h("b", null, "Create my server"), ": a browser window opens to connect your account, then the server is published for you."),
				h("li", null, "Done: the address is saved here and your online games use it."));
			fill(ownBox, steps,
				j.state !== "idle" ? h("p", {class: j.state === "error" ? "warn" : j.state === "done" ? "ok" : ""}, j.step, j.url ? h("code", null, ` ${j.url}`) : null) : null,
				j.hint ? h("p", {class: "small"}, j.hint, " ", h("a", {href: "https://dash.cloudflare.com/?to=/:account/workers-and-pages", target: "_blank", rel: "noopener"}, "Open Workers & Pages")) : null,
				j.state === "running" || j.state === "error" ? h("pre", {class: "log"}, (j.log || []).slice(-8).join("\n")) : null,
				j.state === "running" ? null : h("button", {class: "bigbtn bigbtn--sm", type: "button", on: {click: () => drawOwn(true)}}, j.state === "done" ? "Publish again (update)" : "Create my server"));
			if (j.state === "running") timer = setTimeout(() => drawOwn(), 1500);
			// the address and the key the publishing saved (so that Save keeps them)
			if (j.state === "done") { const c2 = await fetch("/api/settings/online").then(r => r.json()).catch(() => null); if (c2) { srv.value = c2.server || j.url; key.value = c2.createKey || ""; } if (start || j.state !== lastOwn) drawAccess(); }
			lastOwn = j.state;
		}
		dialog("Online play", [
			h("p", {class: "note", style: {margin: 0}}, "Online games run on a session server (Cloudflare, free) and the players join from a web page: nothing to install for them."),
			h("details", {class: "opt", open: c.server ? null : true}, h("summary", null, h("b", null, "Play on someone's server"), h("small", null, " — ask its owner: they get an e-mail and say yes or no")), accBox),
			h("details", {class: "opt"}, h("summary", null, h("b", null, "Create your own server"), h("small", null, " — on your free Cloudflare account, step by step")), ownBox),
			h("details", {class: "opt"}, h("summary", null, h("b", null, "Advanced"), h("small", null, " — the addresses by hand")),
				h("label", {class: "field"}, "Session server", srv), h("label", {class: "field"}, "Players' page", page), h("label", {class: "field"}, "Create key (optional)", key),
				h("button", {class: "bigbtn bigbtn--sm bigbtn--ghost", type: "button", on: {click: async () => {
					res.textContent = "Testing…";
					try { const r = await fetch(`${srv.value.trim().replace(/\/+$/, "")}/health`).then(x => x.json()); res.textContent = r.ok ? "The session server answers." : "It answers, but it is not a Behold session server."; }
					catch (e) { res.textContent = "No answer from that address."; }
				}}}, "Test the server"), res)], "Save", async () => {
			stop();
			const cur = await fetch("/api/settings/online").then(r => r.json());
			await fetch("/api/settings/online", {method: "PUT", body: JSON.stringify({...cur, server: srv.value, playPage: page.value, createKey: key.value})});
			toast("Online play settings saved");
		});
		const box = $("#dlg").lastElementChild; new MutationObserver((_, o) => { if (!box.isConnected) { stop(); o.disconnect(); } }).observe($("#dlg"), {childList: true});
		drawAccess(); drawOwn();
	}
	$("#onBtn").onclick = onlineSettings;
	if (location.hash === "#online") setTimeout(onlineSettings, 300);
	window.addEventListener("hashchange", () => { if (location.hash === "#online") onlineSettings(); });
	$("#outBtn").onclick = async () => { await fetch("/api/dm/logout", {method: "POST"}); location.href = "/"; };
	$("#pwBtn").onclick = () => {
		const old = h("input", {type: "password", autocomplete: "current-password"});
		const pw = h("input", {type: "password", autocomplete: "new-password"}); const pw2 = h("input", {type: "password", autocomplete: "new-password"});
		dialog("Change your password", [h("label", {class: "field"}, "Current password", old), h("label", {class: "field"}, "New password (at least 6 characters)", pw), h("label", {class: "field"}, "New password again", pw2)], "Change", async () => {
			if (pw.value !== pw2.value) { toast("The two new passwords are different"); return false; }
			const r = await fetch("/api/dm/password", {method: "POST", body: JSON.stringify({old: old.value, password: pw.value})});
			if (!r.ok) { toast((await r.json()).error); return false; }
			toast("Password changed (your other devices are logged out)");
		});
	};
	// highlight the section in view
	document.querySelector(".home").addEventListener("scroll", () => {
		let cur = "campaigns";
		for (const id of ["campaigns", "characters", "maps", "quick"]) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < 140) cur = id; }
		document.querySelectorAll(".topbar__nav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === `#${cur}`));
	});
	load();
})();
