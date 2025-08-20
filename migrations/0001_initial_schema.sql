-- 勤怠管理システム初期データベーススキーマ

-- 社員テーブル
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  driver_capable BOOLEAN DEFAULT FALSE,  -- ドライバー可否
  sc_capable BOOLEAN DEFAULT FALSE,      -- SC（サブコントラクター）可否
  active BOOLEAN DEFAULT TRUE,           -- アクティブ状態
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 出退勤記録テーブル
CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  date DATE NOT NULL,
  clock_in_time DATETIME,               -- 出勤時間
  clock_out_time DATETIME,              -- 退勤時間
  break_start_time DATETIME,            -- 休憩開始時間
  break_end_time DATETIME,              -- 休憩終了時間
  break_minutes INTEGER DEFAULT 0,      -- 休憩時間（分）
  overtime_minutes INTEGER DEFAULT 0,   -- 残業時間（分）
  night_shift_minutes INTEGER DEFAULT 0, -- 深夜勤務時間（分）
  is_holiday_work BOOLEAN DEFAULT FALSE, -- 休日出勤フラグ
  location TEXT,                        -- 打刻場所（本社/新倉庫）
  notes TEXT,                           -- 備考
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  UNIQUE(employee_id, date)
);

-- 有給休暇テーブル
CREATE TABLE IF NOT EXISTS paid_leaves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  leave_date DATE NOT NULL,
  leave_type TEXT DEFAULT 'paid_leave',  -- 有給の種類
  reason TEXT,                          -- 理由
  approved BOOLEAN DEFAULT FALSE,       -- 承認フラグ
  approved_at DATETIME,                 -- 承認日時
  approved_by INTEGER,                  -- 承認者ID
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (approved_by) REFERENCES employees(id)
);

-- クライアント台数テーブル
CREATE TABLE IF NOT EXISTS client_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date DATE NOT NULL,
  client_name TEXT NOT NULL,           -- クライアント名（カッシーナ、アルフレックスなど）
  required_vehicles INTEGER DEFAULT 0, -- 必要台数
  sc_required BOOLEAN DEFAULT FALSE,   -- SC必要フラグ
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- シフトテーブル
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  date DATE NOT NULL,
  shift_type TEXT NOT NULL,            -- 'work', 'rest', 'paid_leave'
  client_name TEXT,                    -- 担当クライアント
  is_driver BOOLEAN DEFAULT FALSE,     -- ドライバー担当フラグ
  is_sc BOOLEAN DEFAULT FALSE,         -- SC担当フラグ
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  UNIQUE(employee_id, date)
);

-- 休み希望テーブル
CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  requested_date DATE NOT NULL,
  request_type TEXT DEFAULT 'rest',    -- 'rest', 'paid_leave'
  reason TEXT,
  status TEXT DEFAULT 'pending',       -- 'pending', 'approved', 'rejected'
  requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,
  processed_by INTEGER,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (processed_by) REFERENCES employees(id)
);

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON attendance_records(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_records(date);
CREATE INDEX IF NOT EXISTS idx_shifts_employee_date ON shifts(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts(date);
CREATE INDEX IF NOT EXISTS idx_client_schedules_date ON client_schedules(date);
CREATE INDEX IF NOT EXISTS idx_paid_leaves_employee ON paid_leaves(employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_employee ON leave_requests(employee_id);