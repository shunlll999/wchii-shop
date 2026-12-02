CREATE TABLE IF NOT EXISTS account(email TEXT PRIMARY KEY,salt TEXT,hash TEXT);
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS session(token TEXT PRIMARY KEY,email TEXT,role TEXT,expires INTEGER);
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS item(id TEXT PRIMARY KEY,price INTEGER);
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS stock(id TEXT,size TEXT,qty INTEGER,PRIMARY KEY(id,size));
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS promo(code TEXT PRIMARY KEY,percent INTEGER,active INTEGER,cap INTEGER,expires TEXT,used INTEGER DEFAULT 0);
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,key TEXT UNIQUE,owner TEXT,name TEXT,phone TEXT,address TEXT,postcode TEXT,lines TEXT,subtotal INTEGER,discount INTEGER,shippingFee INTEGER,total INTEGER,coupon TEXT,status TEXT,tracking TEXT,created INTEGER,expires INTEGER);
--> statement-breakpoint
 CREATE TABLE IF NOT EXISTS throttle(k TEXT PRIMARY KEY,count INTEGER,until INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS payment(reference TEXT PRIMARY KEY, orderId TEXT UNIQUE);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS revision(id INTEGER PRIMARY KEY, value INTEGER NOT NULL CHECK(value>=0));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS expiry ON orders(status,expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS owner_orders ON orders(owner,created);