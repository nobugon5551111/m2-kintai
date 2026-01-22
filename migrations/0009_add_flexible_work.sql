-- フレックス勤務機能の追加
-- 作成日: 2026-01-22

-- attendance_recordsテーブルにis_flexible_work列を追加
ALTER TABLE attendance_records ADD COLUMN is_flexible_work INTEGER DEFAULT 0;

-- インデックスを作成（フレックス勤務の検索用）
CREATE INDEX IF NOT EXISTS idx_attendance_flexible_work ON attendance_records(is_flexible_work);
