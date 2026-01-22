# フレックス勤務機能と日付跨ぎ対応 実装完了報告書

## 📅 実装日
2026年1月22日

## ✅ 実装内容

### 1. フレックス勤務機能
午後出勤や夜勤など、定時以外の勤務に対応するフレックス勤務機能を実装しました。

#### データベース拡張
- **新規カラム追加**: `attendance_records.is_flexible_work` (INTEGER, DEFAULT 0)
- **マイグレーションファイル**: `migrations/0009_add_flexible_work.sql`
- **インデックス作成**: `idx_attendance_flexible_work`

#### 従業員画面の変更
- **フレックス勤務チェックボックス追加** (`public/static/employee.js`)
  - 紫色のデザイン（`bg-purple-50`）
  - アイコン: `fa-clock`
  - 説明: 「午後出勤・夜勤など定時以外の勤務の場合はチェック（遅刻判定なし）」

#### バックエンド変更
- **出勤API修正** (`src/index.tsx`)
  - `is_flexible_work`パラメータを受け取る
  - 早朝業務またはフレックス勤務の場合、遅刻判定をスキップ
  - ロジック: `if (!is_early_work && !is_flexible_work)`

#### 管理者画面の変更
- **フレックス勤務バッジ追加** (`public/static/admin.js`)
  - 紫色バッジ: `<i class="fas fa-clock"></i>フレックス`
  - 早朝業務バッジ: `<i class="fas fa-sun"></i>早朝`（オレンジ色）
  - 遅刻バッジ: `遅刻 X分`（赤色）

### 2. 日付跨ぎ対応
退勤時刻が翌日になる場合の勤務時間計算を正しく処理できるようになりました。

#### 勤務時間計算の修正 (`src/index.tsx`)
```typescript
function calculateWorkMinutes(startTime: string, endTime: string, breakMinutes: number = 0): number {
  // ISO形式の日時文字列の場合（日付跨ぎ対応）
  if (startTime.includes('T') && endTime.includes('T')) {
    const startDate = new Date(startTime)
    const endDate = new Date(endTime)
    const totalMinutes = Math.floor((endDate.getTime() - startDate.getTime()) / (1000 * 60))
    const workMinutes = Math.max(0, totalMinutes - breakMinutes)
    return workMinutes
  }
  
  // HH:MM形式の場合（日付跨ぎ判定）
  let startTotalMin = startHour * 60 + startMin
  let endTotalMin = endHour * 60 + endMin
  
  // 退勤時刻が出勤時刻より小さい場合は24時間加算
  if (endTotalMin < startTotalMin) {
    endTotalMin += 24 * 60
  }
  
  const workMinutes = Math.max(0, endTotalMin - startTotalMin - breakMinutes)
  return workMinutes
}
```

#### 退勤APIの修正 (`src/index.tsx`)
```typescript
// 今日または昨日の出勤記録を検索
const yesterday = new Date(new Date(today).getTime() - 24 * 60 * 60 * 1000).toISOString().split('T')[0]

let existing = await c.env.DB.prepare(
  'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ? AND clock_in_time IS NOT NULL AND clock_out_time IS NULL'
).bind(employee_id, today).first()

// 今日の記録がなければ昨日の記録を確認
if (!existing) {
  existing = await c.env.DB.prepare(
    'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ? AND clock_in_time IS NOT NULL AND clock_out_time IS NULL'
  ).bind(employee_id, yesterday).first()
}
```

## 📊 テスト結果

### テスト1: 通常の午後出勤（フレックスなし）
- **出勤時刻**: 13:00
- **定時**: 08:00
- **結果**: ✅ 遅刻判定あり（300分遅刻）
- **判定**: 正常

### テスト2: フレックス勤務（午後出勤）
- **出勤時刻**: 13:00
- **フレックス**: ON
- **結果**: ✅ 遅刻判定なし
- **メッセージ**: "出勤打刻完了"

### テスト3: 日付跨ぎ勤務
- **出勤時刻**: 2026-01-22 13:00
- **退勤時刻**: 2026-01-23 02:00
- **勤務時間**: ✅ 13時間（780分）
- **残業時間**: ✅ 5時間（300分）
- **計算**: 13時間 - 8時間基準 = 5時間残業
- **判定**: 正常

## 🎯 使用シナリオ

### フレックス勤務の使用例
1. **午後出勤**: 13:00から勤務開始（遅刻判定なし）
2. **夜勤**: 22:00から翌朝6:00まで勤務
3. **早朝出勤**: 7:45の早朝業務チェックボックスと併用可能

### 日付跨ぎの使用例
1. **深夜勤務**: 18:00-翌2:00（8時間勤務）
2. **長時間勤務**: 13:00-翌2:00（13時間勤務、5時間残業）
3. **24時間体制**: いつでも正確な勤務時間を計算

## 🔧 技術的な変更点

### ファイル変更一覧
1. **migrations/0009_add_flexible_work.sql** - 新規作成
2. **src/index.tsx** - 修正
   - `calculateWorkMinutes`: 日付跨ぎ対応追加
   - `/api/attendance/clock-in`: is_flexible_workパラメータ追加
   - `/api/attendance/clock-out`: 昨日の記録検索追加
3. **public/static/employee.js** - 修正
   - `handleClockIn`: is_flexible_work送信追加
4. **public/static/admin.js** - 修正
   - フレックス勤務バッジ表示追加
   - 早朝業務バッジ表示追加

### Gitコミット
- **コミットハッシュ**: b9bc8ed
- **コミットメッセージ**: "実装: フレックス勤務機能と日付跨ぎ対応"
- **変更ファイル数**: 5
- **追加行数**: 73
- **削除行数**: 17

## 📝 管理者向けの表示

管理画面の勤怠一覧で、出勤時刻の横に以下のバッジが表示されます：

- 🔴 **遅刻**: 「遅刻 X分」（赤色バッジ）
- 🟣 **フレックス**: 「フレックス」（紫色バッジ、時計アイコン付き）
- 🟠 **早朝**: 「早朝」（オレンジ色バッジ、太陽アイコン付き）

## 🌐 サンドボックス環境

- **URL**: https://3000-ieq6lo1e2hsn4rvge4ely-cc2fbc16.sandbox.novita.ai
- **管理者ログイン**: admin / admin123
- **従業員ログイン**: 井上 / 123456（他の従業員も同様）

## ✨ 実装完了

全ての機能が正常に動作することを確認しました。フレックス勤務機能により、午後出勤や夜勤など様々な勤務形態に対応できるようになり、日付跨ぎ対応により翌日まで続く勤務時間も正確に計算できるようになりました。

---
**作成日**: 2026年1月22日  
**バージョン**: 1.0  
**対象**: 管理者・開発者
