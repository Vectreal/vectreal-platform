import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
import { Label } from '@shared/components/ui/label'
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { cn } from '@shared/utils'
import { useRef, useState, type DragEvent, type FormEvent } from 'react'

import { type ImgTo3dSubmit } from '../../hooks/use-img-to-3d-generation'
import {
	DEFAULT_IMG_TO_3D_PARAMS,
	IMG_TO_3D_DECIMATION_TARGET,
	IMG_TO_3D_ERROR_COPY,
	IMG_TO_3D_IMAGE_TYPES,
	IMG_TO_3D_RESOLUTIONS,
	IMG_TO_3D_SEED_COUNT,
	IMG_TO_3D_TEXTURE_SIZES,
	type ImgTo3dResolution,
	type ImgTo3dTextureSize
} from '../../lib/domain/img-to-3d/img-to-3d-contract'

interface Props {
	submit: ImgTo3dSubmit
	className?: string
}

const SEED_COUNTS = Array.from(
	{ length: IMG_TO_3D_SEED_COUNT.max - IMG_TO_3D_SEED_COUNT.min + 1 },
	(_, index) => IMG_TO_3D_SEED_COUNT.min + index
)

/**
 * Internal tooling: make a model from a product photo, as several seeded
 * variants to pick the best of. On the lab page, which only accounts the
 * image-to-3D flag lets in reach, and plain on purpose; it is ours, not a
 * product surface. The variants land in the page's list below it.
 */
export const GenerateFromImage = ({ submit, className }: Props) => {
	const { isSubmitting, submitError } = submit

	const [image, setImage] = useState<File | null>(null)
	const imageInput = useRef<HTMLInputElement>(null)
	const [resolution, setResolution] = useState<ImgTo3dResolution>(
		DEFAULT_IMG_TO_3D_PARAMS.resolution
	)
	const [textureSize, setTextureSize] = useState<ImgTo3dTextureSize>(
		DEFAULT_IMG_TO_3D_PARAMS.textureSize
	)
	const [decimationTarget, setDecimationTarget] = useState(
		String(DEFAULT_IMG_TO_3D_PARAMS.decimationTarget)
	)
	const [seedCount, setSeedCount] = useState<number>(
		DEFAULT_IMG_TO_3D_PARAMS.seedCount
	)

	const triangles = Number(decimationTarget)
	const trianglesValid =
		Number.isInteger(triangles) &&
		triangles >= IMG_TO_3D_DECIMATION_TARGET.min &&
		triangles <= IMG_TO_3D_DECIMATION_TARGET.max

	/*
	  A photo dropped on the panel goes into the field, rather than the browser
	  opening it in place of the page.
	*/
	const claimDrag = (event: DragEvent) => {
		event.preventDefault()
		event.stopPropagation()
	}
	const handleDrop = (event: DragEvent) => {
		claimDrag(event)
		const file = event.dataTransfer.files[0]
		if (
			!file ||
			!(IMG_TO_3D_IMAGE_TYPES as readonly string[]).includes(file.type)
		) {
			return
		}
		setImage(file)
		if (imageInput.current) imageInput.current.files = event.dataTransfer.files
	}

	const handleSubmit = (event: FormEvent) => {
		event.preventDefault()
		if (!image || !trianglesValid) return
		void submit.generate(image, {
			resolution,
			textureSize,
			decimationTarget: triangles,
			seedCount
		})
	}

	return (
		<section
			aria-labelledby="generate-from-image-label"
			className={cn('ds-raised w-full rounded-xl p-5 text-left', className)}
			onDragEnter={claimDrag}
			onDragOver={claimDrag}
			onDrop={handleDrop}
		>
			<div className="flex items-baseline justify-between gap-3">
				<p
					id="generate-from-image-label"
					className="text-muted-foreground text-eyebrow"
				>
					Generate from an image (internal)
				</p>
			</div>

			<form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
				<div className="grid gap-2 sm:col-span-2">
					<Label htmlFor="generate-image">Product photo</Label>
					<Input
						ref={imageInput}
						id="generate-image"
						type="file"
						accept={IMG_TO_3D_IMAGE_TYPES.join(',')}
						onChange={(event) => setImage(event.target.files?.[0] ?? null)}
					/>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="generate-resolution">Resolution</Label>
					<Select
						value={String(resolution)}
						onValueChange={(value) =>
							setResolution(Number(value) as ImgTo3dResolution)
						}
					>
						<SelectTrigger id="generate-resolution" className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{IMG_TO_3D_RESOLUTIONS.map((option) => (
								<SelectItem key={option} value={String(option)}>
									{option}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="generate-texture-size">Texture size</Label>
					<Select
						value={String(textureSize)}
						onValueChange={(value) =>
							setTextureSize(Number(value) as ImgTo3dTextureSize)
						}
					>
						<SelectTrigger id="generate-texture-size" className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{IMG_TO_3D_TEXTURE_SIZES.map((option) => (
								<SelectItem key={option} value={String(option)}>
									{option} px
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="generate-triangles">Triangle target</Label>
					<Input
						id="generate-triangles"
						type="number"
						inputMode="numeric"
						min={IMG_TO_3D_DECIMATION_TARGET.min}
						max={IMG_TO_3D_DECIMATION_TARGET.max}
						step={10_000}
						value={decimationTarget}
						aria-invalid={!trianglesValid || undefined}
						onChange={(event) => setDecimationTarget(event.target.value)}
					/>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="generate-variants">Variants</Label>
					<Select
						value={String(seedCount)}
						onValueChange={(value) => setSeedCount(Number(value))}
					>
						<SelectTrigger id="generate-variants" className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{SEED_COUNTS.map((count) => (
								<SelectItem key={count} value={String(count)}>
									{count}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="flex items-center gap-3 sm:col-span-2">
					<Button
						type="submit"
						disabled={!image || !trianglesValid || isSubmitting}
					>
						{isSubmitting ? 'Starting' : 'Generate'}
					</Button>
					{submitError && (
						<p role="alert" className="text-destructive text-sm">
							{IMG_TO_3D_ERROR_COPY[submitError]}
						</p>
					)}
				</div>
			</form>
		</section>
	)
}
