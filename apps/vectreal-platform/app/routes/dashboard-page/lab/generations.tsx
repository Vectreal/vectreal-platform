import { ImageUp } from 'lucide-react'
import { data } from 'react-router'

import { GenerateFromImage } from '../../../components/lab/generate-from-image'
import { GenerationList } from '../../../components/lab/generation-list'
import { EmptyState } from '../../../components/layout-components'
import { useImgTo3dSubmit } from '../../../hooks/use-img-to-3d-generation'
import { imgTo3dServerDeps } from '../../../lib/domain/img-to-3d/img-to-3d-deps.server'
import { listImgTo3dGenerations } from '../../../lib/domain/img-to-3d/img-to-3d-handlers'
import { imgTo3dLabAccessFrom } from '../../../lib/domain/img-to-3d/img-to-3d-lab-context'
import { Route } from './+types/generations'

/*
  Generate a model from a photo, and every image-to-3D batch in the caller's
  organization below it, so a generation can be found again after the tab
  that started it is gone. The lab layout's middleware has already let the
  caller in.
*/

export async function loader({ context }: Route.LoaderArgs) {
	const { organizationId } = imgTo3dLabAccessFrom(context)
	return data({
		batches: await listImgTo3dGenerations(organizationId, imgTo3dServerDeps)
	})
}

export default function LabGenerationsPage({
	loaderData
}: Route.ComponentProps) {
	const { batches } = loaderData
	const submit = useImgTo3dSubmit()

	return (
		<div className="space-y-6 py-6">
			<GenerateFromImage submit={submit} />
			{batches.length === 0 ? (
				<EmptyState
					icon={ImageUp}
					title="No generations yet"
					description="Generate a model from a photo above. Every batch shows up here with its variants, ready to download or open in the Publisher for 7 days."
				/>
			) : (
				<GenerationList batches={batches} />
			)}
		</div>
	)
}
