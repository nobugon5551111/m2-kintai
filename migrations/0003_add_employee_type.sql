-- 従業員に給与体系を追加
-- employee_type: 'employee' (従業員) または 'temp' (雑給)

-- employee_typeカラムを追加
ALTER TABLE employees ADD COLUMN employee_type TEXT DEFAULT 'employee';

-- employee_numberカラムを追加
ALTER TABLE employees ADD COLUMN employee_number TEXT;

-- 既存従業員に従業員番号を設定（既に設定されている場合はスキップ）
UPDATE employees SET employee_number = printf('%04d', id) WHERE employee_number IS NULL;

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_employees_employee_number ON employees(employee_number);
CREATE INDEX IF NOT EXISTS idx_employees_type ON employees(employee_type);
