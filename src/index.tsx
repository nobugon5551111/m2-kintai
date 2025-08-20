import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { serveStatic } from 'hono/cloudflare-workers'
import { renderer } from './renderer'

type Bindings = {
  DB: D1Database;
}

const app = new Hono<{ Bindings: Bindings }>()

// CORS設定
app.use('/api/*', cors())

// 静的ファイル配信
app.use('/static/*', serveStatic({ root: './public' }))

// レンダリング設定
app.use(renderer)

// ===== API Routes =====

// 社員一覧取得
app.get('/api/employees', async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM employees WHERE active = 1 ORDER BY name'
    ).all()
    return c.json({ employees: results })
  } catch (error) {
    console.error('Error fetching employees:', error)
    return c.json({ error: 'Failed to fetch employees' }, 500)
  }
})

// 出勤打刻
app.post('/api/attendance/clock-in', async (c) => {
  try {
    const { employee_id, location } = await c.req.json()
    const today = new Date().toISOString().split('T')[0]
    const now = new Date().toISOString()
    
    // 既存の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (existing && existing.clock_in_time) {
      return c.json({ error: '既に出勤打刻済みです' }, 400)
    }
    
    // 出勤記録を挿入または更新
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO attendance_records 
       (employee_id, date, clock_in_time, location, updated_at) 
       VALUES (?, ?, ?, ?, ?)`
    ).bind(employee_id, today, now, location, now).run()
    
    return c.json({ message: '出勤打刻完了', clock_in_time: now })
  } catch (error) {
    console.error('Clock-in error:', error)
    return c.json({ error: '出勤打刻に失敗しました' }, 500)
  }
})

// 退勤打刻
app.post('/api/attendance/clock-out', async (c) => {
  try {
    const { employee_id } = await c.req.json()
    const today = new Date().toISOString().split('T')[0]
    const now = new Date().toISOString()
    
    // 既存の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing || !existing.clock_in_time) {
      return c.json({ error: '出勤打刻が見つかりません' }, 400)
    }
    
    if (existing.clock_out_time) {
      return c.json({ error: '既に退勤打刻済みです' }, 400)
    }
    
    // 退勤記録を更新
    await c.env.DB.prepare(
      'UPDATE attendance_records SET clock_out_time = ?, updated_at = ? WHERE id = ?'
    ).bind(now, now, existing.id).run()
    
    return c.json({ message: '退勤打刻完了', clock_out_time: now })
  } catch (error) {
    console.error('Clock-out error:', error)
    return c.json({ error: '退勤打刻に失敗しました' }, 500)
  }
})

// 休憩開始
app.post('/api/attendance/break-start', async (c) => {
  try {
    const { employee_id } = await c.req.json()
    const today = new Date().toISOString().split('T')[0]
    const now = new Date().toISOString()
    
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing || !existing.clock_in_time) {
      return c.json({ error: '出勤打刻が見つかりません' }, 400)
    }
    
    await c.env.DB.prepare(
      'UPDATE attendance_records SET break_start_time = ?, updated_at = ? WHERE id = ?'
    ).bind(now, now, existing.id).run()
    
    return c.json({ message: '休憩開始', break_start_time: now })
  } catch (error) {
    console.error('Break start error:', error)
    return c.json({ error: '休憩開始に失敗しました' }, 500)
  }
})

// 休憩終了
app.post('/api/attendance/break-end', async (c) => {
  try {
    const { employee_id } = await c.req.json()
    const today = new Date().toISOString().split('T')[0]
    const now = new Date().toISOString()
    
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing || !existing.break_start_time) {
      return c.json({ error: '休憩開始記録が見つかりません' }, 400)
    }
    
    // 休憩時間を計算
    const breakStart = new Date(existing.break_start_time)
    const breakEnd = new Date(now)
    const breakMinutes = Math.floor((breakEnd.getTime() - breakStart.getTime()) / (1000 * 60))
    
    await c.env.DB.prepare(
      'UPDATE attendance_records SET break_end_time = ?, break_minutes = ?, updated_at = ? WHERE id = ?'
    ).bind(now, breakMinutes, now, existing.id).run()
    
    return c.json({ message: '休憩終了', break_end_time: now, break_minutes: breakMinutes })
  } catch (error) {
    console.error('Break end error:', error)
    return c.json({ error: '休憩終了に失敗しました' }, 500)
  }
})

// 勤怠記録取得
app.get('/api/attendance/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const month = c.req.query('month') || new Date().toISOString().slice(0, 7)
    
    const { results } = await c.env.DB.prepare(
      `SELECT ar.*, e.name as employee_name 
       FROM attendance_records ar 
       JOIN employees e ON ar.employee_id = e.id 
       WHERE ar.employee_id = ? AND strftime('%Y-%m', ar.date) = ? 
       ORDER BY ar.date DESC`
    ).bind(employee_id, month).all()
    
    return c.json({ attendance_records: results })
  } catch (error) {
    console.error('Error fetching attendance:', error)
    return c.json({ error: 'Failed to fetch attendance records' }, 500)
  }
})

// 全社員の今日の勤怠状況
app.get('/api/attendance/today/all', async (c) => {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    const { results } = await c.env.DB.prepare(
      `SELECT e.id, e.name, ar.clock_in_time, ar.clock_out_time, 
              ar.break_start_time, ar.break_end_time, ar.location
       FROM employees e 
       LEFT JOIN attendance_records ar ON e.id = ar.employee_id AND ar.date = ?
       WHERE e.active = 1
       ORDER BY e.name`
    ).bind(today).all()
    
    return c.json({ today_attendance: results })
  } catch (error) {
    console.error('Error fetching today attendance:', error)
    return c.json({ error: 'Failed to fetch today attendance' }, 500)
  }
})

// ===== Frontend Route =====
app.get('/', (c) => {
  return c.render(
    <div>
      {/* 社員選択セクション */}
      <div class="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 class="text-xl font-bold text-gray-800 mb-4">
          <i class="fas fa-user-check mr-2"></i>
          社員選択
        </h2>
        <select id="employeeSelect" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent">
          <option value="">社員を選択してください</option>
        </select>
      </div>

      {/* 出退勤打刻セクション */}
      <div class="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 class="text-xl font-bold text-gray-800 mb-4">
          <i class="fas fa-clock mr-2"></i>
          出退勤打刻
        </h2>
        
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">打刻場所</label>
            <select id="locationSelect" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
              <option value="本社">本社</option>
              <option value="新倉庫（此花区梅町）">新倉庫（此花区梅町）</option>
            </select>
          </div>
        </div>
        
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button id="clockInBtn" class="bg-green-500 hover:bg-green-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
            <i class="fas fa-sign-in-alt mr-2"></i>
            出勤
          </button>
          <button id="clockOutBtn" class="bg-red-500 hover:bg-red-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
            <i class="fas fa-sign-out-alt mr-2"></i>
            退勤
          </button>
          <button id="breakStartBtn" class="bg-yellow-500 hover:bg-yellow-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
            <i class="fas fa-coffee mr-2"></i>
            休憩開始
          </button>
          <button id="breakEndBtn" class="bg-blue-500 hover:bg-blue-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
            <i class="fas fa-play mr-2"></i>
            休憩終了
          </button>
        </div>
      </div>

      {/* 今日の勤怠状況 */}
      <div class="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 class="text-xl font-bold text-gray-800 mb-4">
          <i class="fas fa-calendar-day mr-2"></i>
          今日の勤怠状況
        </h2>
        <div id="todayStatus" class="text-gray-600">
          社員を選択してください
        </div>
      </div>

      {/* 全社員の今日の状況 */}
      <div class="bg-white rounded-lg shadow-md p-6">
        <h2 class="text-xl font-bold text-gray-800 mb-4">
          <i class="fas fa-users mr-2"></i>
          全社員の今日の状況
        </h2>
        <div class="overflow-x-auto">
          <table class="min-w-full table-auto">
            <thead class="bg-gray-100">
              <tr>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">社員名</th>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">出勤時間</th>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">退勤時間</th>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">休憩</th>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">場所</th>
                <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">状態</th>
              </tr>
            </thead>
            <tbody id="allEmployeesTable" class="divide-y divide-gray-200">
              {/* データはJavaScriptで動的に追加 */}
            </tbody>
          </table>
        </div>
      </div>

      {/* メッセージ表示エリア */}
      <div id="messageArea" class="fixed bottom-4 right-4 max-w-md"></div>
    </div>
  )
})

export default app
