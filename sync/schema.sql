CREATE TABLE rooms (
  id TEXT PRIMARY KEY NOT NULL,
  expires INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  auth TEXT NOT NULL,
  state TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX rooms_expiration ON rooms (expires);
