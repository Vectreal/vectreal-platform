import {
	Body,
	Container,
	Font,
	Head,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Text
} from '@react-email/components'
import * as React from 'react'

import { COMMUNITY } from '../../navigation/site-map'

const BASE_URL = 'https://vectreal.com'

/** What every email to a person shares: the logo on top, the links below. */
export function EmailLayout({
	preview,
	children
}: {
	/** The line an inbox shows beside the subject. */
	preview: string
	children: React.ReactNode
}) {
	const year = new Date().getFullYear()

	return (
		<Html lang="en" dir="ltr">
			<Head>
				<Font
					fontFamily="DM Sans"
					fallbackFontFamily="Arial"
					webFont={{
						url: 'https://fonts.gstatic.com/s/dmsans/v15/rP2Hp2ywxg089UriCZOIHQ.woff2',
						format: 'woff2'
					}}
					fontWeight={400}
					fontStyle="normal"
				/>
				<Font
					fontFamily="DM Sans"
					fallbackFontFamily="Arial"
					webFont={{
						url: 'https://fonts.gstatic.com/s/dmsans/v15/rP2Fp2ywxg089UriASitCBimCw.woff2',
						format: 'woff2'
					}}
					fontWeight={600}
					fontStyle="normal"
				/>
			</Head>

			<Preview>{preview}</Preview>

			<Body style={s.body}>
				<Container style={s.container}>
					{/* ── Header ── */}
					<Section style={s.header}>
						{/* Table layout: SVGs are blocked in Gmail/Outlook/Yahoo - use hosted PNG */}
						<table cellPadding="0" cellSpacing="0" border={0}>
							<tbody>
								<tr>
									<td style={{ verticalAlign: 'middle' }}>
										<Img
											src={`${BASE_URL}/android-chrome-192x192.png`}
											width="22"
											height="22"
											alt="Vectreal logo"
											style={{ display: 'block' }}
										/>
									</td>
									<td style={{ verticalAlign: 'middle', paddingLeft: '8px' }}>
										<span style={s.brandName}>Vectreal</span>
									</td>
								</tr>
							</tbody>
						</table>
					</Section>

					{/* ── Content ── */}
					<Section style={s.content}>{children}</Section>

					{/* ── Footer ── */}
					<Section style={s.footer}>
						<Text style={s.footerNav}>
							<Link href={BASE_URL} style={s.footerLink}>
								vectreal.com
							</Link>
							<span style={s.dot}> · </span>
							<Link href={`${BASE_URL}/docs`} style={s.footerLink}>
								Docs
							</Link>
							<span style={s.dot}> · </span>
							<Link href={`${BASE_URL}/news-room`} style={s.footerLink}>
								Newsroom
							</Link>
							<span style={s.dot}> · </span>
							<Link href={`${BASE_URL}/contact`} style={s.footerLink}>
								Help &amp; Support
							</Link>
						</Text>
						<Text style={s.footerNav}>
							<Link href={COMMUNITY.github} style={s.footerLink}>
								GitHub
							</Link>
							<span style={s.dot}> · </span>
							<Link href={COMMUNITY.discord} style={s.footerLink}>
								Discord
							</Link>
							<span style={s.dot}> · </span>
							<Link href={COMMUNITY.x} style={s.footerLink}>
								X
							</Link>
							<span style={s.dot}> · </span>
							<Link href="https://reddit.com/r/vectreal/" style={s.footerLink}>
								Reddit
							</Link>
							<span style={s.dot}> · </span>
							<Link href="https://youtube.com/vectreal/" style={s.footerLink}>
								YouTube
							</Link>
						</Text>
						<Text style={s.footerLegal}>
							{'© '}
							{year}
							{' Vectreal'}
							<span style={s.dot}> · </span>
							<Link href={`${BASE_URL}/privacy-policy`} style={s.footerLink}>
								Privacy
							</Link>
							<span style={s.dot}> · </span>
							<Link href={`${BASE_URL}/terms-of-service`} style={s.footerLink}>
								Terms
							</Link>
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	)
}

/** The text of an email, from its heading to its last line. */
export const emailText = {
	heading: {
		margin: '0 0 14px',
		fontSize: '26px',
		lineHeight: '1.25',
		fontWeight: 600,
		color: '#111111',
		letterSpacing: '-0.02em'
	},
	intro: {
		margin: '0 0 28px',
		fontSize: '16px',
		lineHeight: '1.7',
		color: '#3f3f46'
	},
	hr: {
		borderColor: '#f0f0f2',
		margin: '28px 0'
	},
	outro: {
		margin: '0',
		fontSize: '14px',
		lineHeight: '1.65',
		color: '#71717a'
	},
	buttonRow: {
		margin: '0 0 28px'
	},
	button: {
		display: 'inline-block',
		padding: '13px 26px',
		backgroundColor: '#fc6c18',
		borderRadius: '8px',
		color: '#ffffff',
		fontSize: '15px',
		fontWeight: 600,
		textDecoration: 'none',
		letterSpacing: '-0.01em'
	}
} satisfies Record<string, React.CSSProperties>

const s = {
	body: {
		margin: '0',
		padding: '0',
		backgroundColor: '#f4f4f5',
		fontFamily: "'DM Sans', 'Helvetica Neue', Arial, sans-serif"
	},
	container: {
		maxWidth: '560px',
		margin: '32px auto',
		backgroundColor: '#ffffff',
		borderRadius: '12px',
		border: '1px solid #e4e4e7'
	},
	header: {
		padding: '20px 32px',
		borderBottom: '1px solid #f0f0f2'
	},
	brandName: {
		fontSize: '17px',
		fontWeight: 700,
		color: '#111111',
		verticalAlign: 'middle',
		marginLeft: '8px',
		letterSpacing: '-0.01em'
	},
	content: {
		padding: '36px 32px 32px'
	},
	footer: {
		padding: '22px 32px 24px',
		backgroundColor: '#fafafa',
		borderTop: '1px solid #f0f0f2'
	},
	footerNav: {
		margin: '0 0 6px',
		fontSize: '13px',
		color: '#a1a1aa',
		textAlign: 'center'
	},
	footerLegal: {
		margin: '10px 0 0',
		fontSize: '12px',
		color: '#a1a1aa',
		textAlign: 'center'
	},
	footerLink: {
		color: '#71717a',
		textDecoration: 'none'
	},
	dot: {
		color: '#d4d4d8'
	}
} satisfies Record<string, React.CSSProperties>
