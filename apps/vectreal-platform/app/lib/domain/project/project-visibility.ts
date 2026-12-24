/** Who opens a project besides owners, admins and the people added to it. */
export const PROJECT_VISIBILITIES = ['organization', 'private'] as const

export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number]

/**
 * Whether the page about a project's people has anything to do. While sharing
 * is switched off, only taking access away is left, and opening the project
 * to everyone again. On a project open to everyone only external people are
 * listed: members open it either way. Whoever may invite sees the invited too.
 */
export const hasProjectPeoplePage = (
	project: { access: ProjectVisibility; hasExternalPeople: boolean },
	canShare: boolean
) => canShare || project.access === 'private' || project.hasExternalPeople
