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

-- Stock is opt-in per item. NULL (no row) means manual availability.
CREATE TABLE IF NOT EXISTS inventory (
 product TEXT PRIMARY KEY REFERENCES products(id),
 available INTEGER NOT NULL CHECK(available>=0),
 revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS stock_moves (
 channel TEXT NOT NULL CHECK(channel IN ('order','sale')),
 ref TEXT NOT NULL, product TEXT NOT NULL REFERENCES inventory(product),
 qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 20),
 PRIMARY KEY(channel,ref,product)
);
CREATE TABLE IF NOT EXISTS counter_sales (
 id TEXT PRIMARY KEY, shop TEXT NOT NULL REFERENCES shops(id),
 actor TEXT NOT NULL REFERENCES accounts(id), tag TEXT NOT NULL, digest TEXT NOT NULL,
 items TEXT NOT NULL, total INTEGER NOT NULL CHECK(total>0),
 paid INTEGER NOT NULL CHECK(paid>=total), created INTEGER NOT NULL DEFAULT (unixepoch()),
 voided INTEGER, void_actor TEXT REFERENCES accounts(id), UNIQUE(shop,tag)
);
CREATE INDEX IF NOT EXISTS shop_receipts ON counter_sales(shop,created DESC);

CREATE TABLE IF NOT EXISTS kit_requests (tag TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS tills (
 id TEXT PRIMARY KEY, shop TEXT NOT NULL REFERENCES shops(id), actor TEXT NOT NULL REFERENCES accounts(id),
 opened INTEGER NOT NULL DEFAULT(unixepoch()), base INTEGER NOT NULL CHECK(base>=0),
 closed INTEGER, expected INTEGER, counted INTEGER,
 CHECK((closed IS NULL AND expected IS NULL AND counted IS NULL) OR
       (closed IS NOT NULL AND expected IS NOT NULL AND counted IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS current_till ON tills(shop,actor) WHERE closed IS NULL;
CREATE TABLE IF NOT EXISTS till_sales (
 sale TEXT PRIMARY KEY REFERENCES counter_sales(id), till TEXT NOT NULL REFERENCES tills(id)
);
CREATE INDEX IF NOT EXISTS till_receipts ON till_sales(till);

-- A granted delivery profile belongs to exactly one buyer. No client selects its target.
CREATE TABLE IF NOT EXISTS rider_applications (
 buyer TEXT PRIMARY KEY REFERENCES accounts(id),
 request TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','declined')),
 rider TEXT UNIQUE REFERENCES accounts(id),
 created INTEGER NOT NULL DEFAULT (unixepoch()),
 CHECK ((status='approved')=(rider IS NOT NULL))
);
