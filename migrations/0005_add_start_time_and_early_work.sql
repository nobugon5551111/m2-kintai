-- 従業員テーブルに所定始業時刻を追加
ALTER TABLE employees ADD COLUMN standard_start_time TEXT DEFAULT '09:00';

-- 勤怠記録テーブルに早朝業務フラグを追加
ALTER TABLE attendance_records ADD COLUMN is_early_work INTEGER DEFAULT 0;

-- 既存従業員のデフォルト始業時刻を設定（配送業務は8時、それ以外は9時と仮定）
-- 注: 実際の業務内容に応じて手動で調整が必要
UPDATE employees SET standard_start_time = '08:00' WHERE employee_type = 'employee';
UPDATE employees SET standard_start_time = '09:00' WHERE employee_type = 'temp';

-- インデックス追加（パフォーマンス最適化）
CREATE INDEX IF NOT EXISTS idx_attendance_early_work ON attendance_records(is_early_work);
