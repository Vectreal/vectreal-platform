import type { SceneSettingsAction } from '../../../../types/api'

/** The body of an `/api/scenes` action: which one, and the page's token. */
export function sceneActionForm(
	action: SceneSettingsAction,
	csrfToken: string
): FormData {
	const form = new FormData()
	form.append('action', action)
	form.append('csrf', csrfToken)
	return form
}
