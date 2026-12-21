import { type Person, seatPosition } from "./roster.ts";
export const W = 184,
	H = 230;
type Color = number | string;
const ink = "#30243e",
	wood = "#9d5350",
	light = "#ffdc99",
	white = "#fff4d5";
const palette = [ink, wood, light, white];
const kits = [
	["#365294", "#488eee", "#90d8ff", "#36294a", "#6d5274"],
	["#ae3d46", "#fa764f", "#ffba78", "#8c393f", "#e37040"],
	["#523776", "#9965d8", "#dfabff", "#352643", "#71557d"],
	["#206460", "#38af94", "#8ce2b0", "#3e3248", "#6b5b79"],
	["#a34169", "#e96890", "#ffb8bc", "#6e325b", "#a34477"],
	["#ad602d", "#efa238", "#ffe689", "#74423b", "#ae6250"],
];
const glyphs: Record<string, string> = {
	A: "6/9/15/9/9",
	B: "14/9/14/9/14",
	C: "7/8/8/8/7",
	D: "14/9/9/9/14",
	E: "15/8/14/8/15",
	F: "15/8/14/8/8",
	G: "7/8/11/9/7",
	H: "9/9/15/9/9",
	I: "7/2/2/2/7",
	J: "7/1/1/9/6",
	K: "9/10/12/10/9",
	L: "8/8/8/8/15",
	M: "17/27/21/17/17",
	N: "9/13/11/9/9",
	O: "6/9/9/9/6",
	P: "14/9/14/8/8",
	Q: "6/9/9/10/5",
	R: "14/9/14/10/9",
	S: "7/8/6/1/14",
	T: "31/4/4/4/4",
	U: "9/9/9/9/6",
	V: "17/17/10/10/4",
	W: "17/17/21/21/10",
	X: "9/9/6/9/9",
	Y: "17/10/4/4/4",
	Z: "31/2/4/8/31",
	"0": "6/9/9/9/6",
	"1": "2/6/2/2/7",
	"2": "6/1/2/4/7",
	"3": "6/1/6/1/6",
	"4": "5/5/7/1/1",
	"5": "7/4/6/1/6",
	"6": "3/4/7/5/7",
	"7": "7/1/2/2/2",
	"8": "7/5/7/5/7",
	"9": "7/5/7/1/6",
	"!": "2/2/2/0/2",
	"?": "6/1/2/0/2",
	" ": "0/0/0/0/0",
	"-": "0/0/7/0/0",
};
const font = Object.fromEntries(
	Object.entries(glyphs).map(([key, shape]) => {
		const rows = shape.split("/").map(Number);
		return [
			key,
			{ rows, width: Math.max(2, Math.ceil(Math.log2(Math.max(...rows) + 1))) },
		];
	}),
);

