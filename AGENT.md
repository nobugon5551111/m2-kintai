# AGENT.md - ノーコード/ローコード開発の守護者

> **このファイルの目的**: システム開発のあらゆる段階で、データ損失を防ぎ、開発を継続可能にするための最重要ガイド

---

## 🛡️ ゼロから作り直しを防ぐ - 3つの鉄則

### 鉄則1: **初日から必ずバックアップ体制を構築**
- ✅ プロジェクト開始直後にGitリポジトリを初期化
- ✅ 初回コミットを必ず実行（`git init` → `git add .` → `git commit -m "Initial commit"`）
- ✅ 作業終了時は必ずコミット（1日1回以上）

### 鉄則2: **3箇所以上にバックアップを分散保存**
- ✅ **Git（バージョン履歴）**: コード変更の全履歴を保持
- ✅ **AI Drive（完全版アーカイブ）**: プロジェクト全体を圧縮保存
- ✅ **CDN（軽量版配布）**: いつでもダウンロード可能な形式

### 鉄則3: **順調な時こそバックアップを取る**
- ⚠️ エラーが出てから慌てない
- ✅ 機能追加に成功したら即バックアップ
- ✅ テストが通ったら即バックアップ
- ✅ マイルストーン達成時は必ずバックアップ

---

## 📦 バックアップの3層構造

### レイヤー1: Git（最重要・常時更新）
```bash
# 毎回の作業終了時
git add .
git commit -m "機能追加: ○○を実装"

# GitHub連携（推奨）
git remote add origin https://github.com/YOUR_REPO.git
git push origin main
```

**特徴**: 
- 変更履歴が残る（過去に戻れる）
- 差分確認が可能
- 最も軽量で高速

### レイヤー2: AI Drive（週1回・完全版）
```bash
# プロジェクト全体を圧縮
tar -czf project_backup_$(date +%Y%m%d).tar.gz .

# AI Driveにコピー
sudo cp project_backup_*.tar.gz /mnt/aidrive/
```

**特徴**:
- 開発環境ごと保存（node_modules含む）
- セッション間でデータ共有
- 永続的な保存

### レイヤー3: CDN/ProjectBackup（マイルストーン達成時）
```bash
# ツール経由で自動アップロード
ProjectBackup --path /home/user/PROJECT_NAME
```

**特徴**:
- 公開URL経由でどこからでもダウンロード可能
- チーム共有に最適
- バージョン管理された配布物

---

## 🚨 致命的なミスを防ぐチェックリスト

### ❌ 絶対にやってはいけないこと

| 行為 | リスク | 対策 |
|------|--------|------|
| **Gitを初期化しない** | 変更履歴なし、復元不可 | 初日に`git init` |
| **node_modules削除後にバックアップ** | 依存関係が消失、動かない | バックアップ前に`npm install`確認 |
| **1つの場所だけにバックアップ** | そこが壊れたら全損失 | 必ず3箇所以上に分散 |
| **.envや機密情報をコミット** | セキュリティリスク | `.gitignore`に必ず追加 |
| **データベースファイルを無視** | データ全損失 | `.wrangler/`もバックアップ対象 |
| **長期間コミットしない** | 大量変更で差分不明 | 1日1回以上コミット |

### ✅ 必ず実行すべきこと

```bash
# プロジェクト開始時（必須）
git init
echo "node_modules/" > .gitignore
echo ".env" >> .gitignore
git add .
git commit -m "Initial commit"

# 作業終了時（毎回）
git add .
git commit -m "作業内容を簡潔に記載"

# 順調な時（週1回）
tar -czf backup_$(date +%Y%m%d).tar.gz .
sudo cp backup_*.tar.gz /mnt/aidrive/

# マイルストーン達成時
ProjectBackup --path $(pwd) --description "○○機能完成"
```

---

## 🔄 システム復旧手順

### パターンA: Gitから復元（最も一般的）
```bash
git clone https://github.com/YOUR_REPO.git
cd PROJECT_NAME
npm install
npm run build
```

### パターンB: AI Driveから復元（環境ごと復元）
```bash
cp /mnt/aidrive/project_backup_YYYYMMDD.tar.gz .
tar -xzf project_backup_YYYYMMDD.tar.gz
cd PROJECT_NAME
npm run build
```

### パターンC: CDNから復元（緊急時）
```bash
wget https://cdn.url/backup.tar.gz
tar -xzf backup.tar.gz
cd PROJECT_NAME
npm install
npm run build
```

---

## 🎯 開発フェーズ別のバックアップ戦略

### フェーズ1: プロトタイプ（初期2週間）
- **Git**: 毎日コミット
- **AI Drive**: 週1回
- **CDN**: 不要

### フェーズ2: 機能実装（1-2ヶ月）
- **Git**: 機能ごとにコミット（1日2-3回）
- **AI Drive**: 週1回
- **CDN**: 大きな機能完成時

