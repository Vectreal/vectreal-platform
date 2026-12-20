import {
	index,
	integer,
	pgEnum,
	pgTable,
	real,
	text,
	timestamp,
	uuid
} from 'drizzle-orm/pg-core'

/*
  The free-model form and its letters left the product; only the daily purge
  still reads these tables, until they are dropped. The enum values are the
  Postgres enum's, in its order.
*/

export const modelIntakeStatusEnum = pgEnum('model_intake_status', [
	'received',
	'in_cleanup',
	'delivered',
	'pilot_booked'
])

export const modelIntakeOutcomeEnum = pgEnum('model_intake_outcome', [
	'usable',
	'unusable'
])

/** Whether both notification emails left, as `contact_submissions` records it. */
export const modelIntakeEmailStatusEnum = pgEnum('model_intake_email_status', [
	'queued',
	'sent',
	'partial',
	'failed'
])

/**
 * One posted letter, by the code printed on its card. Only the organization is
 * kept here, for the form's greeting and the internal page; the person it was
 * addressed to stays in the CSV the QR script writes for the sender. The
 * audience picks between the agency page and the sample store, the showcase
 * the store page, the category the form's product type, the locale the form's
 * language. Letters registered before the audience existed all went to brands.
 */
export const modelIntakeLetters = pgTable('model_intake_letters', {
	code: text('code').primaryKey(),
	organization: text('organization').notNull(),
	audience: text('audience').notNull().default('brand'),
	category: text('category').notNull(),
	showcase: text('showcase'),
	locale: text('locale').notNull(),
	createdAt: timestamp('created_at', { withTimezone: true })
		.notNull()
		.defaultNow()
}).enableRLS()

/** Each time a letter's short address was opened: the code and the time, nothing about who opened it. */
export const modelIntakeLetterScans = pgTable(
	'model_intake_letter_scans',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		letterCode: text('letter_code')
			.notNull()
			.references(() => modelIntakeLetters.code, { onDelete: 'cascade' }),
		scannedAt: timestamp('scanned_at', { withTimezone: true })
			.notNull()
			.defaultNow()
	},
	(table) => [
		index('model_intake_letter_scans_letter_code_idx').on(table.letterCode)
	]
).enableRLS()

/**
 * One free-model request: a brand's photos or a link to its data, and who sent them.
 *
 * Name, email, company, message and link are encrypted with `encryptSensitiveValue`,
 * as contact submissions are. The photos live in the private `model-intake`
 * bucket under `<id>/`, and `photoPaths` names them; a request with a link
 * may have none. `deleteAfter` is when the
 * purge script removes the row and its photos: receipt plus the retention
 * period, moved to delivery plus the period on delivery, and cleared when a
 * pilot is booked, because the pilot agreement then governs.
 */
export const modelIntakeSubmissions = pgTable(
	'model_intake_submissions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		referenceCode: text('reference_code').notNull().unique(),
		locale: text('locale').notNull(),
		batch: text('batch').notNull(),
		/** The letter the link came from, when it carried a code we posted. */
		letterCode: text('letter_code').references(() => modelIntakeLetters.code, {
			onDelete: 'set null'
		}),
		productType: text('product_type').notNull(),
		name: text('name').notNull(),
		email: text('email').notNull(),
		company: text('company').notNull(),
		message: text('message'),
		/** An https link to 3D or CAD data or a walk-around video; null when none was given. */
		link: text('link'),
		heightCm: real('height_cm'),
		widthCm: real('width_cm'),
		depthCm: real('depth_cm'),
		photoPaths: text('photo_paths').array().notNull(),
		consentVersion: text('consent_version').notNull(),
		consentFollowUpAt: timestamp('consent_follow_up_at', {
			withTimezone: true
		}).notNull(),
		consentPhotosAt: timestamp('consent_photos_at', {
			withTimezone: true
		}).notNull(),
		/**
		 * When an agency confirmed its client agreed to sharing the photos and
		 * having the model made. Asked only on agency letters, so null means it
		 * was never asked, not that it was refused: a refusal is never stored.
		 */
		consentClientAt: timestamp('consent_client_at', { withTimezone: true }),
		emailStatus: modelIntakeEmailStatusEnum('email_status')
			.notNull()
			.default('queued'),
		status: modelIntakeStatusEnum('status').notNull().default('received'),
		cleanupStartedAt: timestamp('cleanup_started_at', { withTimezone: true }),
		cleanupFinishedAt: timestamp('cleanup_finished_at', {
			withTimezone: true
		}),
		cleanupMinutes: integer('cleanup_minutes'),
		outcome: modelIntakeOutcomeEnum('outcome'),
		deliveredAt: timestamp('delivered_at', { withTimezone: true }),
		deleteAfter: timestamp('delete_after', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true })
			.notNull()
			.defaultNow()
	},
	(table) => [
		index('model_intake_submissions_batch_idx').on(table.batch),
		index('model_intake_submissions_created_at_idx').on(table.createdAt),
		index('model_intake_submissions_delete_after_idx').on(table.deleteAfter)
	]
).enableRLS()
