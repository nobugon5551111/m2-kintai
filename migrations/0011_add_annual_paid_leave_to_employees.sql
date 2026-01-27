-- 従業員テーブルに有給付与日数を追加
-- 年度: 1月1日〜12月31日

-- employeesテーブルに新しいカラムを追加
ALTER TABLE employees ADD COLUMN annual_paid_leave_days INTEGER DEFAULT 10;  -- 年間有給付与日数
ALTER TABLE employees ADD COLUMN paid_leave_grant_year INTEGER DEFAULT 2026; -- 付与年度

-- 既存データの更新（2026年度として設定）
-- 従業員ごとに異なる日数を設定可能（管理者が設定）
UPDATE employees 
SET annual_paid_leave_days = 10,
    paid_leave_grant_year = 2026
WHERE annual_paid_leave_days IS NULL;

-- インデックスの作成
CREATE INDEX IF NOT EXISTS idx_employees_paid_leave_year ON employees(paid_leave_grant_year);

-- コメント
-- annual_paid_leave_days: 年間付与される有給日数（従業員ごとに異なる）
--   - 入社年数や勤続年数により異なる
--   - 管理者が従業員プロファイルで設定
--   - 例: 入社1年目=10日、2年目=11日、6年目以降=20日
-- paid_leave_grant_year: 付与年度（1月1日〜12月31日）
--   - 毎年1月1日に更新
--   - この年度内に年5日以上取得義務（10日以上付与の場合）
