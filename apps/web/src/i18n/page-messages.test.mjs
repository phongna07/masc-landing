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

function read(path) {
	if (!files.has(path)) {
		const text = readFileSync(path, "utf8");
		files.set(path, {
			namespaces: [...text.matchAll(/useTranslations\("([^".]+)/g)].map((match) => match[1]),
			sent: [...text.matchAll(/<PageMessages namespaces=\{\[([^\]]*)\]\}/g)].flatMap((match) => [...match[1].matchAll(/"([^"]+)"/g)].map((name) => name[1])),
			imports: [...text.matchAll(/(?:from|import\()\s*"([^"]+)"/g)].flatMap((match) => resolveImport(path, match[1]) ?? []),
		});
	}
	return files.get(path);
}

/** Everything a file uses, stopping at components that provide their own translations. */
function used(path, seen = new Set()) {
	if (seen.has(path)) return seen.namespaces;
	seen.namespaces ??= new Map();
	seen.add(path);
	const file = read(path);
	for (const namespace of file.namespaces) seen.namespaces.set(namespace, relative(source, path));
	for (const imported of file.imports) used(imported, seen);
	return seen.namespaces;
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
		// The innermost provider replaces the outer ones, so each layer is checked against its nearest provider.
		let sent = null;
		const needed = new Map();
		for (const path of chain) {
			for (const [namespace, user] of used(path)) needed.set(namespace, user);
			const direct = read(path).sent;
			if (direct.length || path.endsWith("app/layout.tsx")) {
				sent = new Set([...common, ...direct]);
				for (const [namespace, user] of needed) {
					assert.ok(sent.has(namespace), `${relative(app, page)}: ${user} uses "${namespace}", which ${relative(app, path)} does not send`);
				}
				needed.clear();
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
