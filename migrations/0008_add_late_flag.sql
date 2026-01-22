-- 遅刻フラグを追加
ALTER TABLE attendance_records ADD COLUMN is_late INTEGER DEFAULT 0;

-- 遅刻時間（分）を記録
ALTER TABLE attendance_records ADD COLUMN late_minutes INTEGER DEFAULT 0;
