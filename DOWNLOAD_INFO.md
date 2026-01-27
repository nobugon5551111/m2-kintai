# バックアップダウンロード情報

## 📥 ダウンロード方法

### 方法1: CDN URLから直接ダウンロード（推奨）

**ダウンロードURL:**
```
https://www.genspark.ai/api/files/s/tEupYKdi
```

**ブラウザでダウンロード:**
上記URLをブラウザのアドレスバーに入力してEnterキーを押すとダウンロードが開始されます。

**コマンドラインでダウンロード:**
```bash
# curlを使用
curl -o attendance-management-system-2026-01-27-paid-leave-ui.tar.gz https://www.genspark.ai/api/files/s/tEupYKdi

# wgetを使用
wget https://www.genspark.ai/api/files/s/tEupYKdi -O attendance-management-system-2026-01-27-paid-leave-ui.tar.gz
```

---

### 方法2: サンドボックスから直接ダウンロード

**ファイル場所:**
```
/home/user/attendance-management-system-2026-01-27-paid-leave-ui.tar.gz
```

**サイズ:** 2.1 MB

**ダウンロードコマンド（サンドボックス内で実行）:**
```bash
# 現在の場所を確認
ls -lh /home/user/attendance-management-system-2026-01-27-paid-leave-ui.tar.gz

# ローカルマシンにコピー（scpを使用）
scp user@sandbox:/home/user/attendance-management-system-2026-01-27-paid-leave-ui.tar.gz .
```

---

## 📁 バックアップファイル情報

- **ファイル名**: attendance-management-system-2026-01-27-paid-leave-ui.tar.gz
- **サイズ**: 2.1 MB（node_modules除外）
- **作成日時**: 2026-01-27 12:00 JST
- **内容**: 
  - 全ソースコード（src/, public/）
  - マイグレーションファイル（migrations/0001-0011）
  - 設定ファイル（package.json, wrangler.jsonc等）
  - ドキュメント
  - Gitリポジトリ（.git/）
  - 静的ファイル（public/static/）

---

## 🔄 解凍と復元

### 1. 解凍
```bash
tar -xzf attendance-management-system-2026-01-27-paid-leave-ui.tar.gz
```

### 2. 依存関係インストール
```bash
cd webapp
npm install
```

### 3. ローカル開発環境起動
```bash
# 安全な起動（推奨）
npm run dev:safe

# または手動で
npm run db:migrate:local
npm run build
pm2 start ecosystem.config.cjs
```

### 4. 本番デプロイ
```bash
# マイグレーション適用
npx wrangler d1 migrations apply attendance-management-prod-v2

# デプロイ
npm run deploy:prod
```

---

## 🌐 アクセスURL

### CDN（主要）
- **URL**: https://www.genspark.ai/api/files/s/tEupYKdi
- **有効期限**: 永続
- **アクセス**: 誰でもダウンロード可能

### サンドボックス
- **場所**: /home/user/attendance-management-system-2026-01-27-paid-leave-ui.tar.gz
- **アクセス**: サンドボックス環境内のみ

---

## ⚠️ 注意事項

### バックアップに含まれないもの
- `node_modules/` - npm installで再生成
- `.wrangler/` - ローカル開発環境の一時ファイル
- `dist/` - ビルドで再生成

### 復元後に必要な作業
1. **依存関係のインストール**: `npm install`
2. **ビルド**: `npm run build`
3. **マイグレーション適用**: `npm run db:migrate:local`（ローカル）
4. **本番マイグレーション**: `npx wrangler d1 migrations apply attendance-management-prod-v2`（本番）

---

## 📞 サポート

### トラブルシューティング

**ダウンロードできない場合:**
- ブラウザのキャッシュをクリア
- 別のブラウザで試す
- コマンドライン（curl/wget）を使用

**解凍エラーが発生する場合:**
```bash
# ファイルの整合性を確認
file attendance-management-system-2026-01-27-paid-leave-ui.tar.gz

# 再ダウンロード
curl -o attendance-management-system-2026-01-27-paid-leave-ui.tar.gz https://www.genspark.ai/api/files/s/tEupYKdi
```

**権限エラーが発生する場合:**
```bash
# 実行権限を付与
chmod +x webapp/scripts/*.sh

# 所有権を変更
sudo chown -R $USER:$USER webapp/
```

---

## ✅ 確認項目

ダウンロード後、以下を確認してください：

- [ ] ファイルサイズが2.1MB程度であること
- [ ] 解凍できること
- [ ] webappディレクトリが存在すること
- [ ] .gitディレクトリが存在すること（Git履歴）
- [ ] migrationsディレクトリに0001-0011のファイルが存在すること
- [ ] src/index.tsxが存在すること
- [ ] package.jsonが存在すること

---

**作成日**: 2026-01-27 12:00 JST  
**バージョン**: v2.3.0 - 有給管理UI実装版
