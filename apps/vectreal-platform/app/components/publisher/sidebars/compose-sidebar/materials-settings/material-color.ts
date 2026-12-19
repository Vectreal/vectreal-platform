import { Color, SRGBColorSpace } from 'three'

type Rgb = [number, number, number]

/** A linear glTF color as the `#rrggbb` a color input shows (sRGB). */
export const toHex = ([r, g, b]: Rgb): string =>
	`#${new Color().setRGB(r, g, b).getHexString(SRGBColorSpace)}`

/** A color input's `#rrggbb` (sRGB) as the linear color glTF stores. */
export const fromHex = (hex: string): Rgb => {
	const { r, g, b } = new Color().setStyle(hex, SRGBColorSpace)
	return [r, g, b]
}
