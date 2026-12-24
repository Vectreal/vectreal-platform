CREATE TABLE "scene_published_assets" (
	"scene_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	CONSTRAINT "scene_published_assets_scene_id_asset_id_pk" PRIMARY KEY("scene_id","asset_id")
);
--> statement-breakpoint
ALTER TABLE "scene_published_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_published" ADD COLUMN "live_copy" json;--> statement-breakpoint
ALTER TABLE "scene_published" ADD COLUMN "live_copy_updated_at" timestamp;--> statement-breakpoint
ALTER TABLE "scene_published_assets" ADD CONSTRAINT "scene_published_assets_scene_id_scene_published_scene_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scene_published"("scene_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_published_assets" ADD CONSTRAINT "scene_published_assets_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scene_published_assets_asset_id_idx" ON "scene_published_assets" USING btree ("asset_id");