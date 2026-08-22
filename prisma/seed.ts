import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

function at(y: number, m: number, d: number, h: number, min = 0) {
  return new Date(y, m - 1, d, h, min, 0, 0);
}

function bill(minutes: number, rate: number) {
  return Math.round((minutes * rate) / 60);
}

async function main() {
  await db.productSale.deleteMany();
  await db.payment.deleteMany();
  await db.session.deleteMany();
  await db.expense.deleteMany();
  await db.activityLog.deleteMany();
  await db.product.deleteMany();
  await db.customer.deleteMany();
  await db.snookerTable.deleteMany();
  await db.user.deleteMany();
  await db.setting.deleteMany();

  const adminPass = await bcrypt.hash("admin123", 10);
  const staffPass = await bcrypt.hash("staff123", 10);

  const admin = await db.user.create({
    data: {
      name: "Club Owner",
      email: "admin@snooker.club",
      passwordHash: adminPass,
      role: "ADMIN",
    },
  });

  const staff = await db.user.create({
    data: {
      name: "Ahmed Cashier",
      email: "staff@snooker.club",
      passwordHash: staffPass,
      role: "STAFF",
    },
  });

  await db.setting.create({
    data: {
      clubName: "Cue Masters Snooker Club",
      address: "Main Boulevard, Lahore",
      phone: "0300-1234567",
      currency: "Rs.",
      defaultHourlyRate: 600,
      taxPercent: 0,
      billingMethod: "PER_MINUTE",
      receiptFooter: "Thank you for playing at Cue Masters. Come again!",
    },
  });

  const rates = [600, 700, 600, 600, 650, 600];
  const tables = await Promise.all(
    [1, 2, 3, 4, 5, 6].map((n, i) =>
      db.snookerTable.create({
        data: {
          name: `Table ${n}`,
          type: n <= 2 ? "Premium" : "Standard",
          hourlyRate: rates[i],
          status: "AVAILABLE",
          sortOrder: n,
        },
      }),
    ),
  );

  const customers = await Promise.all(
    [
      ["Ali Khan", "03001230001"],
      ["Hamza Sheikh", "03001230002"],
      ["Usman Ali", "03001230003"],
      ["Bilal Ahmed", "03001230004"],
      ["Sara Malik", "03001230005"],
      ["Zain Raza", "03001230006"],
      ["Omar Farooq", "03001230007"],
      ["Hassan Iqbal", "03001230008"],
    ].map(([name, phone]) => db.customer.create({ data: { name, phone } })),
  );

  const products = await Promise.all(
    [
      ["Pepsi", 150, "Drinks", 80],
      ["Water", 80, "Drinks", 120],
      ["Tea", 150, "Drinks", 50],
      ["Coffee", 200, "Drinks", 40],
      ["Chips", 100, "Snacks", 60],
    ].map(([name, price, category, stock]) =>
      db.product.create({
        data: { name: String(name), price: Number(price), category: String(category), stock: Number(stock) },
      }),
    ),
  );

  const closed: Array<{
    table: number;
    customer: number;
    start: Date;
    minutes: number;
    discount?: number;
    paid?: "full" | "partial" | "none";
  }> = [];

  for (let day = 1; day <= 20; day++) {
    const sessionsToday = 4 + (day % 5);
    for (let i = 0; i < sessionsToday; i++) {
      const startHour = 14 + (i * 2) % 8;
      closed.push({
        table: i % 6,
        customer: (day + i) % customers.length,
        start: at(2026, 8, day, startHour, (i * 7) % 50),
        minutes: 45 + ((day + i) * 13) % 90,
        discount: i === 1 && day % 4 === 0 ? 100 : 0,
        paid: day === 20 && i === 0 ? "partial" : "full",
      });
    }
  }

  for (const row of closed) {
    const table = tables[row.table];
    const customer = customers[row.customer];
    const end = new Date(row.start.getTime() + row.minutes * 60_000);
    const auto = bill(row.minutes, table.hourlyRate);
    const finalAmount = auto - (row.discount ?? 0);
    const paidAmount =
      row.paid === "full" ? finalAmount : row.paid === "partial" ? Math.round(finalAmount * 0.8) : 0;
    const pending = finalAmount - paidAmount;
    const status = pending <= 0 ? (row.discount ? "DISCOUNTED" : "PAID") : paidAmount > 0 ? "PARTIAL" : "UNPAID";

    const session = await db.session.create({
      data: {
        customerId: customer.id,
        tableId: table.id,
        startTime: row.start,
        endTime: end,
        durationMs: row.minutes * 60_000,
        hourlyRate: table.hourlyRate,
        automaticAmount: auto,
        discount: row.discount ?? 0,
        finalAmount,
        paidAmount,
        pendingAmount: pending,
        paymentStatus: status,
        status: "CLOSED",
        createdById: staff.id,
        closedById: staff.id,
      },
    });

    if (paidAmount > 0) {
      await db.payment.create({
        data: {
          sessionId: session.id,
          customerId: customer.id,
          userId: staff.id,
          amount: paidAmount,
          method: "CASH",
        },
      });
    }

    if (row.minutes % 3 === 0) {
      const product = products[row.table % products.length];
      await db.productSale.create({
        data: {
          productId: product.id,
          sessionId: session.id,
          customerId: customer.id,
          userId: staff.id,
          quantity: 1,
          unitPrice: product.price,
          total: product.price,
        },
      });
    }
  }

  // Two live sessions for dashboard (start timestamps are in the past so timers stay correct after refresh)
  const live1Start = new Date(Date.now() - 85 * 60_000);
  await db.session.create({
    data: {
      customerId: customers[0].id,
      tableId: tables[1].id,
      startTime: live1Start,
      hourlyRate: tables[1].hourlyRate,
      status: "ACTIVE",
      paymentStatus: "UNPAID",
      createdById: staff.id,
    },
  });
  await db.snookerTable.update({ where: { id: tables[1].id }, data: { status: "PLAYING" } });

  const live2Start = new Date(Date.now() - 45 * 60_000);
  await db.session.create({
    data: {
      customerId: customers[1].id,
      tableId: tables[3].id,
      startTime: live2Start,
      hourlyRate: tables[3].hourlyRate,
      status: "ACTIVE",
      paymentStatus: "UNPAID",
      createdById: admin.id,
    },
  });
  await db.snookerTable.update({ where: { id: tables[3].id }, data: { status: "PLAYING" } });

  const expenseCats = ["ELECTRICITY", "RENT", "STAFF_SALARY", "MAINTENANCE", "TEA_DRINKS", "EQUIPMENT"];
  for (let day = 1; day <= 20; day++) {
    if (day % 3 !== 0) continue;
    await db.expense.create({
      data: {
        category: expenseCats[day % expenseCats.length],
        amount: 1500 + (day % 5) * 400,
        note: "Daily operations",
        date: at(2026, 8, day, 10),
        userId: admin.id,
      },
    });
  }

  await db.expense.create({
    data: {
      category: "RENT",
      amount: 50000,
      note: "August rent",
      date: at(2026, 8, 1, 9),
      userId: admin.id,
    },
  });

  await db.activityLog.createMany({
    data: [
      {
        userId: admin.id,
        action: "LOGIN",
        entity: "User",
        details: "Admin signed in",
      },
      {
        userId: admin.id,
        action: "UPDATE",
        entity: "SnookerTable",
        entityId: tables[1].id,
        details: "Admin changed Table 2 rate from Rs.600 → Rs.700",
      },
    ],
  });

  console.log("Seeded Cue Masters Snooker Club");
  console.log("Admin: admin@snooker.club / admin123");
  console.log("Staff: staff@snooker.club / staff123");
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
