# QRコードポスター生成ガイド

## 概要

勤怠管理システムでは、QRコード経由のログインと通常のブックマーク経由のログインを区別して記録できます。各現場や事務所にQRコードポスターを設置することで、従業員の出勤場所を自動的に記録できます。

## 実装完了済み機能

✅ **データベース**: login_source, login_location, client_ip 列を追加
✅ **バックエンドAPI**: 出勤打刻時にログイン情報とIPアドレスを記録
✅ **フロントエンド**: 
  - ログイン画面でURLパラメータをlocalStorageに保存
  - 出勤打刻時にlocalStorageから情報を取得してAPIに送信
✅ **管理者画面**: ログイン方法・場所・IPアドレスを表示
✅ **QRコードポスター**: 事務所・現場A・現場B用のHTML生成機能

## QRコードポスターの生成方法

### 1. 既存のQRコードポスターにアクセス

システムには以下の3つのQRコードポスター生成ページが用意されています:

1. **事務所用**: `https://your-domain.pages.dev/qr-office.html`
2. **現場A用**: `https://your-domain.pages.dev/qr-site-a.html`
3. **現場B用**: `https://your-domain.pages.dev/qr-site-b.html`

### 2. QRコードの内容

各QRコードには以下のURLパラメータが含まれています:

- **事務所**: `?source=qr&location=office`
- **現場A**: `?source=qr&location=site-a`
- **現場B**: `?source=qr&location=site-b`

### 3. 印刷手順

1. ブラウザで上記のURLにアクセス
2. QRコードが自動生成されます
3. 「印刷する」ボタンをクリック
4. A4用紙に印刷（カラー推奨）
5. ラミネート加工すると耐久性が向上します

### 4. 設置場所

| QRコード | 推奨設置場所 |
|---------|------------|
| 事務所用 | 事務所入口、タイムカード置き場 |
| 現場A用 | 現場A入口、休憩室 |
| 現場B用 | 現場B入口、休憩室 |

## 新しい現場を追加する方法

### ステップ1: 新しいQRコードポスターHTMLを作成

`/home/user/webapp/public/qr-site-c.html` を作成:

```html
<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>現場C用 QRコード - 勤怠管理システム</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js"></script>
    <style>
        @media print {
            .no-print { display: none; }
            body { margin: 0; }
        }
    </style>
</head>
<body class="bg-gray-100 p-8">
    <div class="max-w-2xl mx-auto bg-white rounded-lg shadow-lg p-8 text-center">
        <h1 class="text-3xl font-bold text-green-600 mb-4">📱 勤怠管理システム</h1>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">現場C用 QRコード</h2>
        <p class="text-gray-600 mb-8">スマートフォンで読み取って出勤打刻してください</p>
        
        <div class="bg-gray-50 p-8 rounded-lg mb-6">
            <canvas id="qrcode" class="mx-auto"></canvas>
        </div>
        
        <div class="bg-green-50 border-l-4 border-green-500 p-4 mb-6 text-left">
            <h3 class="font-bold text-green-800 mb-2">📖 使い方</h3>
            <ol class="list-decimal list-inside text-gray-700 space-y-1">
                <li>スマートフォンのカメラでQRコードを読み取る</li>
                <li>ログイン画面が表示されたらログイン</li>
                <li>「出勤」ボタンを押して打刻完了</li>
            </ol>
        </div>
        
        <div class="text-sm text-gray-500 mb-6">
            <p id="url-display" class="font-mono bg-gray-100 p-2 rounded"></p>
        </div>
        
        <button onclick="window.print()" class="no-print bg-green-600 text-white px-6 py-3 rounded-lg font-bold hover:bg-green-700 transition">
            🖨️ 印刷する
        </button>
    </div>
    
    <script>
        const baseUrl = window.location.origin;
        const qrUrl = `${baseUrl}/?source=qr&location=site-c`; // 🔥 ここを変更
        
        QRCode.toCanvas(document.getElementById('qrcode'), qrUrl, {
            width: 300,
            margin: 2,
            color: {
                dark: '#000000',
                light: '#FFFFFF'
            }
        }, function (error) {
            if (error) console.error(error);
            console.log('QR code generated successfully!');
        });
        
        document.getElementById('url-display').textContent = qrUrl;
    </script>
</body>
</html>
```

