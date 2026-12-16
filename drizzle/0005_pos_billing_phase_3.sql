ALTER TABLE menu_items ADD COLUMN modifiers TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN order_type TEXT NOT NULL DEFAULT 'dine-in';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN cashier_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN amount_paid INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'Cash',
  amount INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'payment',
  cashier_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cashier_name TEXT NOT NULL DEFAULT '',
  branch_id INTEGER,
  opening_cash INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  expected_cash INTEGER,
  counted_cash INTEGER,
  status TEXT NOT NULL DEFAULT 'open'
);
