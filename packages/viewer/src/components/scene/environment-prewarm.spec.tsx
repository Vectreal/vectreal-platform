// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'

import { act, render, screen } from '@testing-library/react'
import { Component, type ReactNode, Suspense } from 'react'
import {
	Mesh,
	MeshStandardMaterial,
	PerspectiveCamera,
	PlaneGeometry,
	Scene,
	Texture
} from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import EnvironmentPrewarm, { prewarmEnvironment } from './environment-prewarm'

const environment = new Texture()
const camera = new PerspectiveCamera()
const compile = vi.fn()
/** One renderer for every render, as R3F's store gives. */
const gl = { compile }

const useEnvironment = vi.hoisted(() =>
	Object.assign(vi.fn(), { clear: vi.fn() })
)

vi.mock('@react-three/drei', () => ({ useEnvironment }))

vi.mock('@react-three/fiber', () => ({
	useThree: (select: (state: unknown) => unknown) => select({ gl, camera })
}))

afterEach(() => {
	vi.restoreAllMocks()
	compile.mockReset()
	useEnvironment.mockReset()
	useEnvironment.clear.mockReset()
})

describe('prewarmEnvironment', () => {
	it('compiles a lit material while the environment is set, so three builds its PMREM', () => {
		const atCompile: Array<{ environment: unknown; material: unknown }> = []
		const gl = {
			compile: (scene: Scene) =>
				atCompile.push({
					environment: scene.environment,
					material: (scene.children[0] as Mesh).material
				})
		}

		prewarmEnvironment(gl as never, camera, environment)

		expect(atCompile).toHaveLength(1)
		expect(atCompile[0].environment).toBe(environment)
		expect(atCompile[0].material).toBeInstanceOf(MeshStandardMaterial)
	})

	it('releases its throwaway mesh once compiled, and never the environment', () => {
		const geometryDispose = vi.spyOn(PlaneGeometry.prototype, 'dispose')
		const materialDispose = vi.spyOn(MeshStandardMaterial.prototype, 'dispose')
		const environmentDispose = vi.spyOn(environment, 'dispose')
		let releasedBeforeCompile = true
		const gl = {
			compile: () => {
				releasedBeforeCompile =
					geometryDispose.mock.calls.length +
						materialDispose.mock.calls.length >
					0
			}
		}

		prewarmEnvironment(gl as never, camera, environment)

		expect(releasedBeforeCompile).toBe(false)
		expect(geometryDispose).toHaveBeenCalledOnce()
		expect(materialDispose).toHaveBeenCalledOnce()
		expect(environmentDispose).not.toHaveBeenCalled()
	})

	it('releases its throwaway mesh when the compile fails', () => {
		const geometryDispose = vi.spyOn(PlaneGeometry.prototype, 'dispose')
		const materialDispose = vi.spyOn(MeshStandardMaterial.prototype, 'dispose')
		const environmentDispose = vi.spyOn(environment, 'dispose')
		const gl = {
			compile: () => {
				throw new Error('context lost')
			}
		}

		expect(() => prewarmEnvironment(gl as never, camera, environment)).toThrow()
		expect(geometryDispose).toHaveBeenCalledOnce()
		expect(materialDispose).toHaveBeenCalledOnce()
		expect(environmentDispose).not.toHaveBeenCalled()
	})
})

/** Stands in for the page's error boundary, which must never see a prewarm. */
class PageBoundary extends Component<
	{ children: ReactNode; onCatch: () => void },
	{ failed: boolean }
> {
	state = { failed: false }
	static getDerivedStateFromError() {
		return { failed: true }
	}
	componentDidCatch() {
		this.props.onCatch()
	}
	render() {
		return this.state.failed ? null : this.props.children
	}
}

describe('EnvironmentPrewarm', () => {
	it('prewarms nothing until the viewer has chosen an environment', () => {
		render(<EnvironmentPrewarm files={null} />)

		expect(useEnvironment).not.toHaveBeenCalled()
		expect(compile).not.toHaveBeenCalled()
	})

	it('prewarms again every time the scene disposes the shared texture', () => {
		useEnvironment.mockReturnValue(environment)
		const { unmount } = render(<EnvironmentPrewarm files="studio.hdr" />)
		expect(compile).toHaveBeenCalledTimes(1)

		act(() => environment.dispose())
		act(() => environment.dispose())

		expect(compile).toHaveBeenCalledTimes(3)
		unmount()
	})

	it('says the map is ready once it has prewarmed it, and only once', () => {
		useEnvironment.mockReturnValue(environment)
		const onSettled = vi.fn(() => {
			// Ready means ready to light: the PMREM is built first.
			expect(compile).toHaveBeenCalledOnce()
		})
		const { rerender, unmount } = render(
			<EnvironmentPrewarm files="studio.hdr" onSettled={onSettled} />
		)
		rerender(<EnvironmentPrewarm files="studio.hdr" onSettled={onSettled} />)
		act(() => environment.dispose())

		expect(onSettled).toHaveBeenCalledOnce()
		unmount()
	})

	it('says nothing while the map downloads', () => {
		const download = new Promise<never>(() => undefined)
		useEnvironment.mockImplementation(() => {
			throw download
		})
		const onSettled = vi.fn()

		const { unmount } = render(
			<EnvironmentPrewarm files="slow.hdr" onSettled={onSettled} />
		)

		expect(onSettled).not.toHaveBeenCalled()
		unmount()
	})

	it('keeps a failed load from the page, and prewarms the next environment', () => {
		const logged = vi
			.spyOn(console, 'error')
			.mockImplementation(() => undefined)
		const pageCaught = vi.fn()
		useEnvironment.mockImplementation(({ files }: { files: string }) => {
			if (files === 'missing.hdr') throw new Error('404')
			return environment
		})
		const onSettled = vi.fn()
		const page = (files: string) => (
			<PageBoundary onCatch={pageCaught}>
				<EnvironmentPrewarm files={files} onSettled={onSettled} />
			</PageBoundary>
		)

		const { rerender, unmount } = render(page('missing.hdr'))
		expect(pageCaught).not.toHaveBeenCalled()
		expect(compile).not.toHaveBeenCalled()
		// Settled, so the scene moves on to it and shows its room fallback.
		expect(onSettled).toHaveBeenCalledOnce()

		rerender(page('studio.hdr'))
		expect(compile).toHaveBeenCalledOnce()
		expect(onSettled).toHaveBeenCalledTimes(2)
		unmount()
		// What this failure logs, and nothing else.
		for (const args of logged.mock.calls) {
			expect(format(...args)).toMatch(/404/)
		}
	})
})