### フェーズ3: 本番稼働（継続）
- **Git**: 毎日コミット
- **AI Drive**: 週1回 + 本番デプロイ前
- **CDN**: 月1回 + トラブル前

---

## 📊 バックアップの健全性チェック

### 月1回実行すべきテスト

```bash
# 1. Git履歴の確認
git log --oneline | head -10

# 2. AI Driveの最新バックアップ確認
ls -lh /mnt/aidrive/*.tar.gz | tail -5

# 3. 復元テスト（別ディレクトリで）
cd /tmp
tar -xzf /mnt/aidrive/latest_backup.tar.gz
cd PROJECT_NAME
npm install && npm run build
# 成功したら削除
cd /tmp && rm -rf PROJECT_NAME
```

---

## 💡 ノーコード開発特有の注意点

### データベースの扱い
```bash
# ローカルDBも必ず含める
tar -czf backup.tar.gz \
  --exclude=node_modules \
  --exclude=.git \
  .

# D1の場合
# .wrangler/state/ ディレクトリに注意
```

### 環境変数の管理
```bash
# .envファイルは別途安全に保管
# .env.exampleを作成してGitにコミット
cp .env .env.example
# .env.example内の値は削除またはダミー値に置き換え
```

### 依存関係の固定
```bash
# package-lock.jsonも必ずコミット
git add package-lock.json
```

---

## 🚀 プロジェクト開始時のテンプレート

```bash
#!/bin/bash
# 新規プロジェクト開始スクリプト

PROJECT_NAME="your-project-name"
cd /home/user

# 1. Gitリポジトリ初期化
git init $PROJECT_NAME
cd $PROJECT_NAME

# 2. .gitignore作成
cat > .gitignore << 'EOF'
node_modules/
.env
.DS_Store
*.log
.wrangler/
dist/
.cache/
EOF

# 3. 初回コミット
git add .gitignore
git commit -m "Initial commit: Setup project"

# 4. AI Driveに初回バックアップ
tar -czf ../backup_init.tar.gz .
sudo cp ../backup_init.tar.gz /mnt/aidrive/${PROJECT_NAME}_init.tar.gz

echo "✅ プロジェクト初期化完了"
echo "次: npm create ... で実装開始"
```

---

## 📝 バックアップログの記録

### backup_log.txt を作成して記録
```bash
# プロジェクトルートに作成
cat >> backup_log.txt << EOF
$(date): Git commit $(git rev-parse --short HEAD)
$(date): AI Drive backup created
$(date): マイルストーン: ログイン機能完成
EOF
```

---

## ⚡ 緊急時の対応フロー

### システムが動かなくなった場合

1. **慌てない**: 必ずバックアップがある
2. **最新のGitコミットを確認**: `git log`
3. **前回正常動作時に戻る**: `git checkout COMMIT_HASH`
4. **それでもダメなら**: AI Driveから完全復元
5. **完全に失敗したら**: CDNから新規環境構築

### データが消えた場合

1. **Git履歴を確認**: `git log --all --full-history -- FILENAME`
2. **復元**: `git checkout COMMIT_HASH -- FILENAME`
3. **DBの場合**: AI Driveのバックアップから.wranglerを復元

---

## 🎓 教訓: 実際の失敗事例から学ぶ

### ❌ ケース1: 「動いてたのに突然動かなくなった」
**原因**: 依存関係の更新、Gitコミットなし  
**教訓**: 毎日コミット、package-lock.jsonも管理

### ❌ ケース2: 「バックアップしたはずなのに復元できない」
**原因**: node_modules削除後にバックアップ  
**教訓**: バックアップ前に`npm install`確認

### ❌ ケース3: 「最新版が消えて1週間前に戻った」
**原因**: AI Driveのみバックアップ、頻度が低い  
**教訓**: Gitで日次、AI Driveで週次の二重化

### ❌ ケース4: 「修正を依頼したら他の機能が壊れた」【最重要】
**原因**: 部分的な修正が他の機能に影響、全体影響を確認せず  
**症状**: 3歩進んで2歩戻る。修正のたびに既存機能が動かなくなる  
**教訓**: 「修正前テスト → 修正 → 修正後テスト → 比較」の4ステップを必須化

---

## 🔥 最重要: 「3歩進んで2歩戻る」を防ぐ方法

### データ損失に匹敵する重大問題
> 修正依頼で既存機能が壊れることは、データ損失と同じくらい深刻です。
> これを防ぐには、**システム全体を見渡す仕組み**が必要です。

---

## 🛡️ 修正依頼の黄金ルール（4ステップ）

### ステップ1: 修正前の状態を記録【必須】
```bash
# 1. 現在の動作を全部テスト
# 2. テスト結果をファイルに保存
# 3. Gitコミット
git add .
git commit -m "修正前チェックポイント: すべて正常動作確認済み"
```

