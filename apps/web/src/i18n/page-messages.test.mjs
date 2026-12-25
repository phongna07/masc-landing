import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// A page whose translations are not sent to the browser shows raw keys instead of text, which neither
// the type checker nor the build notices. This follows each page's imports to check what it needs.
const source = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const app = join(source, "app");
const files = new Map();

function resolveImport(from, specifier) {
	const base = specifier.startsWith("@/") ? join(source, specifier.slice(2)) : specifier.startsWith(".") ? resolve(dirname(from), specifier) : null;
	return base && [base, `${base}.tsx`, `${base}.ts`, join(base, "index.ts")].find((path) => /\.tsx?$/.test(path) && existsSync(path));
}

const messages = JSON.parse(readFileSync(join(source, "../messages/en.json"), "utf8"));

/** The sections of the translations a file uses, such as "Admin.mail". */
function sections(text) {
	const found = new Set();
	// The type checker already rejects keys that do not exist.
	const add = (name, section) => section in messages[name] && found.add(`${name}.${section}`);
	for (const [, name, section] of text.matchAll(/useTranslations\("([^".]+)(?:\.([^".]+))?/g)) if (section) add(name, section);
	for (const [, variable, name] of text.matchAll(/const (\w+) = useTranslations\("([^".]+)"\)/g)) {
		// Keys are often chosen by a condition or kept in a list, so any text that starts like a key counts.
		for (const [, section] of text.matchAll(/["`](\w+)\./g)) add(name, section);
		for (const [, section] of text.matchAll(new RegExp(`\\b${variable}(?:\\.\\w+)?\\(["\`](\\w+)["\`]`, "g"))) add(name, section);
		for (const [, call] of text.matchAll(new RegExp(`\\b${variable}(?:\\.\\w+)?\\(([^)]*\\?[^)]*)\\)`, "g"))) {
			for (const [, section] of call.matchAll(/"(\w+)"/g)) add(name, section);
		}
		// The section is only known while the page runs.
		if (new RegExp(`\\b${variable}(?:\\.\\w+)?\\((?:\`\\$\\{|[\\w.]+[,)])`).test(text)) found.add(name);
	}
	return [...found];
}

function read(path) {
	if (!files.has(path)) {
		const text = readFileSync(path, "utf8");
		files.set(path, {
			client: text.startsWith('"use client"'),
			namespaces: sections(text),
			sent: [...text.matchAll(/<PageMessages namespaces=\{\[([^\]]*)\]\}/g)].flatMap((match) => [...match[1].matchAll(/"([^"]+)"/g)].map((name) => name[1])),
			imports: [...text.matchAll(/(?:from|import\()\s*"([^"]+)"/g)].flatMap((match) => resolveImport(path, match[1]) ?? []),
		});
	}
	return files.get(path);
}

/**
 * What a file and its imports use in the browser, and what they send to it. Only client components, and
 * everything they import, translate in the browser. Server components have all translations already.
 */
function follow(path, client = false, seen = new Set(), result = { used: new Map(), sent: new Set() }) {
	const file = read(path);
	const inBrowser = client || file.client;
	const visit = `${inBrowser}:${path}`;
	if (seen.has(visit)) return result;
	seen.add(visit);
	if (inBrowser) for (const namespace of file.namespaces) result.used.set(namespace, relative(source, path));
	for (const namespace of file.sent) result.sent.add(namespace);
	for (const imported of file.imports) follow(imported, inBrowser, seen, result);
	return result;
}

const pages = readdirSync(app, { recursive: true }).map(String).filter((path) => /(^|\/)page\.tsx$/.test(path)).map((path) => join(app, path));
const common = [...readFileSync(join(source, "i18n/page-messages.tsx"), "utf8").match(/commonNamespaces = \[([^\]]*)\]/)[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);

test("every page sends the translations its components use", () => {
	assert.ok(pages.length > 20);
	for (const page of pages) {
		const chain = [page];
		for (let folder = dirname(page); ; folder = dirname(folder)) {
			const layout = join(folder, "layout.tsx");
			if (existsSync(layout)) chain.push(layout);
			if (folder === app) break;
		}
		// Each layout adds to what the layouts above it send, so walk from the root layout to the page.
		const sent = new Set(common);
		for (const path of chain.reverse()) {
			const layer = follow(path);
			for (const name of layer.sent) sent.add(name);
			for (const [name, user] of layer.used) {
				assert.ok(sent.has(name) || sent.has(name.split(".")[0]), `${relative(app, page)}: ${user} uses "${name}", which ${relative(app, path)} and the layouts above it do not send`);
			}
		}
	}
});

test("both languages have the same keys and placeholders", () => {
	const flatten = (value, prefix = "") => Object.entries(value).flatMap(([key, item]) =>
		typeof item === "string" ? [[prefix + key, item]] : flatten(item, `${prefix}${key}.`));
	const [en, vi] = ["en", "vi"].map((locale) => new Map(flatten(JSON.parse(readFileSync(join(source, `../messages/${locale}.json`), "utf8")))));
	assert.deepEqual([...en.keys()].filter((key) => !vi.has(key)), [], "missing in Vietnamese");
	assert.deepEqual([...vi.keys()].filter((key) => !en.has(key)), [], "missing in English");
	const placeholders = (text) => [...new Set([...text.matchAll(/(?<!(?:=\d+|zero|one|two|few|many|other) ?)\{(\w+)[,}]/g)].map((match) => match[1]))].sort();
	assert.deepEqual([...en].filter(([key, text]) => String(placeholders(vi.get(key))) !== String(placeholders(text))).map(([key]) => key), []);
});
