-- 本番環境からの従業員データ同期 (アクティブな15名のみ)
-- 作成日: 2026-01-22

-- 外部キー制約を一時的に無効化
PRAGMA foreign_keys = OFF;

-- 既存のuser_credentialsとemployeesテーブルのデータを削除
DELETE FROM user_credentials WHERE employee_id > 0;
DELETE FROM employees;

-- 本番環境のアクティブな従業員15名を挿入
INSERT INTO employees (id, name, employee_number, driver_capable, sc_capable, standard_start_time, active) VALUES
(1, '奥田', '0001', 1, 1, '08:00', 1),
(2, '岡野', '0002', 1, 0, '08:00', 1),
(3, '武田', '0003', 1, 1, '08:00', 1),
(4, '井上', '0004', 1, 0, '08:00', 1),
(6, '中村', '0006', 1, 0, '08:00', 1),
(11, '松本', '0011', 0, 0, '09:00', 1),
(12, '高田', '0012', 0, 0, '08:00', 1),
(13, '永野', '0013', 0, 0, '08:00', 1),
(14, '吉岡', '0014', 0, 0, '08:00', 1),
(15, '阪口', '0015', 0, 0, '08:00', 1),
(16, '前川裕', '0016', 0, 0, '08:00', 1),
(17, '浜中', '0017', 0, 0, '08:00', 1),
(18, '塩月', '0018', 0, 0, '09:00', 1),
(19, '大谷', '0019', 0, 0, '09:00', 1),
(20, '上野', '0020', 0, 0, '08:00', 1);

-- 管理者アカウント (奥田さん)
INSERT INTO user_credentials (employee_id, username, password_hash, role, is_active) 
VALUES (1, 'admin', '$2b$10$qQ9YgIFLBE.rGCUY4GpHgOuQfwlRkqHQF7fBUL3Ks8qW5CyFzYOVa', 'admin', 1);

-- 全従業員の基本ログイン情報 (パスワード: 123456)
INSERT INTO user_credentials (employee_id, username, password_hash, role, is_active)
SELECT id, name, '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'employee', 1
FROM employees WHERE active = 1;

-- 外部キー制約を再度有効化
PRAGMA foreign_keys = ON;