### ステップ2: 影響範囲を事前分析【必須】
```markdown
## 修正依頼チェックリスト（MODIFICATION_CHECKLIST.md）

### 修正内容
- [ ] 何を修正するか明確に記載

### 影響範囲の予測
- [ ] 修正するファイル: `src/index.tsx`, `public/static/app.js`
- [ ] 影響を受ける可能性がある機能:
  - ログイン機能（認証部分に変更があるため）
  - ダッシュボード表示（データ取得APIを変更するため）
  - CSV出力（共通関数を変更するため）

### 修正前に確認すべき既存機能
- [ ] ログイン（管理者・従業員）
- [ ] 出勤・退勤打刻
- [ ] 月次レポート表示
- [ ] CSV出力
- [ ] その他、関連する全機能

### 修正後に必ずテストする機能
- [ ] 上記の既存機能すべて
- [ ] 新規追加・修正した機能
```

### ステップ3: 修正実施とテスト【必須】
```bash
# 1. 修正を実施
# 2. ビルド確認
npm run build

# 3. 修正した機能のテスト
curl http://localhost:3000/api/new-feature

# 4. 既存機能のテスト（必須！）
bash test_existing_features.sh
```

### ステップ4: 修正前後の比較【必須】
```bash
# 修正前の状態と比較
git diff HEAD~1

# テスト結果を比較
# ・修正前: 全機能OK
# ・修正後: 全機能OK + 新機能OK
# → 既存機能が壊れていないことを確認
```

---

## 📋 修正依頼テンプレート（必ずコピペして使う）

プロジェクトルートに `MODIFICATION_REQUEST.md` を作成:

```markdown
# 修正依頼 - [日付] [機能名]

## 🎯 修正の目的
[なぜこの修正が必要か]

## 📝 修正内容
[何を変更するか具体的に]

## 🔍 影響範囲の分析（修正前に記入）

### 変更するファイル
- [ ] `src/index.tsx` - ログインAPI修正
- [ ] `public/static/app.js` - UI更新

### 影響を受ける可能性がある機能
- [ ] ログイン機能（直接影響）
- [ ] セッション管理（間接影響）
- [ ] ダッシュボード（データ取得に影響）

### 影響を受けないはずの機能
- [ ] CSV出力
- [ ] 勤怠打刻
- [ ] レポート生成

## ✅ 修正前チェックリスト
- [ ] Gitコミット: 修正前の正常動作状態を保存
- [ ] 既存機能テスト: すべてOK
- [ ] テスト結果保存: `test_results_before.txt`

## 🔧 修正実施
- [ ] 修正完了
- [ ] ビルド成功
- [ ] エラーログ確認: なし

## ✅ 修正後チェックリスト
- [ ] 新機能テスト: OK
- [ ] **既存機能テスト（重要）**: すべてOK
- [ ] テスト結果保存: `test_results_after.txt`
- [ ] 修正前後の比較: 問題なし

## 🎉 修正完了
- [ ] Gitコミット: 修正後の状態を保存
- [ ] バックアップ作成: AI Drive / CDN
- [ ] ドキュメント更新: README.md 等

## 🚨 問題が発生した場合
- [ ] `git checkout HEAD~1` で修正前に戻す
- [ ] 原因を分析
- [ ] 影響範囲を再評価
- [ ] 修正方法を再検討
```

---

## 🎯 AIエージェントへの指示テンプレート

修正を依頼する際は、**必ずこのテンプレートを使って指示**:

```markdown
# AIエージェントへの修正依頼

## 【重要】既存機能を壊さないルール
1. 修正前に必ず現在のコードを確認
2. 修正する機能と関連する機能をリストアップ
3. 修正後に既存機能のテストを必ず実行
4. テスト結果を報告

## 修正内容
[具体的な修正内容]

## 影響範囲の確認（AIに分析させる）
以下を必ず実行してください:
1. 修正するファイルの確認: `grep -r "関数名" src/`
2. 依存関係の確認: どの機能がこのコードを使っているか
3. 影響を受ける機能のリストアップ
4. テスト計画の作成

## テスト要求
修正後、以下を必ずテスト:
- [ ] ログイン機能
- [ ] 打刻機能
- [ ] レポート機能
- [ ] CSV出力
- [ ] [修正した機能]

## 成果物
1. 修正したコード
2. テスト結果レポート
3. 既存機能への影響がないことの確認
```

---

## 🧪 自動テストスクリプトの作成（推奨）

`test_all_features.sh` を作成して、修正前後で実行:

