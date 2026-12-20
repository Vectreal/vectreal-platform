/**
 * The lab's gate. It runs once, in the layout's middleware, before any child
 * loader: anyone the image-to-3D gate refuses gets a 404, and a child reads
 * the organization the gate resolved from the router context. The old
 * `/dashboard/generations` address is not a route any more.
 */
import { RouterContextProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedSession: vi.fn()
}))
vi.mock('../app/lib/domain/img-to-3d/img-to-3d-access.server', () => ({
	resolveImgTo3dAccess: vi.fn()
}))

import { loadAuthenticatedSession } from '../app/lib/domain/auth/auth-loader.server'
import { resolveImgTo3dAccess } from '../app/lib/domain/img-to-3d/img-to-3d-access.server'
import { imgTo3dLabAccessFrom } from '../app/lib/domain/img-to-3d/img-to-3d-lab-context'
import routes from '../app/routes'
import { middleware } from '../app/routes/dashboard-page/lab/lab-layout'

import type { User } from '@supabase/supabase-js'

const user = { id: 'user-1' } as User

async function enter() {
	const context = new RouterContextProvider()
	const next = vi.fn(async () => new Response('child'))
	const [gate] = middleware
	const result = await Promise.resolve()
		.then(() =>
			gate(
				{
					request: new Request(
						'https://vectreal.test/dashboard/lab/generations'
					),
					params: {},
					context
				} as never,
				next
			)
		)
		.catch((error: unknown) => error)
	return { context, next, result }
}

beforeEach(() => {
	vi.mocked(loadAuthenticatedSession).mockReset().mockResolvedValue({ user })
	vi.mocked(resolveImgTo3dAccess).mockReset()
})

describe('the lab gate', () => {
	it('answers 404, and runs no child, for someone the gate refuses', async () => {
		vi.mocked(resolveImgTo3dAccess).mockResolvedValue(null)

		const { next, result } = await enter()

		expect(result).toMatchObject({ init: { status: 404 } })
		expect(next).not.toHaveBeenCalled()
	})

	it('hands the children the organization it let the caller in to', async () => {
		vi.mocked(resolveImgTo3dAccess).mockResolvedValue({
			organizationId: 'org-1'
		})

		const { context, next } = await enter()

		expect(resolveImgTo3dAccess).toHaveBeenCalledWith(user)
		expect(next).toHaveBeenCalledTimes(1)
		expect(imgTo3dLabAccessFrom(context)).toEqual({ organizationId: 'org-1' })
	})

	it('lists the lab under the dashboard, and the old address nowhere', () => {
		const paths: string[] = []
		const walk = (
			entries: readonly { path?: string; children?: unknown }[],
			prefix: string
		) => {
			for (const entry of entries) {
				const path = entry.path ? `${prefix}/${entry.path}` : prefix
				paths.push(path)
				walk(
					(entry.children ?? []) as readonly {
						path?: string
						children?: unknown
					}[],
					path
				)
			}
		}
		walk(routes, '')

		expect(paths).toContain('/dashboard/lab/generations')
		expect(paths).not.toContain('/dashboard/generations')
	})
})
