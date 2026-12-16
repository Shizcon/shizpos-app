ALTER TABLE tables ADD COLUMN status TEXT NOT NULL DEFAULT 'Available';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX orders_idempotency_key_unique ON orders (idempotency_key);
--> statement-breakpoint
CREATE TABLE orders_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER,
  status TEXT NOT NULL DEFAULT 'new',
  note TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_id INTEGER,
  payment_method TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  discount INTEGER NOT NULL DEFAULT 0,
  tax_amount INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'qr',
  order_type TEXT NOT NULL DEFAULT 'dine-in',
  cashier_name TEXT NOT NULL DEFAULT '',
  amount_paid INTEGER NOT NULL DEFAULT 0,
  branch_id INTEGER,
  idempotency_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO orders_new (id, table_id, status, note, customer_name, customer_id, payment_method, payment_status, discount, tax_amount, source, order_type, cashier_name, amount_paid, branch_id, idempotency_key, created_at, updated_at)
SELECT id, table_id, status, note, customer_name, customer_id, payment_method, payment_status, discount, tax_amount, source, order_type, cashier_name, amount_paid, branch_id, idempotency_key, created_at, updated_at FROM orders;
--> statement-breakpoint
DROP TABLE orders;
--> statement-breakpoint
ALTER TABLE orders_new RENAME TO orders;
--> statement-breakpoint
CREATE UNIQUE INDEX orders_idempotency_key_unique ON orders (idempotency_key);