```bash
#!/bin/bash
# 全機能テストスクリプト

echo "======================================"
echo "全機能テスト"
echo "日時: $(date)"
echo "======================================"

# ログインテスト
echo "1. ログイン機能テスト"
bash test_login.sh
echo ""

# 打刻機能テスト
echo "2. 打刻機能テスト"
bash test_attendance.sh
echo ""

# レポート機能テスト
echo "3. レポート機能テスト"
bash test_reports.sh
echo ""

# CSV出力テスト
echo "4. CSV出力テスト"
bash test_csv_export.sh
echo ""

# 結果サマリー
echo "======================================"
echo "テスト完了"
echo "======================================"
```

使い方:
```bash
# 修正前
bash test_all_features.sh > test_results_before.txt

# 修正実施
# ...

# 修正後
bash test_all_features.sh > test_results_after.txt

# 比較
diff test_results_before.txt test_results_after.txt
# → 差分がなければOK（既存機能が壊れていない）
```

---

## 📊 修正の影響度マトリクス

| 修正箇所 | 影響度 | テスト必須項目 |
|---------|--------|---------------|
| **認証システム** | 🔴 高 | ログイン、セッション、権限、全機能 |
| **データベース構造** | 🔴 高 | すべてのCRUD操作、レポート、CSV |
| **共通関数** | 🟠 中 | その関数を使う全機能 |
| **API エンドポイント** | 🟠 中 | そのAPIを使う画面すべて |
| **UI コンポーネント** | 🟡 低 | その画面のみ |
| **CSS スタイル** | 🟢 最低 | 見た目のみ（機能影響なし） |

**ルール**: 影響度が高いほど、テスト範囲を広げる

---

## 🔄 「3歩進んで2歩戻る」を防ぐワークフロー

### 理想的な開発フロー

```
1. 現在の状態を保存（Gitコミット）
   ↓
2. 影響範囲を分析（MODIFICATION_REQUEST.md作成）
   ↓
3. 修正前テスト実行（test_all_features.sh）
   ↓
4. 修正実施
   ↓
5. ビルド確認（npm run build）
   ↓
6. 修正後テスト実行（test_all_features.sh）
   ↓
7. 修正前後の比較（diff コマンド）
   ↓
8. 問題なければGitコミット
   ↓
9. バックアップ作成
```

### ❌ 避けるべきフロー

```
1. いきなり修正
   ↓
2. 新機能だけテスト
   ↓
3. Gitコミット
   ↓
4. 後で他の機能が壊れていることに気づく
   ↓
5. 原因が分からない（地獄）
```

---

## 🎓 実例: 修正で既存機能が壊れるパターン

### パターンA: 共通関数の変更
```typescript
// 修正前
function formatDate(date) {
  return date.toISOString(); // 既存機能はこの形式を期待
}

// 修正後（良くない例）
function formatDate(date) {
  return date.toLocaleDateString(); // 形式変更で全機能に影響
}
```

**影響**: formatDateを使う全機能が壊れる  
**対策**: 新しい関数を作る（formatDateLocal）、または既存機能のテストを必須化

### パターンB: データベーススキーマ変更
```sql
-- 修正前
CREATE TABLE users (id, name, email);

-- 修正後（良くない例）
CREATE TABLE users (id, username, email); -- nameをusernameに変更
```

**影響**: nameを参照する全機能が壊れる  
**対策**: マイグレーションで互換性を保つ、または全機能のテストを必須化

### パターンC: API レスポンス形式の変更
```javascript
// 修正前
return { user: { id: 1, name: "田中" } };

// 修正後（良くない例）
return { data: { user: { id: 1, name: "田中" } } }; // ネスト追加
```

**影響**: このAPIを使うフロントエンド全体が壊れる  
**対策**: バージョニング（/api/v2/）、または既存エンドポイントは維持

---

## 🌟 成功するノーコード開発の秘訣

1. **初日にバックアップ体制を完成させる**
2. **順調な時こそバックアップを取る**
3. **3箇所以上に分散保存する**
4. **修正前に必ず影響範囲を分析する**【NEW】
5. **既存機能のテストを必須化する**【NEW】
6. **復元テストを定期的に実行する**
7. **このAGENT.mdを常に参照する**

---

## 📌 このファイルの使い方

### 新規プロジェクト開始時
1. このAGENT.mdをプロジェクトルートにコピー
2. 上記の「プロジェクト開始時のテンプレート」を実行
3. README.mdと並べて必ず保持

### 開発中
1. 作業終了時にこのファイルの「作業終了時チェックリスト」を確認
2. 週1回「バックアップの健全性チェック」を実行

### トラブル時
1. 「緊急時の対応フロー」を参照
2. 慌てず、順番に復旧を試みる

---

**このファイルを守れば、ゼロから作り直すことも、既存機能を壊すことも二度とありません。**

**最終更新**: 2026-01-10  
**バージョン**: 2.0 - 修正時の既存機能破壊防止機能を追加
