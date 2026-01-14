#!/bin/bash

# 全機能テストスクリプト - 修正前後で実行して比較する

BASE_URL="http://localhost:3000"
TIMESTAMP=$(date '+%Y%m%d_%H%M%S')
LOG_FILE="test_results_${TIMESTAMP}.txt"

echo "======================================" | tee -a "$LOG_FILE"
echo "全機能テスト" | tee -a "$LOG_FILE"
echo "日時: $(TZ=Asia/Tokyo date '+%Y-%m-%d %H:%M:%S JST')" | tee -a "$LOG_FILE"
echo "環境: $BASE_URL" | tee -a "$LOG_FILE"
echo "======================================" | tee -a "$LOG_FILE"
echo "" | tee -a "$LOG_FILE"

# テスト結果カウンター
SUCCESS_COUNT=0
FAIL_COUNT=0

# テスト関数
test_feature() {
  local feature_name="$1"
  local test_command="$2"
  
  echo "テスト: $feature_name" | tee -a "$LOG_FILE"
  
  if eval "$test_command" >> "$LOG_FILE" 2>&1; then
    echo "  ✅ 成功" | tee -a "$LOG_FILE"
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
  else
    echo "  ❌ 失敗" | tee -a "$LOG_FILE"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
  echo "" | tee -a "$LOG_FILE"
}

# ===========================================
# テスト1: サーバー起動確認
# ===========================================
echo "=== 1. サーバー起動確認 ===" | tee -a "$LOG_FILE"
test_feature "サーバー接続" "curl -s -o /dev/null -w '%{http_code}' $BASE_URL | grep -q '200'"

# ===========================================
# テスト2: ログイン機能
# ===========================================
echo "=== 2. ログイン機能 ===" | tee -a "$LOG_FILE"

# 管理者ログイン
ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin123"}' | jq -r '.session_token // empty')

if [ -n "$ADMIN_TOKEN" ]; then
  echo "  ✅ 管理者ログイン成功" | tee -a "$LOG_FILE"
  SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
else
  echo "  ❌ 管理者ログイン失敗" | tee -a "$LOG_FILE"
  FAIL_COUNT=$((FAIL_COUNT + 1))
fi

# 従業員ログイン
EMPLOYEE_TOKEN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"吉岡","password":"123456"}' | jq -r '.session_token // empty')

if [ -n "$EMPLOYEE_TOKEN" ]; then
  echo "  ✅ 従業員ログイン成功" | tee -a "$LOG_FILE"
  SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
else
  echo "  ❌ 従業員ログイン失敗" | tee -a "$LOG_FILE"
  FAIL_COUNT=$((FAIL_COUNT + 1))
fi

echo "" | tee -a "$LOG_FILE"

# ===========================================
# テスト3: 従業員情報取得
# ===========================================
echo "=== 3. 従業員情報取得 ===" | tee -a "$LOG_FILE"
test_feature "従業員一覧" "curl -s -H 'Authorization: Bearer $ADMIN_TOKEN' $BASE_URL/api/employees | jq -e '.employees | length > 0'"

# ===========================================
# テスト4: 勤怠記録取得
# ===========================================
echo "=== 4. 勤怠記録取得 ===" | tee -a "$LOG_FILE"
test_feature "勤怠記録（今月）" "curl -s -H 'Authorization: Bearer $ADMIN_TOKEN' '$BASE_URL/api/attendance?month=2026-01' | jq -e 'type == \"object\"'"

# ===========================================
# テスト5: 打刻機能（テスト用）
# ===========================================
echo "=== 5. 打刻機能 ===" | tee -a "$LOG_FILE"

# テスト用の出勤打刻
CLOCK_IN_DATE=$(date -d "tomorrow" '+%Y-%m-%d')
test_feature "出勤打刻" "curl -s -X POST $BASE_URL/api/attendance/clock-in \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer $EMPLOYEE_TOKEN' \
  -d '{\"employee_id\":6,\"location\":\"テスト\",\"is_early_work\":false,\"client_time\":\"${CLOCK_IN_DATE}T08:00:00+09:00\"}' \
  | jq -e '.clock_in_time'"

