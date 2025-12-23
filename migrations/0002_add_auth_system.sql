-- 認証システム用テーブル追加
-- ユーザー認証情報テーブル
CREATE TABLE IF NOT EXISTS user_credentials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee', -- 'admin' or 'employee'
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
);

-- セッション管理テーブル
CREATE TABLE IF NOT EXISTS user_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_token TEXT UNIQUE NOT NULL,
  employee_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
);

-- 勤怠データ修正履歴テーブル
CREATE TABLE IF NOT EXISTS attendance_modifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attendance_record_id INTEGER NOT NULL,
  modified_by_employee_id INTEGER NOT NULL,
  modification_type TEXT NOT NULL, -- 'update', 'delete'
  old_values TEXT, -- JSON形式で変更前の値
  new_values TEXT, -- JSON形式で変更後の値
  reason TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (attendance_record_id) REFERENCES attendance_records(id),
  FOREIGN KEY (modified_by_employee_id) REFERENCES employees(id)
);

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_user_credentials_username ON user_credentials(username);
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_attendance_modifications_record ON attendance_modifications(attendance_record_id);

-- デフォルト管理者アカウント作成（パスワード: admin123）
INSERT OR IGNORE INTO user_credentials (employee_id, username, password_hash, role) 
VALUES (1, 'admin', '$2b$10$qQ9YgIFLBE.rGCUY4GpHgOuQfwlRkqHQF7fBUL3Ks8qW5CyFzYOVa', 'admin');

-- 全従業員の基本ログイン情報作成（パスワード: 123456）
INSERT OR IGNORE INTO user_credentials (employee_id, username, password_hash, role)
SELECT id, name, '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'employee'
FROM employees WHERE active = 1;