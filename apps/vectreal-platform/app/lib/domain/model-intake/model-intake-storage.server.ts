import { createClient } from '@supabase/supabase-js'

/**
 * Free-model photos and attachments, in a bucket of their own. The purge
 * deletes by request folder: everything of one request lives under `<id>/`.
 */
const MODEL_INTAKE_BUCKET = 'model-intake'

function getStorage() {
	const supabaseUrl = process.env.SUPABASE_URL?.trim()
	const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()
	if (!supabaseUrl || !secretKey) {
		throw new Error(
			'Missing required environment variables: SUPABASE_URL and SUPABASE_SECRET_KEY must be set'
		)
	}
	return createClient(supabaseUrl, secretKey, {
		auth: { persistSession: false }
	}).storage
}

async function removePaths(paths: string[]): Promise<void> {
	if (paths.length === 0) return
	const { error } = await getStorage().from(MODEL_INTAKE_BUCKET).remove(paths)
	if (error) {
		throw new Error(`Failed to delete intake files: ${error.message}`)
	}
}

/** One page of a folder listing: a file has an id, a folder has none. */
type ListFolder = (
	prefix: string,
	offset: number
) => Promise<{ name: string; id: string | null }[]>

const LIST_PAGE = 1000

/**
 * Every file path under `prefix`, however deep. Storage lists one level and
 * one page at a time, so this walks both; a request's folder is the photos
 * plus `files/`, but nothing here assumes that.
 */
async function walkStorageFolder(
	list: ListFolder,
	prefix: string
): Promise<string[]> {
	const paths: string[] = []
	for (let offset = 0; ; offset += LIST_PAGE) {
		const entries = await list(prefix, offset)
		for (const entry of entries) {
			const path = `${prefix}/${entry.name}`
			if (entry.id === null)
				paths.push(...(await walkStorageFolder(list, path)))
			else paths.push(path)
		}
		if (entries.length < LIST_PAGE) return paths
	}
}

/** Lowercase, as Postgres writes a uuid and as every folder is named from one. */
const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The request ids that have a folder in the bucket. */
export async function listIntakeFolderIds(): Promise<string[]> {
	const bucket = getStorage().from(MODEL_INTAKE_BUCKET)
	const ids: string[] = []
	for (let offset = 0; ; offset += LIST_PAGE) {
		const { data, error } = await bucket.list('', { limit: LIST_PAGE, offset })
		if (error) throw new Error(`Failed to list the bucket: ${error.message}`)
		const entries = data ?? []
		for (const entry of entries) {
			if (entry.id === null && UUID_PATTERN.test(entry.name)) {
				ids.push(entry.name)
			}
		}
		if (entries.length < LIST_PAGE) return ids
	}
}

/** Deletes everything stored for one request: its photos, its attachments, anything else under `<id>/`. */
export async function deleteIntakeFolder(submissionId: string): Promise<void> {
	const bucket = getStorage().from(MODEL_INTAKE_BUCKET)
	const paths = await walkStorageFolder(async (prefix, offset) => {
		const { data, error } = await bucket.list(prefix, {
			limit: LIST_PAGE,
			offset
		})
		if (error) throw new Error(`Failed to list ${prefix}: ${error.message}`)
		return data ?? []
	}, submissionId)
	for (let start = 0; start < paths.length; start += LIST_PAGE) {
		await removePaths(paths.slice(start, start + LIST_PAGE))
	}
}
