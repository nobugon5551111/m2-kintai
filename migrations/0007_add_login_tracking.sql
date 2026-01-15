-- Migration: 0007_add_login_tracking.sql
-- 目的: 出勤時のログイン方法（QRコード or ブックマーク）と位置情報を追跡
-- 作成日: 2026-01-15

-- attendance_records テーブルに login_source と login_location 列を追加
ALTER TABLE attendance_records ADD COLUMN login_source TEXT DEFAULT 'unknown';
ALTER TABLE attendance_records ADD COLUMN login_location TEXT DEFAULT 'unknown';
ALTER TABLE attendance_records ADD COLUMN client_ip TEXT;

-- コメント：
-- login_source: 'qr' (QRコード経由) or 'bookmark' (ブックマーク経由) or 'unknown'
-- login_location: 'office' (事務所), 'site-a' (現場A), 'site-b' (現場B), etc.
-- client_ip: アクセス元のIPアドレス（将来的なIP判定用）

-- 既存データの更新（すべて 'unknown' として記録）
UPDATE attendance_records 
SET login_source = 'unknown', 
    login_location = 'unknown',
    client_ip = NULL
WHERE login_source IS NULL;
