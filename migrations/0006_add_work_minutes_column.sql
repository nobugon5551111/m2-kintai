-- マイグレーション 0006: attendance_recordsテーブルにwork_minutesカラムを追加
-- 作成日: 2026-01-14
-- 目的: 管理者による勤怠修正機能でwork_minutesが必要なため

-- work_minutesカラムを追加（勤務時間を分単位で格納）
ALTER TABLE attendance_records ADD COLUMN work_minutes INTEGER DEFAULT 0;

-- 既存レコードのwork_minutesを再計算して更新
-- clock_in_timeとclock_out_timeが両方存在する場合のみ計算
UPDATE attendance_records 
SET work_minutes = CAST((julianday(clock_out_time) - julianday(clock_in_time)) * 24 * 60 AS INTEGER) - break_minutes
WHERE clock_in_time IS NOT NULL 
  AND clock_out_time IS NOT NULL
  AND clock_out_time > clock_in_time;

-- work_minutesが負の値になった場合は0に設定
UPDATE attendance_records 
SET work_minutes = 0 
WHERE work_minutes < 0;
