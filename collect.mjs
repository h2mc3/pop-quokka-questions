import fs from "node:fs";
import path from "node:path";
// src/core/util.ts
var rand = (n) => Math.floor(Math.random() * n);
var pick = (a) => a[rand(a.length)];
function shuffle(a) {
	const b = a.slice();
	for (let i = b.length - 1; i > 0; i--) {
		const j = rand(i + 1);
		[b[i], b[j]] = [b[j], b[i]];
	}
	return b;
}
var sample = (a, n) => shuffle(a).slice(0, n);
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 53-bit string hash (cyrb53), base36. */
function hash(s) {
	let a = 0xdeadbeef, b = 0x41c6ce57;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		a = Math.imul(a ^ c, 0x9e3779b1);
		b = Math.imul(b ^ c, 0x5f356495);
	}
	a = Math.imul(a ^ a >>> 16, 0x85ebca6b) ^ Math.imul(b ^ b >>> 13, 0xc2b2ae35);
	b = Math.imul(b ^ b >>> 16, 0x85ebca6b) ^ Math.imul(a ^ a >>> 13, 0xc2b2ae35);
	return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
// src/questions/make.ts
var NAMED = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: "\"",
	apos: "'",
	nbsp: " ",
	ograve: "ò",
	agrave: "à",
	igrave: "ì",
	ugrave: "ù",
	euml: "ë",
	iuml: "ï",
	icirc: "î",
	ucirc: "û",
	Aring: "Å",
	Oslash: "Ø",
	aelig: "æ",
	szlig: "ß",
	eacute: "é",
	egrave: "è",
	ouml: "ö",
	uuml: "ü",
	auml: "ä",
	ntilde: "ñ",
	aacute: "á",
	iacute: "í",
	oacute: "ó",
	uacute: "ú",
	rsquo: "’",
	lsquo: "‘",
	ldquo: "“",
	rdquo: "”",
	hellip: "…",
	ndash: "–",
	mdash: "—",
	deg: "°",
	pi: "π",
	shy: "",
	trade: "™",
	reg: "®",
	copy: "©",
	ocirc: "ô",
	ecirc: "ê",
	acirc: "â",
	aring: "å",
	oslash: "ø",
	ccedil: "ç",
	sup2: "²",
	sup3: "³",
	times: "×",
	Eacute: "É",
	Uuml: "Ü",
	Ouml: "Ö",
	atilde: "ã",
	otilde: "õ",
	scaron: "š"
};
function tidy(s) {
	return String(s ?? "").replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m).replace(/\s+/g, " ").trim();
}
var norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") || s;
/** Pictures and clips only ever load from these places, even if another player's phone suggests otherwise. */
var MEDIA = [
	"upload.wikimedia.org",
	"commons.wikimedia.org",
	"raw.githubusercontent.com",
	"www.themealdb.com",
	"www.thecocktaildb.com",
	"static.tvmaze.com",
	"inaturalist-open-data.s3.amazonaws.com",
	"static.inaturalist.org",
	"images.metmuseum.org",
	"www.artic.edu",
	"cdn.myanimelist.net",
	"www.thesportsdb.com",
	"r2.thesportsdb.com"
];
function safeMedia(u) {
	if (typeof u !== "string" || u.length > 600) return;
	if (/^flags\/[a-z]{2}\.svg$/.test(u)) return u;
	try {
		const x = new URL(u);
		if (x.protocol !== "https:") return;
		return MEDIA.includes(x.hostname) || x.hostname.endsWith(".itunes.apple.com") ? x.href : void 0;
	} catch {
		return;
	}
}
/** Turns loose source data into a question, or null when it would not play well. */
function make(raw, source) {
	const text = tidy(raw.text), right = tidy(raw.correct);
	if (text.length < 8 || text.length > 230 || !right || right.length > 64) return null;
	if (/^Q\d+$/.test(right) || /\bQ\d{4,}\b/.test(text)) return null;
	if (/which of (these|the following)/i.test(text) && raw.wrong.length < 3) return null;
	const used = /* @__PURE__ */ new Set([norm(right)]), wrong = [];
	for (const w of raw.wrong.map(tidy)) {
		if (!w || w.length > 64 || /^Q\d+$/.test(w) || used.has(norm(w))) continue;
		used.add(norm(w));
		wrong.push(w);
		if (wrong.length === 3) break;
	}
	const bool = wrong.length === 1 && /^(true|false)$/i.test(right);
	if (wrong.length !== 3 && !bool) return null;
	if (raw.img && !safeMedia(raw.img) || raw.audio && !safeMedia(raw.audio)) return null;
	const answers = bool ? ["True", "False"] : shuffle([right, ...wrong]);
	const q = {
		id: hash(norm(text) + "|" + norm(right) + "|" + (raw.img ?? raw.audio ?? "")),
		cat: raw.cat,
		text,
		answers,
		correct: answers.findIndex((a) => norm(a) === norm(right)),
		source,
		difficulty: raw.difficulty ?? 2
	};
	if (raw.img) q.img = raw.img;
	if (raw.audio) q.audio = raw.audio;
	const fact = raw.fact && tidy(raw.fact);
	if (fact) q.fact = fact.length > 200 ? fact.slice(0, 197).replace(/\s\S*$/, "") + "…" : fact;
	return q;
}
/** Wrong answers drawn from the other rows of the same list, so they are always plausible. */
function others(rows, me, key, n = 3) {
	const mine = norm(key(me));
	return sample([...new Set(rows.map(key))].filter((k) => k && norm(k) !== mine), n);
}
/** Nearby but different years, never in the future. */
function yearsNear(y) {
	const now = (/* @__PURE__ */ new Date()).getFullYear(), age = now - y, step = age > 400 ? 40 : age > 100 ? 12 : age > 30 ? 5 : 2;
	const set = /* @__PURE__ */ new Set();
	for (let i = 0; set.size < 3 && i < 60; i++) {
		const d = Math.ceil(Math.random() * step * 3) * (Math.random() < .5 ? -1 : 1);
		if (y + d <= now && y + d > 0) set.add(y + d);
	}
	return [...set].map(String);
}
// collector/sources/local.ts
var rows = /*#__PURE__*/ JSON.parse("[{\"id\":\"af\",\"a3\":\"AFG\",\"n\":\"Afghanistan\",\"cap\":[\"Kabul\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":652230,\"land\":true,\"cur\":[\"Afghan afghani\"],\"lang\":[\"Dari\",\"Pashto\",\"Turkmen\"],\"b\":[\"IRN\",\"PAK\",\"TKM\",\"UZB\",\"TJK\",\"CHN\"]},{\"id\":\"ao\",\"a3\":\"AGO\",\"n\":\"Angola\",\"cap\":[\"Luanda\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":1246700,\"land\":false,\"cur\":[\"Angolan kwanza\"],\"lang\":[\"Portuguese\"],\"b\":[\"COG\",\"COD\",\"ZMB\",\"NAM\"]},{\"id\":\"al\",\"a3\":\"ALB\",\"n\":\"Albania\",\"cap\":[\"Tirana\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":28748,\"land\":false,\"cur\":[\"Albanian lek\"],\"lang\":[\"Albanian\"],\"b\":[\"MNE\",\"GRC\",\"MKD\",\"UNK\"]},{\"id\":\"ad\",\"a3\":\"AND\",\"n\":\"Andorra\",\"cap\":[\"Andorra la Vella\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":468,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"Catalan\"],\"b\":[\"FRA\",\"ESP\"]},{\"id\":\"ae\",\"a3\":\"ARE\",\"n\":\"United Arab Emirates\",\"cap\":[\"Abu Dhabi\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":83600,\"land\":false,\"cur\":[\"United Arab Emirates dirham\"],\"lang\":[\"Arabic\"],\"b\":[\"OMN\",\"SAU\"]},{\"id\":\"ar\",\"a3\":\"ARG\",\"n\":\"Argentina\",\"cap\":[\"Buenos Aires\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":2780400,\"land\":false,\"cur\":[\"Argentine peso\"],\"lang\":[\"Guaraní\",\"Spanish\"],\"b\":[\"BOL\",\"BRA\",\"CHL\",\"PRY\",\"URY\"]},{\"id\":\"am\",\"a3\":\"ARM\",\"n\":\"Armenia\",\"cap\":[\"Yerevan\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":29743,\"land\":true,\"cur\":[\"Armenian dram\"],\"lang\":[\"Armenian\"],\"b\":[\"AZE\",\"GEO\",\"IRN\",\"TUR\"]},{\"id\":\"ag\",\"a3\":\"ATG\",\"n\":\"Antigua and Barbuda\",\"cap\":[\"Saint John's\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":442,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"au\",\"a3\":\"AUS\",\"n\":\"Australia\",\"cap\":[\"Canberra\"],\"r\":\"Oceania\",\"s\":\"Australia and New Zealand\",\"area\":7692024,\"land\":false,\"cur\":[\"Australian dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"at\",\"a3\":\"AUT\",\"n\":\"Austria\",\"cap\":[\"Vienna\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":83871,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"Austro-Bavarian German\"],\"b\":[\"CZE\",\"DEU\",\"HUN\",\"ITA\",\"LIE\",\"SVK\",\"SVN\",\"CHE\"]},{\"id\":\"az\",\"a3\":\"AZE\",\"n\":\"Azerbaijan\",\"cap\":[\"Baku\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":86600,\"land\":true,\"cur\":[\"Azerbaijani manat\"],\"lang\":[\"Azerbaijani\",\"Russian\"],\"b\":[\"ARM\",\"GEO\",\"IRN\",\"RUS\",\"TUR\"]},{\"id\":\"bi\",\"a3\":\"BDI\",\"n\":\"Burundi\",\"cap\":[\"Gitega\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":27834,\"land\":true,\"cur\":[\"Burundian franc\"],\"lang\":[\"French\",\"Kirundi\"],\"b\":[\"COD\",\"RWA\",\"TZA\"]},{\"id\":\"be\",\"a3\":\"BEL\",\"n\":\"Belgium\",\"cap\":[\"Brussels\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":30528,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"German\",\"French\",\"Dutch\"],\"b\":[\"FRA\",\"DEU\",\"LUX\",\"NLD\"]},{\"id\":\"bj\",\"a3\":\"BEN\",\"n\":\"Benin\",\"cap\":[\"Porto-Novo\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":112622,\"land\":false,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"BFA\",\"NER\",\"NGA\",\"TGO\"]},{\"id\":\"bf\",\"a3\":\"BFA\",\"n\":\"Burkina Faso\",\"cap\":[\"Ouagadougou\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":272967,\"land\":true,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"BEN\",\"CIV\",\"GHA\",\"MLI\",\"NER\",\"TGO\"]},{\"id\":\"bd\",\"a3\":\"BGD\",\"n\":\"Bangladesh\",\"cap\":[\"Dhaka\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":147570,\"land\":false,\"cur\":[\"Bangladeshi taka\"],\"lang\":[\"Bengali\"],\"b\":[\"MMR\",\"IND\"]},{\"id\":\"bg\",\"a3\":\"BGR\",\"n\":\"Bulgaria\",\"cap\":[\"Sofia\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":110879,\"land\":false,\"cur\":[\"Bulgarian lev\"],\"lang\":[\"Bulgarian\"],\"b\":[\"GRC\",\"MKD\",\"ROU\",\"SRB\",\"TUR\"]},{\"id\":\"bh\",\"a3\":\"BHR\",\"n\":\"Bahrain\",\"cap\":[\"Manama\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":765,\"land\":false,\"cur\":[\"Bahraini dinar\"],\"lang\":[\"Arabic\"],\"b\":[]},{\"id\":\"bs\",\"a3\":\"BHS\",\"n\":\"Bahamas\",\"cap\":[\"Nassau\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":13943,\"land\":false,\"cur\":[\"Bahamian dollar\",\"United States dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"ba\",\"a3\":\"BIH\",\"n\":\"Bosnia and Herzegovina\",\"cap\":[\"Sarajevo\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":51209,\"land\":false,\"cur\":[\"Bosnia and Herzegovina convertible mark\"],\"lang\":[\"Bosnian\",\"Croatian\",\"Serbian\"],\"b\":[\"HRV\",\"MNE\",\"SRB\"]},{\"id\":\"by\",\"a3\":\"BLR\",\"n\":\"Belarus\",\"cap\":[\"Minsk\"],\"r\":\"Europe\",\"s\":\"Eastern Europe\",\"area\":207600,\"land\":true,\"cur\":[\"Belarusian ruble\"],\"lang\":[\"Belarusian\",\"Russian\"],\"b\":[\"LVA\",\"LTU\",\"POL\",\"RUS\",\"UKR\"]},{\"id\":\"bz\",\"a3\":\"BLZ\",\"n\":\"Belize\",\"cap\":[\"Belmopan\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":22966,\"land\":false,\"cur\":[\"Belize dollar\"],\"lang\":[\"Belizean Creole\",\"English\",\"Spanish\"],\"b\":[\"GTM\",\"MEX\"]},{\"id\":\"bo\",\"a3\":\"BOL\",\"n\":\"Bolivia\",\"cap\":[\"Sucre\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":1098581,\"land\":true,\"cur\":[\"Bolivian boliviano\"],\"lang\":[\"Aymara\",\"Guaraní\",\"Quechua\",\"Spanish\"],\"b\":[\"ARG\",\"BRA\",\"CHL\",\"PRY\",\"PER\"]},{\"id\":\"br\",\"a3\":\"BRA\",\"n\":\"Brazil\",\"cap\":[\"Brasília\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":8515767,\"land\":false,\"cur\":[\"Brazilian real\"],\"lang\":[\"Portuguese\"],\"b\":[\"ARG\",\"BOL\",\"COL\",\"GUF\",\"GUY\",\"PRY\",\"PER\",\"SUR\",\"URY\",\"VEN\"]},{\"id\":\"bb\",\"a3\":\"BRB\",\"n\":\"Barbados\",\"cap\":[\"Bridgetown\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":430,\"land\":false,\"cur\":[\"Barbadian dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"bn\",\"a3\":\"BRN\",\"n\":\"Brunei\",\"cap\":[\"Bandar Seri Begawan\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":5765,\"land\":false,\"cur\":[\"Brunei dollar\",\"Singapore dollar\"],\"lang\":[\"Malay\"],\"b\":[\"MYS\"]},{\"id\":\"bt\",\"a3\":\"BTN\",\"n\":\"Bhutan\",\"cap\":[\"Thimphu\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":38394,\"land\":true,\"cur\":[\"Bhutanese ngultrum\",\"Indian rupee\"],\"lang\":[\"Dzongkha\"],\"b\":[\"CHN\",\"IND\"]},{\"id\":\"bw\",\"a3\":\"BWA\",\"n\":\"Botswana\",\"cap\":[\"Gaborone\"],\"r\":\"Africa\",\"s\":\"Southern Africa\",\"area\":582000,\"land\":true,\"cur\":[\"Botswana pula\"],\"lang\":[\"English\",\"Tswana\"],\"b\":[\"NAM\",\"ZAF\",\"ZMB\",\"ZWE\"]},{\"id\":\"cf\",\"a3\":\"CAF\",\"n\":\"Central African Republic\",\"cap\":[\"Bangui\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":622984,\"land\":true,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"French\",\"Sango\"],\"b\":[\"CMR\",\"TCD\",\"COD\",\"COG\",\"SSD\",\"SDN\"]},{\"id\":\"ca\",\"a3\":\"CAN\",\"n\":\"Canada\",\"cap\":[\"Ottawa\"],\"r\":\"Americas\",\"s\":\"North America\",\"area\":9984670,\"land\":false,\"cur\":[\"Canadian dollar\"],\"lang\":[\"English\",\"French\"],\"b\":[\"USA\"]},{\"id\":\"ch\",\"a3\":\"CHE\",\"n\":\"Switzerland\",\"cap\":[\"Bern\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":41284,\"land\":true,\"cur\":[\"Swiss franc\"],\"lang\":[\"French\",\"Swiss German\",\"Italian\",\"Romansh\"],\"b\":[\"AUT\",\"FRA\",\"ITA\",\"LIE\",\"DEU\"]},{\"id\":\"cl\",\"a3\":\"CHL\",\"n\":\"Chile\",\"cap\":[\"Santiago\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":756102,\"land\":false,\"cur\":[\"Chilean peso\"],\"lang\":[\"Spanish\"],\"b\":[\"ARG\",\"BOL\",\"PER\"]},{\"id\":\"cn\",\"a3\":\"CHN\",\"n\":\"China\",\"cap\":[\"Beijing\"],\"r\":\"Asia\",\"s\":\"Eastern Asia\",\"area\":9706961,\"land\":false,\"cur\":[\"Chinese yuan\"],\"lang\":[\"Chinese\"],\"b\":[\"AFG\",\"BTN\",\"MMR\",\"HKG\",\"IND\",\"KAZ\",\"NPL\",\"PRK\",\"KGZ\",\"LAO\",\"MAC\",\"MNG\",\"PAK\",\"RUS\",\"TJK\",\"VNM\"]},{\"id\":\"ci\",\"a3\":\"CIV\",\"n\":\"Ivory Coast\",\"cap\":[\"Yamoussoukro\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":322463,\"land\":false,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"BFA\",\"GHA\",\"GIN\",\"LBR\",\"MLI\"]},{\"id\":\"cm\",\"a3\":\"CMR\",\"n\":\"Cameroon\",\"cap\":[\"Yaoundé\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":475442,\"land\":false,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"English\",\"French\"],\"b\":[\"CAF\",\"TCD\",\"COG\",\"GNQ\",\"GAB\",\"NGA\"]},{\"id\":\"cd\",\"a3\":\"COD\",\"n\":\"DR Congo\",\"cap\":[\"Kinshasa\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":2344858,\"land\":false,\"cur\":[\"Congolese franc\"],\"lang\":[\"French\",\"Kikongo\",\"Lingala\",\"Tshiluba\",\"Swahili\"],\"b\":[\"AGO\",\"BDI\",\"CAF\",\"COG\",\"RWA\",\"SSD\",\"TZA\",\"UGA\",\"ZMB\"]},{\"id\":\"cg\",\"a3\":\"COG\",\"n\":\"Republic of the Congo\",\"cap\":[\"Brazzaville\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":342000,\"land\":false,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"French\",\"Kikongo\",\"Lingala\"],\"b\":[\"AGO\",\"CMR\",\"CAF\",\"COD\",\"GAB\"]},{\"id\":\"co\",\"a3\":\"COL\",\"n\":\"Colombia\",\"cap\":[\"Bogotá\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":1141748,\"land\":false,\"cur\":[\"Colombian peso\"],\"lang\":[\"Spanish\"],\"b\":[\"BRA\",\"ECU\",\"PAN\",\"PER\",\"VEN\"]},{\"id\":\"km\",\"a3\":\"COM\",\"n\":\"Comoros\",\"cap\":[\"Moroni\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":1862,\"land\":false,\"cur\":[\"Comorian franc\"],\"lang\":[\"Arabic\",\"French\",\"Comorian\"],\"b\":[]},{\"id\":\"cv\",\"a3\":\"CPV\",\"n\":\"Cape Verde\",\"cap\":[\"Praia\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":4033,\"land\":false,\"cur\":[\"Cape Verdean escudo\"],\"lang\":[\"Portuguese\"],\"b\":[]},{\"id\":\"cr\",\"a3\":\"CRI\",\"n\":\"Costa Rica\",\"cap\":[\"San José\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":51100,\"land\":false,\"cur\":[\"Costa Rican colón\"],\"lang\":[\"Spanish\"],\"b\":[\"NIC\",\"PAN\"]},{\"id\":\"cu\",\"a3\":\"CUB\",\"n\":\"Cuba\",\"cap\":[\"Havana\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":109884,\"land\":false,\"cur\":[\"Cuban convertible peso\",\"Cuban peso\"],\"lang\":[\"Spanish\"],\"b\":[]},{\"id\":\"cy\",\"a3\":\"CYP\",\"n\":\"Cyprus\",\"cap\":[\"Nicosia\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":9251,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Greek\",\"Turkish\"],\"b\":[]},{\"id\":\"cz\",\"a3\":\"CZE\",\"n\":\"Czechia\",\"cap\":[\"Prague\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":78865,\"land\":true,\"cur\":[\"Czech koruna\"],\"lang\":[\"Czech\",\"Slovak\"],\"b\":[\"AUT\",\"DEU\",\"POL\",\"SVK\"]},{\"id\":\"de\",\"a3\":\"DEU\",\"n\":\"Germany\",\"cap\":[\"Berlin\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":357114,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"German\"],\"b\":[\"AUT\",\"BEL\",\"CZE\",\"DNK\",\"FRA\",\"LUX\",\"NLD\",\"POL\",\"CHE\"]},{\"id\":\"dj\",\"a3\":\"DJI\",\"n\":\"Djibouti\",\"cap\":[\"Djibouti\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":23200,\"land\":false,\"cur\":[\"Djiboutian franc\"],\"lang\":[\"Arabic\",\"French\"],\"b\":[\"ERI\",\"ETH\",\"SOM\"]},{\"id\":\"dm\",\"a3\":\"DMA\",\"n\":\"Dominica\",\"cap\":[\"Roseau\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":751,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"dk\",\"a3\":\"DNK\",\"n\":\"Denmark\",\"cap\":[\"Copenhagen\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":43094,\"land\":false,\"cur\":[\"Danish krone\"],\"lang\":[\"Danish\"],\"b\":[\"DEU\"]},{\"id\":\"do\",\"a3\":\"DOM\",\"n\":\"Dominican Republic\",\"cap\":[\"Santo Domingo\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":48671,\"land\":false,\"cur\":[\"Dominican peso\"],\"lang\":[\"Spanish\"],\"b\":[\"HTI\"]},{\"id\":\"dz\",\"a3\":\"DZA\",\"n\":\"Algeria\",\"cap\":[\"Algiers\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":2381741,\"land\":false,\"cur\":[\"Algerian dinar\"],\"lang\":[\"Arabic\"],\"b\":[\"TUN\",\"LBY\",\"NER\",\"ESH\",\"MRT\",\"MLI\",\"MAR\"]},{\"id\":\"ec\",\"a3\":\"ECU\",\"n\":\"Ecuador\",\"cap\":[\"Quito\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":276841,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"Spanish\"],\"b\":[\"COL\",\"PER\"]},{\"id\":\"eg\",\"a3\":\"EGY\",\"n\":\"Egypt\",\"cap\":[\"Cairo\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":1002450,\"land\":false,\"cur\":[\"Egyptian pound\"],\"lang\":[\"Arabic\"],\"b\":[\"ISR\",\"LBY\",\"PSE\",\"SDN\"]},{\"id\":\"er\",\"a3\":\"ERI\",\"n\":\"Eritrea\",\"cap\":[\"Asmara\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":117600,\"land\":false,\"cur\":[\"Eritrean nakfa\"],\"lang\":[\"Arabic\",\"English\",\"Tigrinya\"],\"b\":[\"DJI\",\"ETH\",\"SDN\"]},{\"id\":\"es\",\"a3\":\"ESP\",\"n\":\"Spain\",\"cap\":[\"Madrid\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":505992,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Spanish\"],\"b\":[\"AND\",\"FRA\",\"GIB\",\"PRT\",\"MAR\"]},{\"id\":\"ee\",\"a3\":\"EST\",\"n\":\"Estonia\",\"cap\":[\"Tallinn\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":45227,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Estonian\"],\"b\":[\"LVA\",\"RUS\"]},{\"id\":\"et\",\"a3\":\"ETH\",\"n\":\"Ethiopia\",\"cap\":[\"Addis Ababa\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":1104300,\"land\":true,\"cur\":[\"Ethiopian birr\"],\"lang\":[\"Amharic\"],\"b\":[\"DJI\",\"ERI\",\"KEN\",\"SOM\",\"SSD\",\"SDN\"]},{\"id\":\"fi\",\"a3\":\"FIN\",\"n\":\"Finland\",\"cap\":[\"Helsinki\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":338424,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Finnish\",\"Swedish\"],\"b\":[\"NOR\",\"SWE\",\"RUS\"]},{\"id\":\"fj\",\"a3\":\"FJI\",\"n\":\"Fiji\",\"cap\":[\"Suva\"],\"r\":\"Oceania\",\"s\":\"Melanesia\",\"area\":18272,\"land\":false,\"cur\":[\"Fijian dollar\"],\"lang\":[\"English\",\"Fijian\",\"Fiji Hindi\"],\"b\":[]},{\"id\":\"fr\",\"a3\":\"FRA\",\"n\":\"France\",\"cap\":[\"Paris\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":551695,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"French\"],\"b\":[\"AND\",\"BEL\",\"DEU\",\"ITA\",\"LUX\",\"MCO\",\"ESP\",\"CHE\"]},{\"id\":\"fm\",\"a3\":\"FSM\",\"n\":\"Micronesia\",\"cap\":[\"Palikir\"],\"r\":\"Oceania\",\"s\":\"Micronesia\",\"area\":702,\"land\":false,\"cur\":[],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"ga\",\"a3\":\"GAB\",\"n\":\"Gabon\",\"cap\":[\"Libreville\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":267668,\"land\":false,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"CMR\",\"COG\",\"GNQ\"]},{\"id\":\"gb\",\"a3\":\"GBR\",\"n\":\"United Kingdom\",\"cap\":[\"London\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":242900,\"land\":false,\"cur\":[\"British pound\"],\"lang\":[\"English\"],\"b\":[\"IRL\"]},{\"id\":\"ge\",\"a3\":\"GEO\",\"n\":\"Georgia\",\"cap\":[\"Tbilisi\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":69700,\"land\":false,\"cur\":[\"lari\"],\"lang\":[\"Georgian\"],\"b\":[\"ARM\",\"AZE\",\"RUS\",\"TUR\"]},{\"id\":\"gh\",\"a3\":\"GHA\",\"n\":\"Ghana\",\"cap\":[\"Accra\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":238533,\"land\":false,\"cur\":[\"Ghanaian cedi\"],\"lang\":[\"English\"],\"b\":[\"BFA\",\"CIV\",\"TGO\"]},{\"id\":\"gn\",\"a3\":\"GIN\",\"n\":\"Guinea\",\"cap\":[\"Conakry\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":245857,\"land\":false,\"cur\":[\"Guinean franc\"],\"lang\":[\"French\"],\"b\":[\"CIV\",\"GNB\",\"LBR\",\"MLI\",\"SEN\",\"SLE\"]},{\"id\":\"gm\",\"a3\":\"GMB\",\"n\":\"Gambia\",\"cap\":[\"Banjul\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":10689,\"land\":false,\"cur\":[\"dalasi\"],\"lang\":[\"English\"],\"b\":[\"SEN\"]},{\"id\":\"gw\",\"a3\":\"GNB\",\"n\":\"Guinea-Bissau\",\"cap\":[\"Bissau\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":36125,\"land\":false,\"cur\":[\"West African CFA franc\"],\"lang\":[\"Portuguese\",\"Upper Guinea Creole\"],\"b\":[\"GIN\",\"SEN\"]},{\"id\":\"gq\",\"a3\":\"GNQ\",\"n\":\"Equatorial Guinea\",\"cap\":[\"Malabo\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":28051,\"land\":false,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"French\",\"Portuguese\",\"Spanish\"],\"b\":[\"CMR\",\"GAB\"]},{\"id\":\"gr\",\"a3\":\"GRC\",\"n\":\"Greece\",\"cap\":[\"Athens\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":131990,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Greek\"],\"b\":[\"ALB\",\"BGR\",\"TUR\",\"MKD\"]},{\"id\":\"gd\",\"a3\":\"GRD\",\"n\":\"Grenada\",\"cap\":[\"St. George's\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":344,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"gt\",\"a3\":\"GTM\",\"n\":\"Guatemala\",\"cap\":[\"Guatemala City\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":108889,\"land\":false,\"cur\":[\"Guatemalan quetzal\"],\"lang\":[\"Spanish\"],\"b\":[\"BLZ\",\"SLV\",\"HND\",\"MEX\"]},{\"id\":\"gy\",\"a3\":\"GUY\",\"n\":\"Guyana\",\"cap\":[\"Georgetown\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":214969,\"land\":false,\"cur\":[\"Guyanese dollar\"],\"lang\":[\"English\"],\"b\":[\"BRA\",\"SUR\",\"VEN\"]},{\"id\":\"hn\",\"a3\":\"HND\",\"n\":\"Honduras\",\"cap\":[\"Tegucigalpa\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":112492,\"land\":false,\"cur\":[\"Honduran lempira\"],\"lang\":[\"Spanish\"],\"b\":[\"GTM\",\"SLV\",\"NIC\"]},{\"id\":\"hr\",\"a3\":\"HRV\",\"n\":\"Croatia\",\"cap\":[\"Zagreb\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":56594,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Croatian\"],\"b\":[\"BIH\",\"HUN\",\"MNE\",\"SRB\",\"SVN\"]},{\"id\":\"ht\",\"a3\":\"HTI\",\"n\":\"Haiti\",\"cap\":[\"Port-au-Prince\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":27750,\"land\":false,\"cur\":[\"Haitian gourde\"],\"lang\":[\"French\",\"Haitian Creole\"],\"b\":[\"DOM\"]},{\"id\":\"hu\",\"a3\":\"HUN\",\"n\":\"Hungary\",\"cap\":[\"Budapest\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":93028,\"land\":true,\"cur\":[\"Hungarian forint\"],\"lang\":[\"Hungarian\"],\"b\":[\"AUT\",\"HRV\",\"ROU\",\"SRB\",\"SVK\",\"SVN\",\"UKR\"]},{\"id\":\"id\",\"a3\":\"IDN\",\"n\":\"Indonesia\",\"cap\":[\"Jakarta\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":1904569,\"land\":false,\"cur\":[\"Indonesian rupiah\"],\"lang\":[\"Indonesian\"],\"b\":[\"TLS\",\"MYS\",\"PNG\"]},{\"id\":\"in\",\"a3\":\"IND\",\"n\":\"India\",\"cap\":[\"New Delhi\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":3287590,\"land\":false,\"cur\":[\"Indian rupee\"],\"lang\":[\"English\",\"Hindi\",\"Tamil\"],\"b\":[\"BGD\",\"BTN\",\"MMR\",\"CHN\",\"NPL\",\"PAK\"]},{\"id\":\"ie\",\"a3\":\"IRL\",\"n\":\"Ireland\",\"cap\":[\"Dublin\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":70273,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"English\",\"Irish\"],\"b\":[\"GBR\"]},{\"id\":\"ir\",\"a3\":\"IRN\",\"n\":\"Iran\",\"cap\":[\"Tehran\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":1648195,\"land\":false,\"cur\":[\"Iranian rial\"],\"lang\":[\"Persian (Farsi)\"],\"b\":[\"AFG\",\"ARM\",\"AZE\",\"IRQ\",\"PAK\",\"TUR\",\"TKM\"]},{\"id\":\"iq\",\"a3\":\"IRQ\",\"n\":\"Iraq\",\"cap\":[\"Baghdad\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":438317,\"land\":false,\"cur\":[\"Iraqi dinar\"],\"lang\":[\"Arabic\",\"Aramaic\",\"Sorani\"],\"b\":[\"IRN\",\"JOR\",\"KWT\",\"SAU\",\"SYR\",\"TUR\"]},{\"id\":\"is\",\"a3\":\"ISL\",\"n\":\"Iceland\",\"cap\":[\"Reykjavik\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":103000,\"land\":false,\"cur\":[\"Icelandic króna\"],\"lang\":[\"Icelandic\"],\"b\":[]},{\"id\":\"il\",\"a3\":\"ISR\",\"n\":\"Israel\",\"cap\":[\"Jerusalem\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":20770,\"land\":false,\"cur\":[\"Israeli new shekel\"],\"lang\":[\"Arabic\",\"Hebrew\"],\"b\":[\"EGY\",\"JOR\",\"LBN\",\"PSE\",\"SYR\"]},{\"id\":\"it\",\"a3\":\"ITA\",\"n\":\"Italy\",\"cap\":[\"Rome\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":301336,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Italian\"],\"b\":[\"AUT\",\"FRA\",\"SMR\",\"SVN\",\"CHE\",\"VAT\"]},{\"id\":\"jm\",\"a3\":\"JAM\",\"n\":\"Jamaica\",\"cap\":[\"Kingston\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":10991,\"land\":false,\"cur\":[\"Jamaican dollar\"],\"lang\":[\"English\",\"Jamaican Patois\"],\"b\":[]},{\"id\":\"jo\",\"a3\":\"JOR\",\"n\":\"Jordan\",\"cap\":[\"Amman\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":89342,\"land\":false,\"cur\":[\"Jordanian dinar\"],\"lang\":[\"Arabic\"],\"b\":[\"IRQ\",\"ISR\",\"PSE\",\"SAU\",\"SYR\"]},{\"id\":\"jp\",\"a3\":\"JPN\",\"n\":\"Japan\",\"cap\":[\"Tokyo\"],\"r\":\"Asia\",\"s\":\"Eastern Asia\",\"area\":377930,\"land\":false,\"cur\":[\"Japanese yen\"],\"lang\":[\"Japanese\"],\"b\":[]},{\"id\":\"kz\",\"a3\":\"KAZ\",\"n\":\"Kazakhstan\",\"cap\":[\"Astana\"],\"r\":\"Asia\",\"s\":\"Central Asia\",\"area\":2724900,\"land\":true,\"cur\":[\"Kazakhstani tenge\"],\"lang\":[\"Kazakh\",\"Russian\"],\"b\":[\"CHN\",\"KGZ\",\"RUS\",\"TKM\",\"UZB\"]},{\"id\":\"ke\",\"a3\":\"KEN\",\"n\":\"Kenya\",\"cap\":[\"Nairobi\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":580367,\"land\":false,\"cur\":[\"Kenyan shilling\"],\"lang\":[\"English\",\"Swahili\"],\"b\":[\"ETH\",\"SOM\",\"SSD\",\"TZA\",\"UGA\"]},{\"id\":\"kg\",\"a3\":\"KGZ\",\"n\":\"Kyrgyzstan\",\"cap\":[\"Bishkek\"],\"r\":\"Asia\",\"s\":\"Central Asia\",\"area\":199951,\"land\":true,\"cur\":[\"Kyrgyzstani som\"],\"lang\":[\"Kyrgyz\",\"Russian\"],\"b\":[\"CHN\",\"KAZ\",\"TJK\",\"UZB\"]},{\"id\":\"kh\",\"a3\":\"KHM\",\"n\":\"Cambodia\",\"cap\":[\"Phnom Penh\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":181035,\"land\":false,\"cur\":[\"Cambodian riel\",\"United States dollar\"],\"lang\":[\"Khmer\"],\"b\":[\"LAO\",\"THA\",\"VNM\"]},{\"id\":\"ki\",\"a3\":\"KIR\",\"n\":\"Kiribati\",\"cap\":[\"South Tarawa\"],\"r\":\"Oceania\",\"s\":\"Micronesia\",\"area\":811,\"land\":false,\"cur\":[\"Australian dollar\",\"Kiribati dollar\"],\"lang\":[\"English\",\"Gilbertese\"],\"b\":[]},{\"id\":\"kn\",\"a3\":\"KNA\",\"n\":\"Saint Kitts and Nevis\",\"cap\":[\"Basseterre\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":261,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"kr\",\"a3\":\"KOR\",\"n\":\"South Korea\",\"cap\":[\"Seoul\"],\"r\":\"Asia\",\"s\":\"Eastern Asia\",\"area\":100210,\"land\":false,\"cur\":[\"South Korean won\"],\"lang\":[\"Korean\"],\"b\":[\"PRK\"]},{\"id\":\"kw\",\"a3\":\"KWT\",\"n\":\"Kuwait\",\"cap\":[\"Kuwait City\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":17818,\"land\":false,\"cur\":[\"Kuwaiti dinar\"],\"lang\":[\"Arabic\"],\"b\":[\"IRQ\",\"SAU\"]},{\"id\":\"la\",\"a3\":\"LAO\",\"n\":\"Laos\",\"cap\":[\"Vientiane\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":236800,\"land\":true,\"cur\":[\"Lao kip\"],\"lang\":[\"Lao\"],\"b\":[\"MMR\",\"KHM\",\"CHN\",\"THA\",\"VNM\"]},{\"id\":\"lb\",\"a3\":\"LBN\",\"n\":\"Lebanon\",\"cap\":[\"Beirut\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":10452,\"land\":false,\"cur\":[\"Lebanese pound\"],\"lang\":[\"Arabic\",\"French\"],\"b\":[\"ISR\",\"SYR\"]},{\"id\":\"lr\",\"a3\":\"LBR\",\"n\":\"Liberia\",\"cap\":[\"Monrovia\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":111369,\"land\":false,\"cur\":[\"Liberian dollar\"],\"lang\":[\"English\"],\"b\":[\"GIN\",\"CIV\",\"SLE\"]},{\"id\":\"ly\",\"a3\":\"LBY\",\"n\":\"Libya\",\"cap\":[\"Tripoli\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":1759540,\"land\":false,\"cur\":[\"Libyan dinar\"],\"lang\":[\"Arabic\"],\"b\":[\"DZA\",\"TCD\",\"EGY\",\"NER\",\"SDN\",\"TUN\"]},{\"id\":\"lc\",\"a3\":\"LCA\",\"n\":\"Saint Lucia\",\"cap\":[\"Castries\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":616,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"li\",\"a3\":\"LIE\",\"n\":\"Liechtenstein\",\"cap\":[\"Vaduz\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":160,\"land\":true,\"cur\":[\"Swiss franc\"],\"lang\":[\"German\"],\"b\":[\"AUT\",\"CHE\"]},{\"id\":\"lk\",\"a3\":\"LKA\",\"n\":\"Sri Lanka\",\"cap\":[\"Colombo\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":65610,\"land\":false,\"cur\":[\"Sri Lankan rupee\"],\"lang\":[\"Sinhala\",\"Tamil\"],\"b\":[\"IND\"]},{\"id\":\"ls\",\"a3\":\"LSO\",\"n\":\"Lesotho\",\"cap\":[\"Maseru\"],\"r\":\"Africa\",\"s\":\"Southern Africa\",\"area\":30355,\"land\":true,\"cur\":[\"Lesotho loti\",\"South African rand\"],\"lang\":[\"English\",\"Sotho\"],\"b\":[\"ZAF\"]},{\"id\":\"lt\",\"a3\":\"LTU\",\"n\":\"Lithuania\",\"cap\":[\"Vilnius\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":65300,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Lithuanian\"],\"b\":[\"BLR\",\"LVA\",\"POL\",\"RUS\"]},{\"id\":\"lu\",\"a3\":\"LUX\",\"n\":\"Luxembourg\",\"cap\":[\"Luxembourg\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":2586,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"German\",\"French\",\"Luxembourgish\"],\"b\":[\"BEL\",\"FRA\",\"DEU\"]},{\"id\":\"lv\",\"a3\":\"LVA\",\"n\":\"Latvia\",\"cap\":[\"Riga\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":64559,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Latvian\"],\"b\":[\"BLR\",\"EST\",\"LTU\",\"RUS\"]},{\"id\":\"ma\",\"a3\":\"MAR\",\"n\":\"Morocco\",\"cap\":[\"Rabat\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":446550,\"land\":false,\"cur\":[\"Moroccan dirham\"],\"lang\":[\"Arabic\",\"Berber\"],\"b\":[\"DZA\",\"ESH\",\"ESP\"]},{\"id\":\"mc\",\"a3\":\"MCO\",\"n\":\"Monaco\",\"cap\":[\"Monaco\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":2.02,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"French\"],\"b\":[\"FRA\"]},{\"id\":\"md\",\"a3\":\"MDA\",\"n\":\"Moldova\",\"cap\":[\"Chișinău\"],\"r\":\"Europe\",\"s\":\"Eastern Europe\",\"area\":33846,\"land\":true,\"cur\":[\"Moldovan leu\"],\"lang\":[\"Moldavian\"],\"b\":[\"ROU\",\"UKR\"]},{\"id\":\"mg\",\"a3\":\"MDG\",\"n\":\"Madagascar\",\"cap\":[\"Antananarivo\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":587041,\"land\":false,\"cur\":[\"Malagasy ariary\"],\"lang\":[\"French\",\"Malagasy\"],\"b\":[]},{\"id\":\"mv\",\"a3\":\"MDV\",\"n\":\"Maldives\",\"cap\":[\"Malé\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":300,\"land\":false,\"cur\":[\"Maldivian rufiyaa\"],\"lang\":[\"Maldivian\"],\"b\":[]},{\"id\":\"mx\",\"a3\":\"MEX\",\"n\":\"Mexico\",\"cap\":[\"Mexico City\"],\"r\":\"Americas\",\"s\":\"North America\",\"area\":1964375,\"land\":false,\"cur\":[\"Mexican peso\"],\"lang\":[\"Spanish\"],\"b\":[\"BLZ\",\"GTM\",\"USA\"]},{\"id\":\"mh\",\"a3\":\"MHL\",\"n\":\"Marshall Islands\",\"cap\":[\"Majuro\"],\"r\":\"Oceania\",\"s\":\"Micronesia\",\"area\":181,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"English\",\"Marshallese\"],\"b\":[]},{\"id\":\"mk\",\"a3\":\"MKD\",\"n\":\"North Macedonia\",\"cap\":[\"Skopje\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":25713,\"land\":true,\"cur\":[\"denar\"],\"lang\":[\"Macedonian\"],\"b\":[\"ALB\",\"BGR\",\"GRC\",\"UNK\",\"SRB\"]},{\"id\":\"ml\",\"a3\":\"MLI\",\"n\":\"Mali\",\"cap\":[\"Bamako\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":1240192,\"land\":true,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"DZA\",\"BFA\",\"GIN\",\"CIV\",\"MRT\",\"NER\",\"SEN\"]},{\"id\":\"mt\",\"a3\":\"MLT\",\"n\":\"Malta\",\"cap\":[\"Valletta\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":316,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"English\",\"Maltese\"],\"b\":[]},{\"id\":\"mm\",\"a3\":\"MMR\",\"n\":\"Myanmar\",\"cap\":[\"Naypyidaw\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":676578,\"land\":false,\"cur\":[\"Burmese kyat\"],\"lang\":[\"Burmese\"],\"b\":[\"BGD\",\"CHN\",\"IND\",\"LAO\",\"THA\"]},{\"id\":\"me\",\"a3\":\"MNE\",\"n\":\"Montenegro\",\"cap\":[\"Podgorica\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":13812,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Montenegrin\"],\"b\":[\"ALB\",\"BIH\",\"HRV\",\"UNK\",\"SRB\"]},{\"id\":\"mn\",\"a3\":\"MNG\",\"n\":\"Mongolia\",\"cap\":[\"Ulan Bator\"],\"r\":\"Asia\",\"s\":\"Eastern Asia\",\"area\":1564110,\"land\":true,\"cur\":[\"Mongolian tögrög\"],\"lang\":[\"Mongolian\"],\"b\":[\"CHN\",\"RUS\"]},{\"id\":\"mz\",\"a3\":\"MOZ\",\"n\":\"Mozambique\",\"cap\":[\"Maputo\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":801590,\"land\":false,\"cur\":[\"Mozambican metical\"],\"lang\":[\"Portuguese\"],\"b\":[\"MWI\",\"ZAF\",\"SWZ\",\"TZA\",\"ZMB\",\"ZWE\"]},{\"id\":\"mr\",\"a3\":\"MRT\",\"n\":\"Mauritania\",\"cap\":[\"Nouakchott\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":1030700,\"land\":false,\"cur\":[\"Mauritanian ouguiya\"],\"lang\":[\"Arabic\"],\"b\":[\"DZA\",\"MLI\",\"SEN\",\"ESH\"]},{\"id\":\"mu\",\"a3\":\"MUS\",\"n\":\"Mauritius\",\"cap\":[\"Port Louis\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":2040,\"land\":false,\"cur\":[\"Mauritian rupee\"],\"lang\":[\"English\",\"French\",\"Mauritian Creole\"],\"b\":[]},{\"id\":\"mw\",\"a3\":\"MWI\",\"n\":\"Malawi\",\"cap\":[\"Lilongwe\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":118484,\"land\":true,\"cur\":[\"Malawian kwacha\"],\"lang\":[\"English\",\"Chewa\"],\"b\":[\"MOZ\",\"TZA\",\"ZMB\"]},{\"id\":\"my\",\"a3\":\"MYS\",\"n\":\"Malaysia\",\"cap\":[\"Kuala Lumpur\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":330803,\"land\":false,\"cur\":[\"Malaysian ringgit\"],\"lang\":[\"English\",\"Malay\"],\"b\":[\"BRN\",\"IDN\",\"THA\"]},{\"id\":\"na\",\"a3\":\"NAM\",\"n\":\"Namibia\",\"cap\":[\"Windhoek\"],\"r\":\"Africa\",\"s\":\"Southern Africa\",\"area\":825615,\"land\":false,\"cur\":[\"Namibian dollar\",\"South African rand\"],\"lang\":[\"Afrikaans\",\"German\",\"English\",\"Herero\",\"Khoekhoe\",\"Kwangali\",\"Lozi\",\"Ndonga\",\"Tswana\"],\"b\":[\"AGO\",\"BWA\",\"ZAF\",\"ZMB\"]},{\"id\":\"ne\",\"a3\":\"NER\",\"n\":\"Niger\",\"cap\":[\"Niamey\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":1267000,\"land\":true,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"DZA\",\"BEN\",\"BFA\",\"TCD\",\"LBY\",\"MLI\",\"NGA\"]},{\"id\":\"ng\",\"a3\":\"NGA\",\"n\":\"Nigeria\",\"cap\":[\"Abuja\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":923768,\"land\":false,\"cur\":[\"Nigerian naira\"],\"lang\":[\"English\"],\"b\":[\"BEN\",\"CMR\",\"TCD\",\"NER\"]},{\"id\":\"ni\",\"a3\":\"NIC\",\"n\":\"Nicaragua\",\"cap\":[\"Managua\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":130373,\"land\":false,\"cur\":[\"Nicaraguan córdoba\"],\"lang\":[\"Spanish\"],\"b\":[\"CRI\",\"HND\"]},{\"id\":\"nl\",\"a3\":\"NLD\",\"n\":\"Netherlands\",\"cap\":[\"Amsterdam\"],\"r\":\"Europe\",\"s\":\"Western Europe\",\"area\":41850,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Dutch\"],\"b\":[\"BEL\",\"DEU\"]},{\"id\":\"no\",\"a3\":\"NOR\",\"n\":\"Norway\",\"cap\":[\"Oslo\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":323802,\"land\":false,\"cur\":[\"Norwegian krone\"],\"lang\":[\"Norwegian Nynorsk\",\"Norwegian Bokmål\",\"Sami\"],\"b\":[\"FIN\",\"SWE\",\"RUS\"]},{\"id\":\"np\",\"a3\":\"NPL\",\"n\":\"Nepal\",\"cap\":[\"Kathmandu\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":147181,\"land\":true,\"cur\":[\"Nepalese rupee\"],\"lang\":[\"Nepali\"],\"b\":[\"CHN\",\"IND\"]},{\"id\":\"nr\",\"a3\":\"NRU\",\"n\":\"Nauru\",\"cap\":[\"Yaren\"],\"r\":\"Oceania\",\"s\":\"Micronesia\",\"area\":21,\"land\":false,\"cur\":[\"Australian dollar\"],\"lang\":[\"English\",\"Nauru\"],\"b\":[]},{\"id\":\"nz\",\"a3\":\"NZL\",\"n\":\"New Zealand\",\"cap\":[\"Wellington\"],\"r\":\"Oceania\",\"s\":\"Australia and New Zealand\",\"area\":270467,\"land\":false,\"cur\":[\"New Zealand dollar\"],\"lang\":[\"English\",\"Māori\",\"New Zealand Sign Language\"],\"b\":[]},{\"id\":\"om\",\"a3\":\"OMN\",\"n\":\"Oman\",\"cap\":[\"Muscat\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":309500,\"land\":false,\"cur\":[\"Omani rial\"],\"lang\":[\"Arabic\"],\"b\":[\"SAU\",\"ARE\",\"YEM\"]},{\"id\":\"pk\",\"a3\":\"PAK\",\"n\":\"Pakistan\",\"cap\":[\"Islamabad\"],\"r\":\"Asia\",\"s\":\"Southern Asia\",\"area\":881912,\"land\":false,\"cur\":[\"Pakistani rupee\"],\"lang\":[\"English\",\"Urdu\"],\"b\":[\"AFG\",\"CHN\",\"IND\",\"IRN\"]},{\"id\":\"pa\",\"a3\":\"PAN\",\"n\":\"Panama\",\"cap\":[\"Panama City\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":75417,\"land\":false,\"cur\":[\"Panamanian balboa\",\"United States dollar\"],\"lang\":[\"Spanish\"],\"b\":[\"COL\",\"CRI\"]},{\"id\":\"pe\",\"a3\":\"PER\",\"n\":\"Peru\",\"cap\":[\"Lima\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":1285216,\"land\":false,\"cur\":[\"Peruvian sol\"],\"lang\":[\"Aymara\",\"Quechua\",\"Spanish\"],\"b\":[\"BOL\",\"BRA\",\"CHL\",\"COL\",\"ECU\"]},{\"id\":\"ph\",\"a3\":\"PHL\",\"n\":\"Philippines\",\"cap\":[\"Manila\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":342353,\"land\":false,\"cur\":[\"Philippine peso\"],\"lang\":[\"English\",\"Filipino\"],\"b\":[]},{\"id\":\"pw\",\"a3\":\"PLW\",\"n\":\"Palau\",\"cap\":[\"Ngerulmud\"],\"r\":\"Oceania\",\"s\":\"Micronesia\",\"area\":459,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"English\",\"Palauan\"],\"b\":[]},{\"id\":\"pg\",\"a3\":\"PNG\",\"n\":\"Papua New Guinea\",\"cap\":[\"Port Moresby\"],\"r\":\"Oceania\",\"s\":\"Melanesia\",\"area\":462840,\"land\":false,\"cur\":[\"Papua New Guinean kina\"],\"lang\":[\"English\",\"Hiri Motu\",\"Tok Pisin\"],\"b\":[\"IDN\"]},{\"id\":\"pl\",\"a3\":\"POL\",\"n\":\"Poland\",\"cap\":[\"Warsaw\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":312679,\"land\":false,\"cur\":[\"Polish złoty\"],\"lang\":[\"Polish\"],\"b\":[\"BLR\",\"CZE\",\"DEU\",\"LTU\",\"RUS\",\"SVK\",\"UKR\"]},{\"id\":\"kp\",\"a3\":\"PRK\",\"n\":\"North Korea\",\"cap\":[\"Pyongyang\"],\"r\":\"Asia\",\"s\":\"Eastern Asia\",\"area\":120538,\"land\":false,\"cur\":[\"North Korean won\"],\"lang\":[\"Korean\"],\"b\":[\"CHN\",\"KOR\",\"RUS\"]},{\"id\":\"pt\",\"a3\":\"PRT\",\"n\":\"Portugal\",\"cap\":[\"Lisbon\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":92090,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Portuguese\"],\"b\":[\"ESP\"]},{\"id\":\"py\",\"a3\":\"PRY\",\"n\":\"Paraguay\",\"cap\":[\"Asunción\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":406752,\"land\":true,\"cur\":[\"Paraguayan guaraní\"],\"lang\":[\"Guaraní\",\"Spanish\"],\"b\":[\"ARG\",\"BOL\",\"BRA\"]},{\"id\":\"qa\",\"a3\":\"QAT\",\"n\":\"Qatar\",\"cap\":[\"Doha\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":11586,\"land\":false,\"cur\":[\"Qatari riyal\"],\"lang\":[\"Arabic\"],\"b\":[\"SAU\"]},{\"id\":\"ro\",\"a3\":\"ROU\",\"n\":\"Romania\",\"cap\":[\"Bucharest\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":238391,\"land\":false,\"cur\":[\"Romanian leu\"],\"lang\":[\"Romanian\"],\"b\":[\"BGR\",\"HUN\",\"MDA\",\"SRB\",\"UKR\"]},{\"id\":\"ru\",\"a3\":\"RUS\",\"n\":\"Russia\",\"cap\":[\"Moscow\"],\"r\":\"Europe\",\"s\":\"Eastern Europe\",\"area\":17098242,\"land\":false,\"cur\":[\"Russian ruble\"],\"lang\":[\"Russian\"],\"b\":[\"AZE\",\"BLR\",\"CHN\",\"EST\",\"FIN\",\"GEO\",\"KAZ\",\"PRK\",\"LVA\",\"LTU\",\"MNG\",\"NOR\",\"POL\",\"UKR\"]},{\"id\":\"rw\",\"a3\":\"RWA\",\"n\":\"Rwanda\",\"cap\":[\"Kigali\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":26338,\"land\":true,\"cur\":[\"Rwandan franc\"],\"lang\":[\"English\",\"French\",\"Kinyarwanda\"],\"b\":[\"BDI\",\"COD\",\"TZA\",\"UGA\"]},{\"id\":\"sa\",\"a3\":\"SAU\",\"n\":\"Saudi Arabia\",\"cap\":[\"Riyadh\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":2149690,\"land\":false,\"cur\":[\"Saudi riyal\"],\"lang\":[\"Arabic\"],\"b\":[\"IRQ\",\"JOR\",\"KWT\",\"OMN\",\"QAT\",\"ARE\",\"YEM\"]},{\"id\":\"sd\",\"a3\":\"SDN\",\"n\":\"Sudan\",\"cap\":[\"Khartoum\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":1886068,\"land\":false,\"cur\":[\"Sudanese pound\"],\"lang\":[\"Arabic\",\"English\"],\"b\":[\"CAF\",\"TCD\",\"EGY\",\"ERI\",\"ETH\",\"LBY\",\"SSD\"]},{\"id\":\"sn\",\"a3\":\"SEN\",\"n\":\"Senegal\",\"cap\":[\"Dakar\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":196722,\"land\":false,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"GMB\",\"GIN\",\"GNB\",\"MLI\",\"MRT\"]},{\"id\":\"sg\",\"a3\":\"SGP\",\"n\":\"Singapore\",\"cap\":[\"Singapore\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":710,\"land\":false,\"cur\":[\"Singapore dollar\"],\"lang\":[\"English\",\"Malay\",\"Tamil\",\"Chinese\"],\"b\":[]},{\"id\":\"sb\",\"a3\":\"SLB\",\"n\":\"Solomon Islands\",\"cap\":[\"Honiara\"],\"r\":\"Oceania\",\"s\":\"Melanesia\",\"area\":28896,\"land\":false,\"cur\":[\"Solomon Islands dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"sl\",\"a3\":\"SLE\",\"n\":\"Sierra Leone\",\"cap\":[\"Freetown\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":71740,\"land\":false,\"cur\":[\"Sierra Leonean leone\"],\"lang\":[\"English\"],\"b\":[\"GIN\",\"LBR\"]},{\"id\":\"sv\",\"a3\":\"SLV\",\"n\":\"El Salvador\",\"cap\":[\"San Salvador\"],\"r\":\"Americas\",\"s\":\"Central America\",\"area\":21041,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"Spanish\"],\"b\":[\"GTM\",\"HND\"]},{\"id\":\"sm\",\"a3\":\"SMR\",\"n\":\"San Marino\",\"cap\":[\"City of San Marino\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":61,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"Italian\"],\"b\":[\"ITA\"]},{\"id\":\"so\",\"a3\":\"SOM\",\"n\":\"Somalia\",\"cap\":[\"Mogadishu\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":637657,\"land\":false,\"cur\":[\"Somali shilling\"],\"lang\":[\"Arabic\",\"Somali\"],\"b\":[\"DJI\",\"ETH\",\"KEN\"]},{\"id\":\"rs\",\"a3\":\"SRB\",\"n\":\"Serbia\",\"cap\":[\"Belgrade\"],\"r\":\"Europe\",\"s\":\"Southeast Europe\",\"area\":88361,\"land\":true,\"cur\":[\"Serbian dinar\"],\"lang\":[\"Serbian\"],\"b\":[\"BIH\",\"BGR\",\"HRV\",\"HUN\",\"UNK\",\"MKD\",\"MNE\",\"ROU\"]},{\"id\":\"ss\",\"a3\":\"SSD\",\"n\":\"South Sudan\",\"cap\":[\"Juba\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":619745,\"land\":true,\"cur\":[\"South Sudanese pound\"],\"lang\":[\"English\"],\"b\":[\"CAF\",\"COD\",\"ETH\",\"KEN\",\"SDN\",\"UGA\"]},{\"id\":\"st\",\"a3\":\"STP\",\"n\":\"São Tomé and Príncipe\",\"cap\":[\"São Tomé\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":964,\"land\":false,\"cur\":[\"São Tomé and Príncipe dobra\"],\"lang\":[\"Portuguese\"],\"b\":[]},{\"id\":\"sr\",\"a3\":\"SUR\",\"n\":\"Suriname\",\"cap\":[\"Paramaribo\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":163820,\"land\":false,\"cur\":[\"Surinamese dollar\"],\"lang\":[\"Dutch\"],\"b\":[\"BRA\",\"GUF\",\"GUY\"]},{\"id\":\"sk\",\"a3\":\"SVK\",\"n\":\"Slovakia\",\"cap\":[\"Bratislava\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":49037,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"Slovak\"],\"b\":[\"AUT\",\"CZE\",\"HUN\",\"POL\",\"UKR\"]},{\"id\":\"si\",\"a3\":\"SVN\",\"n\":\"Slovenia\",\"cap\":[\"Ljubljana\"],\"r\":\"Europe\",\"s\":\"Central Europe\",\"area\":20273,\"land\":false,\"cur\":[\"Euro\"],\"lang\":[\"Slovene\"],\"b\":[\"AUT\",\"HRV\",\"ITA\",\"HUN\"]},{\"id\":\"se\",\"a3\":\"SWE\",\"n\":\"Sweden\",\"cap\":[\"Stockholm\"],\"r\":\"Europe\",\"s\":\"Northern Europe\",\"area\":450295,\"land\":false,\"cur\":[\"Swedish krona\"],\"lang\":[\"Swedish\"],\"b\":[\"FIN\",\"NOR\"]},{\"id\":\"sz\",\"a3\":\"SWZ\",\"n\":\"Eswatini\",\"cap\":[\"Lobamba\"],\"r\":\"Africa\",\"s\":\"Southern Africa\",\"area\":17364,\"land\":true,\"cur\":[\"Swazi lilangeni\",\"South African rand\"],\"lang\":[\"English\",\"Swazi\"],\"b\":[\"MOZ\",\"ZAF\"]},{\"id\":\"sc\",\"a3\":\"SYC\",\"n\":\"Seychelles\",\"cap\":[\"Victoria\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":452,\"land\":false,\"cur\":[\"Seychellois rupee\"],\"lang\":[\"Seychellois Creole\",\"English\",\"French\"],\"b\":[]},{\"id\":\"sy\",\"a3\":\"SYR\",\"n\":\"Syria\",\"cap\":[\"Damascus\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":185180,\"land\":false,\"cur\":[\"Syrian pound\"],\"lang\":[\"Arabic\"],\"b\":[\"IRQ\",\"ISR\",\"JOR\",\"LBN\",\"TUR\"]},{\"id\":\"td\",\"a3\":\"TCD\",\"n\":\"Chad\",\"cap\":[\"N'Djamena\"],\"r\":\"Africa\",\"s\":\"Middle Africa\",\"area\":1284000,\"land\":true,\"cur\":[\"Central African CFA franc\"],\"lang\":[\"Arabic\",\"French\"],\"b\":[\"CMR\",\"CAF\",\"LBY\",\"NER\",\"NGA\",\"SDN\"]},{\"id\":\"tg\",\"a3\":\"TGO\",\"n\":\"Togo\",\"cap\":[\"Lomé\"],\"r\":\"Africa\",\"s\":\"Western Africa\",\"area\":56785,\"land\":false,\"cur\":[\"West African CFA franc\"],\"lang\":[\"French\"],\"b\":[\"BEN\",\"BFA\",\"GHA\"]},{\"id\":\"th\",\"a3\":\"THA\",\"n\":\"Thailand\",\"cap\":[\"Bangkok\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":513120,\"land\":false,\"cur\":[\"Thai baht\"],\"lang\":[\"Thai\"],\"b\":[\"MMR\",\"KHM\",\"LAO\",\"MYS\"]},{\"id\":\"tj\",\"a3\":\"TJK\",\"n\":\"Tajikistan\",\"cap\":[\"Dushanbe\"],\"r\":\"Asia\",\"s\":\"Central Asia\",\"area\":143100,\"land\":true,\"cur\":[\"Tajikistani somoni\"],\"lang\":[\"Russian\",\"Tajik\"],\"b\":[\"AFG\",\"CHN\",\"KGZ\",\"UZB\"]},{\"id\":\"tm\",\"a3\":\"TKM\",\"n\":\"Turkmenistan\",\"cap\":[\"Ashgabat\"],\"r\":\"Asia\",\"s\":\"Central Asia\",\"area\":488100,\"land\":true,\"cur\":[\"Turkmenistan manat\"],\"lang\":[\"Russian\",\"Turkmen\"],\"b\":[\"AFG\",\"IRN\",\"KAZ\",\"UZB\"]},{\"id\":\"tl\",\"a3\":\"TLS\",\"n\":\"Timor-Leste\",\"cap\":[\"Dili\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":14874,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"Portuguese\",\"Tetum\"],\"b\":[\"IDN\"]},{\"id\":\"to\",\"a3\":\"TON\",\"n\":\"Tonga\",\"cap\":[\"Nuku'alofa\"],\"r\":\"Oceania\",\"s\":\"Polynesia\",\"area\":747,\"land\":false,\"cur\":[\"Tongan paʻanga\"],\"lang\":[\"English\",\"Tongan\"],\"b\":[]},{\"id\":\"tt\",\"a3\":\"TTO\",\"n\":\"Trinidad and Tobago\",\"cap\":[\"Port of Spain\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":5130,\"land\":false,\"cur\":[\"Trinidad and Tobago dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"tn\",\"a3\":\"TUN\",\"n\":\"Tunisia\",\"cap\":[\"Tunis\"],\"r\":\"Africa\",\"s\":\"Northern Africa\",\"area\":163610,\"land\":false,\"cur\":[\"Tunisian dinar\"],\"lang\":[\"Arabic\"],\"b\":[\"DZA\",\"LBY\"]},{\"id\":\"tr\",\"a3\":\"TUR\",\"n\":\"Türkiye\",\"cap\":[\"Ankara\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":783562,\"land\":false,\"cur\":[\"Turkish lira\"],\"lang\":[\"Turkish\"],\"b\":[\"ARM\",\"AZE\",\"BGR\",\"GEO\",\"GRC\",\"IRN\",\"IRQ\",\"SYR\"]},{\"id\":\"tv\",\"a3\":\"TUV\",\"n\":\"Tuvalu\",\"cap\":[\"Funafuti\"],\"r\":\"Oceania\",\"s\":\"Polynesia\",\"area\":26,\"land\":false,\"cur\":[\"Australian dollar\",\"Tuvaluan dollar\"],\"lang\":[\"English\",\"Tuvaluan\"],\"b\":[]},{\"id\":\"tz\",\"a3\":\"TZA\",\"n\":\"Tanzania\",\"cap\":[\"Dodoma\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":945087,\"land\":false,\"cur\":[\"Tanzanian shilling\"],\"lang\":[\"English\",\"Swahili\"],\"b\":[\"BDI\",\"COD\",\"KEN\",\"MWI\",\"MOZ\",\"RWA\",\"UGA\",\"ZMB\"]},{\"id\":\"ug\",\"a3\":\"UGA\",\"n\":\"Uganda\",\"cap\":[\"Kampala\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":241550,\"land\":true,\"cur\":[\"Ugandan shilling\"],\"lang\":[\"English\",\"Swahili\"],\"b\":[\"COD\",\"KEN\",\"RWA\",\"SSD\",\"TZA\"]},{\"id\":\"ua\",\"a3\":\"UKR\",\"n\":\"Ukraine\",\"cap\":[\"Kyiv\"],\"r\":\"Europe\",\"s\":\"Eastern Europe\",\"area\":603500,\"land\":false,\"cur\":[\"Ukrainian hryvnia\"],\"lang\":[\"Ukrainian\"],\"b\":[\"BLR\",\"HUN\",\"MDA\",\"POL\",\"ROU\",\"RUS\",\"SVK\"]},{\"id\":\"uy\",\"a3\":\"URY\",\"n\":\"Uruguay\",\"cap\":[\"Montevideo\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":181034,\"land\":false,\"cur\":[\"Uruguayan peso\"],\"lang\":[\"Spanish\"],\"b\":[\"ARG\",\"BRA\"]},{\"id\":\"us\",\"a3\":\"USA\",\"n\":\"United States\",\"cap\":[\"Washington D.C.\"],\"r\":\"Americas\",\"s\":\"North America\",\"area\":9372610,\"land\":false,\"cur\":[\"United States dollar\"],\"lang\":[\"English\"],\"b\":[\"CAN\",\"MEX\"]},{\"id\":\"uz\",\"a3\":\"UZB\",\"n\":\"Uzbekistan\",\"cap\":[\"Tashkent\"],\"r\":\"Asia\",\"s\":\"Central Asia\",\"area\":447400,\"land\":true,\"cur\":[\"Uzbekistani soʻm\"],\"lang\":[\"Russian\",\"Uzbek\"],\"b\":[\"AFG\",\"KAZ\",\"KGZ\",\"TJK\",\"TKM\"]},{\"id\":\"va\",\"a3\":\"VAT\",\"n\":\"Vatican City\",\"cap\":[\"Vatican City\"],\"r\":\"Europe\",\"s\":\"Southern Europe\",\"area\":0.44,\"land\":true,\"cur\":[\"Euro\"],\"lang\":[\"Italian\",\"Latin\"],\"b\":[\"ITA\"]},{\"id\":\"vc\",\"a3\":\"VCT\",\"n\":\"Saint Vincent and the Grenadines\",\"cap\":[\"Kingstown\"],\"r\":\"Americas\",\"s\":\"Caribbean\",\"area\":389,\"land\":false,\"cur\":[\"Eastern Caribbean dollar\"],\"lang\":[\"English\"],\"b\":[]},{\"id\":\"ve\",\"a3\":\"VEN\",\"n\":\"Venezuela\",\"cap\":[\"Caracas\"],\"r\":\"Americas\",\"s\":\"South America\",\"area\":916445,\"land\":false,\"cur\":[\"Venezuelan bolívar soberano\"],\"lang\":[\"Spanish\"],\"b\":[\"BRA\",\"COL\",\"GUY\"]},{\"id\":\"vn\",\"a3\":\"VNM\",\"n\":\"Vietnam\",\"cap\":[\"Hanoi\"],\"r\":\"Asia\",\"s\":\"South-Eastern Asia\",\"area\":331212,\"land\":false,\"cur\":[\"Vietnamese đồng\"],\"lang\":[\"Vietnamese\"],\"b\":[\"KHM\",\"CHN\",\"LAO\"]},{\"id\":\"vu\",\"a3\":\"VUT\",\"n\":\"Vanuatu\",\"cap\":[\"Port Vila\"],\"r\":\"Oceania\",\"s\":\"Melanesia\",\"area\":12189,\"land\":false,\"cur\":[\"Vanuatu vatu\"],\"lang\":[\"Bislama\",\"English\",\"French\"],\"b\":[]},{\"id\":\"ws\",\"a3\":\"WSM\",\"n\":\"Samoa\",\"cap\":[\"Apia\"],\"r\":\"Oceania\",\"s\":\"Polynesia\",\"area\":2842,\"land\":false,\"cur\":[\"Samoan tālā\"],\"lang\":[\"English\",\"Samoan\"],\"b\":[]},{\"id\":\"ye\",\"a3\":\"YEM\",\"n\":\"Yemen\",\"cap\":[\"Sana'a\"],\"r\":\"Asia\",\"s\":\"Western Asia\",\"area\":527968,\"land\":false,\"cur\":[\"Yemeni rial\"],\"lang\":[\"Arabic\"],\"b\":[\"OMN\",\"SAU\"]},{\"id\":\"za\",\"a3\":\"ZAF\",\"n\":\"South Africa\",\"cap\":[\"Pretoria\",\"Bloemfontein\",\"Cape Town\"],\"r\":\"Africa\",\"s\":\"Southern Africa\",\"area\":1221037,\"land\":false,\"cur\":[\"South African rand\"],\"lang\":[\"Afrikaans\",\"English\",\"Southern Ndebele\",\"Northern Sotho\",\"Southern Sotho\",\"Swazi\",\"Tswana\",\"Tsonga\",\"Venda\",\"Xhosa\",\"Zulu\"],\"b\":[\"BWA\",\"LSO\",\"MOZ\",\"NAM\",\"SWZ\",\"ZWE\"]},{\"id\":\"zm\",\"a3\":\"ZMB\",\"n\":\"Zambia\",\"cap\":[\"Lusaka\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":752612,\"land\":true,\"cur\":[\"Zambian kwacha\"],\"lang\":[\"English\"],\"b\":[\"AGO\",\"BWA\",\"COD\",\"MWI\",\"MOZ\",\"NAM\",\"TZA\",\"ZWE\"]},{\"id\":\"zw\",\"a3\":\"ZWE\",\"n\":\"Zimbabwe\",\"cap\":[\"Harare\"],\"r\":\"Africa\",\"s\":\"Eastern Africa\",\"area\":390757,\"land\":true,\"cur\":[\"Botswana pula\",\"Chinese yuan\",\"Euro\",\"British pound\",\"Indian rupee\",\"Japanese yen\",\"United States dollar\",\"South African rand\",\"Zimbabwean bonds\"],\"lang\":[\"Chibarwe\",\"English\",\"Kalanga\",\"Khoisan\",\"Ndau\",\"Northern Ndebele\",\"Chewa\",\"Shona\",\"Sotho\",\"Tonga\",\"Tswana\",\"Tsonga\",\"Venda\",\"Xhosa\",\"Zimbabwean Sign Language\"],\"b\":[\"BWA\",\"MOZ\",\"ZAF\",\"ZMB\"]}]");
var by3 = new Map(rows.map((c) => [c.a3, c]));
var nearby = (c) => {
	const s = rows.filter((x) => x.s === c.s), r = rows.filter((x) => x.r === c.r);
	return s.length >= 4 ? s : r;
};
var the = (n) => /^(United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Seychelles|Comoros|Solomon|Marshall|Dominican Rep|Czech Rep|Central African|DR Congo|Republic of)/.test(n) ? `the ${n}` : n;
/** "What is the capital of Mexico? Mexico City" is no question at all. */
var gives = (a, b) => a.toLowerCase().includes(b.toLowerCase().slice(0, 5)) || b.toLowerCase().includes(a.toLowerCase().slice(0, 5));
var geo = [
	() => {
		const c = pick(rows);
		return c.cap.length > 1 || gives(c.cap[0], c.n) ? null : {
			cat: "geography",
			text: `What is the capital of ${the(c.n)}?`,
			correct: c.cap[0],
			wrong: others(nearby(c), c, (x) => x.cap[0]),
			difficulty: 2
		};
	},
	() => {
		const c = pick(rows);
		return gives(c.cap[0], c.n) ? null : {
			cat: "geography",
			text: `${c.cap[0]} is the capital of which country?`,
			correct: c.n,
			wrong: others(nearby(c), c, (x) => x.n),
			difficulty: 2
		};
	},
	() => {
		const c = pick(rows.filter((x) => x.b.length > 1)), b = by3.get(pick(c.b));
		if (!b) return null;
		const far = nearby(c).filter((x) => x !== c && !c.b.includes(x.a3));
		return {
			cat: "geography",
			text: `Which of these countries shares a land border with ${the(c.n)}?`,
			correct: b.n,
			wrong: sample(far, 3).map((x) => x.n),
			difficulty: 2
		};
	},
	() => {
		const four = sample(rows.filter((c) => c.area > 2e4), 4).sort((a, b) => b.area - a.area);
		return four[0].area < four[1].area * 1.25 ? null : {
			cat: "geography",
			text: "Which of these countries is the largest by area?",
			correct: four[0].n,
			wrong: four.slice(1).map((x) => x.n),
			difficulty: 1,
			fact: `${four[0].n} covers about ${Math.round(four[0].area).toLocaleString("en")} km².`
		};
	},
	() => {
		const c = pick(rows.filter((x) => x.cur.length === 1)), w = others(rows.filter((x) => x.r === c.r && x.cur.length), c, (x) => x.cur[0]);
		return gives(c.cur[0], c.n) || c.n.split(" ").some((p) => gives(c.cur[0], p)) ? null : {
			cat: "geography",
			text: `What is the official currency of ${the(c.n)}?`,
			correct: c.cur[0],
			wrong: w,
			difficulty: 2
		};
	},
	() => {
		const c = pick(rows.filter((x) => x.land));
		return {
			cat: "geography",
			text: "Which of these countries has no coastline?",
			correct: c.n,
			wrong: sample(rows.filter((x) => !x.land && x.r === c.r), 3).map((x) => x.n),
			difficulty: 2
		};
	}
];
var flag = () => {
	const c = pick(rows);
	return {
		cat: "flags",
		text: "Which country flies this flag?",
		img: `flags/${c.id}.svg`,
		correct: c.n,
		wrong: others(nearby(c), c, (x) => x.n),
		difficulty: 2,
		fact: `${c.n} is in ${c.s}. Its capital is ${c.cap[0]}.`
	};
};
var near = (n, spread) => {
	const s = /* @__PURE__ */ new Set();
	while (s.size < 3) {
		const v = n + (rand(spread) + 1) * pick([-1, 1]);
		if (v > 0 && v !== n) s.add(v);
	}
	return [...s].map(String);
};
var prime = (n) => {
	for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
	return n > 1;
};
var roman = (n) => {
	let s = "";
	for (const [v, r] of [
		[1e3, "M"],
		[900, "CM"],
		[500, "D"],
		[400, "CD"],
		[100, "C"],
		[90, "XC"],
		[50, "L"],
		[40, "XL"],
		[10, "X"],
		[9, "IX"],
		[5, "V"],
		[4, "IV"],
		[1, "I"]
	]) while (n >= v) {
		s += r;
		n -= v;
	}
	return s;
};
var sums = [
	() => {
		const a = 6 + rand(14), b = 6 + rand(14);
		return {
			cat: "maths",
			text: `What is ${a} × ${b}?`,
			correct: `${a * b}`,
			wrong: [
				`${a * b + a}`,
				`${a * b - b}`,
				`${a * b + 10}`,
				`${a * b - 2}`
			],
			difficulty: 1
		};
	},
	() => {
		const p = pick([
			5,
			15,
			20,
			25,
			30,
			40,
			60,
			75
		]), n = 20 * (2 + rand(18));
		return {
			cat: "maths",
			text: `What is ${p}% of ${n}?`,
			correct: `${p * n / 100}`,
			wrong: near(p * n / 100, 14),
			difficulty: 1
		};
	},
	() => {
		const pr = shuffle(Array.from({ length: 90 }, (_, i) => i + 11).filter(prime)), no = shuffle(Array.from({ length: 90 }, (_, i) => i + 11).filter((n) => n % 2 && n % 5 && !prime(n)));
		return {
			cat: "maths",
			text: "Which of these is a prime number?",
			correct: `${pr[0]}`,
			wrong: no.slice(0, 3).map(String)
		};
	},
	() => {
		const n = 40 + rand(1960);
		return {
			cat: "maths",
			text: `What number is ${roman(n)} in Roman numerals?`,
			correct: `${n}`,
			wrong: near(n, 60)
		};
	},
	() => {
		const a = 1 + rand(9), d = 2 + rand(9), k = pick([0, 1]);
		const s = Array.from({ length: 5 }, (_, i) => k ? a * 2 ** i : a + d * i);
		return {
			cat: "maths",
			text: `What comes next? ${s.slice(0, 4).join(", ")}, …`,
			correct: `${s[4]}`,
			wrong: near(s[4], 9),
			difficulty: 1
		};
	},
	() => {
		const n = 11 + rand(15);
		return {
			cat: "maths",
			text: `What is the square root of ${n * n}?`,
			correct: `${n}`,
			wrong: near(n, 4)
		};
	},
	() => {
		const h = 1 + rand(3), m = pick([
			10,
			20,
			25,
			35,
			40,
			50
		]);
		return {
			cat: "maths",
			text: `How many minutes are there in ${h} hour${h > 1 ? "s" : ""} and ${m} minutes?`,
			correct: `${h * 60 + m}`,
			wrong: [
				`${h * 100 + m}`,
				`${h * 60 + m + 10}`,
				`${h * 60 + m - 10}`
			],
			difficulty: 1
		};
	},
	() => {
		const n = 12 + rand(50);
		return {
			cat: "maths",
			text: `What is ${n} in binary?`,
			correct: n.toString(2),
			wrong: [
				n + 1,
				n - 1,
				n + 2
			].map((x) => x.toString(2)),
			difficulty: 3
		};
	}
];
var local = [{
	id: "atlas",
	name: "Pocket Atlas",
	site: "github.com/mledoze/countries",
	licence: "ODbL, flags MIT",
	cats: ["geography", "flags"],
	gap: 5e3,
	offline: true,
	get: async () => [...Array.from({ length: 30 }, () => pick(geo)()), ...Array.from({ length: 20 }, flag)].filter((q) => !!q)
}, {
	id: "sums",
	name: "Number Cruncher",
	site: "Made by our own script",
	licence: "Original",
	cats: ["maths"],
	gap: 15e3,
	offline: true,
	get: async () => Array.from({ length: 20 }, () => pick(sums)())
}];
// collector/http.ts
async function getJson(url, timeout = 2e4) {
	const r = await fetch(url, {
		headers: {
			Accept: "application/json",
			"User-Agent": "trivia-collector/1.0"
		},
		signal: AbortSignal.timeout(timeout)
	});
	if (!r.ok) throw new Error(`HTTP ${r.status}`);
	return r.json();
}
// collector/sources/quizzes.ts
var DIFF = {
	easy: 1,
	medium: 2,
	hard: 3
};
var OTDB = {
	general: [9],
	books: [10],
	film: [11],
	music: [12],
	stage: [13, 26],
	tv: [14, 32],
	games: [15, 16],
	science: [17],
	tech: [18, 30],
	maths: [19],
	myth: [20],
	sports: [21],
	geography: [22],
	history: [23],
	politics: [24],
	art: [25],
	nature: [27],
	motors: [28],
	comics: [29],
	anime: [31]
};
/** Leans towards the shortest categories but reaches them all. Always taking the shortest gets stuck once a site has nothing new for it. */
var needed = (want, have) => {
	const l = want.filter((c) => have.includes(c));
	return l[Math.floor(Math.random() ** 2 * l.length)] ?? have[0];
};
var otdb = {
	id: "opentdb",
	name: "Open Trivia Database",
	site: "opentdb.com",
	licence: "CC BY-SA 4.0",
	gap: 7e3,
	cats: Object.keys(OTDB),
	async get(want) {
		const cat = needed(want, this.cats), ids = OTDB[cat], id = ids[Math.floor(Math.random() * ids.length)];
		for (const n of [30, 10]) {
			const r = await getJson(`https://opentdb.com/api.php?amount=${n}&category=${id}`);
			if (r.response_code === 0) return r.results.map((q) => ({
				cat,
				text: q.question,
				correct: q.correct_answer,
				wrong: q.incorrect_answers,
				difficulty: DIFF[q.difficulty]
			}));
			if (r.response_code !== 1) throw new Error(`opentdb code ${r.response_code}`);
			await new Promise((f) => setTimeout(f, 5500));
		}
		return [];
	}
};
var TTA = {
	general: "general_knowledge",
	history: "history",
	geography: "geography",
	science: "science",
	food: "food_and_drink",
	film: "film_and_tv",
	music: "music",
	books: "arts_and_literature",
	sports: "sport_and_leisure",
	politics: "society_and_culture"
};
var TAGS = [
	[/video_games|gaming/, "games"],
	[/animals|nature|zoology|biology/, "nature"],
	[/astronomy|space|planets/, "space"],
	[/mytholog/, "myth"],
	[/^words$|language|vocabulary|grammar/, "words"],
	[/^tv$|television/, "tv"],
	[/^art$|painting|artists/, "art"],
	[/comics|superhero|cartoon|disney/, "comics"],
	[/theat|musicals|celebrit/, "stage"],
	[/formula_1|^cars$|motor/, "motors"],
	[/technology|computing|internet/, "tech"],
	[/^maths?$|mathematics/, "maths"],
	[/business|brands|companies/, "brands"],
	[/politic|government/, "politics"]
];
var TTA_HOME = Object.fromEntries(Object.entries(TTA).map(([k, v]) => [v, k]));
TTA_HOME.society_and_culture = "general";
var quizzes = [otdb, {
	id: "tta",
	name: "The Trivia API",
	site: "the-trivia-api.com",
	licence: "CC BY-NC 4.0",
	gap: 9e3,
	cats: Object.keys(TTA),
	async get(want) {
		return (await getJson(`https://the-trivia-api.com/v2/questions?limit=50&categories=${TTA[needed(want, this.cats)]}`)).filter((q) => !q.type || q.type === "text_choice").map((q) => {
			const tags = q.tags ?? [];
			return {
				cat: TAGS.find(([re]) => tags.some((t) => re.test(t)))?.[1] ?? TTA_HOME[q.category] ?? "general",
				text: q.question.text ?? q.question,
				correct: q.correctAnswer,
				wrong: q.incorrectAnswers,
				difficulty: DIFF[q.difficulty]
			};
		});
	}
}];
// collector/sources/wiki.ts
var kind = (q, prop, min) => `?item wdt:P31 wd:${q}; wdt:${prop} ?val; wikibase:sitelinks ?n. FILTER(?n > ${min})`;
var TOPICS = [
	{
		cat: "film",
		where: kind("Q11424", "P57", 45),
		ask: (a) => `Who directed the film “${a}”?`,
		back: (b) => `Which of these films was directed by ${b}?`
	},
	{
		cat: "film",
		where: kind("Q11424", "P86", 50),
		ask: (a) => `Who composed the music for the film “${a}”?`
	},
	{
		cat: "books",
		where: kind("Q7725634", "P50", 35),
		ask: (a) => `Who wrote “${a}”?`,
		back: (b) => `Which of these was written by ${b}?`
	},
	{
		cat: "art",
		where: `?item wdt:P31 wd:Q3305213; wdt:P170 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 14)`,
		pic: "Who painted this?",
		ask: (a) => `Who painted “${a}”?`
	},
	{
		cat: "science",
		where: `?item wdt:P31 wd:Q11344; wdt:P246 ?val; wikibase:sitelinks ?n. FILTER(?n > 90)`,
		ask: (a) => `What is the chemical symbol for ${a}?`,
		back: (b) => `Which element has the symbol ${b}?`
	},
	{
		cat: "science",
		where: `?item wdt:P61 ?val; wikibase:sitelinks ?n. ?val wdt:P31 wd:Q5. ?item wdt:P31 wd:Q11344.`,
		ask: (a) => `Who is credited with discovering the element ${a}?`
	},
	{
		cat: "space",
		where: `?item wdt:P31/wdt:P279* wd:Q2537; wdt:P397 ?val; wikibase:sitelinks ?n. FILTER(?n > 35)`,
		ask: (a) => `Which world does the moon ${a} orbit?`
	},
	{
		cat: "space",
		where: `?item wdt:P106 wd:Q11631; wdt:P31 wd:Q5; wdt:P27 ?val; wikibase:sitelinks ?n. FILTER(?n > 40)`,
		ask: (a) => `Which country is the space traveller ${a} from?`
	},
	{
		cat: "music",
		where: `?item wdt:P7937 wd:Q1344; wdt:P86 ?val; wikibase:sitelinks ?n. FILTER(?n > 22)`,
		ask: (a) => `Who composed the opera “${a}”?`,
		back: (b) => `Which of these operas is by ${b}?`
	},
	{
		cat: "stage",
		where: `?item wdt:P7937|wdt:P31 wd:Q2743; wdt:P86 ?val; wikibase:sitelinks ?n. FILTER(?n > 9)`,
		ask: (a) => `Who wrote the music for the musical “${a}”?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q23413; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 28)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q12280; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 12)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q11303; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 30)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q8502; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 55)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q23397; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 55)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "geography",
		where: `?item wdt:P31 wd:Q34038; wdt:P17 ?val; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n > 22)`,
		pic: "Which country was this photo taken in?",
		ask: (a) => `In which country would you find ${a}?`
	},
	{
		cat: "games",
		where: kind("Q7889", "P178", 28),
		ask: (a) => `Which studio developed the video game “${a}”?`,
		back: (b) => `Which of these games was developed by ${b}?`
	},
	{
		cat: "games",
		where: `?item wdt:P31 wd:Q7889; wdt:P577 ?d; wikibase:sitelinks ?n. FILTER(?n > 35) BIND(STR(YEAR(?d)) AS ?val)`,
		ask: (a) => `In what year did the video game “${a}” first come out?`,
		year: true
	},
	{
		cat: "myth",
		where: `?item wdt:P31 wd:Q22989102; wdt:P2925 ?val; wikibase:sitelinks ?n. FILTER(?n > 25)`,
		ask: (a) => `In Greek myth, ${a} is most associated with what?`
	},
	{
		cat: "music",
		where: kind("Q482994", "P175", 28),
		ask: (a) => `Whose album is “${a}”?`,
		back: (b) => `Which of these albums is by ${b}?`
	},
	{
		cat: "music",
		where: `?item wdt:P31 wd:Q5741069; wdt:P495 ?val; wikibase:sitelinks ?n. FILTER(?n > 60)`,
		ask: (a) => `The band ${a} comes from which country?`
	},
	{
		cat: "stage",
		where: `?item wdt:P7937 wd:Q25379; wdt:P50 ?val; wikibase:sitelinks ?n. FILTER(?n > 20)`,
		ask: (a) => `Who wrote the play “${a}”?`
	},
	{
		cat: "comics",
		where: kind("Q1114461", "P170", 22),
		ask: (a) => `Who created the comics character ${a}?`
	},
	{
		cat: "motors",
		where: kind("Q3231690", "P176", 22),
		ask: (a) => `Which company made the ${a}?`
	},
	{
		cat: "sports",
		where: `?item wdt:P31 wd:Q476028; wdt:P115 ?val; wikibase:sitelinks ?n. FILTER(?n > 75)`,
		ask: (a) => `What is the home ground of ${a}?`,
		back: (b) => `Which football club plays home games at ${b}?`
	},
	{
		cat: "politics",
		where: `?val wdt:P31 wd:Q3624078; wdt:P194 ?item. ?item wikibase:sitelinks ?n. FILTER(?n > 25)`,
		ask: (a) => `“${a}” is the legislature of which country?`
	},
	{
		cat: "brands",
		where: kind("Q4830453", "P112", 60),
		ask: (a) => `Who founded ${a}?`
	},
	{
		cat: "brands",
		where: `?item wdt:P31 wd:Q4830453; wdt:P17 ?val; wikibase:sitelinks ?n. FILTER(?n > 70)`,
		ask: (a) => `In which country is ${a} based?`
	},
	{
		cat: "tech",
		where: kind("Q9143", "P178|wdt:P287", 35),
		ask: (a) => `Who developed the programming language ${a}?`
	},
	{
		cat: "tech",
		where: `?item wdt:P31 wd:Q9143; wdt:P571 ?d; wikibase:sitelinks ?n. FILTER(?n > 35) BIND(STR(YEAR(?d)) AS ?val)`,
		ask: (a) => `In what year did the programming language ${a} first appear?`,
		year: true
	},
	{
		cat: "history",
		where: `?item wdt:P31 wd:Q178561; wdt:P585 ?d; wikibase:sitelinks ?n. FILTER(?n > 45 && YEAR(?d) > 0) BIND(STR(YEAR(?d)) AS ?val)`,
		ask: (a) => `In what year did the ${a} take place?`,
		year: true
	}
];
/** Rows are kept for the session so one query feeds many rounds of questions. */
var cache = /* @__PURE__ */ new Map();
async function rowsFor(t) {
	const old = cache.get(t);
	if (old) return old;
	const val = /BIND\(STR|P246 \?val/.test(t.where);
	const q = `SELECT ?item ?itemLabel ?val ?valLabel ?n${t.pic ? " ?img" : ""} WHERE { { SELECT DISTINCT ?item ?val ?n${t.pic ? " ?img" : ""} WHERE { ${t.where} } LIMIT 700 } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
	const r = await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, 45e3);
	const seen = /* @__PURE__ */ new Map();
	for (const b of r.results.bindings) {
		const a = b.itemLabel?.value, v = land((val ? b.val?.value : b.valLabel?.value) ?? ""), id = b.item.value;
		if (!a || !v || /^Q\d+$/.test(a) || /^Q\d+$/.test(v)) continue;
		const had = seen.get(id);
		if (had) {
			if (had.b !== v) {
				if (t.year) had.b = String(Math.min(+had.b, +v));
				else had.many = true;
			}
			continue;
		}
		const img = b.img?.value;
		seen.set(id, {
			a: a.replace(/ \([^)]*\)$/, ""),
			b: v,
			n: +b.n.value,
			img: img && img.replace(/^http:/, "https:") + "?width=640"
		});
	}
	const rows = [...seen.values()].filter((x) => !x.many);
	if (rows.length >= 8) cache.set(t, rows);
	return rows;
}
/** True when any telling word of the answer already appears in the question. */
var leaks = (q, a) => {
	const t = q.toLowerCase();
	return a.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.length > 3 && t.includes(w));
};
/** Wikidata mixes states, their past names and their parts. One name each, or "England" ends up wrong beside "United Kingdom". */
var LANDS = [
	[/^(England|Scotland|Wales|Northern Ireland|Kingdom of (England|Great Britain|Scotland)|United Kingdom.*)$/, "United Kingdom"],
	[/^People's Republic of China$/, "China"],
	[/^(Soviet Union|Russian Empire|Russian SFSR|Russian Soviet.*)$/, "Russia"],
	[/^(West Germany|East Germany|German (Reich|Empire|Democratic Republic)|Nazi Germany)$/, "Germany"],
	[/^Kingdom of (the Netherlands|Denmark|Italy)$/, "$1"]
];
var land = (v) => {
	for (const [re, to] of LANDS) if (re.test(v)) return v.replace(re, to).replace(/^the /, "");
	return v;
};
var Cap = (t, v) => t.cat === "science" || t.cat === "myth" ? v[0].toUpperCase() + v.slice(1) : v;
function askFrom(t, rows, n = 24) {
	const top = Math.max(...rows.map((r) => r.n), 1);
	return sample(rows, n).map((r) => {
		const difficulty = r.n > top * .55 ? 1 : r.n > top * .3 ? 2 : 3;
		if (t.pic && r.img && Math.random() < .6) return {
			cat: t.cat,
			text: t.pic,
			img: r.img,
			correct: r.b,
			wrong: others(rows, r, (x) => x.b),
			difficulty,
			fact: `This is ${r.a}.`
		};
		if (t.back && Math.random() < .4) return leaks(t.back(r.b), r.a) ? null : {
			cat: t.cat,
			text: t.back(r.b),
			correct: Cap(t, r.a),
			wrong: others(rows.filter((x) => x.b !== r.b), r, (x) => Cap(t, x.a)),
			difficulty
		};
		if (!t.ask) return null;
		const text = t.ask(r.a);
		return leaks(text, r.b) ? null : {
			cat: t.cat,
			text,
			correct: Cap(t, r.b),
			wrong: t.year ? yearsNear(+r.b) : others(rows, r, (x) => Cap(t, x.b)),
			difficulty
		};
	}).filter((q) => !!q);
}
var wikidata = {
	id: "wikidata",
	name: "Wikidata",
	site: "wikidata.org",
	licence: "CC0",
	gap: 12e3,
	cats: [...new Set(TOPICS.map((t) => t.cat))],
	async get(want) {
		const cat = pick(want.filter((c) => this.cats.includes(c)).slice(0, 12)) ?? pick(this.cats);
		const t = pick(TOPICS.filter((x) => x.cat === cat)), rows = await rowsFor(t);
		return rows.length < 6 ? [] : askFrom(t, rows);
	}
};
var cap = (s) => s[0].toUpperCase() + s.slice(1);
var pad = (n) => String(n).padStart(2, "0");
var onThisDay = {
	id: "otd",
	name: "Wikipedia: On this day",
	site: "en.wikipedia.org",
	licence: "CC BY-SA 4.0",
	gap: 2e4,
	cats: ["history"],
	async get() {
		const d = Math.random() < .35 ? /* @__PURE__ */ new Date() : new Date(2024, 0, 1 + rand(366));
		const r = await getJson(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`);
		const on = d.toLocaleDateString("en-GB", {
			day: "numeric",
			month: "long"
		});
		return (r.selected ?? []).filter((e) => e.year > 0 && e.text.length < 180 && !GRIM.test(e.text) && !/\b1\d{3}\b|\b20\d\d\b/.test(e.text)).map((e) => ({
			cat: "history",
			text: `In what year did this happen? ${cap(tidyDay(e.text))}`,
			correct: String(e.year),
			wrong: yearsNear(e.year),
			difficulty: e.year > 1900 ? 2 : 3,
			fact: `It happened on ${on}, ${e.year}.`
		}));
	}
};
var tidyDay = (s) => s.replace(/\s*\((pictured|[^)]*pictured|[^)]*shown)\)/gi, "");
/** What people are reading about right now. This is what keeps the "Trending now" category current. */
var trending = {
	id: "trending",
	name: "Wikipedia: most read",
	site: "en.wikipedia.org",
	licence: "CC BY-SA 4.0",
	gap: 6e4,
	cats: ["news"],
	async get() {
		const d = /* @__PURE__ */ new Date(Date.now() - rand(10) * 864e5);
		return fromMostRead((await getJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`)).mostread?.articles ?? []);
	}
};
var GRIM = /murder|killer|kill|shoot|rape|sex|porn|terror|suicide|massacre|abuse|traffick|death|died|crash|attack|bomb|genocid|hostage|execut|assassin|sank|lynch/i;
function fromMostRead(list) {
	const ok = list.map((a) => ({
		t: a.titles?.normalized ?? a.normalizedtitle ?? a.title,
		d: a.description,
		x: a.extract ?? "",
		img: a.thumbnail?.source
	})).filter((a) => a.t && a.d && a.d.length > 12 && !/–\s?20\d\d\)/.test(a.d) && !/^(Deaths in|List of|Wikipedia|Main Page|Special|\d{4})/.test(a.t) && !GRIM.test(a.t + a.d + a.x) && !/disambiguation|topics referred/i.test(a.d));
	const type = (d) => /\((born|\d{4}[–-]\d{4}\))|(actor|actress|singer|rapper|musician|politician|footballer|player|businessm|born)/.test(d) ? "p" : /(film|series|television|season)/.test(d) ? "s" : "o";
	return ok.filter((a) => ok.filter((o) => type(o.d) === type(a.d)).length > 3 && !a.t.toLowerCase().split(/[^\p{L}]+/u).some((w) => w.length > 3 && a.d.toLowerCase().includes(w))).map((a) => {
		const like = ok.filter((o) => type(o.d) === type(a.d) && o.d !== a.d);
		return {
			cat: "news",
			text: `Lots of people are looking this up. Who or what is it? “${cap(a.d)}”`,
			correct: a.t,
			wrong: others([a, ...like], a, (o) => o.t),
			fact: a.x.split(/(?<=[a-z)]\.)\s/)[0],
			difficulty: 2
		};
	});
}
var wiki = [
	wikidata,
	onThisDay,
	trending
];
// collector/sources/media.ts
var title = (s) => s.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
var poke = {
	id: "pokeapi",
	name: "PokéAPI",
	site: "pokeapi.co",
	licence: "Free API",
	gap: 15e3,
	cats: ["pokemon"],
	async get() {
		const from = 1 + rand(1e3), ids = sample(Array.from({ length: 25 }, (_, i) => from + i), 7);
		const mons = (await Promise.allSettled(ids.map((i) => getJson(`https://pokeapi.co/api/v2/pokemon/${i}`)))).flatMap((r) => r.status === "fulfilled" ? [r.value] : []).map((p) => ({
			name: title(p.species?.name ?? p.name),
			types: p.types.map((t) => title(t.type.name)),
			img: p.sprites?.other?.["official-artwork"]?.front_default,
			h: p.height,
			w: p.weight
		}));
		const TYPES = [
			"Fire",
			"Water",
			"Grass",
			"Electric",
			"Psychic",
			"Ice",
			"Dragon",
			"Dark",
			"Fairy",
			"Fighting",
			"Flying",
			"Poison",
			"Ground",
			"Rock",
			"Bug",
			"Ghost",
			"Steel",
			"Normal"
		];
		return mons.flatMap((m) => {
			const out = [];
			if (m.img) out.push({
				cat: "pokemon",
				text: "Who’s this Pokémon?",
				img: m.img,
				correct: m.name,
				wrong: others(mons, m, (x) => x.name),
				difficulty: 2,
				fact: `${m.name} is ${m.types.join(" and ")} type.`
			});
			out.push({
				cat: "pokemon",
				text: `What type is ${m.name}?`,
				correct: m.types.join(" / "),
				wrong: sample(TYPES.filter((t) => !m.types.includes(t)), 3).map((t, i) => m.types.length > 1 ? `${t} / ${m.types[i % 2]}` : t),
				difficulty: 2
			});
			return out;
		});
	}
};
/** Too common to be a clue, or a fair wrong answer */
var PANTRY = /salt|water|oil|pepper|sugar|\bice\b|flour|butter|garlic|onion/i;
var CUISINE = { Unknown: "" };
var food = (id, name, host, key) => ({
	id,
	name,
	site: host.replace("www.", ""),
	licence: "Free API",
	gap: 15e3,
	cats: ["food"],
	async get() {
		const got = (await Promise.allSettled(Array.from({ length: 7 }, () => getJson(`https://${host}/api/json/v1/1/random.php`)))).flatMap((r) => r.status === "fulfilled" && r.value[key]?.[0] ? [r.value[key][0]] : []);
		const N = key === "meals" ? "strMeal" : "strDrink", P = N + "Thumb";
		const ing = (m) => Array.from({ length: 20 }, (_, i) => (m[`strIngredient${i + 1}`] ?? "").trim()).filter(Boolean);
		const everything = got.flatMap(ing), adj = [
			"Italian",
			"French",
			"Japanese",
			"Mexican",
			"Indian",
			"Thai",
			"British",
			"Moroccan",
			"Greek",
			"Spanish",
			"Turkish",
			"Vietnamese",
			"Jamaican",
			"Polish"
		], lands = [
			"Italy",
			"France",
			"Japan",
			"Mexico",
			"India",
			"Thailand",
			"Morocco",
			"Greece",
			"Spain",
			"Turkey",
			"Vietnam",
			"Jamaica",
			"Poland",
			"United States",
			"Portugal"
		];
		return got.flatMap((m) => {
			const mine = ing(m), low = mine.map((s) => s.toLowerCase()), n = m[N], out = [];
			out.push({
				cat: "food",
				text: key === "meals" ? "What’s this dish?" : "Which drink is this?",
				img: m[P],
				correct: n,
				wrong: others(got, m, (x) => x[N]),
				difficulty: 2,
				fact: `It’s made with ${mine.slice(0, 4).join(", ").toLowerCase()} and more.`
			});
			const star = mine.find((i) => !n.toLowerCase().includes(i.toLowerCase().split(" ").pop()) && !PANTRY.test(i));
			if (star) out.push({
				cat: "food",
				text: `Which of these goes into ${/^[aeiou]/i.test(n) ? "an" : "a"} ${n}?`,
				correct: star,
				wrong: sample(everything.filter((i) => !PANTRY.test(i) && !low.some((l) => l.includes(i.toLowerCase()) || i.toLowerCase().includes(l))), 6),
				difficulty: 2
			});
			const area = m.strArea;
			if (area && !(area in CUISINE) && !n.includes(area)) {
				const word = adj.includes(area) || /(ish|ese|an|ch|Filipino|Greek|Thai|Dutch)$/.test(area) && !/(Japan|Sudan|Pakistan|Iran|Oman|Jordan)$/.test(area);
				out.push({
					cat: "food",
					text: word ? `${n} belongs to which cuisine?` : `Which country is the dish ${n} from?`,
					correct: area,
					wrong: sample((word ? adj : lands).filter((a) => a !== area), 3),
					difficulty: 2
				});
			}
			return out;
		});
	}
});
var strip = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
var tvmaze = {
	id: "tvmaze",
	name: "TVmaze",
	site: "tvmaze.com",
	licence: "CC BY-SA 4.0",
	gap: 15e3,
	cats: ["tv"],
	async get() {
		const good = (await getJson(`https://api.tvmaze.com/shows?page=${pick([
			0,
			0,
			0,
			1,
			1,
			2,
			3
		])}`, 4e4)).filter((s) => s.weight > 80 && s.language === "English" && s.premiered && s.summary);
		const plot = (s) => {
			const t = strip(s.summary).split(/(?<=\w\w[.!?])\s/).slice(0, 2).join(" ");
			return t.length < 185 ? t : "";
		};
		return sample(good, 26).flatMap((s) => {
			const out = [], net = s.network?.name ?? s.webChannel?.name, y = +s.premiered.slice(0, 4), p = plot(s);
			if (p && !p.toLowerCase().includes(s.name.toLowerCase())) out.push({
				cat: "tv",
				text: `Which show is this? ${p}`,
				correct: s.name,
				wrong: others(good, s, (x) => x.name),
				difficulty: 2
			});
			else if (net && Math.random() < .5) out.push({
				cat: "tv",
				text: `Which channel or service first aired “${s.name}”?`,
				correct: net,
				wrong: others(good, s, (x) => x.network?.name ?? x.webChannel?.name ?? ""),
				difficulty: 3
			});
			else out.push({
				cat: "tv",
				text: `In what year did “${s.name}” first air?`,
				correct: String(y),
				wrong: yearsNear(y),
				difficulty: 2
			});
			return out;
		});
	}
};
var inat = {
	id: "inat",
	name: "iNaturalist",
	site: "inaturalist.org",
	licence: "Photos CC0 or CC BY",
	gap: 2e4,
	cats: ["nature"],
	async get() {
		const r = await getJson(`https://api.inaturalist.org/v1/observations?photo_license=cc0,cc-by&quality_grade=research&popular=true&photos=true&iconic_taxa=${pick([
			"Mammalia",
			"Aves",
			"Reptilia",
			"Amphibia",
			"Actinopterygii",
			"Insecta",
			"Mammalia",
			"Aves"
		])}&per_page=60&page=${1 + rand(8)}&locale=en`);
		const seen = /* @__PURE__ */ new Map();
		for (const o of r.results ?? []) if (o.taxon?.preferred_common_name && o.photos?.[0]) seen.set(o.taxon.preferred_common_name, o);
		const rows = [...seen.values()], nm = (o) => title(o.taxon.preferred_common_name.toLowerCase().replace(/ /g, "-")).replace(/-/g, " ");
		return rows.length < 4 ? [] : rows.slice(0, 20).map((o) => ({
			cat: "nature",
			text: "What animal is this?",
			img: o.photos[0].url.replace("/square.", "/medium."),
			correct: nm(o),
			wrong: others(rows, o, nm),
			difficulty: 2,
			fact: `${nm(o)} (${o.taxon.name}). Photo ${o.photos[0].attribution ?? ""}`
		}));
	}
};
var jikan = {
	id: "jikan",
	name: "Jikan",
	site: "jikan.moe",
	licence: "Free API, data from MyAnimeList",
	gap: 15e3,
	cats: ["anime"],
	async get() {
		const kind = pick([
			"anime",
			"anime",
			"manga"
		]);
		const r = await getJson(`https://api.jikan.moe/v4/top/${kind}?filter=bypopularity&sfw=true&page=${1 + rand(8)}`);
		const nm = (a) => a.title_english ?? a.title, rows = r.data;
		return rows.flatMap((a) => {
			const who = a.studios?.[0]?.name ?? a.authors?.[0]?.name.split(", ").reverse().join(" "), y = a.year ?? a.published?.prop?.from?.year, img = a.images?.jpg?.image_url;
			const out = [];
			if (who) out.push({
				cat: "anime",
				text: kind === "anime" ? `Which studio made the anime “${nm(a)}”?` : `Who created the manga “${nm(a)}”?`,
				correct: who,
				wrong: others(rows, a, (x) => x.studios?.[0]?.name ?? x.authors?.[0]?.name.split(", ").reverse().join(" ") ?? ""),
				difficulty: 3
			});
			if (y) out.push({
				cat: "anime",
				text: `In what year did “${nm(a)}” begin?`,
				img,
				correct: String(y),
				wrong: yearsNear(y),
				difficulty: 2
			});
			return out;
		});
	}
};
var f1 = {
	id: "f1",
	name: "Jolpica F1",
	site: "jolpi.ca",
	licence: "Free API",
	gap: 2e4,
	cats: ["motors", "sports"],
	async get() {
		const y = 1980 + rand((/* @__PURE__ */ new Date()).getFullYear() - 1980);
		const rows = ((await getJson(`https://api.jolpi.ca/ergast/f1/${y}/results/1.json?limit=40`)).MRData?.RaceTable?.Races ?? []).map((x) => ({
			race: x.raceName,
			track: x.Circuit.circuitName,
			land: x.Circuit.Location.country,
			who: `${x.Results[0].Driver.givenName} ${x.Results[0].Driver.familyName}`,
			team: x.Results[0].Constructor.name
		}));
		const drivers = [
			"Lewis Hamilton",
			"Ayrton Senna",
			"Alain Prost",
			"Michael Schumacher",
			"Nigel Mansell",
			"Fernando Alonso",
			"Max Verstappen",
			"Damon Hill",
			"Mika Häkkinen",
			"Niki Lauda"
		];
		return rows.flatMap((x) => [{
			cat: "motors",
			text: `Who won the ${y} ${x.race} in Formula 1?`,
			correct: x.who,
			wrong: [...others(rows, x, (z) => z.who), ...sample(drivers, 5)].slice(0, 6),
			difficulty: 3,
			fact: `They were driving for ${x.team}.`
		}, {
			cat: "motors",
			text: `${x.track} is a race track in which country?`,
			correct: x.land,
			wrong: others(rows, x, (z) => z.land),
			difficulty: 2
		}]);
	}
};
var PAINTERS = [
	"Vincent van Gogh",
	"Claude Monet",
	"Rembrandt",
	"Katsushika Hokusai",
	"Edgar Degas",
	"Paul Cézanne",
	"Francisco Goya",
	"Mary Cassatt",
	"Georges Seurat",
	"Pierre-Auguste Renoir",
	"Winslow Homer",
	"Berthe Morisot",
	"Utagawa Hiroshige",
	"Édouard Manet",
	"Paul Gauguin",
	"El Greco"
];
var met = {
	id: "met",
	name: "The Met",
	site: "metmuseum.org",
	licence: "CC0",
	gap: 25e3,
	cats: ["art"],
	async get() {
		const who = sample(PAINTERS, 1)[0];
		const s = await getJson(`https://collectionapi.metmuseum.org/public/collection/v1/search?artistOrCulture=true&hasImages=true&isPublicDomain=true&q=${encodeURIComponent(who)}`);
		const last = who.split(" ").pop();
		return (await Promise.allSettled(sample((s.objectIDs ?? []).slice(0, 80), 6).map((i) => getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${i}`)))).flatMap((r) => r.status === "fulfilled" ? [r.value] : []).filter((o) => o.primaryImageSmall && o.isPublicDomain && o.artistDisplayName?.includes(last)).map((o) => ({
			cat: "art",
			text: "Whose work is this?",
			img: encodeURI(decodeURI(o.primaryImageSmall)),
			correct: who,
			wrong: sample(PAINTERS.filter((p) => p !== who), 3),
			difficulty: 2,
			fact: `“${o.title}”, ${o.objectDate}. The Metropolitan Museum of Art.`
		}));
	}
};
var artic = {
	id: "artic",
	name: "Art Institute of Chicago",
	site: "artic.edu",
	licence: "CC0",
	gap: 25e3,
	cats: ["art"],
	async get() {
		const rows = ((await getJson(`https://api.artic.edu/api/v1/artworks/search?query[term][is_public_domain]=true&fields=title,artist_title,image_id,date_display,artwork_type_title&limit=60&page=${1 + rand(12)}`)).data ?? []).filter((a) => a.image_id && a.artist_title?.includes(" "));
		return rows.slice(0, 16).map((a) => ({
			cat: "art",
			text: "Who made this artwork?",
			img: `https://www.artic.edu/iiif/2/${a.image_id}/full/600,/0/default.jpg`,
			correct: a.artist_title,
			wrong: others(rows, a, (x) => x.artist_title),
			difficulty: 3,
			fact: `“${a.title}”, ${a.date_display}. Art Institute of Chicago.`
		}));
	}
};
var ARTISTS = "Queen,ABBA,Beyoncé,Michael Jackson,Madonna,Taylor Swift,The Beatles,Elton John,Rihanna,Coldplay,Adele,Bruno Mars,Prince,Whitney Houston,David Bowie,Fleetwood Mac,Dua Lipa,Lady Gaga,Stevie Wonder,Oasis,Nirvana,Katy Perry,U2,Ed Sheeran,Billie Eilish,Daft Punk,The Weeknd,Kylie Minogue,Bon Jovi,AC/DC,Eurythmics,Blondie,Gorillaz,The Killers,Harry Styles,Olivia Rodrigo,Britney Spears,Spice Girls,Backstreet Boys,Green Day,Linkin Park,Earth Wind & Fire,Dolly Parton,Johnny Cash,Shania Twain,Bob Marley,OutKast,Eminem,Shakira,Tears for Fears,a-ha,Toto,Journey,The Police,Aretha Franklin,Amy Winehouse,Sabrina Carpenter,Chappell Roan,Kendrick Lamar,Tina Turner,The Cure".split(",");
var itunes = {
	id: "itunes",
	name: "iTunes previews",
	site: "itunes.apple.com",
	licence: "Previews courtesy of iTunes",
	gap: 2e4,
	cats: ["tunes"],
	async get() {
		const who = sample(ARTISTS, 1)[0];
		return fromSongs(who, (await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=30&explicit=No&term=${encodeURIComponent(who)}`)).results ?? []);
	}
};
function fromSongs(who, list) {
	const clean = (s) => s.replace(/\s*[([].*$|\s+-\s+.*$/g, "").trim();
	const rows = list.filter((s) => s.previewUrl && s.trackExplicitness !== "explicit" && s.artistName.toLowerCase().includes(who.toLowerCase())).map((s) => ({
		t: clean(s.trackName),
		u: s.previewUrl,
		y: s.releaseDate?.slice(0, 4)
	}));
	const uniq = [...new Map(rows.map((x) => [x.t.toLowerCase(), x])).values()].filter((x) => x.t);
	return uniq.slice(0, 10).map((x, i) => i % 2 ? {
		cat: "tunes",
		text: "Who is performing this song?",
		audio: x.u,
		correct: who,
		wrong: sample(ARTISTS.filter((a) => a !== who), 3),
		difficulty: 1,
		fact: `That was “${x.t}”.`
	} : {
		cat: "tunes",
		text: `Which ${who} song is this?`,
		audio: x.u,
		correct: x.t,
		wrong: others(uniq, x, (z) => z.t),
		difficulty: 2
	});
}
var WORDS = "ephemeral gregarious lugubrious mellifluous obfuscate quixotic sanguine taciturn ubiquitous vociferous zealous aplomb bucolic capricious debonair effervescent flabbergast garrulous halcyon idyllic juxtapose kerfuffle languid maverick nefarious opulent petrichor querulous raconteur serendipity truculent umbrage verbose whimsical xenial yearning zenith abscond brusque cajole dearth ebullient furtive gauche harangue imbibe jocular lithe meander nonchalant ostentatious placate quagmire rambunctious surreptitious tenacious unctuous vex wanton astute banal candid diligent eloquent frugal gullible haughty impeccable jubilant kindle lucid mundane novice ominous pensive resilient scrutinize tranquil unkempt vivid weary amble bamboozle cantankerous discombobulate".split(" ");
var media = [
	poke,
	food("mealdb", "TheMealDB", "www.themealdb.com", "meals"),
	food("cocktaildb", "TheCocktailDB", "www.thecocktaildb.com", "drinks"),
	tvmaze,
	inat,
	jikan,
	f1,
	met,
	artic,
	itunes,
	{
		id: "dict",
		name: "Free Dictionary",
		site: "dictionaryapi.dev",
		licence: "CC BY-SA 3.0, from Wiktionary",
		gap: 2e4,
		cats: ["words"],
		async get() {
			const all = await Promise.allSettled(sample(WORDS, 6).map((w) => getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${w}`))), got = all.flatMap((r) => r.status === "fulfilled" && r.value[0] ? [r.value[0]] : []);
			if (!got.length) throw all[0].reason ?? /* @__PURE__ */ new Error("no entries");
			return got.flatMap((e) => {
				const def = (e.meanings?.[0])?.definitions?.[0]?.definition;
				if (!def || def.length > 150 || def.toLowerCase().includes(e.word.slice(0, 5))) return [];
				return [{
					cat: "words",
					text: `Which word means this? “${def}”`,
					correct: e.word,
					wrong: sample(WORDS.filter((w) => w !== e.word), 3),
					difficulty: 2
				}];
			});
		}
	},
	{
		id: "sportsdb",
		name: "TheSportsDB",
		site: "thesportsdb.com",
		licence: "Free API",
		gap: 25e3,
		cats: ["sports"],
		async get() {
			const lg = pick([
				"English Premier League",
				"NBA",
				"NFL",
				"NHL",
				"MLB",
				"Spanish La Liga",
				"Italian Serie A",
				"German Bundesliga"
			]);
			const rows = (await getJson(`https://www.thesportsdb.com/api/v1/json/3/search_all_teams.php?l=${encodeURIComponent(lg)}`)).teams ?? [];
			return rows.flatMap((t) => {
				const out = [];
				if (t.strStadium && !t.strStadium.includes(t.strTeam.split(" ")[0])) out.push({
					cat: "sports",
					text: `Which team plays its home games at ${t.strStadium}?`,
					correct: t.strTeam,
					wrong: others(rows, t, (x) => x.strTeam),
					difficulty: 2
				});
				const y = +t.intFormedYear;
				if (y > 1800) out.push({
					cat: "sports",
					text: `In what year was the team ${t.strTeam} formed?`,
					correct: `${y}`,
					wrong: yearsNear(y),
					difficulty: 3
				});
				return out;
			});
		}
	}
];
// collector/sources/index.ts
var SOURCES = [
	...local,
	...quizzes,
	...wiki,
	...media
];
var ALL_CATS = Object.keys({
	general: ["General knowledge", "#E4572E"],
	history: ["History", "#8C4A2F"],
	geography: ["Geography", "#1C7C7D"],
	flags: ["Flags", "#C2334D"],
	science: ["Science", "#2F7D4F"],
	space: ["Space", "#27316B"],
	nature: ["Animals & nature", "#4E7F2A"],
	food: ["Food & drink", "#C75B12"],
	film: ["Film", "#A3263A"],
	tv: ["TV", "#2A6FA8"],
	music: ["Music", "#B03A78"],
	tunes: ["Name that tune", "#7A3B8F"],
	books: ["Books", "#5B5A2B"],
	art: ["Art", "#B5472F"],
	sports: ["Sport", "#0F7A5C"],
	motors: ["Cars & racing", "#45525E"],
	games: ["Video games", "#3D55A5"],
	anime: ["Anime & manga", "#C43E63"],
	pokemon: ["Pokémon", "#B8322A"],
	tech: ["Computers & tech", "#2B6777"],
	maths: ["Numbers", "#8A5A00"],
	myth: ["Myths & legends", "#6B4A8E"],
	words: ["Words", "#34695B"],
	politics: ["Politics", "#4B4F73"],
	stage: ["Stage & celebrity", "#A8325E"],
	comics: ["Comics & cartoons", "#1F72B8"],
	news: ["Trending now", "#D14B1F"],
	brands: ["Brands & business", "#546A2F"]
});
// src/questions/shared.ts
/** Day 0 of the daily challenge */
var DAY_ONE = Date.UTC(2026, 11, 30) / 864e5;
// collector/fit.ts
var CRUDE = /\b(porn\w*|fuck\w*|brainfuck|\w*shit|bitch\w*|nipples?|orgasms?|sluts?|slutty|whores?|blow ?jobs?|raped?|hentai|penis|boobs?|cunt|sexual\w*|genitals?|venereology|orgy)\b/i;
/** The last word on what gets in, whatever the source. Also applied to what is already there, so a new rule cleans up behind itself. */
function fit(q) {
	if (CRUDE.test([
		q.text,
		...q.answers,
		q.fact ?? ""
	].join(" "))) return false;
	if (q.source === "artic" && q.answers.some((a) => !a.includes(" "))) return false;
	if (q.source === "mealdb" && /^Which country is the dish/.test(q.text) && [
		"Filipino",
		"Argentine",
		"Emirati",
		"Kiwi",
		"Greek",
		"Thai",
		"Dutch"
	].includes(q.answers[q.correct])) return false;
	const goes = q.text.match(/^Which of these goes into an? (.+)\?$/);
	if (goes) {
		const n = goes[1].toLowerCase();
		if (q.answers[q.correct].toLowerCase().split(/[^\p{L}]+/u).some((w) => w.length > 3 && n.includes(w.replace(/e?s$/, "")))) return false;
	}
	if (q.source === "trending" && /\((born|\d{4}[–-]\d{4}\))/.test(q.text)) return q.answers.every((a) => !/\d|\b(film|series|season|game|album|life of|Part|Doctor Doom)\b/i.test(a));
	return true;
}
// collector/store.ts
/** Files kept per category; past this the oldest make way. News goes stale quickly, so it keeps few. */
var FILES = (c) => c === "news" ? 4 : 30;
var key = (q) => q.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") + (q.img ?? q.audio ?? "") + (/^(which|what) (of these|comes|country flies)/i.test(q.text) ? q.answers[q.correct] : "");
/** One question per line, so each update only touches the lines it adds. */
var lines = (l) => "[\n" + l.map((q) => JSON.stringify(q)).join(",\n") + "\n]\n";
var Store = class {
	dir;
	index;
	last = /* @__PURE__ */ new Map();
	ids = /* @__PURE__ */ new Set();
	keys = /* @__PURE__ */ new Set();
	touched = /* @__PURE__ */ new Set();
	added = 0;
	removed = 0;
	constructor(dir) {
		this.dir = dir;
		const f = path.join(dir, "index.json");
		this.index = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {
			v: 1,
			updated: 0,
			total: 0,
			cats: {},
			sources: [],
			latest: [],
			log: [],
			daily: -1
		};
		for (const c of ALL_CATS) {
			const x = this.index.cats[c];
			if (x) for (let n = x.from; n <= x.to; n++) {
				const was = this.read(`q/${c}/${n}.json`), l = was.filter(fit);
				was.forEach((q) => this.know(q));
				if (l.length < was.length) {
					x.n -= was.length - l.length;
					this.removed += was.length - l.length;
					this.write(`q/${c}/${n}.json`, lines(l));
				}
				l.forEach((q) => this.know(q));
				if (n === x.to) this.last.set(c, l);
			}
		}
		for (let n = 0; n <= this.index.daily; n++) this.read(`daily/${n}.json`).forEach((q) => this.reserve(q));
	}
	/** Nothing in a daily challenge also turns up in ordinary games, except flags: there are only so many countries. */
	reserve(q) {
		if (q.cat !== "flags") this.know(q);
	}
	read(f) {
		return JSON.parse(fs.readFileSync(path.join(this.dir, f), "utf8"));
	}
	write(f, s) {
		const p = path.join(this.dir, f);
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, s);
	}
	know(q) {
		this.ids.add(q.id);
		this.keys.add(key(q));
	}
	count(c) {
		return this.index.cats[c]?.n ?? 0;
	}
	/** Least stocked first */
	want() {
		return shuffle(ALL_CATS).sort((a, b) => Math.floor(this.count(a) / 40) - Math.floor(this.count(b) / 40));
	}
	add(list) {
		let n = 0;
		for (const q of list) {
			if (this.ids.has(q.id) || this.keys.has(key(q)) || !fit(q)) continue;
			this.know(q);
			const c = this.index.cats[q.cat] ??= {
				from: 0,
				to: 0,
				n: 0
			};
			let l = this.last.get(q.cat) ?? [];
			if (l.length >= 200) {
				this.flush(q.cat);
				c.to++;
				l = [];
			}
			l.push(q);
			this.last.set(q.cat, l);
			this.touched.add(q.cat);
			c.n++;
			n++;
			this.index.latest = [{
				cat: q.cat,
				source: q.source
			}, ...this.index.latest].slice(0, 12);
			if (c.to - c.from + 1 > FILES(q.cat)) {
				const f = `q/${q.cat}/${c.from}.json`;
				c.n -= this.read(f).length;
				fs.rmSync(path.join(this.dir, f));
				c.from++;
			}
		}
		this.added += n;
		return n;
	}
	/** Fixes a day for good. Days are only ever added at the end, because phones must agree on them. */
	addDay(qs) {
		qs.forEach((q) => this.reserve(q));
		this.write(`daily/${++this.index.daily}.json`, lines(qs));
	}
	get daysAhead() {
		return this.index.daily + DAY_ONE - Math.floor(Date.now() / 864e5);
	}
	/** Picks tomorrow's questions out of a fresh batch, before they reach the open collection. Returns what it did not use. */
	planDays(pool, ahead = 60) {
		const by = /* @__PURE__ */ new Map(), rest = [];
		for (const q of shuffle(pool)) {
			if (this.ids.has(q.id) || this.keys.has(key(q)) || !fit(q)) continue;
			if (q.img?.startsWith("http") || q.audio || q.cat === "news" || q.answers.length !== 4) rest.push(q);
			else by.set(q.cat, [...by.get(q.cat) ?? [], q]);
		}
		while (this.daysAhead < ahead) {
			const cats = shuffle([...by.keys()].filter((c) => by.get(c).length)).sort((a, b) => by.get(b).length - by.get(a).length).slice(0, 10);
			if (cats.length < 10) break;
			this.addDay(cats.map((c) => by.get(c).pop()).sort((a, b) => a.difficulty - b.difficulty));
		}
		return [...rest, ...[...by.values()].flat()];
	}
	flush(c) {
		this.write(`q/${c}/${this.index.cats[c].to}.json`, lines(this.last.get(c)));
	}
	save(ran = {}) {
		for (const c of this.touched) this.flush(c);
		this.touched.clear();
		const now = Date.now(), old = new Map(this.index.sources.map((s) => [s.id, s]));
		this.index.sources = SOURCES.map((s) => {
			const o = old.get(s.id), r = ran[s.id];
			return {
				id: s.id,
				name: s.name,
				site: s.site,
				licence: s.licence,
				count: (o?.count ?? 0) + (r?.added ?? 0),
				last: r?.ok ? now : o?.last ?? 0
			};
		});
		this.index.total = ALL_CATS.reduce((n, c) => n + this.count(c), 0);
		this.index.log = [...this.index.log.filter((l) => now - l[0] < 864e5), ...this.added ? [[now, this.added]] : []];
		this.index.updated = now;
		this.added = 0;
		this.write("index.json", JSON.stringify(this.index, null, 1) + "\n");
	}
};
// collector/collect.ts
var minutes = +(process.argv[2] ?? 8), store = new Store(process.argv[3] ?? "."), end = Date.now() + minutes * 6e4;
var ran = {};
var held = [];
await Promise.all(SOURCES.map(async (s) => {
	const r = {
		added: 0,
		ok: false
	};
	ran[s.id] = r;
	let fails = 0, dry = 0, why = "", go = 0;
	while (Date.now() < end && fails < 3 && dry < 15 && !(s.offline && go++ >= 4)) {
		try {
			let list = (await s.get(store.want())).map((x) => make(x, s.id)).filter((q) => !!q);
			if (store.daysAhead < 60) {
				held.push(...list);
				if (held.length > 400) {
					list = store.planDays(held);
					held = [];
				} else list = [];
			}
			const n = store.add(list.filter((q) => q.source === s.id));
			r.added += n;
			for (const q of list) if (q.source !== s.id) ran[q.source].added += store.add([q]);
			r.ok = true;
			fails = 0;
			dry = n || held.length ? 0 : dry + 1;
		} catch (e) {
			fails++;
			why = String(e?.message ?? e).slice(0, 80);
		}
		await sleep(Math.min(s.offline ? 50 : s.gap * 2 ** fails, Math.max(0, end - Date.now())));
	}
	console.log(`${s.name}: ${r.added} new${why ? `, last problem: ${why}` : ""}`);
}));
for (const q of held.length ? store.planDays(held) : []) ran[q.source].added += store.add([q]);
store.save(ran);
console.log(`${store.index.total} questions, ${store.removed} removed as unfit, daily challenges ready for ${store.daysAhead} days ahead`);
process.exit(0);
export {};
