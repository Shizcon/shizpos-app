// Actions for Restaurant QR - Step 1.
//
// One shared state read (getState) feeds every view — customer menu,
// kitchen board, waiter board, counter — and the client polls it so a
// ticket placed at a table shows up in the kitchen within seconds.
// All content (restaurant profile, tables, menu) is owner-entered through
// these actions; nothing is seeded.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";

const doneResponse = z.object({ ok: z.literal(true) });

const profileShape = z.object({
  name: z.string(),
  tagline: z.string(),
  phone: z.string(),
  hours: z.string(),
  menuBaseUrl: z.string(),
  address: z.string(),
  email: z.string(),
  ownerName: z.string(),
  country: z.string(),
  city: z.string(),
  plannedBranches: z.number(),
  logoUrl: z.string().nullable(),
  logoStorageUrl: z.string().nullable(),
  currency: z.string(),
  taxRate: z.number(),
  receiptFooter: z.string(),
  acceptCash: z.boolean(),
  acceptCard: z.boolean(),
  acceptWallet: z.boolean(),
  acceptBankTransfer: z.boolean(),
  allowPartialPayments: z.boolean(),
  notifyNewOrder: z.boolean(),
  notifyLowStock: z.boolean(),
});

const tableShape = z.object({
  id: z.number(),
  code: z.string(),
  label: z.string(),
  seats: z.number(),
  branchId: z.number().nullable(),
  qrActive: z.boolean(),
  qrVersion: z.number(),
  area: z.string(),
  status: z.enum(schema.TABLE_STATUSES),
  openOrders: z.number(),
});

const branchShape = z.object({
  id: z.number(),
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  managerName: z.string(),
  managerEmail: z.string(),
  active: z.boolean(),
});

const supplierShape = z.object({
  id: z.number(),
  name: z.string(),
  contactPerson: z.string(),
  phone: z.string(),
  email: z.string(),
  address: z.string(),
});

const inventoryItemShape = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.string(),
  unit: z.string(),
  quantity: z.number(),
  reorderLevel: z.number(),
  costPrice: z.number(),
  supplierId: z.number().nullable(),
  lowStock: z.boolean(),
});

const inventoryLogShape = z.object({
  id: z.number(),
  itemId: z.number(),
  itemName: z.string(),
  type: z.string(),
  quantityChange: z.number(),
  reason: z.string(),
  createdAt: z.string(),
});

const purchaseOrderShape = z.object({
  id: z.number(),
  supplierId: z.number().nullable(),
  supplierName: z.string(),
  itemName: z.string(),
  quantity: z.number(),
  unit: z.string(),
  unitCost: z.number(),
  status: z.string(),
  createdAt: z.string(),
});

const staffShape = z.object({
  id: z.number(),
  name: z.string(),
  role: z.string(),
  email: z.string(),
  phone: z.string(),
  pin: z.string(),
  branchId: z.number().nullable(),
  shift: z.string(),
  status: z.string(),
  presentToday: z.boolean(),
  lastActivity: z.string(),
});

const customerShape = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  notes: z.string(),
  orderCount: z.number(),
  totalSpent: z.number(),
});

const promotionShape = z.object({
  id: z.number(),
  name: z.string(),
  code: z.string(),
  type: z.string(),
  value: z.number(),
  minOrder: z.number(),
  active: z.boolean(),
});

const categoryShape = z.object({ id: z.number(), name: z.string() });

