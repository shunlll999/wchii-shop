CREATE TABLE saved_address(owner TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL);
CREATE TABLE order_event(id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL);
INSERT INTO order_event(order_id,status,created) SELECT id,status,created FROM orders;
CREATE TRIGGER order_created AFTER INSERT ON orders BEGIN
 INSERT INTO order_event(order_id,status,created) VALUES(NEW.id,NEW.status,NEW.created);
END;
CREATE TRIGGER order_status_changed AFTER UPDATE OF status ON orders WHEN OLD.status<>NEW.status BEGIN
 INSERT INTO order_event(order_id,status,created) VALUES(NEW.id,NEW.status,CAST(unixepoch('subsec')*1000 AS INTEGER));
END;
CREATE INDEX order_event_order ON order_event(order_id,id);
CREATE TABLE refund_request(order_id TEXT PRIMARY KEY, reason TEXT NOT NULL, requested INTEGER NOT NULL, reference TEXT UNIQUE, refunded INTEGER, restocked INTEGER NOT NULL DEFAULT 0);