### ステップ2: ビルドとデプロイ

```bash
cd /home/user/webapp
npm run build
npm run deploy
```

### ステップ3: アクセスして印刷

`https://your-domain.pages.dev/qr-site-c.html` にアクセスして印刷します。

## 動作の仕組み

### 1. QRコード読み取り時

```
従業員がQRコードをスキャン
↓
ログイン画面が開く（URLパラメータ付き: ?source=qr&location=office）
↓
JavaScriptがURLパラメータを検出
↓
localStorageに保存:
  - login_source: "qr"
  - login_location: "office"
↓
従業員がログイン
```

### 2. 出勤打刻時

```
従業員が「出勤」ボタンをクリック
↓
フロントエンドがlocalStorageから情報を取得
↓
APIに送信:
  {
    "employee_id": 4,
    "location": "モバイル",
    "is_early_work": false,
    "login_source": "qr",        // localStorageから
    "login_location": "office"   // localStorageから
  }
↓
サーバーがIPアドレスも自動取得
↓
データベースに記録:
  - login_source: "qr"
  - login_location: "office"
  - client_ip: "203.0.113.10"
↓
localStorageから削除（使い捨て）
```

### 3. ブックマーク経由の場合

```
従業員がブックマークからログイン
↓
URLパラメータなし
↓
localStorageに何も保存されない
↓
出勤打刻時:
  - login_source: "bookmark"（デフォルト値）
  - login_location: "unknown"（デフォルト値）
  - client_ip: 自動取得
```

## 管理者画面での確認方法

1. 管理者としてログイン
2. 「勤怠管理」タブを選択
3. 勤怠記録一覧で以下の情報を確認:
   - **ログイン方法**: `qr` または `bookmark`
   - **ログイン場所**: `office`, `site-a`, `site-b`, `unknown`
   - **IPアドレス**: クライアントのIPアドレス

### 管理者画面の表示例

| 日付 | 従業員 | 出勤 | 退勤 | ログイン方法 | ログイン場所 | IPアドレス |
|------|--------|------|------|------------|------------|-----------|
| 2026-01-15 | 井上 | 09:00 | 18:00 | qr | office | 203.0.113.10 |
| 2026-01-15 | 高田 | 08:00 | 17:00 | bookmark | unknown | 180.123.45.67 |
| 2026-01-15 | 武田 | 07:30 | 16:30 | qr | site-a | 203.0.113.20 |

## トラブルシューティング

### Q1: QRコードが表示されない

**A**: ブラウザのJavaScriptが有効になっているか確認してください。また、CDNライブラリ（qrcode.js）が読み込めているか確認してください。

### Q2: QRコードをスキャンしてもログイン情報が記録されない

**A**: 以下を確認してください:
- URLパラメータが正しく含まれているか（ブラウザのアドレスバーで確認）
- JavaScriptコンソールでlocalStorageの内容を確認: `localStorage.getItem('login_source')`
- 出勤打刻後、localStorageから削除されているか確認

### Q3: 「bookmark」と表示されてしまう

**A**: QRコードを読み取らずに直接ログイン画面を開いた場合、URLパラメータがないため「bookmark」と記録されます。これは正常な動作です。

### Q4: IPアドレスが「127.0.0.1」になっている

**A**: ローカル開発環境ではループバックアドレスが記録されます。本番環境では実際のIPアドレスが記録されます。

## セキュリティ上の注意

1. **QRコードの管理**: QRコードポスターは従業員専用エリアに設置してください
2. **不正使用の防止**: 管理者は定期的にログイン場所とIPアドレスを確認してください
3. **写真撮影の禁止**: QRコードの写真撮影を禁止するルールを設けることを推奨します

## まとめ

QRコード判別機能により、以下が実現されました:

✅ 出勤場所の自動記録（事務所・現場A・現場B）
✅ ログイン方法の区別（QRコード・ブックマーク）
✅ IPアドレスの自動記録
✅ 管理者画面での一覧表示
✅ 簡単な現場追加（HTMLファイルを1つ作成するだけ）

これにより、従業員がどこから出勤打刻したかを正確に把握できるようになりました。

---

**作成日**: 2026-01-15
**更新日**: 2026-01-15
**バージョン**: 2.0
