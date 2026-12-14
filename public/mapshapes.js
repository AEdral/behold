/* Paths and areas for the map editor, in the spirit of Canvas of Kings: you draw a line or an outline and the squares
 * under it fill themselves (a road, a river, a wall with towers, a line of trees; a forest, a lake, a building…),
 * with a seeded randomness so the result looks drawn by hand. The shapes stay on the map (map.shapes) and can be
 * moved, reshaped or rerolled at any time; the rules engine still only reads the squares (map.tiles).
 * Each shape remembers the squares it changed, so moving it gives back what was under it (unless you painted
 * those squares again by hand in the meantime). */
(function () {
	const rnd = (x, y, k) => { const n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); };
	function noise (x, y, k = 0) {
		const xi = Math.floor(x), yi = Math.floor(y); const fx = x - xi, fy = y - yi; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
		const a = rnd(xi, yi, k), b = rnd(xi + 1, yi, k), c = rnd(xi, yi + 1, k), d = rnd(xi + 1, yi + 1, k);
		return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
	}

	// [kind, name, what it makes] — what blocks or slows is always the terrain the rules know
	const PATHS = [
		["road", "Road", "dirt track, plain ground"],
		["river", "River", "shallow banks, deep water in the middle"],
		["stream", "Stream", "shallow water, difficult terrain"],
		["wall", "Wall with towers", "blocks movement and sight"],
		["fence", "Low wall / fence", "half cover"],
		["treeline", "Line of trees", "trees and brush along the line"],
		["hedge", "Hedge", "brush, difficult terrain"],
		["corridor", "Corridor", "floor cut through walls"],
	];
	const AREAS = [
		["forest", "Forest", "trees in clumps, brush and glades"],
		["thicket", "Thicket", "brush, difficult terrain"],
		["lake", "Lake", "deep water with a shallow shore"],
		["marsh", "Marsh", "shallow water and brush"],
		["rubble", "Rubble field", "rubble and a few boulders"],
		["rocks", "Rocky ground", "boulders scattered on dirt"],
		["field", "Field / clearing", "plain ground, clears what is there"],
		["building", "Building", "walls, floor, a door; furnished if you like"],
		["cave", "Cave room", "floor carved out of the rock"],
	];
	// which settings each kind uses
	const USES = {
		road: ["width"], river: ["width"], stream: ["width"], wall: ["width", "spacing"], fence: [], treeline: ["width", "density"], hedge: ["width"], corridor: ["width"],
		forest: ["density"], thicket: ["density"], lake: [], marsh: ["density"], rubble: ["density"], rocks: ["density"], field: [], building: ["floor", "furnish"], cave: [],
	};
	const DEFAULTS = {width: 1, density: .55, spacing: 6, floor: "=", furnish: true};
	const SMOOTH = {wall: false, fence: false, corridor: false, building: false};

	/** a smooth curve through the points (Catmull-Rom), sampled every ~0.2 squares */
	function curve (pts, closed, smooth) {
		if (pts.length < 2) return pts.slice();
		const P = closed ? [...pts, pts[0]] : pts;
		if (!smooth) {
			const out = [];
			for (let i = 0; i < P.length - 1; i++) { const [a, b] = [P[i], P[i + 1]]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 5)); for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
			out.push(P[P.length - 1]); return out;
		}
		const g = i => closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))];
		const out = []; const segs = closed ? pts.length : pts.length - 1;
		for (let i = 0; i < segs; i++) {
			const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
			const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 5));
			for (let k = 0; k < n; k++) {
				const t = k / n, t2 = t * t, t3 = t2 * t;
				const f = j => .5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
				out.push([f(0), f(1)]);
			}
		}
		out.push(closed ? out[0] : pts[pts.length - 1]);
		return out;
	}
	const segDist = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0; return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); };
	function distTo (line, px, py) { let d = Infinity; for (let i = 0; i < line.length - 1; i++) d = Math.min(d, segDist(px, py, line[i], line[i + 1])); return d; }
	function inside (poly, px, py) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c; } return c; }
	/** squares crossed by the line, 4-connected (no diagonal gaps a hero could slip through) */
	function cells4 (line) {
		const out = []; const seen = new Set(); let last = null;
		const put = (x, y) => { const k = x + "," + y; if (!seen.has(k)) { seen.add(k); out.push([x, y]); } };
		for (const [fx, fy] of line) {
			const c = [Math.floor(fx), Math.floor(fy)];
			if (last && c[0] !== last[0] && c[1] !== last[1]) put(c[0], last[1]);
			put(c[0], c[1]); last = c;
		}
		return out;
	}
	/** arc length of the line up to each sample */
	function lengths (line) { const L = [0]; for (let i = 1; i < line.length; i++) L.push(L[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); return L; }

	/** what the shape wants on each square: Map "x,y" -> letter */
	function want (s, map) {
		const o = {...DEFAULTS, ...s}; const out = new Map(); const seed = (o.seed || 1) * 13.37;
		const W = map.w, H = map.h; const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
		const set = (x, y, t) => { if (ok(x, y)) out.set(x + "," + y, t); };
		const r = (x, y, k = 0) => rnd(x, y, seed + k);
		const closed = s.type === "area";
		const line = curve(s.pts, closed, SMOOTH[s.kind] !== false);
		const wob = (x, y) => (noise(x * .45, y * .45, seed) - .5) * .9;   // uneven edges
		const near = (pad, f) => {
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			for (const [x, y] of line) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
			for (let y = Math.floor(y0 - pad); y <= Math.ceil(y1 + pad); y++) for (let x = Math.floor(x0 - pad); x <= Math.ceil(x1 + pad); x++) if (ok(x, y)) f(x, y, distTo(line, x + .5, y + .5));
		};
		if (s.type === "path") {
			const w = Math.max(1, Math.min(6, o.width | 0)); const half = w / 2;
			const band = (fn, extra = 0) => {
				if (w === 1 && !extra) { for (const [x, y] of cells4(line)) fn(x, y, 0); return; }
				near(half + extra + 1, (x, y, d) => { if (d <= half + extra + wob(x, y) * (extra ? 1 : .5)) fn(x, y, d); });
			};
			switch (s.kind) {
				case "road": band((x, y) => set(x, y, ",")); break;
				case "stream": band((x, y) => set(x, y, "~")); break;
				case "river": {
					if (w === 1) { band((x, y) => set(x, y, "~")); break; }
					near(half + 2, (x, y, d) => { const e = d + wob(x, y) * .6; if (e <= half - .75) set(x, y, "W"); else if (e <= half + .35) set(x, y, "~"); });
					break;
				}
				case "corridor": band((x, y) => set(x, y, ".")); break;
				case "hedge": band((x, y) => set(x, y, "x")); break;
				case "fence": for (const [x, y] of cells4(line)) set(x, y, "c"); break;
				case "wall": {
					band((x, y) => set(x, y, "#"));
					// towers: at both ends and every few squares, a block one size bigger than the wall
					const L = lengths(line); const total = L[L.length - 1]; const sp = Math.max(3, o.spacing | 0);
					const n = Math.max(1, Math.round(total / sp)); const ts = w + 1;
					for (let k = 0; k <= n; k++) {
						const at = total * k / n; let i = L.findIndex(v => v >= at); if (i < 0) i = line.length - 1;
						const [cx, cy] = line[i]; const x0 = Math.floor(cx - ts / 2 + .5), y0 = Math.floor(cy - ts / 2 + .5);
						for (let y = y0; y < y0 + ts; y++) for (let x = x0; x < x0 + ts; x++) set(x, y, "#");
					}
					break;
				}
				case "treeline": {
					const dens = o.density;
					near(half + 2, (x, y, d) => {
						const e = d + wob(x, y) * .5; if (e > half + .9) return;
						const q = r(x, y);
						if (e <= half && q < .25 + dens * .7) set(x, y, "T");
						else if (q < .35 + dens * .4) set(x, y, "x");
					});
					break;
				}
			}
			return out;
		}
		// areas
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const [x, y] of line) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
		const rough = s.kind !== "building";
		const cells = [];
		for (let y = Math.floor(y0) - 1; y <= Math.ceil(y1) + 1; y++) for (let x = Math.floor(x0) - 1; x <= Math.ceil(x1) + 1; x++) {
			if (!ok(x, y)) continue;
			const cx = x + .5, cy = y + .5; const d = distTo(line, cx, cy); const isIn = inside(line, cx, cy);
			const sd = isIn ? -d : d;                                // signed distance to the border (negative inside)
			const e = rough ? sd + wob(x, y) * .8 : sd;
			if (e <= 0) cells.push([x, y, -e]);
		}
		const dens = o.density;
		const isIn = new Set(cells.map(([x, y]) => x + "," + y));
		switch (s.kind) {
			case "forest":
				for (const [x, y] of cells) {
					const clump = noise(x * .35, y * .35, seed + 5);              // trees grow in clumps, with glades between
					const q = r(x, y);
					if (q < dens * (.35 + clump * 1.1)) set(x, y, "T");
					else if (q < dens * (.35 + clump * 1.1) + .22) set(x, y, "x");
					else set(x, y, ".");
				}
				break;
			case "thicket": for (const [x, y] of cells) set(x, y, r(x, y) < .55 + dens * .45 ? "x" : (r(x, y, 3) < .5 ? "T" : ".")); break;
			case "lake": for (const [x, y, depth] of cells) set(x, y, depth > 1.1 ? "W" : "~"); break;
			case "marsh": for (const [x, y] of cells) { const q = r(x, y); const pool = noise(x * .5, y * .5, seed + 9); set(x, y, pool > .62 ? "W" : q < .35 + dens * .35 ? "~" : q < .55 + dens * .35 ? "x" : ","); } break;
			case "rubble": for (const [x, y] of cells) { const q = r(x, y); set(x, y, q < dens * .12 ? "p" : q < .25 + dens * .6 ? "r" : ","); } break;
			case "rocks": for (const [x, y] of cells) { const q = r(x, y); set(x, y, q < dens * .3 ? "p" : q < dens * .3 + .2 ? "r" : ","); } break;
			case "field": for (const [x, y] of cells) set(x, y, "."); break;
			case "cave": for (const [x, y] of cells) set(x, y, "."); break;
			case "building": {
				const edge = ([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => !isIn.has((x + dx) + "," + (y + dy)));
				const walls = cells.filter(edge); const wallSet = new Set(walls.map(([x, y]) => x + "," + y));
				for (const [x, y] of cells) set(x, y, wallSet.has(x + "," + y) ? "#" : o.floor || "=");
				// a door: the wall square nearest to the middle of the longest side, with floor inside and open ground outside
				let best = null; let bl = -1;
				const P = s.pts;
				for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > bl) { bl = l; best = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; } }
				const doorOk = ([x, y]) => { const n = [[1, 0], [-1, 0], [0, 1], [0, -1]]; const inn = n.some(([dx, dy]) => isIn.has((x + dx) + "," + (y + dy)) && !wallSet.has((x + dx) + "," + (y + dy))); const out = n.some(([dx, dy]) => !isIn.has((x + dx) + "," + (y + dy))); return inn && out; };
				const cand = walls.filter(doorOk).sort((a, b) => Math.hypot(a[0] + .5 - best[0], a[1] + .5 - best[1]) - Math.hypot(b[0] + .5 - best[0], b[1] + .5 - best[1]));
				const door = cand[0]; if (door) set(door[0], door[1], "D");
				if (o.furnish) {
					// furniture against the walls (half cover), never in front of the door
					for (const [x, y] of cells) {
						if (wallSet.has(x + "," + y)) continue;
						const byWall = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => wallSet.has((x + dx) + "," + (y + dy)));
						const byDoor = door && Math.abs(x - door[0]) + Math.abs(y - door[1]) <= 2;
						if (byWall && !byDoor && r(x, y, 11) < .22) set(x, y, "c");
					}
				}
				break;
			}
		}
		return out;
	}

	/** give back the squares the shape had changed (those still as it left them) */
	function lift (map, s) {
		for (const [x, y, prev, put] of s.under || []) {
			if (map.tiles[y]?.[x] === put) map.tiles[y] = map.tiles[y].slice(0, x) + prev + map.tiles[y].slice(x + 1);
		}
		s.under = [];
	}
	/** write the shape's squares, remembering what was under them */
	function stamp (map, s) {
		const under = [];
		const rows = map.tiles.map(r => r.split(""));
		for (const [k, t] of want(s, map)) {
			const [x, y] = k.split(",").map(Number);
			const prev = rows[y][x]; if (prev === t) continue;
			under.push([x, y, prev, t]); rows[y][x] = t;
		}
		map.tiles = rows.map(r => r.join(""));
		s.under = under;
	}
	/** redraw a shape after a change (its points, kind, settings or seed) */
	function apply (map, s) { lift(map, s); stamp(map, s); }
	/** redo every shape from the oldest (when one in the middle changed, the later ones go back on top) */
	function reapply (map, from = 0) {
		const L = map.shapes || [];
		for (let i = L.length - 1; i >= from; i--) lift(map, L[i]);
		for (let i = from; i < L.length; i++) stamp(map, L[i]);
	}
	function remove (map, i) { const L = map.shapes; for (let j = L.length - 1; j >= i; j--) lift(map, L[j]); L.splice(i, 1); for (let j = i; j < L.length; j++) stamp(map, L[j]); }
	/** the curve, for drawing the outline in the editor */
	const outline = s => curve(s.pts, s.type === "area", SMOOTH[s.kind] !== false);
	/** distance from a point to the shape's line (squares) */
	const hit = (s, fx, fy) => s.pts.length > 1 ? distTo(outline(s), fx, fy) : Math.hypot(fx - s.pts[0][0], fy - s.pts[0][1]);

	window.DTShapes = {PATHS, AREAS, USES, DEFAULTS, want, apply, reapply, remove, lift, stamp, outline, hit};
})();
