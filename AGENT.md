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

---

## 🌟 成功するノーコード開発の秘訣

1. **初日にバックアップ体制を完成させる**
2. **順調な時こそバックアップを取る**
3. **3箇所以上に分散保存する**
4. **復元テストを定期的に実行する**
5. **このAGENT.mdを常に参照する**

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

**このファイルを守れば、ゼロから作り直すことは二度とありません。**

**最終更新**: 2026-01-10  
**バージョン**: 1.0
