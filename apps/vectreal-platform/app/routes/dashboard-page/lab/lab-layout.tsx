import { data, Outlet } from 'react-router'

import { loadAuthenticatedSession } from '../../../lib/domain/auth/auth-loader.server'
import { resolveImgTo3dAccess } from '../../../lib/domain/img-to-3d/img-to-3d-access.server'
import { imgTo3dLabContext } from '../../../lib/domain/img-to-3d/img-to-3d-lab-context'
import { Route } from './+types/lab-layout'

/*
  The lab: our image-to-3D research tools, out of the product and never
  marketed. Loaders run in parallel, so a layout loader could not keep a child's
  data from anyone; the gate runs here, once, before any of them. Anyone it
  refuses gets a 404, as the image-to-3D API routes answer them. Thrown before
  any loader ran, it renders the site's own not-found page, not the
  dashboard's: no route below root has data to render with yet.
*/
export const middleware: Route.MiddlewareFunction[] = [
	async ({ request, context }, next) => {
		const { user } = await loadAuthenticatedSession(request)
		const access = await resolveImgTo3dAccess(user)
		if (!access) throw data('Not found', { status: 404 })
		context.set(imgTo3dLabContext, access)
		return next()
	}
]

// For a failed child loader; the gate's 404 renders at the root (above).
export { DashboardErrorBoundary as ErrorBoundary } from '../../../components/errors'

export default function LabLayout() {
	return <Outlet />
}