const hair = [
	// Visor cap
	[
		"....0000000....",
		"..00111331100..",
		".0111113311100.",
		".0111111111110.",
		"001000000000000",
		"011222222222210",
		"000000000000000",
		"..001333333100.",
	],
	// High bun
	[
		".....00000.....",
		"....0133310....",
		"....0122210....",
		"...000000000...",
		".0012233322100.",
		".0123322223210.",
		"012223322222210",
		"012221112222210",
		"011113331122110",
	],
	// Spiky hair
	[
		"...0...00....0.",
		"...00.0100.0010",
		".00110011001110",
		"01111111111110.",
		".01012211112100",
		".01111111011110",
		"001110101110110",
		"011103301033110",
		".0013333333300.",
	],
	// Big headphones
	[
		"....0000000....",
		"..00233333200..",
		".0210000000120.",
		".0101112211010.",
		"001011111111010",
		"032011011001030",
		"032010333303030",
		"032003333330030",
	],
	// Bob cut with ribbon
	[
		".0000.....0000.",
		".0322000002230.",
		".0220111110220.",
		"..01222222210..",
		".0123322222210.",
		".0111111111110.",
		"001111111111100",
		"011013333310110",
	],
	// Striped knit hat
	[
		"......000......",
		".....03330.....",
		".....02220.....",
		"...000000000...",
		"..01321212310..",
		".0123212123210.",
		"001222222222100",
		"033333333333330",
		"022222222222220",
		"000000000000000",
	],
];
type Ctx = CanvasRenderingContext2D;
function paint(ctx: Ctx) {
	function box(x: number, y: number, w: number, h: number, c: Color) {
		ctx.fillStyle = typeof c === "string" ? c : palette[c];
		ctx.fillRect(x, y, w, h);
	}
	function dot(x: number, y: number, c: Color) {
		box(x, y, 1, 1, c);
	}
	function rim(
		x: number,
		y: number,
		w: number,
		h: number,
		c: Color,
		b: Color = 0,
	) {
		box(x, y, w, h, b);
		box(x + 1, y + 1, w - 2, h - 2, c);
	}
	function sprite(
		x: number,
		y: number,
		rows: string[],
		colors: Color[] = [0, 1, 2, 3],
	) {
		for (const [j, row] of rows.entries())
			for (const [i, s] of [...row].entries())
				if (s !== ".") dot(x + i, y + j, colors[Number(s)]);
	}
	function text(x: number, y: number, s: string, c: Color, bg?: Color) {
		const letters = [
			...s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase(),
		].map((a) => font[a] ?? font["?"]);
		const width = letters.reduce((w, g) => w + g.width + 1, -1);
		let left = x - Math.floor(width / 2);
		if (bg !== undefined) {
			box(left - 2, y - 2, width + 4, 9, bg);
			box(left - 3, y - 1, width + 6, 7, bg);
		}
		for (const glyph of letters) {
			for (const [j, row] of glyph.rows.entries())
				for (let i = 0; i < glyph.width; i++)
					if (row & (1 << (glyph.width - 1 - i))) dot(left + i, y + j, c);
			left += glyph.width + 1;
		}
	}
	function plant(x: number, y: number) {
		sprite(
			x,
			y,
			[
				"....00.......",
				"...0330..00..",
				"00.0320.0320.",
				"030022003210.",
				"032301302210.",
				"012200021000.",
				"..00120203330",
				"...010013210.",
				"..0000000000.",
				"..0444444440.",
				"..0555555550.",
				"...04565550..",
				"...04555550..",
				"....000000...",
			],
			[ink, "#215058", "#2c8d70", "#8dd369", light, "#c05b47", "#ff995c"],
		);
	}
	function shelf(x: number) {
		rim(x, 11, 23, 26, wood);
		box(x + 1, 12, 21, 1, light);
		for (let j = 0; j < 2; j++) {
			const y = 23 + j * 10;
			box(x + 2, y - 8, 19, 8, 0);
			for (let i = 0; i < 6; i++) {
				const h = 5 + ((i + j * 2) % 4);
				box(x + 3 + i * 3, y - h, 2, h, kits[(i + 2 * j) % 6][1]);
				dot(x + 3 + i * 3, y - h + 1, 3);
			}
			box(x + 1, y, 21, 1, light);
		}
		rim(x - 1, 9, 25, 4, "#e4905b");
	}
	function windowAt(x: number, moon: boolean, f: number) {
		rim(x, 7, 41, 27, wood);
		rim(x + 2, 9, 37, 23, "#384c97");
		box(x + 3, 17, 35, 9, "#6465b1");
		box(x + 3, 23, 35, 8, "#e189a4");
		for (let i = 0; i < 7; i++)
			dot(
				x + 4 + ((i * 17) % 33),
				11 + ((i * 5) % 8),
				i === Math.floor(f / 6) % 7 ? light : white,
			);
		if (moon) {
			box(x + 8, 12, 5, 6, 3);
			box(x + 7, 13, 7, 4, 3);
			box(x + 10, 11, 4, 5, "#384c97");
		}
		for (let i = 0; i < 7; i++) {
			const h = 3 + ((i * 3 + (moon ? 1 : 0)) % 8);
			box(x + 3 + i * 5, 31 - h, 5, h, "#36325f");
			for (let k = 0; k < h - 1; k += 3)
				box(x + 4 + i * 5, 32 - h + k, 2, 1, (i + k) % 2 ? light : "#776eaa");
		}
		box(x + 19, 9, 3, 23, 0);
		box(x + 20, 9, 1, 23, 2);
		box(x + 2, 20, 37, 2, 0);
		rim(x - 2, 32, 45, 4, light);
		for (const dx of [1, 35]) {
			box(x + dx, 8, 5, 12, "#a03c54");
			box(x + dx + 1, 8, 2, 9, "#ee7366");
			box(x + dx, 19, 5, 2, light);
			box(x + dx + 1, 21, 3, 10, "#c44757");
		}
	}
	function background(f: number) {
		box(0, 0, W, H, ink);
		rim(2, 2, W - 4, H - 4, "#703d47");
		box(5, 5, 174, 35, "#e39860");
		for (let x = 6; x < 179; x += 6) {
			box(x, 5, 1, 33, "#c67755");
			box(x + 1, 5, 1, 33, "#ffbf73");
		}
		rim(4, 37, 176, 6, "#aa5647");
		box(5, 38, 174, 1, 2);
		for (let r = 0; r < 20; r++) {
			const y = 43 + r * 9;
			box(5, y, 174, 9, ["#e7a262", "#e39a5e", "#efae6e"][r % 3]);
			box(5, y, 174, 1, "#c77752");
			box(5, y + 1, 174, 1, "#ffbf7b");
			for (let x = 7 + (r % 3) * 13; x < 179; x += 39) {
				box(x, y + 1, 1, 8, "#c37850");
				if (x < 153) {
					box(x + 3, y + 4, 6, 1, "#f8b674");
					box(x + 15, y + 6, 9, 1, "#d88751");
					dot(x + 25, y + 6, "#ce8251");
				}
			}
		}
		box(4, 222, 176, 5, 0);
		box(5, 223, 174, 2, 1);
		windowAt(33, true, f);
		windowAt(110, false, f);
		shelf(8);
		shelf(153);
		rim(77, 13, 30, 17, wood);
		rim(79, 15, 26, 13, "#39304e");
		text(92, 19, "CREW", light);
		for (const x of [9, 162]) {
			plant(x, 30);
			plant(x, 209);
		}
		for (let i = 0; i < 17; i++) {
			const x = 12 + i * 10,
				y = 4 + Math.round(4 * Math.abs(Math.sin((i + 1) * 0.61)));
			box(x, y - 2, 1, 3, 0);
			rim(
				x - 2,
				y,
				5,
				5,
				i % 3 === 0 ? "#ff7878" : i % 3 === 1 ? "#73ffe1" : "#ffdd61",
			);
			dot(x - 1, y + 1, 3);
		}
		// Runner down the central aisle.
		rim(83, 45, 18, 175, "#9f3948", "#713445");
		rim(85, 46, 14, 173, "#bd4851", "#ffca72");
		for (let i = 0; i < 10; i++) {
			const y = 49 + i * 17;
			for (let k = -4; k <= 4; k++) {
				const d = 4 - Math.abs(k);
				dot(92 - d, y + 4 + k, light);
				dot(92 + d, y + 4 + k, light);
			}
			box(91, y + 3, 3, 3, "#91384a");
		}
		for (const y of [100, 158]) {
			plant(9, y - 5);
			plant(162, y - 5);
		}
		rim(78, 219, 28, 6, 1);
		box(80, 220, 24, 4, 2);
		box(81, 224, 22, 5, "#fcac67");
		box(81, 226, 22, 1, 1);
	}
	function head(
		x: number,
		y: number,
		style: number,
		sleep: boolean,
		f: number,
	) {
		const type = style % 6,
			k = kits[type],
			skin = ["#ffcf98", "#ffddaa", "#d69268", "#ffc38d", "#b96b50", "#ffda9f"][
				type
			];
		box(x - 7, y - 6, 15, 9, 0);
		box(x - 5, y + 3, 11, 2, 0);
		box(x - 4, y + 4, 9, 2, 0);
		box(x - 6, y - 5, 13, 7, skin);
		box(x - 5, y + 2, 11, 2, skin);
		box(x - 4, y + 4, 9, 1, skin);
		for (const d of [-1, 1]) {
			const close = sleep || f % 29 === 1;
			box(
				x + d * 3 - (close ? 1 : 0),
				y - (close ? 0 : 1),
				close ? 3 : 1,
				close ? 1 : 2,
				0,
			);
			box(x + d * 4 - 1, y + 2, 2, 1, "#ef816d");
		}
		box(x - 1, y + 2, 2, 1, wood);
		if (type === 2 && !sleep) {
			box(x - 6, y - 1, 13, 1, 0);
			box(x - 5, y, 4, 2, 0);
			box(x + 2, y, 4, 2, 0);
			dot(x - 4, y, 3);
			dot(x + 3, y, 3);
		}
		if (type === 4 || type === 1) {
			box(x - 7, y - 3, 2, 7, k[3]);
			box(x + 6, y - 3, 2, 7, k[3]);
		}
		const rows = hair[type];
		sprite(x - 7, y - rows.length - 2, rows, [
			ink,
			type === 0 ? k[0] : k[3],
			type === 5 || type === 0 ? k[1] : k[4],
			type === 1 ? k[2] : white,
		]);
		if (style >= 6) box(x - 2, y - 6, 5, 2, k[2]);
	}
	function bed(x: number, y: number, s: Person, f: number) {
		const k = kits[s.style % 6],
			breathe = Math.floor(f / 9) % 2;
		// Slatted headboard and turned posts.
		rim(x - 28, y - 16, 8, 28, wood);
		box(x - 26, y - 14, 2, 23, light);
		rim(x - 27, y - 10, 52, 21, "#fff1d5");
		rim(x - 27, y + 8, 53, 6, wood);
		box(x - 26, y + 9, 51, 1, light);
		for (const dx of [-29, 22]) {
			rim(x + dx, y + 1, 7, 15, wood);
			rim(x + dx - 1, y - 1, 9, 5, "#ee975d");
			box(x + dx + 1, y, 4, 1, light);
		}
		rim(x - 24, y - 12, 23, 18, "#d5dbea", "#755575");
		box(x - 23, y - 11, 20, 13, white);
		head(x - 13, y - 2 + breathe, s.style, true, f);
		rim(x - 7, y - 9 - breathe, 31, 20 + breathe, k[0]);
		box(x - 6, y - 8 - breathe, 28, 14 + breathe, k[1]);
		box(x - 6, y - 8 - breathe, 28, 2, k[2]);
		for (let i = 0; i < 3; i++) {
			const a = x + 3 + i * 7,
				z = y - 3 + (i % 2) * 5 - breathe;
			box(a, z, 3, 1, k[2]);
			box(a + 1, z - 1, 1, 3, k[2]);
		}
		rim(x - 8, y - 10 - breathe, 6, 21 + breathe, white, k[0]);
		box(x - 7, y + 5, 4, 4, k[2]);
		box(x - 1, y + 6, 23, 1, k[2]);
		box(x - 1, y + 8, 21, 1, k[1]);
		const z = Math.floor(f / 4) % 4;
		text(x - 4, y - 17 - z, "Z", white, "#443759");
		if (z !== 3) text(x + 4, y - 22 - z, "Z", ink);
	}
	function desk(x: number, y: number, s: Person, f: number) {
		const k = kits[s.style % 6],
			blocked = s.mood === "blocked",
			working = s.mood === "working",
			t = Math.floor(f / 2) % 2;
		const sign = blocked ? "#e53647" : working ? "#159477" : "#685693";
		rim(x - 25, y - 3, 50, 16, wood);
		box(x - 24, y - 2, 48, 10, "#f4b572");
		box(x - 24, y + 8, 48, 2, light);
		for (const dx of [-24, 18]) rim(x + dx, y + 11, 6, 5, wood);
		// CRT with scrolling lines, live power light and a separate keyboard.
		rim(x - 24, y - 16, 22, 19, "#a69ab0");
		box(x - 23, y - 15, 20, 2, white);
		rim(x - 22, y - 14, 18, 13, blocked ? "#662941" : "#182d44");
		box(x - 20, y + 3, 14, 2, 0);
		box(x - 7, y, 3, 1, blocked ? "#ff7878" : "#78ffc3");
		if (working) {
			for (let i = 0; i < 4; i++) {
				const w = 2 + (((i + Math.floor(f / 2)) * 5) % 10);
				box(x - 20, y - 12 + i * 2, w, 1, i % 2 ? "#7ffed1" : "#7bbcff");
			}
			if (t) box(x - 20, y - 4, 3, 1, white);
		} else if (blocked) {
			for (let i = -3; i <= 3; i++) {
				dot(x - 13 + i, y - 8 + i, "#ff7979");
				dot(x - 13 + i, y - 8 - i, "#ff7979");
			}
		} else text(x - 13, y - 10, s.mood === "starting" ? "-" : "?", white);
		const lift = working ? t : 0;
		rim(x + 2, y - 4, 15, 12, k[1]);
		box(x + 7, y - 2, 3, 7, k[2]);
		head(x + 9 + (blocked ? t : 0), y - 8 + lift, s.style, false, f);
		rim(x - 5, y + 4, 20, 6, "#c1bbd0");
		for (let j = 0; j < 2; j++)
			for (let i = 0; i < 8; i++) dot(x - 3 + i * 2, y + 5 + j * 2, "#605979");
		for (const i of [0, 1]) {
			const px = x + i * 11,
				py = y + (working ? ((i + t) % 2) * 2 : 0);
			rim(px - 1, py, 6, 6, k[0]);
			rim(px - 2, py + 3, 6, 4, "#ffd69c");
		}
		if (blocked) {
			// Wave to ask for help and flash a raised alert.
			rim(x + 16, y - 7 - t * 3, 5, 10 + t * 3, k[0]);
			rim(x + 15, y - 10 - t * 3, 7, 6, "#ffd69c");
		}
		const bx = x + (blocked ? 21 : 22),
			by = y - 21 - (blocked ? t * 2 : 0);
		rim(bx - 6, by - 5, 13, 12, sign);
		box(bx - 4, by + 6, 4, 2, 0);
		box(bx - 3, by + 5, 3, 2, sign);
		if (working) {
			for (let j = 0; j < 3; j++) {
				const h = 2 + ((f + j * 2) % 5);
				box(bx - 4 + j * 3, by + 4 - h, 2, h, 3);
			}
		} else if (blocked) {
			box(bx - 1, by - 3, 3, 5, 3);
			box(bx - 1, by + 3, 3, 2, 3);
		} else text(bx, by - 2, s.mood === "starting" ? "-" : "?", white);
	}
	function station(
		s: Person | undefined,
		x: number,
		y: number,
		f: number,
		selected: boolean,
	) {
		if (!s) {
			rim(x - 14, y - 6, 28, 15, wood);
			box(x - 13, y - 5, 26, 7, light);
			plant(x - 6, y - 15);
			return;
		}
		box(x - 27, y + 9, 55, 8, "#bf704f");
		box(x - 23, y + 17, 47, 1, "#ce8056");
		if (s.mood === "idle") bed(x, y, s, f);
		else desk(x, y, s, f);
		const name =
			s.name.length > 13
				? `${s.name.slice(0, 10)}-${s.name.slice(-2)}`
				: s.name;
		const tint =
			s.mood === "blocked" ? "#af243e" : s.mood === "working" ? "#12604d" : ink;
		text(x, y + 20, name, selected ? ink : white, selected ? light : tint);
		if (selected) {
			for (let i = 0; i < 5; i++) box(x - 35 + i, y - 5 + i, 1, 9 - i * 2, 0);
		}
	}
	return { background, station, head, rim, box, text, plant };
}
export function portrait(ctx: Ctx, style: number) {
	const { head, box } = paint(ctx);
	box(0, 0, 26, 26, kits[style][0]);
	box(5, 20, 16, 6, kits[style][1]);
	head(12, 14, style, false, 4);
}
// The meeting view uses the same seat coordinates as the office for keyboard and pointer selection.
export function meeting(
	ctx: Ctx,
	seats: Person[],
	frame: number,
	selected: string,
	speaker: number,
) {
	const { background, head, rim, box, text, plant } = paint(ctx);
	background(frame);
	rim(66, 58, 52, 149, "#875052");
	rim(66, 55, 52, 148, "#f8be74");
	rim(69, 58, 46, 142, "#b77054");
	for (let r = 0; r < 12; r++) box(70, 60 + r * 12, 44, 1, "#944e45");
	for (let i = 0; i < seats.length; i++) {
		const s = seats[i],
			{ x, y } = seatPosition(i),
			x2 = i % 2 ? 104 : 76;
		const color = kits[s.style % 6];
		rim(x - 12, y - 9, 25, 26, color[0]);
		rim(x - 10, y, 21, 14, color[1]);
		box(x - 4, y + 2, 8, 8, color[2]);
		const side = i % 2 ? -1 : 1;
		for (const sign of [-1, 1]) {
			const armY = y + 6 + sign * 5;
			const reach =
				s.index === speaker && sign === -1 && frame % 12 > 5 ? 3 : 0;
			rim(x + side * 10 - 3, armY - 3, 8, 6, color[1]);
			rim(x + side * (15 + reach) - 2, armY - 3, 5, 5, light);
		}
		head(
			x,
			y - 4 + Number(s.index === speaker && frame % 10 > 5),
			s.style,
			false,
			frame + i * 3,
		);
		rim(x2 - 5, y - 6, 11, 16, "#fff1d5");
		box(x2 - 3, y - 3, 7, 1, wood);
		box(x2 - 3, y, 5, 1, wood);
		rim(x2 - 3, y + 11, 6, 6, color[2]);
		text(
			x,
			y + 20,
			s.name.slice(0, 13),
			s.id === selected ? ink : white,
			s.id === selected ? light : ink,
		);
	}
	// Meeting notes, coffee and a planter on the shared table.
	rim(78, 145, 25, 33, white);
	box(80, 148, 21, 3, "#68567c");
	for (let line = 0; line < 4; line++)
		box(81, 154 + line * 4, 14 + (line % 2) * 4, 1, wood);
	rim(91, 169, 12, 10, "#ffce6b");
	box(93, 172, 7, 1, wood);
	for (const y of [95, 184]) {
		rim(90, y + 2, 3, 4, white);
		rim(84, y, 7, 8, white);
		box(85, y + 1, 5, 3, wood);
	}
	plant(86, 104);
}
export function draw(
	ctx: Ctx,
	seats: Person[],
	frame: number,
	selected?: string,
) {
	const { background, station } = paint(ctx);
	background(frame);
	for (let n = 0; n < 6; n++) {
		const { x, y } = seatPosition(n);
		station(
			seats[n],
			x,
			y,
			frame + n * 7,
			seats[n]?.id === selected && !!selected,
		);
	}
}
