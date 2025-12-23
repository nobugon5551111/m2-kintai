import { jsxRenderer } from 'hono/jsx-renderer'

export const renderer = jsxRenderer(({ children }) => {
  return (
    <html lang="ja">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>勤怠管理システム</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet" />
        <link href="/static/style.css" rel="stylesheet" />
      </head>
      <body class="bg-gray-50 min-h-screen">
        <header class="bg-blue-600 text-white shadow-lg">
          <div class="container mx-auto px-4 py-4">
            <h1 class="text-2xl font-bold">
              <i class="fas fa-clock mr-2"></i>
              勤怠管理システム
            </h1>
          </div>
        </header>
        <main class="container mx-auto px-4 py-6">
          {children}
        </main>
        <script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
        <script src="/static/app_fixed.js"></script>
      </body>
    </html>
  )
})
