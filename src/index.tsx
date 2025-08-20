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

// ===== Helper Functions =====

// 連続勤務日数をチェックする関数
async function checkConsecutiveWorkDays(db: D1Database, employeeId: string, targetDate: string): Promise<number> {
  const checkDate = new Date(targetDate)
  let consecutiveDays = 0
  
  // 対象日より前の日付から遡って連続勤務日数をカウント
  for (let i = 1; i <= 10; i++) { // 最大10日遡る
    const prevDate = new Date(checkDate)
    prevDate.setDate(prevDate.getDate() - i)
    const prevDateStr = prevDate.toISOString().split('T')[0]
    
    const record = await db.prepare(
      'SELECT clock_in_time FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employeeId, prevDateStr).first()
    
    if (record && record.clock_in_time) {
      consecutiveDays++
    } else {
      break // 勤務記録がない日が見つかったら終了
    }
  }
  
  return consecutiveDays
}

// 月間勤務日数をチェックする関数
async function checkMonthlyWorkDays(db: D1Database, employeeId: string, targetDate: string) {
  const monthStr = targetDate.substring(0, 7) // YYYY-MM形式
  const [year, month] = monthStr.split('-')
  
  const { results } = await db.prepare(
    `SELECT COUNT(*) as work_days 
     FROM attendance_records 
     WHERE employee_id = ? AND strftime('%Y-%m', date) = ? AND clock_in_time IS NOT NULL`
  ).bind(employeeId, monthStr).all()
  
  const workDays = results[0]?.work_days || 0
  
  // 月の総日数を取得
  const totalDaysInMonth = new Date(parseInt(year), parseInt(month), 0).getDate()
  const restDays = totalDaysInMonth - workDays
  
  return { workDays, restDays, totalDaysInMonth }
}

// 年間有給取得数をチェックする関数  
async function checkAnnualPaidLeaves(db: D1Database, employeeId: string, targetDate: string) {
  const year = targetDate.substring(0, 4)
  
  const { results } = await db.prepare(
    `SELECT COUNT(*) as paid_leaves_taken 
     FROM paid_leaves 
     WHERE employee_id = ? AND strftime('%Y', leave_date) = ? AND approved = 1`
  ).bind(employeeId, year).all()
  
  const paidLeavesTaken = results[0]?.paid_leaves_taken || 0
  const remainingPaidLeaves = Math.max(0, 5 - paidLeavesTaken) // 年5日制限
  
  return { paidLeavesTaken, remainingPaidLeaves }
}

// 残業時間を計算する関数
function calculateOvertimeMinutes(clockIn: string, clockOut: string, breakMinutes: number = 0): number {
  const clockInTime = new Date(clockIn)
  const clockOutTime = new Date(clockOut)
  const workMinutes = Math.floor((clockOutTime.getTime() - clockInTime.getTime()) / (1000 * 60)) - breakMinutes
  
  // 8時間（480分）を超えた分を残業とする
  const overtimeMinutes = Math.max(0, workMinutes - 480)
  return overtimeMinutes
}

// 深夜勤務時間を計算する関数（22:00-5:00）
function calculateNightShiftMinutes(clockIn: string, clockOut: string): number {
  const clockInTime = new Date(clockIn)
  const clockOutTime = new Date(clockOut)
  
  let nightMinutes = 0
  const current = new Date(clockInTime)
  
  while (current < clockOutTime) {
    const hour = current.getHours()
    if (hour >= 22 || hour < 5) {
      nightMinutes++
    }
    current.setMinutes(current.getMinutes() + 1)
  }
  
  return nightMinutes
}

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

// 出勤打刻（連続勤務制限チェック付き）
app.post('/api/attendance/clock-in', async (c) => {
  try {
    const { employee_id, location, is_holiday_work } = await c.req.json()
    const today = new Date().toISOString().split('T')[0]
    const now = new Date().toISOString()
    
    // 既存の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (existing && existing.clock_in_time) {
      return c.json({ error: '既に出勤打刻済みです' }, 400)
    }
    
    // 連続勤務制限チェック（休日出勤でない場合）
    if (!is_holiday_work) {
      const consecutiveDays = await checkConsecutiveWorkDays(c.env.DB, employee_id, today)
      if (consecutiveDays >= 5) {
        return c.json({ 
          error: '連続勤務5日制限に達しています。休日を取得してください。',
          consecutive_days: consecutiveDays 
        }, 400)
      } else if (consecutiveDays === 4) {
        // 警告は出すが出勤は許可
        await c.env.DB.prepare(
          `INSERT OR REPLACE INTO attendance_records 
           (employee_id, date, clock_in_time, location, is_holiday_work, updated_at) 
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(employee_id, today, now, location, is_holiday_work || false, now).run()
        
        return c.json({ 
          message: '出勤打刻完了（警告：連続勤務4日目です。明日は休日を推奨します）',
          clock_in_time: now,
          warning: '連続勤務4日目です',
          consecutive_days: consecutiveDays 
        })
      }
    }
    
    // 出勤記録を挿入または更新
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO attendance_records 
       (employee_id, date, clock_in_time, location, is_holiday_work, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(employee_id, today, now, location, is_holiday_work || false, now).run()
    
    return c.json({ message: '出勤打刻完了', clock_in_time: now })
  } catch (error) {
    console.error('Clock-in error:', error)
    return c.json({ error: '出勤打刻に失敗しました' }, 500)
  }
})

// 退勤打刻（残業・深夜勤務時間計算付き）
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
    
    // 残業時間と深夜勤務時間を計算
    const overtimeMinutes = calculateOvertimeMinutes(existing.clock_in_time, now, existing.break_minutes || 0)
    const nightShiftMinutes = calculateNightShiftMinutes(existing.clock_in_time, now)
    
    // 退勤記録を更新
    await c.env.DB.prepare(
      `UPDATE attendance_records 
       SET clock_out_time = ?, overtime_minutes = ?, night_shift_minutes = ?, updated_at = ? 
       WHERE id = ?`
    ).bind(now, overtimeMinutes, nightShiftMinutes, now, existing.id).run()
    
    return c.json({ 
      message: '退勤打刻完了', 
      clock_out_time: now,
      overtime_minutes: overtimeMinutes,
      night_shift_minutes: nightShiftMinutes
    })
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

// ===== 新機能APIエンドポイント =====

// 有給申請
app.post('/api/paid-leaves/request', async (c) => {
  try {
    const { employee_id, leave_date, reason } = await c.req.json()
    
    // 既存の申請をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM paid_leaves WHERE employee_id = ? AND leave_date = ?'
    ).bind(employee_id, leave_date).first()
    
    if (existing) {
      return c.json({ error: 'この日付の有給申請は既に存在します' }, 400)
    }
    
    // 年間取得制限チェック
    const paidLeaveData = await checkAnnualPaidLeaves(c.env.DB, employee_id, leave_date)
    if (paidLeaveData.remainingPaidLeaves <= 0) {
      return c.json({ error: '年間有給取得制限（5日）に達しています' }, 400)
    }
    
    // 有給申請を挿入
    await c.env.DB.prepare(
      `INSERT INTO paid_leaves (employee_id, leave_date, reason, status) 
       VALUES (?, ?, ?, 'pending')`
    ).bind(employee_id, leave_date, reason).run()
    
    return c.json({ message: '有給申請が完了しました', remaining_leaves: paidLeaveData.remainingPaidLeaves - 1 })
  } catch (error) {
    console.error('Paid leave request error:', error)
    return c.json({ error: '有給申請に失敗しました' }, 500)
  }
})

// 有給承認/却下
app.post('/api/paid-leaves/approve', async (c) => {
  try {
    const { leave_id, approved, approved_by } = await c.req.json()
    const now = new Date().toISOString()
    
    await c.env.DB.prepare(
      'UPDATE paid_leaves SET approved = ?, approved_at = ?, approved_by = ? WHERE id = ?'
    ).bind(approved, now, approved_by, leave_id).run()
    
    return c.json({ message: approved ? '有給を承認しました' : '有給を却下しました' })
  } catch (error) {
    console.error('Paid leave approval error:', error)
    return c.json({ error: '有給承認処理に失敗しました' }, 500)
  }
})

// 有給一覧取得
app.get('/api/paid-leaves/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const year = c.req.query('year') || new Date().getFullYear().toString()
    
    const { results } = await c.env.DB.prepare(
      `SELECT pl.*, e.name as employee_name 
       FROM paid_leaves pl 
       JOIN employees e ON pl.employee_id = e.id 
       WHERE pl.employee_id = ? AND strftime('%Y', pl.leave_date) = ? 
       ORDER BY pl.leave_date DESC`
    ).bind(employee_id, year).all()
    
    return c.json({ paid_leaves: results })
  } catch (error) {
    console.error('Error fetching paid leaves:', error)
    return c.json({ error: 'Failed to fetch paid leaves' }, 500)
  }
})

// シフト管理 - シフト作成/更新
app.post('/api/shifts', async (c) => {
  try {
    const { employee_id, date, shift_type, client_name, is_driver, is_sc, notes } = await c.req.json()
    
    // 連続勤務制限チェック（workシフトの場合）
    if (shift_type === 'work') {
      const consecutiveDays = await checkConsecutiveWorkDays(c.env.DB, employee_id, date)
      if (consecutiveDays >= 5) {
        return c.json({ 
          error: '連続勤務5日制限に達しています。このシフトは作成できません。',
          consecutive_days: consecutiveDays 
        }, 400)
      }
    }
    
    // シフトを挿入または更新
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO shifts 
       (employee_id, date, shift_type, client_name, is_driver, is_sc, notes, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(employee_id, date, shift_type, client_name, is_driver, is_sc, notes, new Date().toISOString()).run()
    
    return c.json({ message: 'シフトを保存しました' })
  } catch (error) {
    console.error('Shift creation error:', error)
    return c.json({ error: 'シフト作成に失敗しました' }, 500)
  }
})

// シフト一覧取得
app.get('/api/shifts', async (c) => {
  try {
    const month = c.req.query('month') || new Date().toISOString().slice(0, 7)
    
    const { results } = await c.env.DB.prepare(
      `SELECT s.*, e.name as employee_name, e.driver_capable, e.sc_capable
       FROM shifts s 
       JOIN employees e ON s.employee_id = e.id 
       WHERE strftime('%Y-%m', s.date) = ?
       ORDER BY s.date, e.name`
    ).bind(month).all()
    
    return c.json({ shifts: results })
  } catch (error) {
    console.error('Error fetching shifts:', error)
    return c.json({ error: 'Failed to fetch shifts' }, 500)
  }
})

// クライアント台数管理
app.post('/api/client-schedules', async (c) => {
  try {
    const { date, client_name, required_vehicles, sc_required, notes } = await c.req.json()
    
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO client_schedules 
       (date, client_name, required_vehicles, sc_required, notes, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(date, client_name, required_vehicles, sc_required, notes, new Date().toISOString()).run()
    
    return c.json({ message: 'クライアント台数情報を保存しました' })
  } catch (error) {
    console.error('Client schedule error:', error)
    return c.json({ error: 'クライアント台数情報の保存に失敗しました' }, 500)
  }
})

// クライアント台数一覧取得
app.get('/api/client-schedules', async (c) => {
  try {
    const month = c.req.query('month') || new Date().toISOString().slice(0, 7)
    
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM client_schedules WHERE strftime("%Y-%m", date) = ? ORDER BY date, client_name'
    ).bind(month).all()
    
    return c.json({ client_schedules: results })
  } catch (error) {
    console.error('Error fetching client schedules:', error)
    return c.json({ error: 'Failed to fetch client schedules' }, 500)
  }
})

// 月次レポート
app.get('/api/reports/monthly/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const month = c.req.query('month') || new Date().toISOString().slice(0, 7)
    
    // 勤怠データ取得
    const { results: attendance } = await c.env.DB.prepare(
      `SELECT * FROM attendance_records 
       WHERE employee_id = ? AND strftime('%Y-%m', date) = ?
       ORDER BY date`
    ).bind(employee_id, month).all()
    
    // 集計計算
    let totalWorkDays = 0
    let totalOvertimeMinutes = 0
    let totalNightShiftMinutes = 0
    let totalBreakMinutes = 0
    
    attendance.forEach(record => {
      if (record.clock_in_time) {
        totalWorkDays++
        totalOvertimeMinutes += record.overtime_minutes || 0
        totalNightShiftMinutes += record.night_shift_minutes || 0
        totalBreakMinutes += record.break_minutes || 0
      }
    })
    
    // 有給取得数
    const paidLeaveData = await checkAnnualPaidLeaves(c.env.DB, employee_id, `${month}-01`)
    
    const report = {
      employee_id,
      month,
      total_work_days: totalWorkDays,
      total_overtime_hours: Math.round(totalOvertimeMinutes / 60 * 100) / 100,
      total_night_shift_hours: Math.round(totalNightShiftMinutes / 60 * 100) / 100,
      total_break_hours: Math.round(totalBreakMinutes / 60 * 100) / 100,
      paid_leaves_taken: paidLeaveData.paidLeavesTaken,
      remaining_paid_leaves: paidLeaveData.remainingPaidLeaves,
      attendance_records: attendance
    }
    
    return c.json({ report })
  } catch (error) {
    console.error('Error generating monthly report:', error)
    return c.json({ error: 'Failed to generate monthly report' }, 500)
  }
})

// 業務制約チェックAPI
app.get('/api/business-constraints/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const today = new Date().toISOString().split('T')[0]
    
    // 連続勤務日数チェック
    const consecutiveDays = await checkConsecutiveWorkDays(c.env.DB, employee_id, today)
    
    // 月の勤務状況チェック
    const monthlyData = await checkMonthlyWorkDays(c.env.DB, employee_id, today)
    
    // 年間有給取得状況チェック
    const paidLeaveData = await checkAnnualPaidLeaves(c.env.DB, employee_id, today)
    
    // 制約チェック結果
    const constraints = {
      consecutive_work_days: {
        current: consecutiveDays,
        limit: 5,
        status: consecutiveDays >= 5 ? 'violation' : consecutiveDays === 4 ? 'warning' : 'ok',
        message: consecutiveDays >= 5 
          ? '連続勤務制限違反：休日取得が必要です'
          : consecutiveDays === 4 
          ? '連続勤務4日：明日は休日を推奨します'
          : '連続勤務制限内です'
      },
      monthly_rest_days: {
        current_work_days: monthlyData.workDays,
        current_rest_days: monthlyData.restDays,
        total_days_in_month: monthlyData.totalDaysInMonth,
        target_rest_days: 10, // 月平均10日
        status: monthlyData.restDays < 8 ? 'warning' : 'ok',
        message: monthlyData.restDays < 8 
          ? `今月の休日が${monthlyData.restDays}日です。目標10日まで${10 - monthlyData.restDays}日必要です`
          : '月間休日数は適切です'
      },
      paid_leaves: {
        taken: paidLeaveData.paidLeavesTaken,
        remaining: paidLeaveData.remainingPaidLeaves,
        annual_target: 5,
        status: paidLeaveData.paidLeavesTaken === 0 ? 'warning' : 'ok',
        message: paidLeaveData.paidLeavesTaken === 0 
          ? '今年度有給を取得していません。年5日の取得が必要です'
          : `有給${paidLeaveData.paidLeavesTaken}日取得済み（残り${paidLeaveData.remainingPaidLeaves}日）`
      }
    }
    
    return c.json({ constraints })
  } catch (error) {
    console.error('Error checking business constraints:', error)
    return c.json({ error: 'Failed to check business constraints' }, 500)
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
              ar.break_start_time, ar.break_end_time, ar.location, ar.is_holiday_work,
              ar.overtime_minutes, ar.night_shift_minutes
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
      {/* タブナビゲーション */}
      <div class="mb-6">
        <nav class="bg-white rounded-lg shadow-md">
          <div class="flex space-x-1 p-2">
            <button id="tabAttendance" class="tab-button active px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 rounded-md">
              <i class="fas fa-clock mr-2"></i>
              出退勤管理
            </button>
            <button id="tabShifts" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
              <i class="fas fa-calendar-alt mr-2"></i>
              シフト管理
            </button>
            <button id="tabPaidLeaves" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
              <i class="fas fa-umbrella-beach mr-2"></i>
              有給管理
            </button>
            <button id="tabReports" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
              <i class="fas fa-chart-bar mr-2"></i>
              レポート
            </button>
          </div>
        </nav>
      </div>

      {/* 出退勤管理タブ */}
      <div id="tabContentAttendance" class="tab-content">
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

        {/* 業務制約チェック表示 */}
        <div id="constraintsSection" class="bg-white rounded-lg shadow-md p-6 mb-6" style="display: none;">
          <h2 class="text-xl font-bold text-gray-800 mb-4">
            <i class="fas fa-exclamation-triangle mr-2"></i>
            業務制約チェック
          </h2>
          <div id="constraintsContent"></div>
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
            <div>
              <label class="flex items-center mt-8">
                <input type="checkbox" id="holidayWorkCheckbox" class="mr-2" />
                <span class="text-sm font-medium text-gray-700">休日出勤</span>
              </label>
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
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">残業</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">状態</th>
                </tr>
              </thead>
              <tbody id="allEmployeesTable" class="divide-y divide-gray-200">
                {/* データはJavaScriptで動的に追加 */}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* シフト管理タブ */}
      <div id="tabContentShifts" class="tab-content" style="display: none;">
        <div class="bg-white rounded-lg shadow-md p-6 mb-6">
          <h2 class="text-xl font-bold text-gray-800 mb-4">
            <i class="fas fa-calendar-alt mr-2"></i>
            シフト管理
          </h2>
          <div id="shiftsContent">
            シフト管理機能はこちらに実装されます
          </div>
        </div>
      </div>

      {/* 有給管理タブ */}
      <div id="tabContentPaidLeaves" class="tab-content" style="display: none;">
        <div class="bg-white rounded-lg shadow-md p-6 mb-6">
          <h2 class="text-xl font-bold text-gray-800 mb-4">
            <i class="fas fa-umbrella-beach mr-2"></i>
            有給管理
          </h2>
          <div id="paidLeavesContent">
            有給管理機能はこちらに実装されます
          </div>
        </div>
      </div>

      {/* レポートタブ */}
      <div id="tabContentReports" class="tab-content" style="display: none;">
        <div class="bg-white rounded-lg shadow-md p-6 mb-6">
          <h2 class="text-xl font-bold text-gray-800 mb-4">
            <i class="fas fa-chart-bar mr-2"></i>
            月次レポート
          </h2>
          <div id="reportsContent">
            月次レポート機能はこちらに実装されます
          </div>
        </div>
      </div>

      {/* メッセージ表示エリア */}
      <div id="messageArea" class="fixed bottom-4 right-4 max-w-md"></div>
    </div>
  )
})

export default app