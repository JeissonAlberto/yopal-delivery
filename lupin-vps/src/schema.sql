PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','proveedor','comprador','repartidor')),
 city TEXT NOT NULL, shop TEXT NOT NULL, keyhash TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT REFERENCES accounts(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shops (
 id TEXT PRIMARY KEY, city TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, address TEXT NOT NULL, source TEXT NOT NULL,
 approved INTEGER NOT NULL DEFAULT 0, opened INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0, listed INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products (
 id TEXT PRIMARY KEY, shop TEXT NOT NULL REFERENCES shops(id), name TEXT NOT NULL, price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
 UNIQUE(shop,name)
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, uid TEXT REFERENCES accounts(id), tag TEXT NOT NULL, shop TEXT REFERENCES shops(id), city TEXT NOT NULL,
 summary TEXT NOT NULL, dest TEXT NOT NULL, total INTEGER NOT NULL, fee INTEGER NOT NULL, stage TEXT NOT NULL, driver TEXT REFERENCES accounts(id),
 pin TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0, placed INTEGER NOT NULL DEFAULT (unixepoch()), UNIQUE(uid,tag)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_trip ON orders(driver) WHERE stage IN ('assigned','route');
CREATE INDEX IF NOT EXISTS queue ON orders(city,stage,placed);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, stamp INTEGER NOT NULL DEFAULT (unixepoch()));

-- Incremental migration. A rating belongs to one completed transaction.
CREATE TABLE IF NOT EXISTS reviews (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 shop_score INTEGER NOT NULL CHECK(shop_score BETWEEN 1 AND 5),
 driver_score INTEGER NOT NULL CHECK(driver_score BETWEEN 1 AND 5),
 body TEXT NOT NULL CHECK(length(body)<=400),
 state TEXT NOT NULL CHECK(state IN ('empty','pending','published','hidden')),
 reason TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS reports (
 review TEXT NOT NULL REFERENCES reviews(id), reporter TEXT NOT NULL REFERENCES accounts(id),
 reason TEXT NOT NULL CHECK(reason IN ('privacy','abuse','spam')),
 resolved INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL DEFAULT (unixepoch()),
 PRIMARY KEY(review,reporter)
);
CREATE TABLE IF NOT EXISTS request_fingerprints (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), digest TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS review_states ON reviews(state,created);
CREATE INDEX IF NOT EXISTS open_reports ON reports(review,resolved);
CREATE INDEX IF NOT EXISTS delivered_by_city ON orders(city,shop,id) WHERE stage='done';
CREATE INDEX IF NOT EXISTS rider_history ON orders(driver,city,stage,placed);
CREATE INDEX IF NOT EXISTS buyer_history ON orders(uid,city,stage,placed);
CREATE INDEX IF NOT EXISTS vendor_history ON orders(shop,city,stage,placed);
CREATE INDEX IF NOT EXISTS active_sessions ON sessions(uid,expires);
UPDATE orders SET pin='',tries=0,lock_until=0 WHERE stage IN ('done','cancelled') AND pin!='';
