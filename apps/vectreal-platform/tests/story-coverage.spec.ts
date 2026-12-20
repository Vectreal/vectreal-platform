import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * Every shared control is in Storybook, so its variations can be seen side by
 * side before anyone meets them on staging.
 *
 * The Publisher's shared list row shipped with two stories, then four lists
 * adopted it, adding a switch, sequence badges, Move and Delete buttons, and no
 * story changed. The lists behaved differently from one another, and the first
 * place that showed was staging. Nothing asked for a story, so nothing noticed.
 *
 * A component counts as covered when a story imports it, from its own file or
 * from a story that shows several together (`overlay-surfaces.stories.tsx`).
 * Whether a story shows every capability and state is the review's question
 * (`references/controls.md`); a spec can only see that one exists.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** The shared components this guards: the design system and the Publisher's sidebar parts. */
const SCOPE = [
	'shared/components/src/ui/*.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/*.tsx'
]

/** Where the stories that can cover them live. */
const STORIES = [
	'shared/components/src/**/*.stories.tsx',
	'apps/vectreal-platform/app/components/**/*.stories.tsx'
]

const ALIASES: Record<string, string> = {
	'@shared/components/ui/': 'shared/components/src/ui/'
}

/**
 * Components without a story when this guard was added. The list only
 * shrinks: a component that gains a story leaves it, and nothing new joins.
 */
const KNOWN_UNSTORIED = [
	'shared/components/src/ui/active-indicator.tsx',
	'shared/components/src/ui/avatar.tsx',
	'shared/components/src/ui/badge.tsx',
	'shared/components/src/ui/breadcrumb.tsx',
	'shared/components/src/ui/checkbox.tsx',
	'shared/components/src/ui/dialog.tsx',
	'shared/components/src/ui/dropdown-menu.tsx',
	'shared/components/src/ui/form.tsx',
	'shared/components/src/ui/kbd.tsx',
	'shared/components/src/ui/label.tsx',
	'shared/components/src/ui/loading-spinner.tsx',
	'shared/components/src/ui/popover.tsx',
	'shared/components/src/ui/progress-ring.tsx',
	'shared/components/src/ui/progress.tsx',
	'shared/components/src/ui/scroll-area.tsx',
	'shared/components/src/ui/select.tsx',
	'shared/components/src/ui/separator.tsx',
	'shared/components/src/ui/sheet.tsx',
	'shared/components/src/ui/sidebar.tsx',
	'shared/components/src/ui/sonner.tsx',
	'shared/components/src/ui/table.tsx',
	'shared/components/src/ui/tabs.tsx',
	'shared/components/src/ui/textarea.tsx',
	'shared/components/src/ui/tooltip.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/dynamic-sidebar.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/field-slider.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/nearest-preset-group.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/panel-row-button.tsx',
	'apps/vectreal-platform/app/components/publisher/sidebars/tool-sidebar.tsx'
]

const IMPORT = /\bfrom\s+'([^']+)'/g

function components(): string[] {
	return SCOPE.flatMap((glob) => globSync(glob, { cwd: REPO_ROOT }))
		.filter((path) => !/\.(stories|spec)\.tsx$/.test(path))
		.sort()
}

/** Every module a story imports, as a repo-relative path without extension. */
function importedByStories(): Set<string> {
	const imported = new Set<string>()
	const stories = STORIES.flatMap((glob) => globSync(glob, { cwd: REPO_ROOT }))
	for (const story of stories) {
		const source = readFileSync(resolve(REPO_ROOT, story), 'utf8')
		for (const [, specifier] of source.matchAll(IMPORT)) {
			if (specifier.startsWith('.')) {
				const absolute = resolve(REPO_ROOT, dirname(story), specifier)
				imported.add(relative(REPO_ROOT, absolute))
				continue
			}
			for (const [alias, target] of Object.entries(ALIASES)) {
				if (specifier.startsWith(alias)) {
					imported.add(target + specifier.slice(alias.length))
				}
			}
		}
	}
	return imported
}

const covered = (path: string, imported: Set<string>) =>
	imported.has(path.replace(/\.tsx$/, ''))

describe('story coverage', () => {
	const imported = importedByStories()

	it.each(components().filter((path) => !KNOWN_UNSTORIED.includes(path)))(
		'%s is in a story',
		(path) => {
			expect(
				covered(path, imported),
				`${path} has no story. Add one that shows its capabilities and states (references/controls.md).`
			).toBe(true)
		}
	)

	it.each(KNOWN_UNSTORIED)(
		'%s still lacks a story and still exists',
		(path) => {
			expect(
				existsSync(resolve(REPO_ROOT, path)),
				`${path} is gone: drop it from KNOWN_UNSTORIED.`
			).toBe(true)
			expect(
				covered(path, imported),
				`${path} now has a story: drop it from KNOWN_UNSTORIED.`
			).toBe(false)
		}
	)
})
