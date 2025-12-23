-- 従業員に給与体系を追加
-- employee_type: 'employee' (従業員) または 'temp' (雑給)
ALTER TABLE employees ADD COLUMN employee_type TEXT DEFAULT 'employee';
ALTER TABLE employees ADD COLUMN employee_number TEXT;

-- 既存従業員に従業員番号を設定
UPDATE employees SET employee_number = printf('%04d', id);

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_employees_employee_number ON employees(employee_number);
CREATE INDEX IF NOT EXISTS idx_employees_type ON employees(employee_type);