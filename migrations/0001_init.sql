CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  address_json TEXT,
  items_json TEXT NOT NULL,
  subtotal_p INTEGER NOT NULL,
  shipping_p INTEGER NOT NULL,
  total_p INTEGER NOT NULL,
  cost_p INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  payment_mode TEXT NOT NULL,
  payment_ref TEXT,
  supplier_ref TEXT,
  tracking TEXT,
  utm_source TEXT,
  visitor TEXT
);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS orders_email ON orders(email);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_ref TEXT NOT NULL,
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS order_events_ref ON order_events(order_ref);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT,
  order_ref TEXT,
  message TEXT NOT NULL,
  intent TEXT,
  confidence REAL,
  draft_reply TEXT,
  reply TEXT,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets(status);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  type TEXT NOT NULL,
  path TEXT,
  product TEXT,
  ref_domain TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  value_p INTEGER
);
CREATE INDEX IF NOT EXISTS events_day ON events(day, type);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
