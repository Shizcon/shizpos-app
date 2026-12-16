// Drizzle schema for the Restaurant QR space (Step 1).
//
// settings: single-row key/value store for the restaurant profile
// (name, tagline, phone, hours, public menu link used inside QR codes).
// tables: dining tables; each gets a printed QR card.
// categories / menu_items: the owner-managed menu. Dish photos live in
// ctx.blobs; only the blob key is stored here.
// orders / order_items: one order per placement; item name and price are
// snapshotted at order time so later menu edits never rewrite a ticket.

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull().default(""),
  salt: text("salt").notNull().default(""),
  name: text("name").notNull().default(""),
  role: text("role").notNull().default("Restaurant Owner"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const TABLE_STATUSES = ["Available", "Occupied", "Ordered", "Preparing", "Billing", "Reserved"] as const;
export type TableStatus = (typeof TABLE_STATUSES)[number];

export const tables = sqliteTable("tables", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull(),
  label: text("label").notNull(),
  seats: integer("seats").notNull().default(4),
  branchId: integer("branch_id"),
  qrActive: integer("qr_active", { mode: "boolean" }).notNull().default(true),
  qrVersion: integer("qr_version").notNull().default(1),
  area: text("area").notNull().default("Main Hall"),
  // Floor status, kept in step with the table's orders by the server
  // (order placed → Ordered, kitchen preparing → Preparing, served and
  // unpaid → Billing, fully settled → Available). Staff can override it
  // (e.g. Reserved) from Table Management or the QR floor map.
  status: text("status", { enum: TABLE_STATUSES }).notNull().default("Available"),
  sort: integer("sort").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const menuItems = sqliteTable("menu_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  categoryId: integer("category_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  // Whole rupees (PKR).
  price: integer("price").notNull().default(0),
  // Stock / servings quantity recorded for the dish in Menu Management,
  // shown next to the dish name and amount in the menu list, the POS grid
  // and the customer QR menu. Placed orders draw it down (never below 0);
  // the `available` flag remains the on/off control for ordering.
  quantity: integer("quantity").notNull().default(0),
  // Comma-separated customization options offered at the POS / menu
  // (e.g. "Extra spicy, Less salt, No onion"). Free text; may be empty.
  modifiers: text("modifiers").notNull().default(""),
  imageBlobKey: text("image_blob_key"),
  // Public URL of the same photo mirrored to Supabase Storage
  // (shizpos-photos bucket, under dishes/). Null until the photo has
  // been synced; when set, menus render the Supabase Storage copy and
  // the local blob stays as the offline fallback.
  storageImageUrl: text("storage_image_url"),
  available: integer("available", { mode: "boolean" }).notNull().default(true),
  sort: integer("sort").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const ORDER_STATUSES = ["new", "accepted", "preparing", "ready", "served", "paid", "cancelled", "held"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Null for counter orders (takeaway / delivery): those are never rung up
  // against a diner table. Dine-in and QR orders always carry a table.
  tableId: integer("table_id"),
  status: text("status", { enum: ORDER_STATUSES }).notNull().default("new"),
  note: text("note").notNull().default(""),
  customerName: text("customer_name").notNull().default(""),
  customerId: integer("customer_id"),
  paymentMethod: text("payment_method").notNull().default(""),
  paymentStatus: text("payment_status").notNull().default("unpaid"),
  discount: integer("discount").notNull().default(0),
  taxAmount: integer("tax_amount").notNull().default(0),
  source: text("source").notNull().default("qr"),
  // Phase 3 POS: how the order is fulfilled (dine-in, takeaway, delivery,
  // qr), who rang it up, and how much has actually been collected so far
  // (whole rupees). amountPaid < total means a partial payment is open.
  orderType: text("order_type").notNull().default("dine-in"),
  cashierName: text("cashier_name").notNull().default(""),
  amountPaid: integer("amount_paid").notNull().default(0),
  branchId: integer("branch_id"),
  // Client-generated key that makes order placement idempotent: a retried
  // or double-tapped submission with the same key returns the original
  // order instead of creating a duplicate (unique index in the DB too).
  idempotencyKey: text("idempotency_key"),
  // True when placing this order drew down tracked dish quantities
  // (menu_items.quantity), so cancelling the order can return exactly
  // those servings to stock.
  stockDrawn: integer("stock_drawn", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const branches = sqliteTable("branches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  managerName: text("manager_name").notNull().default(""),
  managerEmail: text("manager_email").notNull().default(""),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sort: integer("sort").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const suppliers = sqliteTable("suppliers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  contactPerson: text("contact_person").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  address: text("address").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const inventoryItems = sqliteTable("inventory_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("ingredient"),
  unit: text("unit").notNull().default("kg"),
  quantity: real("quantity").notNull().default(0),
  reorderLevel: real("reorder_level").notNull().default(0),
  costPrice: integer("cost_price").notNull().default(0),
  supplierId: integer("supplier_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const inventoryLogs = sqliteTable("inventory_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemId: integer("item_id").notNull(),
  itemName: text("item_name").notNull().default(""),
  type: text("type").notNull().default("adjustment"),
  quantityChange: real("quantity_change").notNull().default(0),
  reason: text("reason").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const purchaseOrders = sqliteTable("purchase_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id"),
  supplierName: text("supplier_name").notNull().default(""),
  itemName: text("item_name").notNull(),
  quantity: real("quantity").notNull().default(0),
  unit: text("unit").notNull().default("kg"),
  unitCost: integer("unit_cost").notNull().default(0),
  status: text("status").notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const staffMembers = sqliteTable("staff_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  role: text("role").notNull().default("Staff"),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  pin: text("pin").notNull().default(""),
  branchId: integer("branch_id"),
  shift: text("shift").notNull().default("Morning"),
  status: text("status").notNull().default("active"),
  presentToday: integer("present_today", { mode: "boolean" }).notNull().default(false),
  lastActivity: text("last_activity").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const promotions = sqliteTable("promotions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  code: text("code").notNull().default(""),
  type: text("type").notNull().default("percent"),
  value: integer("value").notNull().default(0),
  minOrder: integer("min_order").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Phase 3 POS: one row per money movement against an order. kind is
// "payment" (money in) or "refund" (money back out). An order's amountPaid
// is the running net of its payment rows minus its refund rows; the server
// rejects any payment that would exceed the order total, so an order can
// never be billed twice.
export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  method: text("method").notNull().default("Cash"),
  amount: integer("amount").notNull().default(0),
  kind: text("kind").notNull().default("payment"),
  cashierName: text("cashier_name").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Phase 3 POS: cashier shifts / cash-register sessions. A cashier opens a
// shift with an opening cash float; closing records the counted cash and
// the server works out the expected cash (opening + cash payments − cash
// refunds recorded during the shift) and the difference.
export const shifts = sqliteTable("shifts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cashierName: text("cashier_name").notNull().default(""),
  branchId: integer("branch_id"),
  openingCash: integer("opening_cash").notNull().default(0),
  openedAt: integer("opened_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  closedAt: integer("closed_at", { mode: "timestamp_ms" }),
  expectedCash: integer("expected_cash"),
  countedCash: integer("counted_cash"),
  status: text("status").notNull().default("open"),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  menuItemId: integer("menu_item_id"),
  name: text("name").notNull(),
  unitPrice: integer("unit_price").notNull(),
  qty: integer("qty").notNull(),
  note: text("note").notNull().default(""),
});
