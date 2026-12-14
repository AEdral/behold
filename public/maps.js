/* Map editor: paint the terrain (the letters the rules engine understands), place pictures of the art pack, mark where the
 * party starts; maps are saved in the library (./library/maps) and used by the dungeons. */
(function () {
	const {h, $, fill, uid, api, toast, nav} = UI;
	$("#nav").replaceWith(nav("Maps"));
	const back = new URLSearchParams(location.search).get("back");
	if (back && back.startsWith("/")) document.querySelector(".nav").append(h("a", {class: "nav__a nav__back", href: back}, "← Back"));

	const cv = $("#cv"); const ctx = cv.getContext("2d");
	let maps = []; let map = null; let dirty = false;
	let layer = null; let propImgs = {};
	let view = {s: 32, ox: 20, oy: 20};
	const ed = {tool: "brush", folder: "paint", t: ".", brush: 1, shape: "square", density: .25, sel: -1, palette: null, hover: null, drag: null, undo: [], redo: [],
		wallMode: "straight", roomFloor: true, asset: null, assetDir: "", assetGap: 1, assetRotMode: "steps", assetAngle: 0, assetScale: 1, assetJitter: 0, assetSnap: true,
		// paths and areas (in the spirit of Canvas of Kings): kind and settings for the next one, the one being drawn, the selected one
		pathKind: "road", areaKind: "forest", opts: {...DTShapes.DEFAULTS}, draft: null, shp: -1, lastClick: 0, hf: null};
	const SH = DTShapes;

	/* ---------------- library list ---------------- */

	let showNew = false; const thumbs = new Map();
	/** a small picture of a map (drawn once per version) */
	function thumbOf (m) {
		const key = `${m.id}|${m.updatedAt || 0}`;
		if (thumbs.has(key)) { const src = thumbs.get(key); const cc = h("canvas", {class: "mcard__img", width: src.width, height: src.height}); cc.getContext("2d").drawImage(src, 0, 0); return cc; }
		const c = h("canvas", {class: "mcard__img", width: 220, height: 124});
		(async () => {
			const layer = DTMap.build(m, {theme: m.theme, propImgs: await DTMap.loadProps(m), grid: false, T: 12});
			const g = c.getContext("2d"); g.fillStyle = "#0b0907"; g.fillRect(0, 0, c.width, c.height);
			const s = Math.min(c.width / m.w, c.height / m.h); g.drawImage(layer, (c.width - m.w * s) / 2, (c.height - m.h * s) / 2, m.w * s, m.h * s);
			thumbs.set(key, c);
			document.querySelectorAll(`[data-thumb="${CSS.escape(key)}"]`).forEach(el => { const cc = c.cloneNode(true); cc.getContext("2d").drawImage(c, 0, 0); el.replaceChildren(cc); });
		})();
		return c;
	}
	async function refreshList () {
		maps = await api.list("maps");
		const tpls = await fetch("/api/scenarios").then(r => r.json()).catch(() => []);
		const kinds = [...Object.entries(DTMapGen.KINDS).map(([k, n]) => [`gen:${k}`, n.replace(/ \(generated\)/, ""), "generated, ready to play"]), ["", "Empty room", "walls all around"], ["outdoor", "Empty field", "open grass"], ...tpls.map(t => [`tpl:${t.id}`, t.name, "a copy of a scenario"])];
		let from = kinds[0][0];
		const newForm = h("div", {class: "mnew"},
			h("div", {class: "mnew__head"}, h("b", null, "New map"), h("button", {class: "iconbtn", title: "Close", on: {click: () => { showNew = false; refreshList(); }}}, "✕")),
			h("label", {class: "mfield"}, "Name", h("input", {id: "nmName", placeholder: "e.g. The flooded crypt"})),
			h("div", {class: "mrow2"}, h("label", {class: "mfield"}, "Width", h("input", {id: "nmW", type: "number", min: 8, max: 80, value: 30})), h("label", {class: "mfield"}, "Height", h("input", {id: "nmH", type: "number", min: 8, max: 80, value: 20}))),
			h("div", {class: "mfield"}, "Start from"),
			h("div", {class: "mkinds"}, kinds.map(([v, n, sub], i) => h("button", {class: `mkind ${i === 0 ? "on" : ""}`, type: "button", on: {click: e => { from = v; e.currentTarget.parentNode.querySelectorAll(".mkind").forEach(b => b.classList.toggle("on", b === e.currentTarget)); $("#nmFrom").value = v; }}}, h("b", null, n), h("small", null, sub)))),
			h("input", {id: "nmFrom", type: "hidden", value: from}),
			h("button", {class: "mbtn mbtn--gold", on: {click: newMap}}, "Create the map"));
		const card = m => h("div", {class: `mcard ${map?.id === m.id ? "on" : ""}`, on: {click: () => open(m)}},
			h("div", {class: "mcard__pic", "data-thumb": `${m.id}|${m.updatedAt || 0}`}, thumbOf(m)),
			h("div", {class: "mcard__txt"}, h("b", null, m.name || "Untitled"), h("small", null, `${m.w}×${m.h} · ${m.theme === "crypt" ? "dungeon" : "outdoor"} · ${m.light === "dark" ? "dark" : "lit"}`)),
			h("div", {class: "mcard__act"},
				h("button", {class: "iconbtn", title: "Duplicate", on: {click: e => { e.stopPropagation(); dup(m); }}}, "⎘"),
				h("button", {class: "iconbtn", title: "Delete", on: {click: e => { e.stopPropagation(); del(m); }}}, "✕")));
		fill($("#list"),
			h("div", {class: "mlib__head"}, h("h3", null, "Your maps"), h("button", {class: "mbtn mbtn--gold mbtn--sm", on: {click: () => { showNew = true; refreshList().then(() => $("#nmName")?.focus()); }}}, "+ New")),
			showNew ? newForm : null,
			h("div", {class: "mlib__list"}, maps.length ? maps.map(card) : h("p", {class: "muted small"}, "No maps yet: make the first one.")));
		renderEmpty();
	}
	function renderEmpty () {
		$("#empty").classList.toggle("hidden", !!map); $("#hint").classList.toggle("hidden", !map);
		if (map) return;
		fill($("#empty"), h("div", {class: "me__emptybox"},
			h("h2", null, "Draw a battle map"),
			h("p", null, "Start from a generated cave, crypt or forest, then paint the terrain square by square, add pictures from the art pack and mark where the party starts."),
			h("div", {class: "me__emptyact"},
				h("button", {class: "mbtn mbtn--gold", on: {click: () => { showNew = true; refreshList().then(() => $("#nmName")?.focus()); }}}, "+ New map"),
				maps.length ? h("span", {class: "muted small"}, "or open one on the left") : null)));
	}

	async function newMap () {
		const w = Math.max(8, Math.min(80, Number($("#nmW").value) || 30)); const hh = Math.max(8, Math.min(80, Number($("#nmH").value) || 20));
		const from = $("#nmFrom").value;
		let m;
		if (from.startsWith("gen:")) {
			const g = DTMapGen[from.slice(4)](w, hh);
			m = {name: $("#nmName").value.trim() || DTMapGen.KINDS[from.slice(4)].replace(/ \(generated\)/, ""), w, h: hh, tiles: g.tiles, theme: g.theme, light: g.light, props: [], partySpawns: g.partySpawns, ...(g.floor ? {floor: g.floor} : {})};
		} else if (from.startsWith("tpl:")) {
			const sc = await fetch(`/api/scenario?id=${from.slice(4)}`).then(r => r.json());
			m = {name: $("#nmName").value || sc.name, w: sc.map.w, h: sc.map.h, tiles: sc.map.tiles.slice(), theme: sc.theme, light: sc.light || (sc.theme === "crypt" ? "dark" : "bright"), props: [], partySpawns: sc.partySpawns || []};
		} else {
			const outdoor = from === "outdoor";
			const tiles = []; for (let y = 0; y < hh; y++) { let row = ""; for (let x = 0; x < w; x++) row += outdoor ? "." : (x === 0 || y === 0 || x === w - 1 || y === hh - 1 ? "#" : "."); tiles.push(row); }
			m = {name: $("#nmName").value || "New map", w, h: hh, tiles, theme: outdoor ? "outdoor" : "crypt", light: outdoor ? "bright" : "dark", props: [], partySpawns: []};
		}
		m.id = uid();
		await api.put("maps", m);
		showNew = false;
		await refreshList();
		open(maps.find(x => x.id === m.id) || m);
	}
	async function dup (m) { const c = {...JSON.parse(JSON.stringify(m)), id: uid(), name: `${m.name} (copy)`}; await api.put("maps", c); refreshList(); }
	async function del (m) {
		if (!confirm(`Delete the map “${m.name}”? Dungeons that use it will miss it.`)) return;
		await api.del("maps", m.id); if (map?.id === m.id) { map = null; renderTools(); draw(); }
		refreshList();
	}
	async function open (m) {
		if (dirty && map && !confirm("Discard the changes to the current map?")) return;
		map = JSON.parse(JSON.stringify(m)); map.props = map.props || []; map.partySpawns = map.partySpawns || []; map.shapes = map.shapes || [];
		if (map.theme === "crypt") { ed.pathKind = "corridor"; ed.areaKind = "cave"; } else { ed.pathKind = "road"; ed.areaKind = "forest"; }
		ed.shp = -1; ed.draft = null;
		dirty = false; ed.sel = -1; ed.undo = []; ed.redo = [];
		history.replaceState(null, "", `?map=${encodeURIComponent(map.id)}${back ? `&back=${encodeURIComponent(back)}` : ""}`);
		fit(); await rebuild(); renderTools(); refreshList();
	}
	async function save () {
		if (!map) return;
		await api.put("maps", map); dirty = false; toast("Map saved"); renderTools(); refreshList();
	}

	/* ---------------- editing ---------------- */

	const snapshot = () => JSON.stringify({tiles: map.tiles, props: map.props, partySpawns: map.partySpawns, shapes: map.shapes, w: map.w, h: map.h});
	function remember () { ed.undo.push(snapshot()); if (ed.undo.length > 60) ed.undo.shift(); ed.redo = []; }
	function restore (snap) { Object.assign(map, {shapes: []}, JSON.parse(snap)); dirty = true; ed.sel = -1; ed.shp = -1; ed.draft = null; rebuild(); renderTools(); }
	function undo () { if (!ed.undo.length) return; ed.redo.push(snapshot()); restore(ed.undo.pop()); }
	function redo () { if (!ed.redo.length) return; ed.undo.push(snapshot()); restore(ed.redo.pop()); }

	/* ---------------- the squares: shapes the tools draw ---------------- */

	const FLOOR = ".";
	const inside = (x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h;
	const tileAt = (x, y) => inside(x, y) ? map.tiles[y][x] : null;
	function setTile (x, y, t) {
		if (!inside(x, y)) return false;
		if (map.tiles[y][x] === t) return false;
		map.tiles[y] = map.tiles[y].slice(0, x) + t + map.tiles[y].slice(x + 1);
		return true;
	}
	const changed = ch => { if (ch) { dirty = true; rebuildSoon(); } return ch; };
	/** the squares of a line; four = no diagonal steps (a wall drawn this way never lets anything through its corners) */
	function lineCells (a, b, four = false) {
		let [x0, y0] = a; const [x1, y1] = b;
		const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
		let err = dx + dy; const pts = [];
		for (;;) {
			pts.push([x0, y0]); if (x0 === x1 && y0 === y1) break;
			const e2 = 2 * err;
			if (e2 >= dy) { err += dy; x0 += sx; }
			if (e2 <= dx) { err += dx; y0 += sy; }
		}
		if (!four) return pts;
		const out = [pts[0]];
		for (let i = 1; i < pts.length; i++) { const [px, py] = pts[i - 1]; const [x, y] = pts[i]; if (px !== x && py !== y) out.push([x, py]); out.push([x, y]); }
		return out;
	}
	/** the squares under the brush: a square or a round tip, 1, 3, 5 or 7 squares wide */
	function footprint (cx, cy) {
		const r = ed.brush - 1; const out = [];
		for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
			if (ed.shape === "round" && (x - cx) ** 2 + (y - cy) ** 2 > r * r + r * .8) continue;
			out.push([x, y]);
		}
		return out;
	}
	const stampAt = (cx, cy, t) => { let ch = false; for (const [x, y] of footprint(cx, cy)) ch = setTile(x, y, t) || ch; return ch; };
	/** a continuous stroke: every square between the last point and this one gets painted, however fast the hand moves */
	function strokeTo (c, t) {
		const last = ed.drag.last || [c.x, c.y]; let ch = false;
		for (const [x, y] of lineCells(last, [c.x, c.y])) ch = stampAt(x, y, t) || ch;
		ed.drag.last = [c.x, c.y]; changed(ch);
	}
	/** scatter: a few squares here and there under the brush, each square considered once per stroke */
	function scatterTo (c) {
		const last = ed.drag.last || [c.x, c.y]; let ch = false;
		for (const [px, py] of lineCells(last, [c.x, c.y])) for (const [x, y] of footprint(px, py)) {
			const k = `${x},${y}`; if (ed.drag.seen.has(k)) continue; ed.drag.seen.add(k);
			const t = tileAt(x, y); if (t == null || t === "#" || t === "D") continue;
			if (Math.random() < ed.density) ch = setTile(x, y, ed.t) || ch;
		}
		ed.drag.last = [c.x, c.y]; changed(ch);
	}
	function lineOf (a, b, t) { let ch = false; for (const [x, y] of lineCells(a, b)) ch = stampAt(x, y, t) || ch; changed(ch); }
	function rectCells (a, b) { const out = []; for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++) for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) out.push([x, y]); return out; }
	function fillRect (a, b, t) { let ch = false; for (const [x, y] of rectCells(a, b)) ch = setTile(x, y, t) || ch; changed(ch); }
	function ellipseCells (a, b) {
		const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
		const rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2, cx = x0 + rx, cy = y0 + ry;
		return rectCells(a, b).filter(([x, y]) => ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1.02);
	}
	function fillEllipse (a, b, t) { let ch = false; for (const [x, y] of ellipseCells(a, b)) ch = setTile(x, y, t) || ch; changed(ch); }
	function bucket (x0, y0, t) {
		const from = tileAt(x0, y0); if (from == null || from === t) return;
		const q = [[x0, y0]]; const seen = new Set();
		while (q.length) {
			const [x, y] = q.pop(); const k = y * map.w + x;
			if (seen.has(k) || tileAt(x, y) !== from) continue;
			seen.add(k); setTile(x, y, t);
			q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
		}
		changed(true);
	}

	/* ---------------- walls and doors ---------------- */

	/** the end of a straight wall: along the longer side of the drag (Shift: any angle, still without gaps) */
	function wallEnd (a, c, free) {
		if (free) return [c.x, c.y];
		return Math.abs(c.x - a[0]) >= Math.abs(c.y - a[1]) ? [c.x, a[1]] : [a[0], c.y];
	}
	/** a wall from a to b: continuous, one square thick; the doors already in it stay */
	function wallLine (a, b, free) {
		let ch = false;
		for (const [x, y] of lineCells(a, b, true)) if (tileAt(x, y) !== "D") ch = setTile(x, y, "#") || ch;
		changed(ch);
	}
	/** a freehand wall: every square the hand crosses, joined without diagonal gaps */
	function wallStrokeTo (c) {
		const last = ed.drag.last || [c.x, c.y]; let ch = false;
		for (const [x, y] of lineCells(last, [c.x, c.y], true)) if (tileAt(x, y) !== "D") ch = setTile(x, y, "#") || ch;
		ed.drag.last = [c.x, c.y]; changed(ch);
	}
	/** a room: walls around the rectangle, floor inside (if asked); its doors stay */
	function room (a, b) {
		const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
		let ch = false;
		for (const [x, y] of rectCells(a, b)) {
			const edge = x === x0 || x === x1 || y === y0 || y === y1;
			if (edge) { if (tileAt(x, y) !== "D") ch = setTile(x, y, "#") || ch; }
			else if (ed.roomFloor) ch = setTile(x, y, FLOOR) || ch;
		}
		changed(ch);
	}
	const isWall = (x, y) => { const t = tileAt(x, y); return t === "#" || t === "D"; };
	const isOpen = (x, y) => { const t = tileAt(x, y); return t != null && t !== "#"; };
	/** a good place for a door: walls on two opposite sides, a way through on the other two */
	const doorFits = (x, y) => inside(x, y) && tileAt(x, y) !== "D" &&
		((isWall(x - 1, y) && isWall(x + 1, y) && isOpen(x, y - 1) && isOpen(x, y + 1)) ||
		 (isWall(x, y - 1) && isWall(x, y + 1) && isOpen(x - 1, y) && isOpen(x + 1, y)));
	/** one door per click: set into the wall under the pointer, or into the nearest wall around it; a click on a door takes it away */
	function placeDoor (c) {
		const t = tileAt(c.x, c.y); if (t == null) return;
		if (t === "D") {
			const inWall = (isWall(c.x - 1, c.y) && isWall(c.x + 1, c.y)) || (isWall(c.x, c.y - 1) && isWall(c.x, c.y + 1));
			changed(setTile(c.x, c.y, inWall ? "#" : FLOOR)); toast("Door removed"); return;
		}
		let spot = doorFits(c.x, c.y) ? [c.x, c.y] : null;
		if (!spot) {
			// the pointer is next to a wall: the closest square of that wall where a door fits
			let best = null;
			for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
				const x = c.x + dx, y = c.y + dy; if (!doorFits(x, y)) continue;
				const d = (x + .5 - c.fx) ** 2 + (y + .5 - c.fy) ** 2;
				if (!best || d < best.d) best = {x, y, d};
			}
			if (best) spot = [best.x, best.y];
		}
		if (!spot) {
			if (t === "#") { toast("A door needs walls on two opposite sides and a way through"); return; }
			spot = [c.x, c.y]; toast("No wall around: the door stands on its own");
		}
		changed(setTile(spot[0], spot[1], "D"));
	}

	/* ---------------- pictures (the art pack) ---------------- */

	const sizeOfAsset = src => /_Gargantuan_/i.test(src) ? 4 : /_Huge_/i.test(src) ? 3 : /_Large_/i.test(src) ? 2 : 1;
	/** how many squares a picture covers: Forgotten Adventures names say it ("…_2x1.png"), creatures by their size word */
	function dimsOf (src) {
		const gd = DTMap.propDims(src); if (gd) return gd;
		const m = decodeURIComponent(src).match(/_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(?=[_.])/i);
		if (m) { const w = Number(m[1]), hh = Number(m[2]); if (w > 0 && hh > 0 && w <= 12 && hh <= 12) return {w, h: hh}; }
		const n = sizeOfAsset(src); return {w: n, h: n};
	}
	/* a picture is x, y, w, h in squares (any size) and rot in degrees (any angle), turned around its centre */
	const RAD = d => (d || 0) * Math.PI / 180;
	const r2 = v => Math.round(v * 100) / 100;
	const centerOf = p => [p.x + p.w / 2, p.y + p.h / 2];
	function toLocal (p, fx, fy) { const [cx, cy] = centerOf(p); const a = -RAD(p.rot); const dx = fx - cx, dy = fy - cy; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]; }
	function toWorld (p, lx, ly) { const [cx, cy] = centerOf(p); const a = RAD(p.rot); return [cx + lx * Math.cos(a) - ly * Math.sin(a), cy + lx * Math.sin(a) + ly * Math.cos(a)]; }
	const HANDLE = .6; // how far above the picture the rotation handle stands, in squares
	const handlesOf = p => ({rot: toWorld(p, 0, -p.h / 2 - HANDLE), scale: toWorld(p, p.w / 2, p.h / 2)});
	/** resizes a picture keeping its centre where it is */
	function setSize (p, w, hh) { const [cx, cy] = centerOf(p); p.w = r2(Math.max(.1, w)); p.h = r2(Math.max(.1, hh)); p.x = r2(cx - p.w / 2); p.y = r2(cy - p.h / 2); }
	const normAngle = a => Math.round((((a % 360) + 360) % 360) * 10) / 10;
	function propAt (fx, fy) {
		for (let i = map.props.length - 1; i >= 0; i--) { const p = map.props[i]; const [lx, ly] = toLocal(p, fx, fy); if (Math.abs(lx) <= p.w / 2 && Math.abs(ly) <= p.h / 2) return i; }
		return -1;
	}
	/** the asset brush: one picture where the pointer is; dragging lays more, one every "gap" squares */
	function assetDrop (c) {
		let src = ed.asset; if (!src || !inside(c.x, c.y)) return;
		// built-in props come in variants: each one laid is a little different (bones, blood, rocks…)
		if (src.startsWith("gen:") && src.split(":").length === 2) src = `${src}:${Math.floor(Math.random() * 6)}`;
		const k = (ed.assetScale || 1) * (1 + (ed.assetJitter ? (Math.random() * 2 - 1) * ed.assetJitter : 0));
		const dm = dimsOf(src); const w = dm.w * k, hh = dm.h * k;
		const x = ed.assetSnap ? c.x + .5 - w / 2 : c.fx - w / 2, y = ed.assetSnap ? c.y + .5 - hh / 2 : c.fy - hh / 2;
		// fixed angle, quarter turns (pictures longer than wide only by 180°, so they stay along the squares), or any angle
		const rot = ed.assetRotMode === "fixed" ? normAngle(ed.assetAngle || 0)
			: ed.assetRotMode === "free" ? Math.floor(Math.random() * 360)
			: (dm.w === dm.h ? Math.floor(Math.random() * 4) * 90 : Math.floor(Math.random() * 2) * 180);
		map.props.push({src, x: r2(x), y: r2(y), w: r2(w), h: r2(hh), rot});
		ed.drag.lastDrop = [c.fx, c.fy]; dirty = true; rebuild();
	}
	function assetStrokeTo (c) {
		const l = ed.drag.lastDrop; if (!l) return assetDrop(c);
		if (Math.hypot(c.fx - l[0], c.fy - l[1]) >= Math.max(.5, ed.assetGap)) assetDrop(c);
	}

	function resize (w, hh) {
		remember();
		w = Math.max(8, Math.min(80, w)); hh = Math.max(8, Math.min(80, hh));
		const fillCh = map.theme === "crypt" ? "#" : ".";
		const tiles = [];
		for (let y = 0; y < hh; y++) { let row = ""; for (let x = 0; x < w; x++) row += map.tiles[y]?.[x] ?? fillCh; tiles.push(row); }
		map.tiles = tiles; map.w = w; map.h = hh;
		map.partySpawns = map.partySpawns.filter(([x, y]) => x < w && y < hh);
		dirty = true; fit(); rebuild(); renderTools();
	}

	/* ---------------- drawing ---------------- */

	let rebuildT = null;
	// while painting: a quick, smaller picture at once; the full one when the hand stops
	let fullT = null;
	function rebuildSoon () {
		if (rebuildT) return;
		rebuildT = requestAnimationFrame(() => { rebuildT = null; if (!map) return; layer = DTMap.build(map, {theme: map.theme, propImgs, T: 16}); draw(); clearTimeout(fullT); fullT = setTimeout(rebuild, 400); });
	}
	let artImgs = null;
	async function rebuild () {
		if (!map) { layer = null; draw(); return; }
		propImgs = await DTMap.loadProps(map);
		if (!artImgs) artImgs = await DTMap.loadArt();
		layer = DTMap.build(map, {theme: map.theme, propImgs, artImgs});
		draw();
	}
	function fit () {
		if (!map) return;
		const r = cv.parentElement.getBoundingClientRect();
		view.s = Math.max(8, Math.min(64, Math.floor(Math.min((r.width - 40) / map.w, (r.height - 40) / map.h))));
		view.ox = Math.round((r.width - map.w * view.s) / 2); view.oy = Math.round((r.height - map.h * view.s) / 2);
	}
	function resizeCanvas () {
		const r = cv.parentElement.getBoundingClientRect(); const d = devicePixelRatio;
		cv.width = r.width * d; cv.height = r.height * d; draw();
	}
	let pending = false;
	function draw () { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; drawNow(); renderSave(); }); }
	function drawNow () {
		const d = devicePixelRatio; ctx.setTransform(d, 0, 0, d, 0, 0);
		ctx.clearRect(0, 0, cv.width, cv.height);
		if (!map || !layer) return;
		const s = view.s; const X = x => view.ox + x * s; const Y = y => view.oy + y * s;
		// the map on a table: a soft shadow and a thin gold frame
		ctx.save(); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8; ctx.fillStyle = "#000"; ctx.fillRect(view.ox, view.oy, map.w * s, map.h * s); ctx.restore();
		ctx.drawImage(layer, view.ox, view.oy, map.w * s, map.h * s);
		ctx.strokeStyle = "rgba(215,165,72,.45)"; ctx.lineWidth = 1; ctx.strokeRect(view.ox - .5, view.oy - .5, map.w * s + 1, map.h * s + 1);
		// party start squares
		for (const [x, y] of map.partySpawns) {
			ctx.fillStyle = "rgba(79,143,214,.35)"; ctx.fillRect(X(x) + 2, Y(y) + 2, s - 4, s - 4);
			ctx.strokeStyle = "#7fb2ee"; ctx.lineWidth = 2; ctx.strokeRect(X(x) + 2, Y(y) + 2, s - 4, s - 4);
			ctx.fillStyle = "#cfe3ff"; ctx.font = `bold ${Math.max(9, s * .35)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("P", X(x + .5), Y(y + .5));
		}
		drawShapes(X, Y);
		// selected picture
		if (ed.sel >= 0 && map.props[ed.sel]) {
			const p = map.props[ed.sel]; const [cx, cy] = centerOf(p);
			// its outline, turned with it, and two handles: the dot above turns it, the square at the corner resizes it
			ctx.save(); ctx.translate(X(cx), Y(cy)); ctx.rotate(RAD(p.rot));
			ctx.strokeStyle = "#ffd36b"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(-p.w * s / 2, -p.h * s / 2, p.w * s, p.h * s); ctx.setLineDash([]);
			ctx.beginPath(); ctx.moveTo(0, -p.h * s / 2); ctx.lineTo(0, -(p.h / 2 + HANDLE) * s); ctx.stroke();
			ctx.restore();
			const hd = handlesOf(p);
			ctx.fillStyle = "#ffd36b"; ctx.strokeStyle = "#3a2a10"; ctx.lineWidth = 1.5;
			ctx.beginPath(); ctx.arc(X(hd.rot[0]), Y(hd.rot[1]), 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
			ctx.save(); ctx.translate(X(hd.scale[0]), Y(hd.scale[1])); ctx.rotate(RAD(p.rot)); ctx.fillRect(-6, -6, 12, 12); ctx.strokeRect(-6, -6, 12, 12); ctx.restore();
			if (ed.drag?.rotate || ed.drag?.scale) {
				const label = ed.drag.rotate ? `${Math.round(p.rot)}°` : `${p.w.toFixed(2)} × ${p.h.toFixed(2)}`;
				ctx.font = "bold 12px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
				const tx = X(cx + p.w / 2) + 14, ty = Y(cy - p.h / 2) - 10; const tw = ctx.measureText(label).width;
				ctx.fillStyle = "rgba(16,13,10,.85)"; ctx.fillRect(tx - 5, ty - 10, tw + 10, 20); ctx.fillStyle = "#ffd36b"; ctx.fillText(label, tx, ty);
			}
		}
		if (!ed.hover || isShapeTool()) return;
		// preview of what the tool will do
		const [hx, hy] = ed.hover;
		const cells = (list, fillC, line) => { ctx.fillStyle = fillC; for (const [x, y] of list) if (inside(x, y)) ctx.fillRect(X(x), Y(y), s, s); if (line) { ctx.strokeStyle = line; ctx.lineWidth = 1.5; for (const [x, y] of list) if (inside(x, y)) ctx.strokeRect(X(x) + .5, Y(y) + .5, s - 1, s - 1); } };
		const box = (x, y, w, hh) => { ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.5; ctx.strokeRect(X(x), Y(y), w * s, hh * s); };
		const a = ed.drag?.from; const here = {x: hx, y: hy};
		const t = ed.tool;
		if (t === "wall" && a && ed.wallMode === "straight") cells(lineCells(a, wallEnd(a, here, ed.drag.free), true), "rgba(40,34,28,.7)", "rgba(230,200,140,.8)");
		else if (t === "room" && a) {
			const x0 = Math.min(a[0], hx), x1 = Math.max(a[0], hx), y0 = Math.min(a[1], hy), y1 = Math.max(a[1], hy);
			cells(rectCells(a, [hx, hy]).filter(([x, y]) => x === x0 || x === x1 || y === y0 || y === y1), "rgba(40,34,28,.7)", "rgba(230,200,140,.8)");
		}
		else if (t === "line" && a) cells(lineCells(a, [hx, hy]).flatMap(([x, y]) => footprint(x, y)), "rgba(255,255,255,.25)");
		else if (t === "rect" && a) cells(rectCells(a, [hx, hy]), "rgba(255,255,255,.25)");
		else if (t === "ellipse" && a) cells(ellipseCells(a, [hx, hy]), "rgba(255,255,255,.25)");
		else if (t === "door") {
			const tt = tileAt(hx, hy);
			cells([[hx, hy]], tt === "D" ? "rgba(200,70,60,.35)" : doorFits(hx, hy) ? "rgba(120,200,120,.35)" : "rgba(255,255,255,.15)", "rgba(255,255,255,.85)");
		}
		else if (["brush", "erase", "scatter", "wall"].includes(t)) { const r = ed.brush - 1; cells(t === "wall" ? [[hx, hy]] : footprint(hx, hy), "rgba(255,255,255,.12)"); if (t !== "wall") box(hx - r, hy - r, 2 * r + 1, 2 * r + 1); }
		else if ((t === "prop" && ed.palette) || (t === "asset" && ed.asset)) {
			const src = t === "prop" ? ed.palette : ed.asset; const d0 = dimsOf(src); const im = propImgs[src] || paletteImg;
			const k = t === "asset" ? ed.assetScale || 1 : 1; const dm = {w: d0.w * k, h: d0.h * k};
			const cx = t === "prop" ? hx + dm.w / 2 : hx + .5, cy = t === "prop" ? hy + dm.h / 2 : hy + .5;
			const rot = t === "asset" && ed.assetRotMode === "fixed" ? RAD(ed.assetAngle) : 0;
			ctx.save(); ctx.translate(X(cx), Y(cy)); ctx.rotate(rot);
			if (im) { ctx.globalAlpha = .6; ctx.drawImage(im, -dm.w * s / 2, -dm.h * s / 2, dm.w * s, dm.h * s); ctx.globalAlpha = 1; }
			ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.5; ctx.strokeRect(-dm.w * s / 2, -dm.h * s / 2, dm.w * s, dm.h * s);
			ctx.restore();
		}
		else box(hx, hy, 1, 1);
	}
	let paletteImg = null;

	/* ---------------- paths and areas ---------------- */

	const isShapeTool = () => ed.tool === "path" || ed.tool === "area";
	const shapeType = () => ed.tool === "path" ? "path" : "area";
	const curKind = () => ed.tool === "path" ? ed.pathKind : ed.areaKind;
	const selShape = () => isShapeTool() ? map?.shapes[ed.shp] || null : null;
	const snapPt = (c, free) => free ? [Math.round(c.fx * 8) / 8, Math.round(c.fy * 8) / 8] : [Math.round(c.fx * 2) / 2, Math.round(c.fy * 2) / 2];
	const handleR = () => Math.max(.3, 9 / view.s);
	const shapeOpts = kind => { const o = {}; for (const k of SH.USES[kind] || []) o[k] = ed.opts[k]; return o; };
	function finishDraft () {
		const d = ed.draft; if (!d) return;
		ed.draft = null;
		if (d.pts.length < (d.type === "area" ? 3 : 2)) { toast(d.type === "area" ? "An area needs at least three points" : "A path needs at least two points"); renderTools(); draw(); return; }
		remember();
		const sh = {id: uid(), type: d.type, kind: d.kind, pts: d.pts, seed: 1 + Math.floor(Math.random() * 9999), ...shapeOpts(d.kind)};
		map.shapes.push(sh); SH.stamp(map, sh);
		ed.shp = map.shapes.length - 1; dirty = true; rebuild(); renderTools();
	}
	let shapeT = 0;
	/** the selected shape changed: redo it (and the shapes drawn after it) */
	function reshape (now) {
		const i = ed.shp; if (i < 0 || !map.shapes[i]) return;
		const go = () => { shapeT = 0; SH.reapply(map, i); dirty = true; rebuildSoon(); };
		if (now) { cancelAnimationFrame(shapeT); go(); } else if (!shapeT) shapeT = requestAnimationFrame(go);
	}
	function editShape (fn) { const sh = map.shapes[ed.shp]; if (!sh) return; remember(); fn(sh); reshape(true); renderTools(); }
	function deleteShape (keep) {
		if (ed.shp < 0) return; remember();
		if (keep) map.shapes.splice(ed.shp, 1); else SH.remove(map, ed.shp);
		ed.shp = -1; dirty = true; rebuild(); renderTools();
	}
	function shapeDown (e, c) {
		const now = Date.now(); const dbl = now - ed.lastClick < 320; ed.lastClick = now;
		if (ed.draft) {
			const pt = snapPt(c, e.altKey); const P = ed.draft.pts; const last = P[P.length - 1];
			if (dbl && last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 1) { finishDraft(); return; }
			if (ed.draft.type === "area" && P.length >= 3 && Math.hypot(c.fx - P[0][0], c.fy - P[0][1]) < handleR() * 1.5) { finishDraft(); return; }
			if (!last || last[0] !== pt[0] || last[1] !== pt[1]) P.push(pt);
			renderTools(); draw(); return;
		}
		const type = shapeType(); const sh = selShape(); const R = handleR();
		if (sh) {
			const hi = sh.pts.findIndex(q => Math.hypot(c.fx - q[0], c.fy - q[1]) < R);
			if (hi >= 0) {
				if (e.altKey) { if (sh.pts.length > (sh.type === "area" ? 3 : 2)) editShape(x => x.pts.splice(hi, 1)); else toast("It needs these points: delete the whole shape instead"); return; }
				remember(); ed.drag = {handle: hi}; return;
			}
			if (SH.hit(sh, c.fx, c.fy) < Math.max(.35, R)) {
				// a click on the line adds a point there, ready to drag
				let bi = 0, bd = Infinity; const n = sh.pts.length; const segs = sh.type === "area" ? n : n - 1;
				for (let i = 0; i < segs; i++) { const a = sh.pts[i], b = sh.pts[(i + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1]; const l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((c.fx - a[0]) * dx + (c.fy - a[1]) * dy) / l)); const d = Math.hypot(c.fx - a[0] - t * dx, c.fy - a[1] - t * dy); if (d < bd) { bd = d; bi = i; } }
				remember(); sh.pts.splice(bi + 1, 0, snapPt(c, e.altKey)); ed.drag = {handle: bi + 1}; reshape(true); draw(); return;
			}
		}
		// another shape of this kind under the click: select it
		for (let i = map.shapes.length - 1; i >= 0; i--) {
			const o = map.shapes[i]; if (o.type !== type) continue;
			if (SH.hit(o, c.fx, c.fy) < Math.max(.35, R)) { ed.shp = i; renderTools(); draw(); return; }
		}
		if (sh) { ed.shp = -1; renderTools(); draw(); return; }      // first click on empty ground: let go of the selection
		if (c.x < -1 || c.y < -1 || c.x > map.w || c.y > map.h) return;
		ed.draft = {type, kind: curKind(), pts: [snapPt(c, e.altKey)]};
		renderTools(); draw();
	}
	/** outlines of the shapes, the selected one with its points, the one being drawn */
	function drawShapes (X, Y) {
		if (!isShapeTool()) return;
		const line = (pts, closed) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); if (closed) ctx.closePath(); };
		map.shapes.forEach((sh, i) => {
			const mine = sh.type === shapeType(); const on = i === ed.shp && mine;
			line(SH.outline(sh), sh.type === "area");
			ctx.setLineDash(on ? [] : [6, 5]); ctx.lineWidth = on ? 2.5 : 1.5;
			ctx.strokeStyle = on ? "#ffd36b" : mine ? "rgba(255,230,170,.75)" : "rgba(255,255,255,.25)"; ctx.stroke(); ctx.setLineDash([]);
			if (on) for (const [x, y] of sh.pts) { ctx.beginPath(); ctx.arc(X(x), Y(y), 6, 0, 7); ctx.fillStyle = "#1a140c"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#ffd36b"; ctx.stroke(); }
		});
		if (ed.draft) {
			const P = ed.hf ? [...ed.draft.pts, snapPt({fx: ed.hf[0], fy: ed.hf[1]}, false)] : ed.draft.pts;
			line(P, ed.draft.type === "area" && P.length > 2);
			ctx.strokeStyle = "#ffd36b"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
			if (ed.draft.type === "area" && P.length > 2) { ctx.fillStyle = "rgba(255,211,107,.12)"; ctx.fill(); }
			ed.draft.pts.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(X(x), Y(y), i === 0 && ed.draft.type === "area" ? 7 : 5, 0, 7); ctx.fillStyle = i === 0 ? "#ffd36b" : "#1a140c"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#ffd36b"; ctx.stroke(); });
		}
	}

	/* ---------------- mouse and keys ---------------- */

	const cellOf = e => { const r = cv.getBoundingClientRect(); const fx = (e.clientX - r.left - view.ox) / view.s; const fy = (e.clientY - r.top - view.oy) / view.s; return {fx, fy, x: Math.floor(fx), y: Math.floor(fy)}; };
	cv.addEventListener("contextmenu", e => e.preventDefault());
	cv.addEventListener("mousedown", e => {
		if (!map) return;
		const c = cellOf(e);
		if (e.button === 2 || e.button === 1) { ed.drag = {pan: true, x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy}; return; }
		const t = ed.tool;
		if (["brush", "erase", "scatter", "line", "rect", "ellipse", "bucket", "wall", "room", "door"].includes(t)) remember();
		if (t === "brush" || t === "erase") { ed.drag = {paint: true}; strokeTo(c, t === "erase" ? FLOOR : ed.t); }
		else if (t === "scatter") { ed.drag = {scatter: true, seen: new Set()}; scatterTo(c); }
		else if (t === "line" || t === "rect" || t === "ellipse" || t === "room") ed.drag = {from: [c.x, c.y]};
		else if (t === "wall") { ed.drag = ed.wallMode === "free" ? {wallFree: true} : {from: [c.x, c.y], free: e.shiftKey}; if (ed.wallMode === "free") wallStrokeTo(c); }
		else if (t === "bucket") bucket(c.x, c.y, ed.t);
		else if (t === "door") placeDoor(c);
		else if (t === "path" || t === "area") shapeDown(e, c);
		else if (t === "pick") { const tt = tileAt(c.x, c.y); if (tt != null) { ed.t = tt; ed.tool = ed.prevPaint || "brush"; ed.folder = "paint"; toast(`Picked: ${(DTMap.TERRAIN.find(x => x[0] === tt) || [, tt])[1]}`); renderTools(); draw(); } }
		else if (t === "spawn") {
			if (!inside(c.x, c.y)) return;
			remember();
			const i = map.partySpawns.findIndex(([x, y]) => x === c.x && y === c.y);
			if (i >= 0) map.partySpawns.splice(i, 1); else map.partySpawns.push([c.x, c.y]);
			dirty = true; draw(); renderTools();
		} else if (t === "prop") {
			if (!ed.palette) { toast("Pick a picture on the right first"); return; }
			remember();
			const dm = dimsOf(ed.palette);
			map.props.push({src: ed.palette, x: c.x, y: c.y, w: dm.w, h: dm.h, rot: 0});
			ed.sel = map.props.length - 1; dirty = true; rebuild(); renderTools();
		} else if (t === "asset") {
			if (!ed.asset) { toast("Pick a picture in the folders on the right first"); return; }
			remember(); ed.drag = {asset: true}; assetDrop(c);
		} else if (t === "select") {
			// the handles of the selected picture first: turn it, or resize it
			const p0 = map.props[ed.sel];
			if (p0) {
				const hd = handlesOf(p0); const near = q => Math.hypot(c.fx - q[0], c.fy - q[1]) < Math.max(.25, 14 / view.s);
				if (near(hd.rot)) { remember(); ed.drag = {rotate: true}; draw(); return; }
				if (near(hd.scale)) { remember(); const [lx, ly] = toLocal(p0, c.fx, c.fy); ed.drag = {scale: true, w0: p0.w, h0: p0.h, d0: Math.hypot(lx, ly) || 1}; draw(); return; }
			}
			const i = propAt(c.fx, c.fy); ed.sel = i;
			if (i >= 0) { remember(); const p = map.props[i]; ed.drag = {move: true, dx: c.fx - p.x, dy: c.fy - p.y}; }
			renderTools(); draw();
		}
	});
	window.addEventListener("mousemove", e => {
		if (!map) return;
		const c = cellOf(e);
		const nh = [c.x, c.y]; ed.hf = [c.fx, c.fy];
		if (!ed.hover || ed.hover[0] !== nh[0] || ed.hover[1] !== nh[1]) { ed.hover = nh; draw(); }
		else if (ed.draft) draw();
		if (!ed.drag) return;
		if (ed.drag.pan) { view.ox = ed.drag.ox + e.clientX - ed.drag.x; view.oy = ed.drag.oy + e.clientY - ed.drag.y; draw(); return; }
		if (ed.drag.from && ed.tool === "wall") ed.drag.free = e.shiftKey;
		if (ed.drag.paint) strokeTo(c, ed.tool === "erase" ? FLOOR : ed.t);
		if (ed.drag.scatter) scatterTo(c);
		if (ed.drag.wallFree) wallStrokeTo(c);
		if (ed.drag.asset) assetStrokeTo(c);
		if (ed.drag.handle != null) {
			const sh = map.shapes[ed.shp]; if (!sh) return;
			const pt = snapPt(c, e.altKey); const old = sh.pts[ed.drag.handle];
			if (old[0] !== pt[0] || old[1] !== pt[1]) { sh.pts[ed.drag.handle] = pt; reshape(); draw(); }
		}
		if (ed.drag.rotate && map.props[ed.sel]) {
			// any angle; Shift: steps of 15°
			const p = map.props[ed.sel]; const [cx, cy] = centerOf(p);
			let a = Math.atan2(c.fy - cy, c.fx - cx) * 180 / Math.PI + 90; if (e.shiftKey) a = Math.round(a / 15) * 15;
			p.rot = normAngle(a); dirty = true; rebuildSoon();
		}
		if (ed.drag.scale && map.props[ed.sel]) {
			// any size, the proportions kept; Shift: width and height each on their own
			const p = map.props[ed.sel]; const [lx, ly] = toLocal(p, c.fx, c.fy);
			if (e.shiftKey) setSize(p, Math.abs(lx) * 2, Math.abs(ly) * 2);
			else { const k = Math.max(.01, Math.hypot(lx, ly) / ed.drag.d0); setSize(p, ed.drag.w0 * k, ed.drag.h0 * k); }
			dirty = true; rebuildSoon();
		}
		if (ed.drag.move && ed.sel >= 0) {
			const p = map.props[ed.sel]; const snap = e.altKey ? v => Math.round(v * 4) / 4 : Math.round;
			const nx = snap(c.fx - ed.drag.dx); const ny = snap(c.fy - ed.drag.dy);
			if (nx !== p.x || ny !== p.y) { p.x = nx; p.y = ny; dirty = true; rebuildSoon(); }
		}
	});
	window.addEventListener("mouseup", e => {
		const d = ed.drag;
		if (d?.from && map) {
			const c = cellOf(e); const b = [c.x, c.y];
			if (ed.tool === "line") lineOf(d.from, b, ed.t);
			else if (ed.tool === "rect") fillRect(d.from, b, ed.t);
			else if (ed.tool === "ellipse") fillEllipse(d.from, b, ed.t);
			else if (ed.tool === "room") room(d.from, b);
			else if (ed.tool === "wall") wallLine(d.from, wallEnd(d.from, c, e.shiftKey));
		}
		if (d?.handle != null && map) reshape(true);
		if (d && !d.pan) renderTools();
		ed.drag = null; draw();
	});
	DTTouch.attach(cv, {view: () => view, redraw: () => draw(), oneFinger: "mouse", minS: 6, maxS: 120});
	if (DTTouch.isTouch()) $("#hint").textContent = "One finger: draw · two fingers: pan and zoom";
	cv.addEventListener("wheel", e => {
		e.preventDefault(); if (!map) return;
		const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left; const my = e.clientY - r.top;
		const ns = Math.max(6, Math.min(120, view.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
		view.ox = mx - (mx - view.ox) * ns / view.s; view.oy = my - (my - view.oy) * ns / view.s; view.s = ns; draw();
	}, {passive: false});
	window.addEventListener("keydown", e => {
		if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
		if (map && isShapeTool() && !e.ctrlKey && !e.metaKey) {
			if (ed.draft && e.key === "Enter") { e.preventDefault(); finishDraft(); return; }
			if (ed.draft && e.key === "Escape") { ed.draft = null; renderTools(); draw(); return; }
			if (ed.draft && e.key === "Backspace") { e.preventDefault(); ed.draft.pts.pop(); if (!ed.draft.pts.length) ed.draft = null; renderTools(); draw(); return; }
			if (!ed.draft && ed.shp >= 0 && e.key === "Escape") { ed.shp = -1; renderTools(); draw(); return; }
			if (!ed.draft && ed.shp >= 0 && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); deleteShape(); return; }
		}
		if (!map || e.ctrlKey || e.metaKey || e.altKey) return;
		const p = map.props[ed.sel];
		if (p && (e.key === "Delete" || e.key === "Backspace")) { remember(); map.props.splice(ed.sel, 1); ed.sel = -1; dirty = true; rebuild(); renderTools(); return; }
		if (p && (e.key === "q" || e.key === "e")) { remember(); p.rot = ((p.rot || 0) + (e.key === "q" ? -1 : 1) * (e.shiftKey ? 15 : 90) + 360) % 360; dirty = true; rebuild(); return; }
		if (p && (e.key === "+" || e.key === "=" || e.key === "-")) { remember(); const k = e.key === "-" ? 1 / (e.shiftKey ? 1.02 : 1.1) : (e.shiftKey ? 1.02 : 1.1); setSize(p, p.w * k, p.h * k); dirty = true; rebuild(); renderTools(); return; }
		if (p && (e.key === "," || e.key === ".")) { remember(); p.rot = normAngle((p.rot || 0) + (e.key === "," ? -1 : 1)); dirty = true; rebuild(); renderTools(); return; }
		if (e.key === "[" || e.key === "]") { ed.brush = Math.max(1, Math.min(4, ed.brush + (e.key === "]" ? 1 : -1))); renderTools(); draw(); return; }
		const tool = TOOL_BY_KEY[e.key.toLowerCase()];
		if (tool) setTool(tool);
	});
	window.addEventListener("resize", () => { resizeCanvas(); });
	window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------------- tools, in folders ---------------- */

	const FOLDERS = [
		["build", "Structure", [
			["wall", "Wall", "w", "A continuous wall, one square thick: drag a straight line (Shift: any angle). Freehand in the options."],
			["room", "Room", "r", "Drag a rectangle: walls all around, floor inside"],
			["door", "Door", "d", "One door per click, set into the wall under or next to the pointer. Click a door to remove it."],
			["erase", "Eraser", "x", "Back to plain floor"]]],
		["paint", "Paint", [
			["brush", "Brush", "b", "Paint the chosen ground; the stroke never skips a square"],
			["line", "Line", "l", "Drag a straight line of the chosen ground"],
			["rect", "Rectangle", "u", "Drag a filled rectangle"],
			["ellipse", "Ellipse", "o", "Drag a filled ellipse: ponds, clearings, round rooms"],
			["bucket", "Fill", "f", "Fill the connected area of the same ground"],
			["scatter", "Scatter", "k", "Sprinkle the chosen ground here and there: trees, brush, rubble"],
			["pick", "Eyedropper", "i", "Take the ground of a square"]]],
		["art", "Art", [
			["asset", "Asset brush", "a", "Pictures from the art pack, by folder: click to place, drag to lay more"],
			["prop", "Search", "p", "Find a picture by name"],
			["select", "Move", "v", "Select, move, turn and resize pictures"]]],
		["shapes", "Shapes", [
			["path", "Path", "t", "Click the points of a line, double-click to finish: roads, rivers, walls with towers, lines of trees… fill themselves"],
			["area", "Area", "z", "Click around an outline and close it: forests, lakes, marshes, rubble, buildings… fill themselves"]]],
		["mark", "Markers", [
			["spawn", "Party start", "s", "Where the heroes stand at the start"]]],
	];
	const TOOL_BY_KEY = Object.fromEntries(FOLDERS.flatMap(([, , list]) => list.map(([id, , key]) => [key, id])));
	const folderOf = id => (FOLDERS.find(([, , list]) => list.some(x => x[0] === id)) || FOLDERS[0])[0];
	const PAINTS = ["brush", "line", "rect", "ellipse", "bucket", "scatter"];
	function setTool (id) {
		if (ed.draft && id !== ed.tool) finishDraft();
		if (id !== ed.tool) ed.shp = -1;
		if (PAINTS.includes(ed.tool)) ed.prevPaint = ed.tool;
		ed.tool = id; ed.folder = folderOf(id); ed.drag = null;
		if (id === "scatter" && !["x", "T", "r", "p", "c", "~", ","].includes(ed.t)) ed.t = map?.theme === "crypt" ? "r" : "x";
		renderTools(); draw();
	}

	// the grounds, in folders too
	const TERRAIN_FOLDERS = [
		["Ground", [".", ",", "="]],
		["Structure", ["#", "D", "s"]],
		["Water", ["~", "W"]],
		["Nature", ["x", "T", "p"]],
		["Obstacles", ["r", "c"]],
	];

	/* ---------------- right panel ---------------- */

	// one swatch per terrain letter, drawn by the same renderer as the game
	const swatchCache = {};
	function swatch (t, theme) {
		const k = t + theme; if (swatchCache[k]) return swatchCache[k];
		const m = {w: 3, h: 3, tiles: [t + t + t, t + t + t, t + t + t]};
		if (t === "T" || t === "p") m.tiles = ["...", "." + t + ".", "..."];
		if (t === "#") m.tiles = [".##", ".##", "..."];
		if (t === "D") m.tiles = ["...", "#D#", "..."];
		const c = DTMap.build(m, {theme, grid: false, T: 40});
		const out = document.createElement("canvas"); out.width = 80; out.height = 80;
		out.getContext("2d").drawImage(c, 20, 20, 80, 80, 0, 0, 80, 80);
		return (swatchCache[k] = out.toDataURL());
	}
	let assetResults = [];
	async function searchAssets (q) {
		assetResults = q.trim().length < 2 ? [] : await fetch(`/api/assets/search?q=${encodeURIComponent(q)}`).then(r => r.json()).catch(() => []);
		renderTools();
	}
	let assetQ = "";
	// the art pack's folders (Forgotten Adventures mapmaking packs and the like), opened one level at a time
	const treeCache = new Map();
	const GEN = "@props"; // the built-in props, drawn by the game: a folder of their own, with one subfolder per kind of place
	function genTree (dir) {
		const list = DTMap.propList();
		if (dir === GEN) { const cats = [...new Set(list.map(p => p.cat))]; return {dir, folders: cats.map(c => ({name: c, path: `${GEN}/${c}`, count: list.filter(p => p.cat === c).length})), files: [], total: 0}; }
		const cat = dir.slice(GEN.length + 1); const files = list.filter(p => p.cat === cat).map(p => ({url: p.src, name: p.name, thumb: DTMap.propThumb(p.src)}));
		return {dir, folders: [], files, total: files.length};
	}
	async function loadTree (dir) {
		if (dir === GEN || dir.startsWith(`${GEN}/`)) return genTree(dir);
		if (!treeCache.has(dir)) treeCache.set(dir, fetch(`/api/assets/tree?dir=${encodeURIComponent(dir)}${dir ? "" : "&collapse=0"}`).then(r => r.json()).catch(() => ({folders: [], files: [], total: 0}))
			// at the top, the built-in props come first
			.then(tr => dir ? tr : {...tr, folders: [{name: "Behold props", path: GEN, count: DTMap.propList().length, gen: true}, ...tr.folders]}));
		return treeCache.get(dir);
	}
	let tree = null; let treeDir = null;
	// the server skips folders that only hold one subfolder: the path shown is the one it answered with
	async function openDir (dir) { const tr = await loadTree(dir); tree = tr; ed.assetDir = treeDir = tr.dir || ""; renderTools(); }
	const nice = s => s.replace(/^!+/, "").replace(/^(core|fa)_/i, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();

	function renderBar () {
		const bar = $("#bar");
		if (!map) { fill(bar, h("div", {class: "me__title"}, h("span", {class: "me__crumb"}, "Maps"))); return; }
		const num = (v, on) => h("input", {class: "me__num", type: "number", min: 8, max: 80, value: v, on: {change: on}});
		fill(bar,
			h("div", {class: "me__title"}, h("span", {class: "me__crumb"}, "Map"),
				h("input", {class: "me__name", value: map.name || "", placeholder: "Untitled map", on: {input: e => { map.name = e.target.value; dirty = true; renderSave(); }}})),
			h("div", {class: "me__meta"},
				h("div", {class: "seg"}, [["crypt", "Dungeon"], ["outdoor", "Outdoor"]].map(([v, t]) => h("button", {class: (map.theme === "crypt") === (v === "crypt") ? "on" : "", on: {click: () => { map.theme = v; dirty = true; rebuild(); renderTools(); }}}, t))),
				h("div", {class: "seg"}, [["bright", "Bright"], ["dark", "Dark"]].map(([v, t]) => h("button", {class: (map.light === "dark") === (v === "dark") ? "on" : "", on: {click: () => { map.light = v; dirty = true; renderTools(); }}}, t))),
				h("label", {class: "me__size"}, num(map.w, e => resize(Number(e.target.value), map.h)), "×", num(map.h, e => resize(map.w, Number(e.target.value))), h("small", null, "squares"))),
			h("div", {class: "me__acts"},
				h("button", {class: "iconbtn", title: "Undo (Ctrl+Z)", disabled: !ed.undo.length, on: {click: undo}}, "↶"),
				h("button", {class: "iconbtn", title: "Redo (Ctrl+Y)", disabled: !ed.redo.length, on: {click: redo}}, "↷"),
				h("button", {id: "saveBtn", class: "mbtn mbtn--gold", title: "Save (Ctrl+S)", on: {click: save}}, "Save")));
		renderSave();
	}
	function renderSave () { const b = $("#saveBtn"); if (b) { b.textContent = dirty ? "Save changes" : "Saved"; b.classList.toggle("mbtn--dirty", dirty); } }
	function renderToolbar () {
		const tb = $("#toolbar");
		if (!map) { tb.replaceChildren(); $("#zoom").replaceChildren(); return; }
		const cur = FOLDERS.find(f => f[0] === ed.folder) || FOLDERS[0];
		fill(tb,
			h("div", {class: "me__folders"}, FOLDERS.map(([id, name, list]) => h("button", {class: `me__folder ${ed.folder === id ? "on" : ""}`, title: list.map(x => x[1]).join(", "),
				on: {click: () => { ed.folder = id; if (!list.some(x => x[0] === ed.tool)) setTool(list[0][0]); else renderTools(); }}}, name))),
			h("div", {class: "me__toolrow"}, cur[2].map(([id, label, key, tip]) => h("button", {class: `me__tool ${ed.tool === id ? "on" : ""}`, title: `${tip} (key ${key.toUpperCase()})`, on: {click: () => setTool(id)}}, label, h("kbd", null, key.toUpperCase())))));
		const z = k => { const r = cv.getBoundingClientRect(); const mx = r.width / 2, my = r.height / 2; const ns = Math.max(6, Math.min(120, view.s * k)); view.ox = mx - (mx - view.ox) * ns / view.s; view.oy = my - (my - view.oy) * ns / view.s; view.s = ns; draw(); };
		fill($("#zoom"), h("button", {class: "iconbtn", title: "Zoom out", on: {click: () => z(1 / 1.25)}}, "−"), h("button", {class: "iconbtn", title: "Fit the map", on: {click: () => { fit(); draw(); }}}, "⤢"), h("button", {class: "iconbtn", title: "Zoom in", on: {click: () => z(1.25)}}, "+"));
	}
	function renderTools () {
		renderBar(); renderToolbar(); renderEmpty();
		const box = $("#tools");
		if (!map) { fill(box, h("div", {class: "mpanel__empty"}, "Open or create a map to edit it.")); return; }
		const p = map.props[ed.sel];
		const t = ed.tool;
		const tip = (FOLDERS.flatMap(f => f[2]).find(x => x[0] === t) || [])[3];
		const head = (title, sub) => h("div", {class: "mpanel__head"}, h("h3", null, title), sub ? h("p", null, sub) : null);
		const seg = (items, cur, on) => h("div", {class: "seg seg--full"}, items.map(([v, label]) => h("button", {class: cur === v ? "on" : "", on: {click: () => on(v)}}, label)));
		const check = (label, val, on) => h("label", {class: "mcheck"}, h("input", {type: "checkbox", checked: val || null, on: {change: e => on(e.target.checked)}}), label);
		const brushOpts = () => [
			h("div", {class: "mfield"}, "Size  ([ and ])"), seg([[1, "1"], [2, "3"], [3, "5"], [4, "7"]], ed.brush, v => { ed.brush = v; renderTools(); }),
			h("div", {class: "mfield"}, "Tip"), seg([["square", "Square"], ["round", "Round"]], ed.shape, v => { ed.shape = v; renderTools(); })];
		const grounds = () => TERRAIN_FOLDERS.map(([name, letters]) => h("details", {class: "mfold", open: letters.includes(ed.t) || name === "Ground" ? true : null},
			h("summary", null, name),
			h("div", {class: "tgrid"}, letters.map(l => DTMap.TERRAIN.find(x => x[0] === l)).filter(Boolean).map(([l, name2, rule]) => h("button", {class: `tcell ${ed.t === l ? "on" : ""}`, title: rule, on: {click: () => { ed.t = l; renderTools(); }}},
				h("img", {src: swatch(l, map.theme), alt: ""}), h("b", null, name2), h("small", null, rule))))));
		let body = null;
		if (["brush", "line", "rect", "ellipse", "bucket", "scatter"].includes(t)) body = [head((FOLDERS[1][2].find(x => x[0] === t) || [])[1], tip),
			["brush", "line", "scatter"].includes(t) ? brushOpts() : null,
			t === "scatter" ? [h("div", {class: "mfield"}, "Density"), seg([[.1, "Sparse"], [.25, "Some"], [.5, "Many"]], ed.density, v => { ed.density = v; renderTools(); }),
				h("div", {class: "mpanel__note"}, "Walls and doors are never covered.")] : null,
			grounds()];
		else if (t === "path" || t === "area") body = shapePanel(head, seg, check);
		else if (t === "pick") body = [head("Eyedropper", "Click a square: its ground becomes the brush's, and the last paint tool comes back.")];
		else if (t === "wall") body = [head("Wall", "Built one square thick and without gaps, also across corners; doors already in it stay."),
			h("div", {class: "mfield"}, "Mode"), seg([["straight", "Straight line"], ["free", "Freehand"]], ed.wallMode, v => { ed.wallMode = v; renderTools(); }),
			h("div", {class: "mpanel__note"}, ed.wallMode === "straight" ? "Drag from one end to the other: the wall follows the longer side. Hold Shift for any angle." : "Drag: every square you cross becomes wall, joined without diagonal gaps.")];
		else if (t === "room") body = [head("Room", tip), check("Floor inside", ed.roomFloor, v => { ed.roomFloor = v; }),
			h("div", {class: "mpanel__note"}, "Then add the doors with the Door tool.")];
		else if (t === "door") body = [head("Door", "One click, one door. It goes into the wall under the pointer or the nearest one, turned along it."),
			h("div", {class: "mpanel__note"}, "Green: a door fits here. Click a door again to remove it (it becomes wall again).")];
		else if (t === "erase") body = [head("Eraser", tip), brushOpts()];
		else if (t === "asset") {
			const parts = ed.assetDir ? ed.assetDir.split("/") : [];
			if (!tree || treeDir !== ed.assetDir) openDir(ed.assetDir);
			body = [head("Asset brush", "Pick a picture, then click the map. Drag to lay more of it."),
				h("div", {class: "mcrumbs"}, h("button", {class: "mcrumb", on: {click: () => openDir("")}}, "Art pack"),
					parts.map((name, i) => [h("span", null, "/"), h("button", {class: "mcrumb", on: {click: () => openDir(parts.slice(0, i + 1).join("/"))}}, name === GEN ? "Behold props" : nice(name))])),
				!tree ? h("div", {class: "mpanel__note"}, "Loading…") : [
					tree.folders.length ? h("div", {class: "mdirs"}, tree.folders.map(f => h("button", {class: "mdir", on: {click: () => openDir(f.path)}}, h("b", null, nice(f.name)), h("small", null, `${f.count}`)))) : null,
					tree.files.length ? h("div", {class: "mpics"}, tree.files.map(f => h("button", {class: `mpic ${ed.asset === f.url ? "on" : ""}`, title: nice(f.name), on: {click: async () => { ed.asset = f.url; paletteImg = await DTMap.loadProp(f.url); renderTools(); }}}, h("img", {src: f.thumb || f.url, alt: "", loading: "lazy"})))) : null,
					tree.total > tree.files.length ? h("div", {class: "mpanel__note"}, `First ${tree.files.length} of ${tree.total}: open a subfolder to see the others.`) : null,
					tree.folders.length === 1 && tree.folders[0].gen ? h("div", {class: "mpanel__note"}, "No map art of your own yet: put the Forgotten Adventures mapmaking packs (or others) in the assets folder, their folders show up here next to the built-in props.") : null],
				h("div", {class: "mfield"}, "Spacing while dragging"), seg([[1, "1"], [2, "2"], [3, "3"], [5, "5"]], ed.assetGap, v => { ed.assetGap = v; renderTools(); }),
				h("div", {class: "mfield"}, "Rotation"), seg([["steps", "Random 90°"], ["free", "Random, any"], ["fixed", "Fixed"]], ed.assetRotMode, v => { ed.assetRotMode = v; renderTools(); draw(); }),
				ed.assetRotMode === "fixed" ? h("div", {class: "mangle"},
					h("input", {type: "range", min: 0, max: 359, step: 1, value: ed.assetAngle, on: {input: e => { ed.assetAngle = Number(e.target.value); e.target.nextSibling.value = e.target.value; draw(); }}}),
					h("input", {type: "number", step: 1, value: ed.assetAngle, on: {change: e => { ed.assetAngle = normAngle(Number(e.target.value) || 0); renderTools(); draw(); }}}), h("span", null, "°")) : null,
				h("div", {class: "mfield"}, "Size"),
				h("div", {class: "mangle"},
					h("input", {type: "range", min: 10, max: 500, step: 5, value: Math.round((ed.assetScale || 1) * 100), on: {input: e => { ed.assetScale = Number(e.target.value) / 100; e.target.nextSibling.value = e.target.value; draw(); }}}),
					h("input", {type: "number", min: 1, step: 5, value: Math.round((ed.assetScale || 1) * 100), on: {change: e => { ed.assetScale = Math.max(.01, (Number(e.target.value) || 100) / 100); renderTools(); draw(); }}}), h("span", null, "%")),
				check("A little different each time (±20%)", !!ed.assetJitter, v => { ed.assetJitter = v ? .2 : 0; }),
				check("Snap to the squares", ed.assetSnap, v => { ed.assetSnap = v; })];
		}
		else if (t === "prop") body = [head("Search pictures", "Decoration only: what blocks or slows is the terrain under them. Pick one, then click the map."),
			h("input", {class: "msearch", type: "search", placeholder: "Search: table, tree, barrel, statue…", value: assetQ, on: {input: e => { assetQ = e.target.value; clearTimeout(searchAssets.t); searchAssets.t = setTimeout(() => searchAssets(assetQ), 250); }}}),
			h("div", {class: "mpics"}, assetResults.map(r => h("button", {class: `mpic ${ed.palette === r.url ? "on" : ""}`, title: r.name, on: {click: async () => { ed.palette = r.url; paletteImg = await DTMap.loadProp(r.url); renderTools(); }}}, h("img", {src: r.url, alt: ""})))),
			!assetResults.length ? h("div", {class: "mpanel__note"}, assetQ.length >= 2 ? "Nothing found. Map packs (furniture, trees, rocks…) go in the assets folder, like the tokens." : "Write at least two letters to search the art pack.") : null];
		else if (t === "spawn") body = [head("Party start", "Click squares to mark where the heroes stand when the fight begins; click again to remove."),
			h("div", {class: "mstat"}, h("b", null, String(map.partySpawns.length)), h("span", null, map.partySpawns.length === 1 ? "square marked" : "squares marked")),
			h("div", {class: "mpanel__note"}, "Without marks, the heroes start in the first free squares."),
			map.partySpawns.length ? h("button", {class: "mbtn mbtn--ghost", on: {click: () => { remember(); map.partySpawns = []; dirty = true; draw(); renderTools(); }}}, "Clear the marks") : null];
		const selBox = t === "select" || p ? [head(p ? "Selected picture" : "Move", p ? (p.src.startsWith("gen:") ? (DTMap.propList().find(x => x.id === p.src.split(":")[1]) || {}).name || "Prop" : p.src.split("/").pop().replace(/\.[a-z]+$/i, "").replace(/_/g, " ")) : "Click a picture on the map to select it."),
			p ? [h("div", {class: "mrow2"},
					h("label", {class: "mfield"}, "Width", h("input", {type: "number", step: .1, min: .1, value: p.w, on: {change: e => { remember(); setSize(p, Number(e.target.value) || p.w, p.h); dirty = true; rebuild(); renderTools(); }}})),
					h("label", {class: "mfield"}, "Height", h("input", {type: "number", step: .1, min: .1, value: p.h, on: {change: e => { remember(); setSize(p, p.w, Number(e.target.value) || p.h); dirty = true; rebuild(); renderTools(); }}}))),
				h("div", {class: "mfield"}, "Size"),
				h("div", {class: "mbtns"},
					[["×½", .5], ["−10%", 1 / 1.1], ["+10%", 1.1], ["×2", 2]].map(([label, k]) => h("button", {class: "mbtn mbtn--ghost", on: {click: () => { remember(); setSize(p, p.w * k, p.h * k); dirty = true; rebuild(); renderTools(); }}}, label)),
					h("button", {class: "mbtn mbtn--ghost", title: "The size the picture was made for", on: {click: () => { remember(); const d = dimsOf(p.src); setSize(p, d.w, d.h); dirty = true; rebuild(); renderTools(); }}}, "Original")),
				h("div", {class: "mfield"}, "Angle"),
				h("div", {class: "mangle"},
					h("input", {type: "range", min: 0, max: 359, step: 1, value: Math.round(p.rot || 0), on: {pointerdown: () => remember(), input: e => { p.rot = Number(e.target.value); e.target.nextSibling.value = e.target.value; dirty = true; rebuildSoon(); }}}),
					h("input", {type: "number", step: 1, value: Math.round(p.rot || 0), on: {change: e => { remember(); p.rot = normAngle(Number(e.target.value) || 0); dirty = true; rebuild(); renderTools(); }}}), h("span", null, "°")),
				h("div", {class: "mbtns"},
					h("button", {class: "mbtn mbtn--ghost", on: {click: () => { remember(); p.rot = normAngle((p.rot || 0) - 90); dirty = true; rebuild(); renderTools(); }}}, "⟲ 90°"),
					h("button", {class: "mbtn mbtn--ghost", on: {click: () => { remember(); p.rot = normAngle((p.rot || 0) + 90); dirty = true; rebuild(); renderTools(); }}}, "⟳ 90°"),
					h("button", {class: "mbtn mbtn--ghost", on: {click: () => { remember(); map.props.splice(ed.sel, 1); map.props.push(p); ed.sel = map.props.length - 1; dirty = true; rebuild(); }}}, "To front"),
					h("button", {class: "mbtn mbtn--danger", on: {click: () => { remember(); map.props.splice(ed.sel, 1); ed.sel = -1; dirty = true; rebuild(); renderTools(); }}}, "Delete")),
				h("div", {class: "mpanel__note"}, "Drag to move (Alt: free placement) · dot above: turn it (Shift: 15° steps) · corner square: resize it (Shift: width and height apart) · Q / E 90° · , / . 1° · + / − 10% · Del delete")] : null] : null;
		fill(box, body, selBox);
	}

	/** the right panel of the Path and Area tools */
	function shapePanel (head, seg, check) {
		const isPath = ed.tool === "path"; const sh = selShape(); const LIST = isPath ? SH.PATHS : SH.AREAS;
		const kind = sh ? sh.kind : curKind();
		const val = k => sh ? (sh[k] ?? SH.DEFAULTS[k]) : ed.opts[k];
		const setOpt = (k, v) => { ed.opts[k] = v; if (sh) editShape(x => { x[k] = v; }); else renderTools(); };
		const setKind = k => {
			if (isPath) ed.pathKind = k; else ed.areaKind = k;
			if (sh) editShape(x => { x.kind = k; for (const o of SH.USES[k] || []) if (x[o] == null) x[o] = ed.opts[o]; });
			else { if (ed.draft) ed.draft.kind = k; renderTools(); }
		};
		const uses = SH.USES[kind] || [];
		const n = map.shapes.filter(x => x.type === (isPath ? "path" : "area")).length;
		return [
			head(sh ? `${isPath ? "Path" : "Area"}: ${LIST.find(k => k[0] === kind)?.[1] || kind}` : isPath ? "Path" : "Area",
				ed.draft ? `Drawing: ${ed.draft.pts.length} point${ed.draft.pts.length === 1 ? "" : "s"}. ${isPath ? "Double-click or Enter to finish" : "Click the first point, double-click or Enter to close it"} · Backspace: remove the last point · Esc: cancel`
				: sh ? "Drag the points to reshape it · click the line to add a point · Alt+click a point to remove it · the squares follow"
				: isPath ? "Click to put down the points of a line, double-click to finish: the squares along it fill themselves." : "Click around an outline and close it: the squares inside fill themselves."),
			ed.draft ? h("div", {class: "mbtns"}, h("button", {class: "mbtn mbtn--gold", on: {click: finishDraft}}, "Finish"), h("button", {class: "mbtn mbtn--ghost", on: {click: () => { ed.draft = null; renderTools(); draw(); }}}, "Cancel")) : null,
			h("div", {class: "mfield"}, "Kind"),
			h("div", {class: "skinds"}, LIST.map(([k, name, what]) => h("button", {class: `skind ${kind === k ? "on" : ""}`, title: what, on: {click: () => setKind(k)}}, h("b", null, name), h("small", null, what)))),
			uses.includes("width") ? [h("div", {class: "mfield"}, "Width"), seg([[1, "1"], [2, "2"], [3, "3"], [4, "4"]], val("width"), v => setOpt("width", v))] : null,
			uses.includes("density") ? [h("div", {class: "mfield"}, "Density"), seg([[.3, "Sparse"], [.55, "Normal"], [.8, "Thick"], [1, "Full"]], val("density"), v => setOpt("density", v))] : null,
			uses.includes("spacing") ? [h("div", {class: "mfield"}, "A tower every"), seg([[4, "4 sq."], [6, "6"], [8, "8"], [12, "12"]], val("spacing"), v => setOpt("spacing", v))] : null,
			uses.includes("floor") ? [h("div", {class: "mfield"}, "Floor"), seg([["=", "Wood"], [".", "Stone"], [",", "Earth"]], val("floor"), v => setOpt("floor", v))] : null,
			uses.includes("furnish") ? check("Furniture along the walls (half cover)", !!val("furnish"), v => setOpt("furnish", v)) : null,
			sh ? h("div", {class: "mbtns"},
				h("button", {class: "mbtn mbtn--ghost", title: "Same shape, new random details", on: {click: () => editShape(x => { x.seed = 1 + Math.floor(Math.random() * 9999); })}}, "Reroll"),
				h("button", {class: "mbtn mbtn--ghost", title: "Forget the shape and keep the squares as they are, to paint them by hand", on: {click: () => deleteShape(true)}}, "Keep as painted"),
				h("button", {class: "mbtn mbtn--danger", title: "Remove it and give back what was under it", on: {click: () => deleteShape()}}, "Delete")) : null,
			h("div", {class: "mpanel__note"}, `${n} ${isPath ? "path" : "area"}${n === 1 ? "" : "s"} on this map. Points snap to half squares (hold Alt for free placement). Later shapes are drawn over earlier ones; squares you paint by hand over a shape stay yours.`),
		];
	}

	/* ---------------- start ---------------- */

	resizeCanvas(); renderTools(); refreshList().then(() => {
		const q = new URLSearchParams(location.search);
		const id = q.get("map");
		const m = id && maps.find(x => x.id === id); if (m) open(m);
		if (q.get("new")) { showNew = true; refreshList().then(() => $("#nmName")?.focus()); }
	});
})();
