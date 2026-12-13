import { ProgressiveImage } from './progressive-image'

import type { Meta, StoryObj } from '@storybook/react-vite'

/** A labelled 16:9 SVG standing in for one prepared size. */
const sized = (width: number, fill: string) =>
	`data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${(width * 9) / 16}" viewBox="0 0 160 90"><rect width="160" height="90" fill="${fill}"/><text x="80" y="52" font-family="sans-serif" font-size="20" text-anchor="middle" fill="white">${width}w</text></svg>`
	)}`

/**
 * An image that paints a blurred placeholder, then each larger size as it
 * arrives. Over the network the browser picks the size `sizes` needs; these
 * stand-ins are data URLs, which Chrome counts as cached and so may answer
 * with the largest.
 */
const meta = {
	title: 'Components/ProgressiveImage',
	component: ProgressiveImage,
	tags: ['autodocs'],
	args: {
		alt: 'A sample scene',
		className: 'ds-tint-sunken w-80 rounded-xl'
	}
} satisfies Meta<typeof ProgressiveImage>

export default meta
type Story = StoryObj<typeof meta>

export const Plain: Story = {
	args: { src: sized(1280, '#3b3b44'), width: 1280, height: 720 }
}

export const WithVersions: Story = {
	args: {
		src: sized(2560, '#5b3b24'),
		width: 2560,
		height: 1440,
		versions: [
			{ src: sized(640, '#24425b'), width: 640 },
			{ src: sized(1280, '#2f5b24'), width: 1280 }
		],
		placeholder: sized(32, '#888888'),
		sizes: '320px'
	}
}

export const Fallback: Story = {
	args: {
		src: '/does-not-exist.webp',
		className: 'ds-tint-sunken aspect-video w-80 rounded-xl',
		fallback: (
			<div className="text-muted-foreground flex h-full items-center justify-center text-xs">
				No image
			</div>
		)
	}
}
