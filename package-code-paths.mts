import { posix } from 'node:path'

// Relative specifiers in a built ES chunk, as rolldown prints them:
// `from"./x.js"`, `import"./x.js"` and `import(\`./x.js\`)`, a dynamic
// import possibly carrying a comment such as `/* @vite-ignore */`. Paths are
// forward-slashed throughout, as specifiers and `exports` are.
const STATIC_IMPORT = /\b(?:from|import)\s*(["'`])(\.{1,2}\/[^"'`]+)\1/g
const DYNAMIC_IMPORT =
	/\bimport\(\s*(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*(["'`])(\.{1,2}\/[^"'`]+)\1\s*\)/g

// rolldown names a split chunk after its first module plus an 8-character hash.
const HASHED = /-[\w-]{8}\.js$/

/** The chunk a hashed file name belongs to: `local-light-drawing-BBxILy0g.js` is `local-light-drawing`. */
const chunkName = (file: string) =>
	file.split('/').pop()?.replace(HASHED, '') ?? file

function importsOf(
	files: ReadonlyMap<string, string>,
	file: string,
	pattern: RegExp
) {
	return [...(files.get(file) ?? '').matchAll(pattern)].map((match) =>
		posix.normalize(posix.join(posix.dirname(file), match[2]))
	)
}

/**
 * Splits a package's built scripts into what a visitor's page can load and
 * what only an editing host loads.
 *
 * `files` maps each script's forward-slashed path inside the build to its
 * source, and
 * `entries` lists the scripts a host can import (`entryScripts`).
 * `editorRoots` names the lazy
 * chunks an editing prop loads (`camera-limits-drawing` for `shownCameraId`
 * and `cameraLimitsFocus`, and so on).
 *
 * The embed path is every entry and whatever it reaches, static or dynamic,
 * without stepping into an editor root: a visitor's page never mounts the
 * prop that would load one. The editor path is what the roots reach and the
 * embed path does not.
 *
 * Throws when an embed script imports an editor root statically, which would
 * put editing code on every visitor's page; when a root matches no chunk, so
 * the list cannot go stale; and when a script lands on neither path.
 */
export function codePaths(
	files: ReadonlyMap<string, string>,
	entries: readonly string[],
	editorRoots: readonly string[]
): { embed: string[]; editor: string[] } {
	const names = [...files.keys()]
	const roots = new Set<string>()
	for (const root of editorRoots) {
		const matches = names.filter(
			(file) => HASHED.test(file) && chunkName(file) === root
		)
		if (matches.length !== 1) {
			throw new Error(
				`Editor chunk ${root} matches ${matches.length} built scripts, not one.`
			)
		}
		roots.add(matches[0])
	}

	const embed = new Set<string>()
	const pending = [...entries]
	while (pending.length > 0) {
		const file = pending.pop() as string
		if (embed.has(file)) continue
		embed.add(file)
		for (const target of importsOf(files, file, STATIC_IMPORT)) {
			if (roots.has(target)) {
				throw new Error(
					`${file} imports the editor chunk ${chunkName(target)} statically, so every visitor's page would load it.`
				)
			}
			pending.push(target)
		}
		for (const target of importsOf(files, file, DYNAMIC_IMPORT)) {
			if (!roots.has(target)) pending.push(target)
		}
	}

	const editor = new Set<string>()
	const fromRoots = [...roots]
	while (fromRoots.length > 0) {
		const file = fromRoots.pop() as string
		if (editor.has(file) || embed.has(file)) continue
		editor.add(file)
		fromRoots.push(
			...importsOf(files, file, STATIC_IMPORT),
			...importsOf(files, file, DYNAMIC_IMPORT)
		)
	}

	const neither = names.filter((file) => !embed.has(file) && !editor.has(file))
	if (neither.length > 0) {
		throw new Error(`No entry or editor chunk reaches ${neither.join(', ')}.`)
	}
	return { embed: [...embed].sort(), editor: [...editor].sort() }
}

/**
 * The scripts a package's `exports` lets a host import, as paths inside the
 * build: every target ending in `.js` (so not `types`), a pattern export
 * (`./locales/*`) expanded over the built files.
 */
export function entryScripts(
	exports: Record<string, unknown>,
	files: readonly string[]
): string[] {
	const targets: string[] = []
	const visit = (target: unknown) => {
		if (typeof target === 'string') targets.push(target)
		else if (target && typeof target === 'object')
			for (const value of Object.values(target)) visit(value)
	}
	visit(exports)
	return targets
		.filter((target) => target.endsWith('.js'))
		.map((target) => target.replace(/^\.\//, ''))
		.flatMap((target) => {
			const [prefix, suffix] = target.split('*')
			return suffix === undefined
				? [target]
				: files.filter(
						(file) =>
							file.length > prefix.length + suffix.length &&
							file.startsWith(prefix) &&
							file.endsWith(suffix)
					)
		})
}
