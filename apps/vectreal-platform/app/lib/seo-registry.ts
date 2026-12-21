import {
	AGENCY_PAGE_COPY,
	ENTERPRISE_FROM_PRICE,
	PLAN_FALLBACK_PRICES,
	PLAN_OFFERS,
	PLAN_PRICE_CURRENCY,
	PLATFORM_FEATURE_LIST,
	PLATFORM_SOCIAL_DESCRIPTION,
	PLATFORM_TAGLINE,
	PRICING_PAGE_COPY,
	SERVICE_PRICES
} from '../constants/product-copy'
import { SITE_URL, type SeoPageDefinition } from './seo'
import { normalizeSlug } from './utils/slug'

interface NewsArticleStructuredDataInput {
	title: string
	description: string
	canonicalPath: string
	publishedAt: string
	updatedAt?: string
	image?: string
	/** Only the name is read: the Article node references the author by @id,
	 * and the author's details live on the Person node. */
	authorName: string
}

export interface BreadcrumbItem {
	name: string
	item?: string
}

export const PUBLIC_SEO_PAGES = {
	home: {
		title: 'Vectreal - Your products in 3D, everywhere',
		description: PLATFORM_SOCIAL_DESCRIPTION,
		canonical: '/'
	},
	pricing: {
		title: 'Pricing - Vectreal',
		/*
		  The page's own description, not a second copy of it. This used to end
		  "with every tier priced in the open", which the page contradicts: the
		  Enterprise band on it reads "tell us what you need and we will price it".
		  Two spellings of one claim is how the two came to disagree.
		*/
		description: PRICING_PAGE_COPY.description,
		canonical: '/pricing'
	},
	agencies: {
		title: 'For agencies - Vectreal',
		description: AGENCY_PAGE_COPY.description,
		canonical: '/agencies'
	},
	newsroom: {
		title: 'Newsroom - Vectreal',
		description: 'News and product notes from the Vectreal team.',
		canonical: '/news-room'
	},
	docs: {
		title: 'Docs - Vectreal Platform',
		description:
			'Everything you need to build with the Vectreal Platform and its open-source packages.',
		canonical: '/docs'
	}
} satisfies Record<string, SeoPageDefinition>

export const LEGAL_PAGE_SEO_BY_PATH: Record<string, SeoPageDefinition> = {
	'/about': {
		title: 'About - Vectreal',
		description:
			'Learn about Vectreal, our mission, and how we are building open 3D publishing infrastructure for the web.',
		canonical: '/about'
	},
	'/changelog': {
		title: 'Changelog - Vectreal',
		description:
			'Product updates, shipped improvements, and release notes from the Vectreal team.',
		canonical: '/changelog'
	},
	'/contact': {
		title: 'Contact - Vectreal',
		description:
			'Contact the Vectreal team for support, a project, or enterprise inquiries.',
		canonical: '/contact'
	},
	'/code-of-conduct': {
		title: 'Code of Conduct - Vectreal',
		description:
			'Community standards and participation guidelines for contributors and members of the Vectreal ecosystem.',
		canonical: '/code-of-conduct'
	},
	'/privacy-policy': {
		title: 'Privacy Policy - Vectreal',
		description:
			'How Vectreal collects, uses, protects, and manages your data and privacy preferences.',
		canonical: '/privacy-policy'
	},
	'/terms-of-service': {
		title: 'Terms of Service - Vectreal',
		description:
			'Terms governing access to and use of the Vectreal platform, products, and services.',
		canonical: '/terms-of-service'
	},
	'/imprint': {
		title: 'Imprint - Vectreal',
		description: 'Legal publishing and company information for Vectreal.',
		canonical: '/imprint'
	}
}

export function getLegalPageSeo(
	pathname: string
): SeoPageDefinition | undefined {
	// Prerendered document requests arrive as `/about/`, so an exact lookup
	// misses every entry in this table and the page silently falls back to the
	// generic site title and description.
	const key = pathname.replace(/(.)\/+$/, '$1')

	return LEGAL_PAGE_SEO_BY_PATH[key]
}

export function buildDocsPageSeo(args: {
	pathname: string
	title: string
	description?: string
}): SeoPageDefinition {
	return {
		title: `${args.title} - Vectreal Docs`,
		description: args.description ?? PUBLIC_SEO_PAGES.docs.description,
		canonical: args.pathname
	}
}

function buildOrganizationJsonLd() {
	return {
		'@context': 'https://schema.org',
		'@type': 'Organization',
		'@id': `${SITE_URL}/#organization`,
		name: 'Vectreal',
		url: SITE_URL,
		logo: {
			'@type': 'ImageObject',
			url: `${SITE_URL}/android-chrome-512x512.png`,
			width: 512,
			height: 512
		},
		description: PLATFORM_TAGLINE,
		sameAs: ['https://github.com/vectreal', 'https://x.com/vectreal'],
		contactPoint: {
			'@type': 'ContactPoint',
			email: 'info@vectreal.com',
			contactType: 'customer support'
		}
	}
}

