-- 従業員に給与体系を追加
-- employee_type: 'employee' (従業員) または 'temp' (雑給)
-- 注意: カラムが既に存在する場合はスキップされます

-- employee_numberカラムが存在しない場合のみ追加
-- SQLiteはALTER TABLE ADD COLUMN IF NOT EXISTSをサポートしていないため、
-- 既存の場合はエラーを無視する必要があります

-- 既存従業員に従業員番号を設定（既に設定されている場合はスキップ）
UPDATE employees SET employee_number = printf('%04d', id) WHERE employee_number IS NULL;

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_employees_employee_number ON employees(employee_number);
CREATE INDEX IF NOT EXISTS idx_employees_type ON employees(employee_type);