/**
 * The one byte formatter, pinned at the edges the three it replaced disagreed on.
 *
 * They diverged exactly where nothing was asserted: above a gigabyte, below a
 * kilobyte, at the rounding boundaries, and on "not measured". A scene could
 * report three different sizes on one page and every suite stayed green.
 */

import { describe, expect, it } from 'vitest'

import { formatFileSize, pluralize } from './formatting.utils'

const KB = 1000
const MB = 1000 * KB
const GB = 1000 * MB
const TB = 1000 * GB

describe('formatFileSize', () => {
	it('names every unit it can reach', () => {
		/*
		  GB is the case that mattered: this function used to stop at MB, so a 3 GB
		  scene - which the plan limits allow - rendered in thousands of MB.
		*/
		expect(formatFileSize(512)).toBe('512 B')
		expect(formatFileSize(4 * KB)).toBe('4.0 KB')
		expect(formatFileSize(4 * MB)).toBe('4.0 MB')
		expect(formatFileSize(3 * GB)).toBe('3.0 GB')
		expect(formatFileSize(2 * TB)).toBe('2.0 TB')
	})

	it('clamps rather than running off the end of its units', () => {
		/*
		  A petabyte. The copy in `scene-asset-list-item.tsx` indexed an array of
		  four by an unbounded logarithm and rendered "1.0 undefined".
		*/
		expect(formatFileSize(1000 * TB)).toBe('1000 TB')
	})

	it('spends decimals where they carry information', () => {
		// Under 10: one decimal is the difference between 4.4 and 4 MB.
		expect(formatFileSize(4.4 * MB)).toBe('4.4 MB')
		// 10 to 100: the decimal is noise.
		expect(formatFileSize(48.6 * MB)).toBe('49 MB')
		// At or above 100: so is the fraction.
		expect(formatFileSize(150.7 * MB)).toBe('151 MB')
	})

	it('crosses into the next unit rather than counting past it', () => {
		/* 999.999 KB is still KB; one byte more is not. */
		expect(formatFileSize(MB - 1)).toBe('1000 KB')
		expect(formatFileSize(MB)).toBe('1.0 MB')
	})

	/*
	  Decimal, as Finder, browser devtools and every plan limit count: the
	  published Skate shoe GLB read "1.6 MB" here and 1.7 MB everywhere else.
	*/
	it('counts in powers of 1000', () => {
		expect(formatFileSize(1_698_092)).toBe('1.7 MB')
		expect(formatFileSize(100_000_000)).toBe('100 MB')
	})

	it('distinguishes an empty file from an unmeasured one', () => {
		/*
		  Both used to be spelled by hand at each call site, and two of the three
		  formatters got one of them wrong. Zero is a fact; null is the absence of
		  one, and they must not render the same.
		*/
		expect(formatFileSize(0)).toBe('0 B')
		expect(formatFileSize(null)).toBe('-')
		expect(formatFileSize(undefined)).toBe('-')
		expect(formatFileSize(Number.NaN)).toBe('-')
	})
})

describe('pluralize', () => {
	it('keeps the singular at exactly one', () => {
		expect(pluralize(1, 'folder')).toBe('1 folder')
		expect(pluralize(1, 'scene')).toBe('1 scene')
	})

	it('pluralizes everything else, zero included', () => {
		expect(pluralize(0, 'folder')).toBe('0 folders')
		expect(pluralize(2, 'folder')).toBe('2 folders')
		expect(pluralize(11, 'item')).toBe('11 items')
	})
})
