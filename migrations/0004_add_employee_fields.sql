-- 従業員テーブルに追加フィールドを追加

ALTER TABLE employees ADD COLUMN email TEXT;
ALTER TABLE employees ADD COLUMN department TEXT;
ALTER TABLE employees ADD COLUMN position TEXT;
ALTER TABLE employees ADD COLUMN hourly_wage DECIMAL(10, 2);
ALTER TABLE employees ADD COLUMN monthly_salary DECIMAL(10, 2);

-- emailカラムにインデックスを作成（重複チェック用）
CREATE INDEX IF NOT EXISTS idx_employees_email ON employees(email);
