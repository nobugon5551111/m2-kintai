-- 有給休暇管理の拡張（強制取得機能）
-- 労働基準法第39条対応: 年5日の取得義務
-- 年度: 1月1日〜12月31日

-- paid_leavesテーブルに新しいカラムを追加
ALTER TABLE paid_leaves ADD COLUMN grant_date DATE DEFAULT '2026-01-01';  -- 付与日（基準日）
ALTER TABLE paid_leaves ADD COLUMN grant_days INTEGER DEFAULT 10;          -- 付与日数
ALTER TABLE paid_leaves ADD COLUMN expiry_date DATE DEFAULT '2027-12-31';  -- 有効期限（2年）
ALTER TABLE paid_leaves ADD COLUMN is_mandatory BOOLEAN DEFAULT FALSE;     -- 強制取得フラグ
ALTER TABLE paid_leaves ADD COLUMN mandatory_reason TEXT;                  -- 強制取得理由
ALTER TABLE paid_leaves ADD COLUMN assigned_by INTEGER;                    -- 強制取得を指定した管理者ID

-- 既存データの更新（2026年度の付与として設定）
UPDATE paid_leaves 
SET grant_date = '2026-01-01',
    grant_days = 10,
    expiry_date = '2027-12-31'
WHERE grant_date IS NULL;

-- インデックスの作成（検索パフォーマンス向上）
CREATE INDEX IF NOT EXISTS idx_paid_leaves_grant_date ON paid_leaves(grant_date);
CREATE INDEX IF NOT EXISTS idx_paid_leaves_is_mandatory ON paid_leaves(is_mandatory);
CREATE INDEX IF NOT EXISTS idx_paid_leaves_employee_year ON paid_leaves(employee_id, grant_date);

-- コメント
-- grant_date: 有給付与日（1月1日）
-- grant_days: その年に付与された有給日数（従業員により異なる）
-- expiry_date: 有給の有効期限（付与日から2年間有効）
-- is_mandatory: 管理者が強制的に指定した有給（年5日取得義務の達成のため）
-- mandatory_reason: 強制取得の理由（例: 年5日取得義務達成のため、健康管理のため等）
-- assigned_by: 強制取得を指定した管理者のID