export function buildWebSiteJsonLd() {
	return {
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		'@id': `${SITE_URL}/#website`,
		url: SITE_URL,
		name: 'Vectreal',
		description: PLATFORM_TAGLINE,
		inLanguage: 'en-US',
		publisher: { '@id': `${SITE_URL}/#organization` }
	}
}

const CURRENCY = PLAN_PRICE_CURRENCY.toUpperCase()

/*
  What each plan costs, as a search engine reads a price: Free at zero, Team
  per month at the list price, Enterprise as a floor it is quoted from. The
  services follow as one-time offers, apart from the plans, as the pricing page
  sets them. Every figure is read from the owners in product-copy.
*/
function planPrice(plan: (typeof PLAN_OFFERS)[number]['plan']) {
	switch (plan) {
		case 'free':
			return { price: '0', priceCurrency: CURRENCY }
		case 'business':
			return {
				priceSpecification: {
					'@type': 'UnitPriceSpecification',
					price: String(PLAN_FALLBACK_PRICES.business.monthly),
					priceCurrency: CURRENCY,
					unitCode: 'MON',
					unitText: 'MONTH'
				}
			}
		case 'enterprise':
			return {
				priceSpecification: {
					'@type': 'UnitPriceSpecification',
					minPrice: String(ENTERPRISE_FROM_PRICE),
					priceCurrency: CURRENCY,
					unitCode: 'MON',
					unitText: 'MONTH'
				}
			}
	}
}

const SERVICE_OFFERS = [
	{
		'@type': 'Offer',
		name: PRICING_PAGE_COPY.starterProject.title,
		description: PRICING_PAGE_COPY.starterProject.body,
		price: String(SERVICE_PRICES.starterProject),
		priceCurrency: CURRENCY
	},
	{
		'@type': 'Offer',
		name: PRICING_PAGE_COPY.customWork.title,
		description: PRICING_PAGE_COPY.customWork.body,
		priceSpecification: {
			'@type': 'UnitPriceSpecification',
			price: String(SERVICE_PRICES.customWorkPerDay),
			priceCurrency: CURRENCY,
			unitCode: 'DAY',
			unitText: 'DAY'
		}
	}
]

function buildWebApplicationJsonLd() {
	return {
		'@context': 'https://schema.org',
		'@type': 'WebApplication',
		'@id': `${SITE_URL}/#webapp`,
		name: 'Vectreal Platform',
		url: SITE_URL,
		applicationCategory: 'BusinessApplication',
		operatingSystem: 'Web',
		featureList: [...PLATFORM_FEATURE_LIST],
		offers: [
			...PLAN_OFFERS.map(({ plan, name, description }) => ({
				'@type': 'Offer',
				name,
				description,
				...planPrice(plan)
			})),
			...SERVICE_OFFERS
		],
		publisher: { '@id': `${SITE_URL}/#organization` }
	}
}

/**
 * The nodes that describe the site itself rather than any one page.
 *
 * Grouped because their delivery is a single decision: they belong in every
 * public document, so they are rendered from `nav-layout` rather than through a
 * route's `meta`. See `app/components/site-structured-data.tsx` for why route
 * meta cannot carry them.
 */
export function buildSiteStructuredData() {
	return [
		buildOrganizationJsonLd(),
		buildWebSiteJsonLd(),
		buildWebApplicationJsonLd()
	]
}

export function buildAuthorPersonJsonLd(author: {
	name: string
	role?: string
	linkedinUrl?: string
}) {
	const sameAs = author.linkedinUrl ? [author.linkedinUrl] : []
	return {
		'@context': 'https://schema.org',
		'@type': 'Person',
		'@id': `${SITE_URL}/#author-${normalizeSlug(author.name)}`,
		name: author.name,
		...(author.role ? { jobTitle: author.role } : {}),
		affiliation: { '@id': `${SITE_URL}/#organization` },
		...(sameAs.length > 0 ? { sameAs } : {})
	}
}

export function buildBreadcrumbListJsonLd(items: BreadcrumbItem[]) {
	return {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: items.map((crumb, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			name: crumb.name,
			...(crumb.item ? { item: crumb.item } : {})
		}))
	}
}

export function buildCollectionPageJsonLd(args: {
	name: string
	url: string
	description: string
}) {
	return {
		'@context': 'https://schema.org',
		'@type': 'CollectionPage',
		'@id': `${args.url}#collectionpage`,
		name: args.name,
		url: args.url,
		description: args.description,
		publisher: { '@id': `${SITE_URL}/#organization` }
	}
}

export function buildNewsArticleJsonLd(
	article: NewsArticleStructuredDataInput
) {
	const canonicalUrl = `${SITE_URL}${article.canonicalPath}`
	const authorId = `${SITE_URL}/#author-${normalizeSlug(article.authorName)}`

	return {
		'@context': 'https://schema.org',
		'@type': 'Article',
		'@id': `${canonicalUrl}#article`,
		headline: article.title,
		description: article.description,
		datePublished: article.publishedAt,
		dateModified: article.updatedAt ?? article.publishedAt,
		author: { '@id': authorId },
		publisher: { '@id': `${SITE_URL}/#organization` },
		mainEntityOfPage: {
			'@type': 'WebPage',
			'@id': canonicalUrl
		},
		...(article.image ? { image: article.image } : {})
	}
}
