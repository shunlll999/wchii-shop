CREATE TABLE payment_slip(
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL,
 image_hash TEXT NOT NULL,
 image TEXT NOT NULL,
 status TEXT NOT NULL,
 message TEXT NOT NULL,
 provider TEXT NOT NULL,
 reference TEXT,
 amount_cents INTEGER,
 transfer_at INTEGER,
 receiver_bank TEXT,
 receiver_mask TEXT,
 created INTEGER NOT NULL,
 checked INTEGER,
 claim TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 started INTEGER,
 UNIQUE(order_id,image_hash)
);
CREATE INDEX payment_slip_order ON payment_slip(order_id);
CREATE INDEX payment_slip_hash ON payment_slip(image_hash);
CREATE TABLE slip_transaction(reference TEXT PRIMARY KEY,order_id TEXT NOT NULL,created INTEGER NOT NULL);