describe('EnvironmentPrewarm, after a failed load', () => {
	afterEach(() => {
		// React reports the failed load it caught, and nothing else.
		if (!vi.isMockFunction(console.error)) return
		for (const args of vi.mocked(console.error).mock.calls) {
			expect(format(...args)).toMatch(/404/)
		}
	})

	const renderFailing = (files: string | string[]) => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined)
		const pageCaught = vi.fn()
		useEnvironment.mockImplementation(() => {
			throw new Error('404')
		})
		render(
			<PageBoundary onCatch={pageCaught}>
				<EnvironmentPrewarm files={files} />
			</PageBoundary>
		)
		return pageCaught
	}

	it('leaves the failure cached, so the scene falls back at once rather than download it again', () => {
		const cube = ['px.hdr', 'nx.hdr', 'py.hdr', 'ny.hdr', 'pz.hdr', 'nz.hdr']

		const pageCaught = renderFailing(cube)

		// `SceneEnvironment` forgets it once it has shown the fallback.
		expect(useEnvironment.clear).not.toHaveBeenCalled()
		expect(pageCaught).not.toHaveBeenCalled()
	})
})

describe('EnvironmentPrewarm, while its environment downloads', () => {
	it('keeps the viewer showing, and a download that then fails off the page', async () => {
		const logged = vi
			.spyOn(console, 'error')
			.mockImplementation(() => undefined)
		const pageCaught = vi.fn()
		let failDownload = (_error: Error) => undefined as void
		let failed: Error | null = null
		const download = new Promise<never>((_resolve, reject) => {
			failDownload = (error) => {
				failed = error
				reject(error)
			}
		}).catch(() => undefined)
		useEnvironment.mockImplementation(() => {
			throw failed ?? download
		})

		const { unmount } = render(
			<PageBoundary onCatch={pageCaught}>
				<Suspense fallback={<span data-testid="viewer-loader" />}>
					<EnvironmentPrewarm files="slow.hdr" />
				</Suspense>
			</PageBoundary>
		)
		expect(screen.queryByTestId('viewer-loader')).toBeNull()

		await act(async () => {
			failDownload(new Error('404'))
			await download
		})

		expect(screen.queryByTestId('viewer-loader')).toBeNull()
		expect(pageCaught).not.toHaveBeenCalled()
		expect(compile).not.toHaveBeenCalled()
		unmount()
		// What this failure logs, and nothing else.
		for (const args of logged.mock.calls) {
			expect(format(...args)).toMatch(/404/)
		}
	})
})

describe('the viewer', () => {
	const viewer = readFileSync(
		join(import.meta.dirname, '..', '..', 'vectreal-viewer.tsx'),
		'utf8'
	)

	it('lights the scene from the map it shows, which waits for the map asked for', () => {
		expect(viewer).toMatch(
			/useShownEnvironment\(\s*\{ files: sceneFiles, map: environment\.map \},\s*environmentFiles !== null\s*\)/
		)
		expect(viewer).toMatch(
			/<SceneEnvironment\s+(\/\/.*\s+)*key=\{shownEnvironment\.retries\}\s+files=\{shownEnvironment\.files\}/
		)
		expect(viewer).toMatch(
			/environmentFiles=\{shownEnvironment\.files\}\s+environmentMap=\{shownEnvironment\.map\}/
		)
		// The scene's environment says how the map it shows did.
		expect(viewer).toMatch(
			/\(files: string\[\]\) => \{\s*environmentFailed\(files\)/
		)
		expect(viewer).toMatch(
			/\(files: string\[\]\) => \{\s*environmentLoaded\(\)/
		)
	})

	it('prewarms the environment it was given, before there is content to light', () => {
		const prewarm = viewer.search(
			/<EnvironmentPrewarm\s+files=\{environmentFiles\}\s+onSettled=\{settleEnvironment\}\s*\/>/
		)
		const contentGate = viewer.indexOf('{hasContent && (')
		expect(prewarm).toBeGreaterThan(-1)
		expect(contentGate).toBeGreaterThan(prewarm)
	})
})