# テスト用の退勤打刻
test_feature "退勤打刻" "curl -s -X POST $BASE_URL/api/attendance/clock-out \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer $EMPLOYEE_TOKEN' \
  -d '{\"employee_id\":6,\"client_time\":\"${CLOCK_IN_DATE}T17:00:00+09:00\"}' \
  | jq -e '.message'"

# ===========================================
# テスト6: 月次レポート
# ===========================================
echo "=== 6. 月次レポート ===" | tee -a "$LOG_FILE"
test_feature "月次レポート" "curl -s -H 'Authorization: Bearer $ADMIN_TOKEN' \
  '$BASE_URL/api/reports/monthly/6?year=2026&month=1' \
  | jq -e '.summary'"

# ===========================================
# テスト7: 業務制約チェック
# ===========================================
echo "=== 7. 業務制約チェック ===" | tee -a "$LOG_FILE"
test_feature "業務制約" "curl -s -H 'Authorization: Bearer $ADMIN_TOKEN' \
  $BASE_URL/api/business-constraints/6 \
  | jq -e '.constraints'"

# ===========================================
# テスト8: 有給管理
# ===========================================
echo "=== 8. 有給管理 ===" | tee -a "$LOG_FILE"
test_feature "有給残高" "curl -s -H 'Authorization: Bearer $ADMIN_TOKEN' \
  $BASE_URL/api/paid-leaves/balance/6 \
  | jq -e '.remaining'"

# ===========================================
# テスト9: 従業員個人画面API
# ===========================================
echo "=== 9. 従業員個人画面 ===" | tee -a "$LOG_FILE"
test_feature "今日の勤怠" "curl -s -H 'Authorization: Bearer $EMPLOYEE_TOKEN' \
  $BASE_URL/api/attendance/my-today \
  | jq -e '.date'"

test_feature "月次履歴" "curl -s -H 'Authorization: Bearer $EMPLOYEE_TOKEN' \
  '$BASE_URL/api/attendance/my-history?month=2026-01' \
  | jq -e '.summary'"

# ===========================================
# 結果サマリー
# ===========================================
echo "======================================" | tee -a "$LOG_FILE"
echo "テスト結果サマリー" | tee -a "$LOG_FILE"
echo "======================================" | tee -a "$LOG_FILE"
TOTAL_COUNT=$((SUCCESS_COUNT + FAIL_COUNT))
echo "総テスト数: $TOTAL_COUNT" | tee -a "$LOG_FILE"
echo "成功: $SUCCESS_COUNT" | tee -a "$LOG_FILE"
echo "失敗: $FAIL_COUNT" | tee -a "$LOG_FILE"

if [ "$TOTAL_COUNT" -gt 0 ]; then
  SUCCESS_RATE=$(awk "BEGIN {printf \"%.1f\", ($SUCCESS_COUNT * 100) / $TOTAL_COUNT}")
  echo "成功率: ${SUCCESS_RATE}%" | tee -a "$LOG_FILE"
fi

echo "" | tee -a "$LOG_FILE"

if [ $FAIL_COUNT -eq 0 ]; then
  echo "🎉 すべてのテストが成功しました！" | tee -a "$LOG_FILE"
  echo "" | tee -a "$LOG_FILE"
  echo "テスト結果ファイル: $LOG_FILE" | tee -a "$LOG_FILE"
  exit 0
else
  echo "⚠️  $FAIL_COUNT 個のテストが失敗しました。" | tee -a "$LOG_FILE"
  echo "" | tee -a "$LOG_FILE"
  echo "テスト結果ファイル: $LOG_FILE" | tee -a "$LOG_FILE"
  echo "詳細はログファイルを確認してください。" | tee -a "$LOG_FILE"
  exit 1
fi
