CREATE TABLE "settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"quota_bytes" bigint,
	"max_backup_bytes" bigint,
	"keep_backups" integer
);
