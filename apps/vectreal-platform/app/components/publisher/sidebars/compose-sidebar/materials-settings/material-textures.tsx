import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn } from '@shared/utils'
import { ImageIcon } from 'lucide-react'

import { useTextureThumb, type ThumbCache } from '../../../use-texture-thumbs'

import type {
	MaterialTextureInfo,
	SlotTexture,
	TextureSlot
} from '@vctrl/core/material-overrides'

const SLOT_LABELS: Record<TextureSlot, string> = {
	baseColor: 'Base color',
	metallicRoughness: 'Metal and roughness',
	normal: 'Normal',
	occlusion: 'Occlusion',
	emissive: 'Emission',
	clearcoat: 'Clearcoat',
	clearcoatRoughness: 'Clearcoat roughness',
	clearcoatNormal: 'Clearcoat normal',
	transmission: 'Transmission'
}

const FORMATS: Record<string, string> = {
	'image/png': 'PNG',
	'image/jpeg': 'JPEG',
	'image/webp': 'WebP',
	'image/avif': 'AVIF',
	'image/ktx2': 'KTX2'
}

const formatOf = (mimeType: string) => FORMATS[mimeType] ?? mimeType

/** An image a material reads, with every slot that reads it and their UV sets. */
interface MaterialImage {
	texture: SlotTexture
	slots: TextureSlot[]
	texCoords: number[]
}

/** Each image the material reads, once, in slot order. */
export function materialImages(info: MaterialTextureInfo): MaterialImage[] {
	const byImage = new Map<number, MaterialImage>()
	for (const slot of Object.keys(SLOT_LABELS) as TextureSlot[]) {
		const texture = info[slot]
		if (!texture) continue
		const found = byImage.get(texture.image)
		if (!found) {
			byImage.set(texture.image, {
				texture,
				slots: [slot],
				texCoords: [texture.texCoord]
			})
			continue
		}
		found.slots.push(slot)
		if (!found.texCoords.includes(texture.texCoord)) {
			found.texCoords.push(texture.texCoord)
		}
	}
	return [...byImage.values()]
}

/** The thumbnail, or a glyph for an image the browser cannot draw. */
function Thumb({
	cache,
	texture,
	className
}: {
	cache: ThumbCache | null
	texture: SlotTexture
	className: string
}) {
	const thumb = useTextureThumb(cache, texture.image)
	return (
		<span
			className={cn(
				'bg-muted ring-foreground/20 flex shrink-0 items-center justify-center overflow-hidden ring-1',
				className
			)}
		>
			{thumb?.url ? (
				<img
					src={thumb.url}
					alt=""
					className="size-full object-cover"
					draggable={false}
				/>
			) : (
				thumb !== undefined && (
					<ImageIcon aria-hidden className="text-muted-foreground size-3" />
				)
			)}
		</span>
	)
}

/** "2048 × 2048 · UV 0": the image's size and the UV sets that read it. */
function useFacts(
	cache: ThumbCache | null,
	texture: SlotTexture,
	texCoords: number[]
) {
	const size = useTextureThumb(cache, texture.image)?.size
	return [
		size ? `${size.width} × ${size.height}` : null,
		`UV ${texCoords.join(', ')}`
	]
}

/**
 * The image that drives a value, beside its label: a 20 px thumbnail whose
 * tooltip names the image, its size and its UV set. Its presence is the
 * answer to "does a texture or the number drive this?": the number
 * multiplies the image.
 */
export function TextureChip({
	slot,
	texture,
	cache
}: {
	slot: TextureSlot
	texture: SlotTexture
	cache: ThumbCache | null
}) {
	const facts = useFacts(cache, texture, [texture.texCoord])
	const format = formatOf(texture.mimeType)
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span
					role="img"
					tabIndex={0}
					data-texture-chip={slot}
					aria-label={`${SLOT_LABELS[slot]} texture: ${texture.name}`}
					className="shell-focus tap-target relative inline-flex rounded-md align-middle"
				>
					<Thumb
						cache={cache}
						texture={texture}
						className="size-5 rounded-md"
					/>
				</span>
			</TooltipTrigger>
			<TooltipContent>
				{[texture.name, ...facts, format].filter(Boolean).join(' · ')}
			</TooltipContent>
		</Tooltip>
	)
}

/** Every image a material reads, larger, with what each one drives. */
export function MaterialTexturesList({
	info,
	cache
}: {
	info: MaterialTextureInfo
	cache: ThumbCache | null
}) {
	return (
		<ul className="space-y-3">
			{materialImages(info).map((image) => (
				<TextureRow key={image.texture.image} {...image} cache={cache} />
			))}
		</ul>
	)
}

function TextureRow({
	texture,
	slots,
	texCoords,
	cache
}: MaterialImage & { cache: ThumbCache | null }) {
	const facts = useFacts(cache, texture, texCoords)
	return (
		<li data-texture-image={texture.image} className="flex items-center gap-3">
			<Thumb cache={cache} texture={texture} className="size-12 rounded-lg" />
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-medium">
					{texture.name}
				</span>
				<span className="text-muted-foreground block text-xs">
					{slots.map((slot) => SLOT_LABELS[slot]).join(', ')}
				</span>
				<span className="text-muted-foreground text-label-xs block tabular-nums">
					{[...facts, formatOf(texture.mimeType)].filter(Boolean).join(' · ')}
				</span>
			</span>
		</li>
	)
}
