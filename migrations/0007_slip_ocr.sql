ALTER TABLE payment_slip ADD COLUMN ocr_reference TEXT;
ALTER TABLE payment_slip ADD COLUMN ocr_candidates TEXT NOT NULL DEFAULT '[]';
ALTER TABLE payment_slip ADD COLUMN ocr_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE payment_slip ADD COLUMN ocr_message TEXT NOT NULL DEFAULT '';
ALTER TABLE payment_slip ADD COLUMN ocr_confidence REAL;