const menuItemShape = z.object({
  id: z.number(),
  categoryId: z.number().nullable(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  quantity: z.number(),
  modifiers: z.string(),
  imageUrl: z.string().nullable(),
  storageImageUrl: z.string().nullable(),
  available: z.boolean(),
});

const orderItemShape = z.object({
  id: z.number(),
  name: z.string(),
  unitPrice: z.number(),
  qty: z.number(),
  note: z.string(),
});

const orderShape = z.object({
  id: z.number(),
  tableId: z.number().nullable(),
  tableCode: z.string(),
  tableLabel: z.string(),
  status: z.enum(schema.ORDER_STATUSES),
  note: z.string(),
  total: z.number(),
  subtotal: z.number(),
  customerName: z.string(),
  customerId: z.number().nullable(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
  discount: z.number(),
  taxAmount: z.number(),
  source: z.string(),
  orderType: z.string(),
  cashierName: z.string(),
  amountPaid: z.number(),
  branchId: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  items: z.array(orderItemShape),
});

const paymentShape = z.object({
  id: z.number(),
  orderId: z.number(),
  method: z.string(),
  amount: z.number(),
  kind: z.string(),
  cashierName: z.string(),
  note: z.string(),
  createdAt: z.string(),
});

const shiftShape = z.object({
  id: z.number(),
  cashierName: z.string(),
  branchId: z.number().nullable(),
  openingCash: z.number(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  expectedCash: z.number().nullable(),
  countedCash: z.number().nullable(),
  difference: z.number().nullable(),
  status: z.string(),
});

async function readProfile(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings);
  const raw = new Map(rows.map((r) => [r.key, r.value]));
  const str = (key: string) => raw.get(key) ?? "";
  const logoKey = raw.get("logoBlobKey");
  const logoStorageUrl = raw.get("logoStorageUrl") || null;
  return {
    name: str("name"),
    tagline: str("tagline"),
    phone: str("phone"),
    hours: str("hours"),
    menuBaseUrl: str("menuBaseUrl"),
    address: str("address"),
    email: str("email"),
    ownerName: str("ownerName"),
    country: str("country"),
    city: str("city"),
    plannedBranches: Math.max(1, Number(raw.get("plannedBranches") ?? "1") || 1),
    // The Supabase Storage copy is the public copy once synced; the local
    // blob URL remains the fallback until then.
    logoUrl: logoStorageUrl ?? (logoKey ? await ctx.blobs.getUrl(logoKey) : null),
    logoStorageUrl,
    currency: raw.get("currency") || "PKR",
    taxRate: Number(raw.get("taxRate") ?? "0") || 0,
    receiptFooter: str("receiptFooter"),
    acceptCash: raw.get("acceptCash") !== "0",
    acceptCard: raw.get("acceptCard") !== "0",
    acceptWallet: raw.get("acceptWallet") === "1",
    acceptBankTransfer: raw.get("acceptBankTransfer") === "1",
    allowPartialPayments: raw.get("allowPartialPayments") !== "0",
    notifyNewOrder: raw.get("notifyNewOrder") !== "0",
    notifyLowStock: raw.get("notifyLowStock") !== "0",
  };
}

async function loadOrders(ctx: Ctx, statuses?: schema.OrderStatus[]) {
  const db = ctx.db<typeof schema>();
  const tableRows = await db.select().from(schema.tables);
  const tableById = new Map(tableRows.map((t) => [t.id, t]));
  let orderRows = await db.select().from(schema.orders).orderBy(desc(schema.orders.id)).limit(200);
  if (statuses) orderRows = orderRows.filter((o) => statuses.includes(o.status));
  const items = orderRows.length
    ? await db
        .select()
        .from(schema.orderItems)
        .where(inArray(schema.orderItems.orderId, orderRows.map((o) => o.id)))
        .orderBy(asc(schema.orderItems.id))
    : [];
  return orderRows.map((o) => {
    const own = items.filter((i) => i.orderId === o.id);
    const table = o.tableId !== null ? tableById.get(o.tableId) : undefined;
    const subtotal = own.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
    return {
      id: o.id,
      tableId: o.tableId,
      tableCode: table?.code ?? "",
      tableLabel:
        table?.label ?? (o.orderType === "delivery" ? "Delivery" : o.orderType === "takeaway" ? "Takeaway" : "Counter"),
      status: o.status,
      note: o.note,
      subtotal,
      total: subtotal - o.discount + o.taxAmount,
      customerName: o.customerName,
      customerId: o.customerId,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      discount: o.discount,
      taxAmount: o.taxAmount,
      source: o.source,
      orderType: o.orderType,
      cashierName: o.cashierName,
      amountPaid: o.amountPaid,
      branchId: o.branchId,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      items: own.map((i) => ({ id: i.id, name: i.name, unitPrice: i.unitPrice, qty: i.qty, note: i.note })),
    };
  });
}

/**
 * Recomputes a table's floor status from its live orders and stores it:
 * any preparing ticket → Preparing; a served-but-unpaid bill → Billing;
 * any other live ticket → Ordered; a held ticket → Occupied; nothing live
 * → Available. A table staff marked Reserved keeps that status until its
 * next order arrives or staff change it — the override is never silently
 * cleared by background events.
 */
async function syncTableStatus(ctx: Ctx, tableId: number | null) {
  if (tableId === null) return;
  const db = ctx.db<typeof schema>();
  const [table] = await db.select().from(schema.tables).where(eq(schema.tables.id, tableId));
  if (!table) return;
  const live = await db
    .select({ status: schema.orders.status })
    .from(schema.orders)
    .where(eq(schema.orders.tableId, tableId));
  const liveStatuses = live
    .map((o) => o.status)
    .filter((s) => !["paid", "cancelled"].includes(s));
  let next: schema.TableStatus;
  if (liveStatuses.includes("preparing")) next = "Preparing";
  else if (liveStatuses.includes("served")) next = "Billing";
  else if (liveStatuses.some((s) => ["new", "accepted", "ready"].includes(s))) next = "Ordered";
  else if (liveStatuses.includes("held")) next = "Occupied";
  else next = "Available";
  if (table.status === "Reserved" && next === "Available") return;
  if (table.status !== next) {
    await db.update(schema.tables).set({ status: next }).where(eq(schema.tables.id, tableId));
  }
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns everything the app renders: restaurant profile, tables with open-order counts, menu categories and dishes (with photo URLs), and the 200 most recent orders with their items.",
    request: z.object({}),
    response: z.object({
      profile: profileShape,
      tables: z.array(tableShape),
      categories: z.array(categoryShape),
      menuItems: z.array(menuItemShape),
      orders: z.array(orderShape),
      branches: z.array(branchShape),
      suppliers: z.array(supplierShape),
      inventoryItems: z.array(inventoryItemShape),
      inventoryLogs: z.array(inventoryLogShape),
      purchaseOrders: z.array(purchaseOrderShape),
      staff: z.array(staffShape),
      customers: z.array(customerShape),
      promotions: z.array(promotionShape),
      payments: z.array(paymentShape),
      shifts: z.array(shiftShape),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const profile = await readProfile(ctx);
      const tableRows = await db
        .select()
        .from(schema.tables)
        .orderBy(asc(schema.tables.sort), asc(schema.tables.id));
      const openOrders = await db
        .select({ tableId: schema.orders.tableId })
        .from(schema.orders)
        .where(inArray(schema.orders.status, ["new", "accepted", "preparing", "ready", "served"]));
      const openCount = new Map<number, number>();
      for (const o of openOrders) {
        if (o.tableId !== null) openCount.set(o.tableId, (openCount.get(o.tableId) ?? 0) + 1);
      }
      const categoryRows = await db
        .select()
        .from(schema.categories)
        .orderBy(asc(schema.categories.sort), asc(schema.categories.id));
      const itemRows = await db
        .select()
        .from(schema.menuItems)
        .orderBy(asc(schema.menuItems.sort), asc(schema.menuItems.id));
      const menuItems = await Promise.all(
        itemRows.map(async (item) => ({
          id: item.id,
          categoryId: item.categoryId,
          name: item.name,
          description: item.description,
          price: item.price,
          quantity: item.quantity,
          modifiers: item.modifiers,
          imageUrl: item.storageImageUrl ?? (item.imageBlobKey ? await ctx.blobs.getUrl(item.imageBlobKey) : null),
          storageImageUrl: item.storageImageUrl,
          available: item.available,
        })),
      );
      const orders = await loadOrders(ctx);
      const branchRows = await db
        .select()
        .from(schema.branches)
        .orderBy(asc(schema.branches.sort), asc(schema.branches.id));
      const supplierRows = await db
        .select()
        .from(schema.suppliers)
        .orderBy(asc(schema.suppliers.id));
      const inventoryRows = await db
        .select()
        .from(schema.inventoryItems)
        .orderBy(asc(schema.inventoryItems.name));
      const logRows = await db
        .select()
        .from(schema.inventoryLogs)
        .orderBy(desc(schema.inventoryLogs.id))
        .limit(100);
      const poRows = await db
        .select()
        .from(schema.purchaseOrders)
        .orderBy(desc(schema.purchaseOrders.id))
        .limit(100);
      const staffRows = await db
        .select()
        .from(schema.staffMembers)
        .orderBy(asc(schema.staffMembers.id));
      const customerRows = await db
        .select()
        .from(schema.customers)
        .orderBy(asc(schema.customers.name));
      const promoRows = await db
        .select()
        .from(schema.promotions)
        .orderBy(desc(schema.promotions.id));
      const paymentRows = await db
        .select()
        .from(schema.payments)
        .orderBy(desc(schema.payments.id))
        .limit(300);
      const shiftRows = await db
        .select()
        .from(schema.shifts)
        .orderBy(desc(schema.shifts.id))
        .limit(60);
      return {
        profile,
        tables: tableRows.map((t) => ({
          id: t.id,
          code: t.code,
          label: t.label,
          seats: t.seats,
          branchId: t.branchId,
          qrActive: t.qrActive,
          qrVersion: t.qrVersion,
          area: t.area,
          status: t.status,
          openOrders: openCount.get(t.id) ?? 0,
        })),
        categories: categoryRows.map((c) => ({ id: c.id, name: c.name })),
        menuItems,
        orders,
        branches: branchRows.map((b) => ({
          id: b.id,
          name: b.name,
          address: b.address,
          phone: b.phone,
          managerName: b.managerName,
          managerEmail: b.managerEmail,
          active: b.active,
        })),
        suppliers: supplierRows.map((s) => ({
          id: s.id,
          name: s.name,
          contactPerson: s.contactPerson,
          phone: s.phone,
          email: s.email,
          address: s.address,
        })),
        inventoryItems: inventoryRows.map((i) => ({
          id: i.id,
          name: i.name,
          kind: i.kind,
          unit: i.unit,
          quantity: i.quantity,
          reorderLevel: i.reorderLevel,
          costPrice: i.costPrice,
          supplierId: i.supplierId,
          lowStock: i.quantity <= i.reorderLevel,
        })),
        inventoryLogs: logRows.map((l) => ({
          id: l.id,
          itemId: l.itemId,
          itemName: l.itemName,
          type: l.type,
          quantityChange: l.quantityChange,
          reason: l.reason,
          createdAt: l.createdAt.toISOString(),
        })),
        purchaseOrders: poRows.map((p) => ({
          id: p.id,
          supplierId: p.supplierId,
          supplierName: p.supplierName,
          itemName: p.itemName,
          quantity: p.quantity,
          unit: p.unit,
          unitCost: p.unitCost,
          status: p.status,
          createdAt: p.createdAt.toISOString(),
        })),
        staff: staffRows.map((s) => ({
          id: s.id,
          name: s.name,
          role: s.role,
          email: s.email,
          phone: s.phone,
          pin: s.pin,
          branchId: s.branchId,
          shift: s.shift,
          status: s.status,
          presentToday: s.presentToday,
          lastActivity: s.lastActivity,
        })),
        customers: customerRows.map((c) => {
          const own = orders.filter((o) => o.customerId === c.id && o.status !== "cancelled");
          return {
            id: c.id,
            name: c.name,
            phone: c.phone,
            email: c.email,
            notes: c.notes,
            orderCount: own.length,
            totalSpent: own.reduce((sum, o) => sum + o.total, 0),
          };
        }),
        promotions: promoRows.map((p) => ({
          id: p.id,
          name: p.name,
          code: p.code,
          type: p.type,
          value: p.value,
          minOrder: p.minOrder,
          active: p.active,
        })),
        payments: paymentRows.map((p) => ({
          id: p.id,
          orderId: p.orderId,
          method: p.method,
          amount: p.amount,
          kind: p.kind,
          cashierName: p.cashierName,
          note: p.note,
          createdAt: p.createdAt.toISOString(),
        })),
        shifts: shiftRows.map((s) => ({
          id: s.id,
          cashierName: s.cashierName,
          branchId: s.branchId,
          openingCash: s.openingCash,
          openedAt: s.openedAt.toISOString(),
          closedAt: s.closedAt ? s.closedAt.toISOString() : null,
          expectedCash: s.expectedCash,
          countedCash: s.countedCash,
          difference:
            s.expectedCash !== null && s.countedCash !== null ? s.countedCash - s.expectedCash : null,
          status: s.status,
        })),
      };
    },
  }),

  saveProfile: defineAction({
    description:
      "Saves the restaurant profile and owner settings: name, tagline, phone, hours, public menu link, address, email, currency, tax rate, receipt footer, accepted payment methods, and notification preferences.",
    request: z.object({
      name: z.string().trim().max(80),
      tagline: z.string().trim().max(120),
      phone: z.string().trim().max(30),
      hours: z.string().trim().max(80),
      menuBaseUrl: z.string().trim().max(300),
      address: z.string().trim().max(200).optional(),
      email: z.string().trim().max(80).optional(),
      ownerName: z.string().trim().max(60).optional(),
      country: z.string().trim().max(60).optional(),
      city: z.string().trim().max(60).optional(),
      plannedBranches: z.number().int().min(1).max(50).optional(),
      currency: z.string().trim().max(8).optional(),
      taxRate: z.number().min(0).max(50).optional(),
      receiptFooter: z.string().trim().max(200).optional(),
      acceptCash: z.boolean().optional(),
      acceptCard: z.boolean().optional(),
      acceptWallet: z.boolean().optional(),
      acceptBankTransfer: z.boolean().optional(),
      allowPartialPayments: z.boolean().optional(),
      notifyNewOrder: z.boolean().optional(),
      notifyLowStock: z.boolean().optional(),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const stored: Record<string, string> = {
        name: args.name,
        tagline: args.tagline,
        phone: args.phone,
        hours: args.hours,
        menuBaseUrl: args.menuBaseUrl,
        address: args.address ?? "",
        email: args.email ?? "",
        ownerName: args.ownerName ?? "",
        country: args.country ?? "",
        city: args.city ?? "",
        plannedBranches: String(args.plannedBranches ?? 1),
        currency: args.currency ?? "PKR",
        taxRate: String(args.taxRate ?? 0),
        receiptFooter: args.receiptFooter ?? "",
        acceptCash: args.acceptCash === false ? "0" : "1",
        acceptCard: args.acceptCard === false ? "0" : "1",
        acceptWallet: args.acceptWallet ? "1" : "0",
        acceptBankTransfer: args.acceptBankTransfer ? "1" : "0",
        allowPartialPayments: args.allowPartialPayments === false ? "0" : "1",
        notifyNewOrder: args.notifyNewOrder === false ? "0" : "1",
        notifyLowStock: args.notifyLowStock === false ? "0" : "1",
      };
      const [first, ...rest] = Object.entries(stored).map(([key, value]) =>
        db
          .insert(schema.settings)
          .values({ key, value })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value } }),
      );
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addTable: defineAction({
    description: "Adds a dining table with a code like T-01, a label, a seat count, a floor area, and an optional branch.",
    request: z.object({
      code: z.string().trim().min(1).max(12),
      label: z.string().trim().min(1).max(40),
      seats: z.number().int().min(1).max(40),
      area: z.string().trim().max(40).optional(),
      branchId: z.number().int().positive().nullable().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const count = await db.select({ id: schema.tables.id }).from(schema.tables);
      const [row] = await db
        .insert(schema.tables)
        .values({
          code: args.code,
          label: args.label,
          seats: args.seats,
          area: args.area ?? "Main Hall",
          branchId: args.branchId ?? null,
          sort: count.length,
        })
        .returning();
      if (!row) throw new Error("addTable: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateTable: defineAction({
    description: "Updates a table's label, seats, floor area, and branch assignment.",
    request: z.object({
      id: z.number().int().positive(),
      label: z.string().trim().min(1).max(40),
      seats: z.number().int().min(1).max(40),
      area: z.string().trim().max(40),
      branchId: z.number().int().positive().nullable(),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.tables)
        .set({ label: args.label, seats: args.seats, area: args.area, branchId: args.branchId })
        .where(eq(schema.tables.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTable: defineAction({
    description: "Deletes a table that has no open orders.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.tableId, args.id));
      if (rows.some((o) => ["new", "accepted", "preparing", "ready", "served"].includes(o.status))) {
        throw new Error("This table still has open orders. Settle or cancel them first.");
      }
      await db.delete(schema.tables).where(eq(schema.tables.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addCategory: defineAction({
    description: "Adds a menu category such as BBQ, Karahi, or Drinks.",
    request: z.object({ name: z.string().trim().min(1).max(40) }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const count = await db.select({ id: schema.categories.id }).from(schema.categories);
      const [row] = await db
        .insert(schema.categories)
        .values({ name: args.name, sort: count.length })
        .returning();
      if (!row) throw new Error("addCategory: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteCategory: defineAction({
    description: "Deletes a menu category; its dishes stay on the menu as uncategorised.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.menuItems)
        .set({ categoryId: null })
        .where(eq(schema.menuItems.categoryId, args.id));
      await db.delete(schema.categories).where(eq(schema.categories.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveMenuItem: defineAction({
    description:
      "Creates a dish, or updates the dish with the given id: name, category, description, price in rupees, availability, and an optional photo (uploaded, kept, or removed).",
    request: z.object({
      id: z.number().int().positive().nullable(),
      categoryId: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(80),
      description: z.string().trim().max(240),
      price: z.number().int().min(0).max(1000000),
      quantity: z.number().int().min(0).max(100000).optional(),
      modifiers: z.string().trim().max(200).optional(),
      available: z.boolean(),
      image: z
        .object({ dataBase64: z.string().min(1), mimeType: z.string().min(1).max(60) })
        .nullable()
        .optional(),
      removeImage: z.boolean().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let imageBlobKey: string | null | undefined;
      if (args.image) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(args.image.mimeType)) {
          throw new Error("Dish photo must be a JPEG, PNG, or WebP image.");
        }
        const bytes = Buffer.from(args.image.dataBase64, "base64");
        if (bytes.length > 5 * 1024 * 1024) throw new Error("Dish photo is too large (max 5 MB).");
        imageBlobKey = `dish-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await ctx.blobs.put(imageBlobKey, new Uint8Array(bytes), { contentType: args.image.mimeType });
      } else if (args.removeImage) {
        imageBlobKey = null;
      }
      const values = {
        categoryId: args.categoryId,
        name: args.name,
        description: args.description,
        price: args.price,
        available: args.available,
        ...(args.quantity !== undefined ? { quantity: args.quantity } : {}),
        ...(args.modifiers !== undefined ? { modifiers: args.modifiers } : {}),
        // A replaced or removed photo invalidates the Supabase Storage
        // mirror — the new bytes have not been uploaded there yet.
        ...(imageBlobKey !== undefined ? { imageBlobKey, storageImageUrl: null } : {}),
      };
      if (args.id) {
        const [row] = await db
          .update(schema.menuItems)
          .set(values)
          .where(eq(schema.menuItems.id, args.id))
          .returning();
        if (!row) throw new Error("That dish no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const count = await db.select({ id: schema.menuItems.id }).from(schema.menuItems);
      const [row] = await db
        .insert(schema.menuItems)
        .values({ ...values, sort: count.length })
        .returning();
      if (!row) throw new Error("saveMenuItem: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteMenuItem: defineAction({
    description: "Deletes a dish from the menu. Past order tickets keep their snapshot of it.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.menuItems).where(eq(schema.menuItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  placeOrder: defineAction({
    description:
      "Places an order from the customer's cart or the POS. Dish names and prices are snapshotted from the current menu; unavailable dishes are rejected. Tax is always recomputed on the server from the configured rate (QR orders included). Dine-in and QR orders need a table; takeaway and delivery orders are counter orders with no table. An idempotency key makes retries safe: resubmitting with the same key returns the original order instead of duplicating it.",
    request: z.object({
      tableId: z.number().int().positive().nullable().optional(),
      idempotencyKey: z.string().trim().min(8).max(80).optional(),
      note: z.string().trim().max(300),
      customerName: z.string().trim().max(60).optional(),
      customerId: z.number().int().positive().nullable().optional(),
      paymentMethod: z.string().trim().max(20).optional(),
      discount: z.number().int().min(0).max(1000000).optional(),
      taxAmount: z.number().int().min(0).max(1000000).optional(),
      source: z.string().trim().max(10).optional(),
      payNow: z.boolean().optional(),
      orderType: z.enum(["dine-in", "takeaway", "delivery", "qr"]).optional(),
      cashierName: z.string().trim().max(60).optional(),
      held: z.boolean().optional(),
      items: z
        .array(
          z.object({
            menuItemId: z.number().int().positive(),
            qty: z.number().int().min(1).max(50),
            note: z.string().trim().max(120),
          }),
        )
        .min(1)
        .max(40),
    }),
    response: z.object({ orderId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Idempotency: a double-tap, a retried request, or a POS resubmission
      // carrying the same key returns the order that was already created —
      // no duplicate ticket, no duplicate charge.
      if (args.idempotencyKey) {
        const [dupe] = await db
          .select({ id: schema.orders.id })
          .from(schema.orders)
          .where(eq(schema.orders.idempotencyKey, args.idempotencyKey));
        if (dupe) return { orderId: dupe.id };
      }
      const source = args.source ?? "qr";
      const orderType = args.orderType ?? (source === "qr" ? "qr" : "dine-in");
      // Dine-in and QR orders belong to a real table. Takeaway and delivery
      // are counter orders: they are never rung up against a diner table.
      const needsTable = orderType === "dine-in" || orderType === "qr";
      let table: typeof schema.tables.$inferSelect | undefined;
      if (args.tableId != null) {
        const [found] = await db.select().from(schema.tables).where(eq(schema.tables.id, args.tableId));
        table = found;
        if (!table) throw new Error("That table no longer exists. Please pick your table again.");
      } else if (needsTable) {
        throw new Error("Pick the table this order belongs to first.");
      }
      if (table && !table.qrActive && source === "qr") {
        throw new Error("QR ordering is switched off for this table right now. Please ask the staff for help.");
      }
      const menuRows = await db
        .select()
        .from(schema.menuItems)
        .where(inArray(schema.menuItems.id, args.items.map((i) => i.menuItemId)));
      const menuById = new Map(menuRows.map((m) => [m.id, m]));
      const lines: { menuItemId: number; name: string; unitPrice: number; qty: number; note: string }[] = [];
      for (const item of args.items) {
        const dish = menuById.get(item.menuItemId);
        if (!dish) throw new Error("One of the dishes is no longer on the menu.");
        if (!dish.available) throw new Error(`${dish.name} is not available right now.`);
        lines.push({
          menuItemId: dish.id,
          name: dish.name,
          unitPrice: dish.price,
          qty: item.qty,
          note: item.note,
        });
      }
      // Server-side totals validation: prices come from the menu rows above,
      // the discount can never exceed the subtotal, and tax is recomputed
      // from the restaurant's configured rate for EVERY order — POS and QR
      // alike — so a QR order carries the same tax a POS bill does, and a
      // tampered client can never undercharge an order.
      const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
      const discount = Math.min(Math.max(0, args.discount ?? 0), subtotal);
      const profile = await readProfile(ctx);
      const taxAmount = Math.round(((subtotal - discount) * profile.taxRate) / 100);
      const total = subtotal - discount + taxAmount;
      const now = new Date();
      const paidNow = !!args.payNow;
      const held = !!args.held && !paidNow;
      const stockDrawn = lines.some((l) => (menuById.get(l.menuItemId)?.quantity ?? 0) > 0);
      const [order] = await db
        .insert(schema.orders)
        .values({
          tableId: table?.id ?? null,
          status: paidNow ? "paid" : held ? "held" : "new",
          note: args.note,
          customerName: args.customerName ?? "",
          customerId: args.customerId ?? null,
          paymentMethod: args.paymentMethod ?? "",
          paymentStatus: paidNow ? "paid" : "unpaid",
          discount,
          taxAmount,
          source,
          orderType,
          cashierName: args.cashierName ?? "",
          amountPaid: paidNow ? total : 0,
          branchId: table?.branchId ?? null,
          idempotencyKey: args.idempotencyKey ?? null,
          stockDrawn,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      if (!order) throw new Error("placeOrder: insert returned no rows");
      const [first, ...rest] = lines.map((line) =>
        db.insert(schema.orderItems).values({ orderId: order.id, ...line }),
      );
      if (first) await db.batch([first, ...rest]);
      // Stock draw-down: a dish whose quantity (servings in stock) is being
      // tracked in Menu Management counts down as orders are placed, never
      // below zero. A quantity of 0 means the owner is not tracking stock
      // for that dish; the Available toggle stays the ordering control.
      for (const line of lines) {
        const dish = menuById.get(line.menuItemId);
        if (dish && dish.quantity > 0) {
          await db
            .update(schema.menuItems)
            .set({ quantity: Math.max(0, dish.quantity - line.qty) })
            .where(eq(schema.menuItems.id, dish.id));
        }
      }
      if (paidNow) {
        // The counter sale is also a transaction-history row, so reports and
        // shift expected-cash reconcile against the same ledger.
        await db.insert(schema.payments).values({
          orderId: order.id,
          method: args.paymentMethod || "Cash",
          amount: total,
          kind: "payment",
          cashierName: args.cashierName ?? "",
          note: "Paid at order placement",
          createdAt: now,
        });
      }
      await syncTableStatus(ctx, order.tableId);
      ctx.invalidateQueries();
      return { orderId: order.id };
    },
  }),

  setOrderStatus: defineAction({
    description:
      "Moves an order along the line: new → preparing → ready → served → paid, or cancels it. Used by the kitchen, waiter, and counter views.",
    request: z.object({
      orderId: z.number().int().positive(),
      status: z.enum(schema.ORDER_STATUSES),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId));
      if (!existing) throw new Error("That order no longer exists.");
      if (existing.status === "paid" && args.status !== "paid") {
        throw new Error("This order is already completed and paid; it cannot move backwards.");
      }
      if (existing.status === "cancelled" && args.status !== "cancelled") {
        throw new Error("This order was cancelled; it cannot be reopened.");
      }
      if (args.status === "cancelled" && existing.status !== "cancelled" && existing.stockDrawn) {
        // Return the servings this order drew out of tracked dish stock.
        const own = await db
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, existing.id));
        for (const item of own) {
          if (item.menuItemId === null) continue;
          const [dish] = await db.select().from(schema.menuItems).where(eq(schema.menuItems.id, item.menuItemId));
          if (dish) {
            await db
              .update(schema.menuItems)
              .set({ quantity: dish.quantity + item.qty })
              .where(eq(schema.menuItems.id, dish.id));
          }
        }
      }
      const patch: Partial<typeof schema.orders.$inferInsert> = { status: args.status, updatedAt: new Date() };
      if (args.status === "paid" && existing.paymentStatus !== "paid") {
        // Completing an order settles whatever is still owed, recorded in
        // the payment ledger so reports and shifts reconcile.
        const items = await db
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, existing.id));
        const total =
          items.reduce((s, i) => s + i.unitPrice * i.qty, 0) - existing.discount + existing.taxAmount;
        const remaining = total - existing.amountPaid;
        if (remaining > 0) {
          await db.insert(schema.payments).values({
            orderId: existing.id,
            method: existing.paymentMethod || "Cash",
            amount: remaining,
            kind: "payment",
            cashierName: existing.cashierName,
            note: "Settled on completion",
          });
        }
        patch.paymentStatus = "paid";
        patch.amountPaid = total;
        if (!existing.paymentMethod) patch.paymentMethod = "Cash";
      }
      const [row] = await db
        .update(schema.orders)
        .set(patch)
        .where(eq(schema.orders.id, args.orderId))
        .returning();
      if (!row) throw new Error("That order no longer exists.");
      await syncTableStatus(ctx, existing.tableId);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  recordPayment: defineAction({
    description:
      "Records a payment or refund against an existing order in the payment ledger. The server recomputes the order total from its snapshotted items and rejects any payment beyond what is still owed (no duplicate billing) or any refund beyond what was collected. Partial payments leave the order 'partial' until the balance is covered.",
    request: z.object({
      orderId: z.number().int().positive(),
      method: z.string().trim().min(1).max(20),
      amount: z.number().int().min(1).max(10000000),
      kind: z.enum(["payment", "refund"]),
      cashierName: z.string().trim().max(60).optional(),
      note: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      amountPaid: z.number(),
      remaining: z.number(),
      paymentStatus: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId));
      if (!order) throw new Error("That order no longer exists.");
      if (order.status === "cancelled") throw new Error("A cancelled order cannot take payments.");
      const items = await db
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));
      const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0) - order.discount + order.taxAmount;
      let amountPaid = order.amountPaid;
      if (args.kind === "payment") {
        const remaining = total - amountPaid;
        if (remaining <= 0) throw new Error("This order is already fully paid — duplicate billing is blocked.");
        if (args.amount > remaining) {
          throw new Error(`That is more than the balance due (${remaining}). Record at most the balance.`);
        }
        amountPaid += args.amount;
      } else {
        if (amountPaid <= 0) throw new Error("Nothing has been collected on this order, so there is nothing to refund.");
        if (args.amount > amountPaid) throw new Error("A refund cannot exceed what was collected on this order.");
        amountPaid -= args.amount;
      }
      const now = new Date();
      await db.insert(schema.payments).values({
        orderId: order.id,
        method: args.method,
        amount: args.amount,
        kind: args.kind,
        cashierName: args.cashierName ?? order.cashierName,
        note: args.note ?? "",
        createdAt: now,
      });
      const paymentStatus = amountPaid >= total && total > 0 ? "paid" : amountPaid > 0 ? "partial" : "unpaid";
      const patch: Partial<typeof schema.orders.$inferInsert> = {
        amountPaid,
        paymentStatus,
        updatedAt: now,
      };
      if (args.kind === "payment") patch.paymentMethod = args.method;
      // A served order whose bill is now fully covered completes itself, so
      // the kitchen/waiter boards and the POS never disagree.
      if (paymentStatus === "paid" && order.status === "served") patch.status = "paid";
      await db.update(schema.orders).set(patch).where(eq(schema.orders.id, order.id));
      await syncTableStatus(ctx, order.tableId);
      ctx.invalidateQueries();
      return { amountPaid, remaining: Math.max(0, total - amountPaid), paymentStatus };
    },
  }),

  openShift: defineAction({
    description:
      "Opens a cashier shift (cash register session) with an opening cash float. A cashier can only have one open shift at a time.",
    request: z.object({
      cashierName: z.string().trim().min(1).max(60),
      openingCash: z.number().int().min(0).max(10000000),
      branchId: z.number().int().positive().nullable().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const open = await db.select().from(schema.shifts).where(eq(schema.shifts.status, "open"));
      if (open.some((s) => s.cashierName === args.cashierName)) {
        throw new Error(`${args.cashierName} already has an open shift. Close it before opening a new one.`);
      }
      const [row] = await db
        .insert(schema.shifts)
        .values({
          cashierName: args.cashierName,
          branchId: args.branchId ?? null,
          openingCash: args.openingCash,
          openedAt: new Date(),
          status: "open",
        })
        .returning();
      if (!row) throw new Error("openShift: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  closeShift: defineAction({
    description:
      "Closes a cashier shift with the counted cash. Expected cash is computed on the server as opening float + cash payments − cash refunds recorded during the shift — including cash taken for QR table bills, whose payment rows carry no cashier name; those belong to whichever shift was open when the money was taken.",
    request: z.object({
      shiftId: z.number().int().positive(),
      countedCash: z.number().int().min(0).max(100000000),
    }),
    response: z.object({ expectedCash: z.number(), difference: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [shift] = await db.select().from(schema.shifts).where(eq(schema.shifts.id, args.shiftId));
      if (!shift) throw new Error("That shift no longer exists.");
      if (shift.status !== "open") throw new Error("This shift is already closed.");
      const now = new Date();
      const rows = await db.select().from(schema.payments);
      const inShift = rows.filter(
        (p) =>
          p.method === "Cash" &&
          // QR table bills are settled under the table's order, which has no
          // cashier of its own — their cash still landed in this shift's
          // drawer, so unattributed cash rows inside the shift window count.
          (p.cashierName === shift.cashierName || p.cashierName === "") &&
          p.createdAt.getTime() >= shift.openedAt.getTime() &&
          p.createdAt.getTime() <= now.getTime(),
      );
      const cashIn = inShift.filter((p) => p.kind === "payment").reduce((s, p) => s + p.amount, 0);
      const cashOut = inShift.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0);
      const expectedCash = shift.openingCash + cashIn - cashOut;
      await db
        .update(schema.shifts)
        .set({ status: "closed", closedAt: now, expectedCash, countedCash: args.countedCash })
        .where(eq(schema.shifts.id, shift.id));
      ctx.invalidateQueries();
      return { expectedCash, difference: args.countedCash - expectedCash };
    },
  }),

  payTableBill: defineAction({
    description:
      "Marks every served (unpaid) order at a table as paid, settling its bill at the counter with the chosen payment method.",
    request: z.object({
      tableId: z.number().int().positive(),
      paymentMethod: z.string().trim().max(20).optional(),
    }),
    response: z.object({ settled: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const served = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.tableId, args.tableId));
      const due = served.filter((o) => o.status === "served");
      if (!due.length) return { settled: 0, total: 0 };
      const items = await db
        .select()
        .from(schema.orderItems)
        .where(inArray(schema.orderItems.orderId, due.map((o) => o.id)));
      const gross = items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
      const total = due.reduce(
        (sum, o) => sum + items.filter((i) => i.orderId === o.id).reduce((s, i) => s + i.unitPrice * i.qty, 0) - o.discount + o.taxAmount,
        0,
      );
      void gross;
      const now = new Date();
      for (const o of due) {
        const orderTotal =
          items.filter((i) => i.orderId === o.id).reduce((s, i) => s + i.unitPrice * i.qty, 0) -
          o.discount +
          o.taxAmount;
        const remaining = orderTotal - o.amountPaid;
        if (remaining > 0) {
          await db.insert(schema.payments).values({
            orderId: o.id,
            method: args.paymentMethod || o.paymentMethod || "Cash",
            amount: remaining,
            kind: "payment",
            cashierName: o.cashierName,
            note: "Table bill settled at the counter",
            createdAt: now,
          });
        }
      }
      const [first, ...rest] = due.map((o) => {
        const orderTotal =
          items.filter((i) => i.orderId === o.id).reduce((s, i) => s + i.unitPrice * i.qty, 0) -
          o.discount +
          o.taxAmount;
        return db
          .update(schema.orders)
          .set({
            status: "paid" as const,
            paymentStatus: "paid",
            paymentMethod: args.paymentMethod || o.paymentMethod || "Cash",
            amountPaid: orderTotal,
            updatedAt: now,
          })
          .where(eq(schema.orders.id, o.id));
      });
      if (first) await db.batch([first, ...rest]);
      await syncTableStatus(ctx, args.tableId);
      ctx.invalidateQueries();
      return { settled: due.length, total };
    },
  }),

  setOrderPayment: defineAction({
    description: "Records the payment method and paid/unpaid status on a single order.",
    request: z.object({
      orderId: z.number().int().positive(),
      paymentMethod: z.string().trim().max(20),
      paymentStatus: z.enum(["paid", "unpaid"]),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId));
      if (!order) throw new Error("That order no longer exists.");
      const patch: Partial<typeof schema.orders.$inferInsert> = {
        paymentMethod: args.paymentMethod,
        paymentStatus: args.paymentStatus,
        updatedAt: new Date(),
      };
      if (args.paymentStatus === "paid" && order.paymentStatus !== "paid") {
        // Keep the ledger honest: marking an order paid records the money.
        const items = await db
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, order.id));
        const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0) - order.discount + order.taxAmount;
        const remaining = total - order.amountPaid;
        if (remaining > 0) {
          await db.insert(schema.payments).values({
            orderId: order.id,
            method: args.paymentMethod || "Cash",
            amount: remaining,
            kind: "payment",
            cashierName: order.cashierName,
            note: "Marked paid from the order monitor",
          });
        }
        patch.amountPaid = total;
      }
      if (args.paymentStatus === "unpaid") patch.amountPaid = 0;
      await db.update(schema.orders).set(patch).where(eq(schema.orders.id, args.orderId));
      await syncTableStatus(ctx, order.tableId);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveBranch: defineAction({
    description: "Creates a branch, or updates the branch with the given id: name, address, phone, manager, and active flag.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(60),
      address: z.string().trim().max(200),
      phone: z.string().trim().max(30),
      managerName: z.string().trim().max(60),
      managerEmail: z.string().trim().max(80),
      active: z.boolean(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name,
        address: args.address,
        phone: args.phone,
        managerName: args.managerName,
        managerEmail: args.managerEmail,
        active: args.active,
      };
      if (args.id) {
        const [row] = await db.update(schema.branches).set(values).where(eq(schema.branches.id, args.id)).returning();
        if (!row) throw new Error("That branch no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const count = await db.select({ id: schema.branches.id }).from(schema.branches);
      const [row] = await db.insert(schema.branches).values({ ...values, sort: count.length }).returning();
      if (!row) throw new Error("saveBranch: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteBranch: defineAction({
    description: "Deletes a branch; its tables stay but lose the branch assignment.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.update(schema.tables).set({ branchId: null }).where(eq(schema.tables.branchId, args.id));
      await db.delete(schema.branches).where(eq(schema.branches.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveSupplier: defineAction({
    description: "Creates a supplier, or updates the supplier with the given id.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(60),
      contactPerson: z.string().trim().max(60),
      phone: z.string().trim().max(30),
      email: z.string().trim().max(80),
      address: z.string().trim().max(200),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name,
        contactPerson: args.contactPerson,
        phone: args.phone,
        email: args.email,
        address: args.address,
      };
      if (args.id) {
        const [row] = await db.update(schema.suppliers).set(values).where(eq(schema.suppliers.id, args.id)).returning();
        if (!row) throw new Error("That supplier no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db.insert(schema.suppliers).values(values).returning();
      if (!row) throw new Error("saveSupplier: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteSupplier: defineAction({
    description: "Deletes a supplier record.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.suppliers).where(eq(schema.suppliers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveInventoryItem: defineAction({
    description: "Creates an inventory item (ingredient or product), or updates the item with the given id: unit, quantity, reorder level, cost price, supplier.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(80),
      kind: z.enum(["ingredient", "product"]),
      unit: z.string().trim().min(1).max(16),
      quantity: z.number().min(0).max(1000000),
      reorderLevel: z.number().min(0).max(1000000),
      costPrice: z.number().int().min(0).max(1000000),
      supplierId: z.number().int().positive().nullable(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name,
        kind: args.kind,
        unit: args.unit,
        quantity: args.quantity,
        reorderLevel: args.reorderLevel,
        costPrice: args.costPrice,
        supplierId: args.supplierId,
      };
      if (args.id) {
        const [row] = await db.update(schema.inventoryItems).set(values).where(eq(schema.inventoryItems.id, args.id)).returning();
        if (!row) throw new Error("That inventory item no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db.insert(schema.inventoryItems).values(values).returning();
      if (!row) throw new Error("saveInventoryItem: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteInventoryItem: defineAction({
    description: "Deletes an inventory item.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.inventoryItems).where(eq(schema.inventoryItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adjustInventory: defineAction({
    description: "Adjusts an inventory item's stock by a signed quantity and logs the movement as an adjustment, waste record, or purchase.",
    request: z.object({
      itemId: z.number().int().positive(),
      type: z.enum(["adjustment", "waste", "purchase"]),
      quantityChange: z.number().min(-1000000).max(1000000),
      reason: z.string().trim().max(200),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const [item] = await db.select().from(schema.inventoryItems).where(eq(schema.inventoryItems.id, args.itemId));
      if (!item) throw new Error("That inventory item no longer exists.");
      const next = Math.max(0, item.quantity + args.quantityChange);
      await db.update(schema.inventoryItems).set({ quantity: next }).where(eq(schema.inventoryItems.id, args.itemId));
      await db.insert(schema.inventoryLogs).values({
        itemId: item.id,
        itemName: item.name,
        type: args.type,
        quantityChange: args.quantityChange,
        reason: args.reason,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  savePurchaseOrder: defineAction({
    description: "Creates a purchase order to a supplier, or updates its status (pending, received, cancelled). Receiving it adds the quantity to the matching inventory item.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      supplierId: z.number().int().positive().nullable(),
      itemName: z.string().trim().min(1).max(80),
      quantity: z.number().min(0).max(1000000),
      unit: z.string().trim().min(1).max(16),
      unitCost: z.number().int().min(0).max(1000000),
      status: z.enum(["pending", "received", "cancelled"]),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let supplierName = "";
      if (args.supplierId) {
        const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, args.supplierId));
        supplierName = s?.name ?? "";
      }
      if (args.id) {
        const [existing] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, args.id));
        if (!existing) throw new Error("That purchase order no longer exists.");
        const [row] = await db
          .update(schema.purchaseOrders)
          .set({ status: args.status })
          .where(eq(schema.purchaseOrders.id, args.id))
          .returning();
        if (!row) throw new Error("savePurchaseOrder: update returned no rows");
        if (args.status === "received" && existing.status !== "received") {
          const items = await db.select().from(schema.inventoryItems);
          const match = items.find((i) => i.name.toLowerCase() === existing.itemName.toLowerCase());
          if (match) {
            await db
              .update(schema.inventoryItems)
              .set({ quantity: match.quantity + existing.quantity })
              .where(eq(schema.inventoryItems.id, match.id));
            await db.insert(schema.inventoryLogs).values({
              itemId: match.id,
              itemName: match.name,
              type: "purchase",
              quantityChange: existing.quantity,
              reason: `Purchase order #${existing.id} received`,
            });
          }
        }
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db
        .insert(schema.purchaseOrders)
        .values({
          supplierId: args.supplierId,
          supplierName,
          itemName: args.itemName,
          quantity: args.quantity,
          unit: args.unit,
          unitCost: args.unitCost,
          status: args.status,
        })
        .returning();
      if (!row) throw new Error("savePurchaseOrder: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  saveStaff: defineAction({
    description: "Creates a staff profile, or updates the staff member with the given id: role, contact, PIN, shift, and status.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(60),
      role: z.string().trim().min(1).max(30),
      email: z.string().trim().max(80),
      phone: z.string().trim().max(30),
      pin: z.string().trim().max(8),
      branchId: z.number().int().positive().nullable().optional(),
      shift: z.string().trim().max(30),
      status: z.enum(["active", "inactive"]),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name,
        role: args.role,
        email: args.email,
        phone: args.phone,
        pin: args.pin,
        branchId: args.branchId ?? null,
        shift: args.shift,
        status: args.status,
        lastActivity: new Date().toLocaleString("en-PK"),
      };
      if (args.id) {
        const [row] = await db.update(schema.staffMembers).set(values).where(eq(schema.staffMembers.id, args.id)).returning();
        if (!row) throw new Error("That staff member no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db.insert(schema.staffMembers).values(values).returning();
      if (!row) throw new Error("saveStaff: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteStaff: defineAction({
    description: "Deletes a staff profile.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.staffMembers).where(eq(schema.staffMembers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setStaffAttendance: defineAction({
    description: "Marks a staff member present or absent for today and stamps their last activity time.",
    request: z.object({ id: z.number().int().positive(), present: z.boolean() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.staffMembers)
        .set({ presentToday: args.present, lastActivity: new Date().toLocaleString("en-PK") })
        .where(eq(schema.staffMembers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveCustomer: defineAction({
    description: "Creates a customer record, or updates the customer with the given id.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(60),
      phone: z.string().trim().max(30),
      email: z.string().trim().max(80),
      notes: z.string().trim().max(300),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, phone: args.phone, email: args.email, notes: args.notes };
      if (args.id) {
        const [row] = await db.update(schema.customers).set(values).where(eq(schema.customers.id, args.id)).returning();
        if (!row) throw new Error("That customer no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db.insert(schema.customers).values(values).returning();
      if (!row) throw new Error("saveCustomer: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteCustomer: defineAction({
    description: "Deletes a customer record; their past orders keep the name snapshot.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.customers).where(eq(schema.customers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  savePromotion: defineAction({
    description: "Creates a promotion or discount, or updates the promotion with the given id: percent or fixed value, promo code, minimum order, active flag.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      name: z.string().trim().min(1).max(60),
      code: z.string().trim().max(20),
      type: z.enum(["percent", "fixed"]),
      value: z.number().int().min(0).max(100000),
      minOrder: z.number().int().min(0).max(1000000),
      active: z.boolean(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name,
        code: args.code.toUpperCase(),
        type: args.type,
        value: args.value,
        minOrder: args.minOrder,
        active: args.active,
      };
      if (args.id) {
        const [row] = await db.update(schema.promotions).set(values).where(eq(schema.promotions.id, args.id)).returning();
        if (!row) throw new Error("That promotion no longer exists.");
        ctx.invalidateQueries();
        return { id: row.id };
      }
      const [row] = await db.insert(schema.promotions).values(values).returning();
      if (!row) throw new Error("savePromotion: insert returned no rows");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deletePromotion: defineAction({
    description: "Deletes a promotion.",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.promotions).where(eq(schema.promotions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  registerAccount: defineAction({
    description:
      "Creates a ShizPOS login account for a restaurant: email, salted password hash, owner name, and one of the seven platform roles. Also saves the restaurant onboarding profile (name, phone, country, city, address, planned branches) and creates placeholder branches.",
    request: z.object({
      email: z.string().trim().email().max(80),
      password: z.string().min(6).max(72),
      name: z.string().trim().min(1).max(60),
      role: z.enum([
        "Super Admin",
        "Restaurant Owner",
        "Branch Manager",
        "Cashier",
        "Waiter",
        "Kitchen Staff",
        "Inventory Manager",
      ]),
      restaurantName: z.string().trim().min(1).max(80),
      phone: z.string().trim().max(30),
      country: z.string().trim().max(60),
      city: z.string().trim().max(60),
      address: z.string().trim().max(200),
      plannedBranches: z.number().int().min(1).max(20),
    }),
    response: z.object({ email: z.string(), name: z.string(), role: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      const [existing] = await db.select().from(schema.accounts).where(eq(schema.accounts.email, email));
      if (existing) throw new Error("An account with this email already exists. Sign in instead.");
      const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${args.password}`));
      const passwordHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      await db.insert(schema.accounts).values({ email, passwordHash, salt, name: args.name, role: args.role });
      const stored: Record<string, string> = {
        name: args.restaurantName,
        email,
        phone: args.phone,
        ownerName: args.name,
        country: args.country,
        city: args.city,
        address: args.address,
        plannedBranches: String(args.plannedBranches),
      };
      const [first, ...rest] = Object.entries(stored).map(([key, value]) =>
        db
          .insert(schema.settings)
          .values({ key, value })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value } }),
      );
      if (first) await db.batch([first, ...rest]);
      const branchRows = await db.select({ id: schema.branches.id }).from(schema.branches);
      for (let i = branchRows.length + 2; i <= args.plannedBranches; i++) {
        await db.insert(schema.branches).values({ name: `Branch ${i}`, sort: i });
      }
      ctx.invalidateQueries();
      return { email, name: args.name, role: args.role };
    },
  }),

  loginAccount: defineAction({
    description:
      "Verifies an email and password against the registered ShizPOS accounts on the server and returns the account's stored role. Fails when the email is unknown or the password does not match.",
    request: z.object({
      email: z.string().trim().email().max(80),
      password: z.string().min(1).max(72),
    }),
    response: z.object({ email: z.string(), name: z.string(), role: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.email, email));
      if (!account) {
        throw new Error("No ShizPOS account found for this email. Register your restaurant first, or use a staff PIN.");
      }
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${account.salt}:${args.password}`),
      );
      const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      if (hash !== account.passwordHash) throw new Error("Incorrect password. Please try again.");
      return { email: account.email, name: account.name, role: account.role };
    },
  }),

  staffPinLogin: defineAction({
    description:
      "Signs a staff member in with the PIN stored on their active staff profile; returns their name and stored role so the session opens only the modules that role may use.",
    request: z.object({ pin: z.string().trim().min(4).max(8) }),
    response: z.object({ name: z.string(), role: z.string(), email: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.staffMembers);
      const match = rows.find((s) => s.pin === args.pin && s.status === "active");
      if (!match) throw new Error("No active staff profile matches that PIN. Ask your manager to check Staff Management.");
      await db
        .update(schema.staffMembers)
        .set({ lastActivity: new Date().toLocaleString("en-PK") })
        .where(eq(schema.staffMembers.id, match.id));
      ctx.invalidateQueries();
      return { name: match.name, role: match.role, email: match.email };
    },
  }),

  saveLogo: defineAction({
    description: "Uploads the restaurant logo (JPEG, PNG, or WebP, max 5 MB) shown on the dashboard, customer menu, and receipts, or removes it.",
    request: z.object({
      image: z
        .object({ dataBase64: z.string().min(1), mimeType: z.string().min(1).max(60) })
        .nullable()
        .optional(),
      remove: z.boolean().optional(),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      if (args.remove) {
        await db.batch([
          db
            .insert(schema.settings)
            .values({ key: "logoBlobKey", value: "" })
            .onConflictDoUpdate({ target: schema.settings.key, set: { value: "" } }),
          db
            .insert(schema.settings)
            .values({ key: "logoStorageUrl", value: "" })
            .onConflictDoUpdate({ target: schema.settings.key, set: { value: "" } }),
        ]);
        ctx.invalidateQueries();
        return { ok: true };
      }
      if (!args.image) throw new Error("Choose a logo image first.");
      if (!["image/jpeg", "image/png", "image/webp"].includes(args.image.mimeType)) {
        throw new Error("Logo must be a JPEG, PNG, or WebP image.");
      }
      const bytes = Buffer.from(args.image.dataBase64, "base64");
      if (bytes.length > 5 * 1024 * 1024) throw new Error("Logo is too large (max 5 MB).");
      const key = `logo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await ctx.blobs.put(key, new Uint8Array(bytes), { contentType: args.image.mimeType });
      await db.batch([
        db
          .insert(schema.settings)
          .values({ key: "logoBlobKey", value: key })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: key } }),
        // The new logo has not been mirrored to Supabase Storage yet.
        db
          .insert(schema.settings)
          .values({ key: "logoStorageUrl", value: "" })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: "" } }),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setDishStorageUrl: defineAction({
    description:
      "Records the Supabase Storage public URL of a dish photo after the client uploads the photo bytes to the shizpos-photos bucket (or clears it with null). Only URLs from that bucket (or a legacy Firebase copy not yet migrated) are accepted; menus then render the storage copy.",
    request: z.object({
      id: z.number().int().positive(),
      url: z
        .string()
        .max(2000)
        .refine(
          (u) =>
            u.startsWith(
              "https://whqgilebhlyaerjexejb.supabase.co/storage/v1/object/public/shizpos-photos/",
            ) ||
            // Legacy pre-Supabase copies stay valid until photo sync
            // copies them across to the shizpos-photos bucket.
            u.startsWith("https://firebasestorage.googleapis.com/v0/b/shizcon-restaurant.firebasestorage.app/o/"),
          { message: "Storage URL must come from the Supabase shizpos-photos bucket." },
        )
        .nullable(),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.menuItems)
        .set({ storageImageUrl: args.url })
        .where(eq(schema.menuItems.id, args.id))
        .returning();
      if (!row) throw new Error("That dish no longer exists.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setLogoStorageUrl: defineAction({
    description:
      "Records the Supabase Storage public URL of the restaurant logo after the client uploads the logo bytes to the shizpos-photos bucket (or clears it with null). Only URLs from that bucket (or a legacy Firebase copy not yet migrated) are accepted.",
    request: z.object({
      url: z
        .string()
        .max(2000)
        .refine(
          (u) =>
            u.startsWith(
              "https://whqgilebhlyaerjexejb.supabase.co/storage/v1/object/public/shizpos-photos/",
            ) ||
            // Legacy pre-Supabase copies stay valid until photo sync
            // copies them across to the shizpos-photos bucket.
            u.startsWith("https://firebasestorage.googleapis.com/v0/b/shizcon-restaurant.firebasestorage.app/o/"),
          { message: "Storage URL must come from the Supabase shizpos-photos bucket." },
        )
        .nullable(),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.settings)
        .values({ key: "logoStorageUrl", value: args.url ?? "" })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: args.url ?? "" } });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setTableQr: defineAction({
    description: "Switches a table's QR code on or off. While off, the customer menu refuses QR orders for that table (POS billing still works).",
    request: z.object({ id: z.number().int().positive(), active: z.boolean() }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.update(schema.tables).set({ qrActive: args.active }).where(eq(schema.tables.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  regenerateTableQr: defineAction({
    description: "Regenerates a table's QR code by bumping its QR version, so previously printed codes for that table no longer match the current one.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ version: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [table] = await db.select().from(schema.tables).where(eq(schema.tables.id, args.id));
      if (!table) throw new Error("That table no longer exists.");
      const version = table.qrVersion + 1;
      await db.update(schema.tables).set({ qrVersion: version }).where(eq(schema.tables.id, args.id));
      ctx.invalidateQueries();
      return { version };
    },
  }),

  setTableStatus: defineAction({
    description:
      "Staff override for a table's floor status (Available, Occupied, Ordered, Preparing, Billing, Reserved). Automatic order events keep the status in step afterwards; Reserved stays until staff change it or a new order arrives.",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(schema.TABLE_STATUSES),
    }),
    response: doneResponse,
    handler: async (ctx, args): Promise<z.infer<typeof doneResponse>> => {
      const db = ctx.db<typeof schema>();
      const [table] = await db.select().from(schema.tables).where(eq(schema.tables.id, args.id));
      if (!table) throw new Error("That table no longer exists.");
      await db.update(schema.tables).set({ status: args.status }).where(eq(schema.tables.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
