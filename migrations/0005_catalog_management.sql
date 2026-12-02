-- Keep deleted records for order references and reservation release.
CREATE TABLE product_details(
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 accent TEXT NOT NULL DEFAULT '',
 description TEXT NOT NULL DEFAULT '',
 image TEXT NOT NULL,
 back_image TEXT NOT NULL DEFAULT '',
 swatch TEXT NOT NULL DEFAULT '#20231c',
 active INTEGER NOT NULL DEFAULT 1,
 deleted INTEGER NOT NULL DEFAULT 0,
 version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO product_details(id,name,accent,image,back_image,swatch) VALUES
 ('01','Deep Purple','Aqua','/assets/purple.webp','/assets/purple-back.webp','#563378'),
 ('02','Matte Black','Neon Lime','/assets/black.webp','/assets/black-back.webp','#21231f'),
 ('03','White','Silver / Electric Blue','/assets/white.webp','/assets/white-back.webp','#fbfbff'),
 ('04','Crimson Red','Black','/assets/red.webp','/assets/red-back.webp','#b21836');
ALTER TABLE promo ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE promo ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
-- Freeze product names on existing order lines before administrators can rename them.
UPDATE orders SET lines=(
 SELECT json_group_array(json_set(line.value,'$.name',COALESCE(product.name,json_extract(line.value,'$.id'))))
 FROM json_each(orders.lines) AS line
 LEFT JOIN product_details AS product ON product.id=json_extract(line.value,'$.id')
);
