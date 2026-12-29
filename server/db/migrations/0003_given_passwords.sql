ALTER TABLE "invites" ADD COLUMN "quota_bytes" bigint;--> statement-breakpoint
ALTER TABLE "passwords" ADD COLUMN "temporary" boolean DEFAULT false NOT NULL;