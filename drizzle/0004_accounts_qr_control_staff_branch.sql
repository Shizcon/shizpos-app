CREATE TABLE accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  salt TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Restaurant Owner',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX accounts_email_unique ON accounts (email);
--> statement-breakpoint
ALTER TABLE tables ADD COLUMN qr_active INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE tables ADD COLUMN qr_version INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE staff_members ADD COLUMN branch_id INTEGER;
