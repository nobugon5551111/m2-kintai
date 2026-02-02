import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { serveStatic } from 'hono/cloudflare-workers'
import { getCookie } from 'hono/cookie'
// import { renderer } from './renderer' // JSXを使わないので削除

type Bindings = {
  DB: D1Database;
}

// ========================================
// 日本時間（JST）ユーティリティ関数
// ========================================

/**
 * 現在の日本時間を取得（ISO形式、タイムゾーンなし）
 * ブラウザで正しくJSTとして表示されるように、タイムゾーンマーカー(Z)を削除
 * @returns YYYY-MM-DDTHH:mm:ss.sss形式の文字列（日本時間の時刻、タイムゾーンなし）
 */
function getJSTNow(): string {
  const now = new Date()
  const jstOffset = 9 * 60 * 60 * 1000 // JST is UTC+9
  const jstTime = new Date(now.getTime() + jstOffset)
  // ISO文字列から末尾の'Z'を削除して、日本時間の時刻として扱う
  // これにより、ブラウザはこの時刻をローカル時刻として解釈する
  return jstTime.toISOString().replace('Z', '')
}

/**
 * 現在の日本時間の日付を取得（YYYY-MM-DD形式）
 * @returns YYYY-MM-DD 形式の文字列（JST）
 */
function getJSTDate(): string {
  return getJSTNow().split('T')[0]
}

/**
 * 日本時間の月を取得（YYYY-MM形式）
 * @returns YYYY-MM 形式の文字列（JST）
 */
function getJSTMonth(): string {
  return getJSTNow().slice(0, 7)
}

/**
 * 日本時間の年を取得
 * @returns YYYY 形式の文字列（JST）
 */
function getJSTYear(): string {
  return getJSTNow().slice(0, 4)
}

/**
 * 指定時間後の日本時間を取得
 * @param milliseconds ミリ秒
 * @returns ISO形式の文字列（JST、タイムゾーンなし）
 */
function getJSTFuture(milliseconds: number): string {
  const now = new Date()
  const jstOffset = 9 * 60 * 60 * 1000
  const futureTime = new Date(now.getTime() + jstOffset + milliseconds)
  // Zを削除してタイムゾーン情報を削除
  return futureTime.toISOString().replace('Z', '')
}

/**
 * SQLiteのdatetime('now')の代わりに使用する日本時間の文字列
 * @returns datetime('now', '+9 hours') 形式の文字列
 */
function getJSTSqlNow(): string {
  return "datetime('now', '+9 hours')"
}

// 簡易認証機能（開発用）
async function verifyPassword(plaintext: string, hash: string): Promise<boolean> {
  const expectedHashes = {
    'admin123': '$2b$10$qQ9YgIFLBE.rGCUY4GpHgOuQfwlRkqHQF7fBUL3Ks8qW5CyFzYOVa',
    '123456': '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi'
  }
  return expectedHashes[plaintext] === hash
}

function generateSessionToken(): string {
  return Math.random().toString(36).substr(2) + Date.now().toString(36)
}

async function validateSession(c: any, requiredRole?: 'admin' | 'employee') {
  const sessionToken = c.req.header('Authorization')?.replace('Bearer ', '') || 
                      c.req.query('session') ||
                      getCookie(c, 'session_token')
  
  if (!sessionToken) {
    return null
  }
  
  const session = await c.env.DB.prepare(
    `SELECT us.*, e.name, e.id as employee_id 
     FROM user_sessions us 
     JOIN employees e ON us.employee_id = e.id 
     WHERE us.session_token = ? AND us.expires_at > datetime('now', '+9 hours')`
  ).bind(sessionToken).first()
  
  if (!session) {
    return null
  }
  
  if (requiredRole && session.role !== requiredRole && session.role !== 'admin') {
    return null
  }
  
  return session
}

const app = new Hono<{ Bindings: Bindings }>()

// CORS設定
app.use('/api/*', cors())

// 静的ファイル配信（キャッシュ制御付き）
app.use('/static/*', async (c, next) => {
  await next()
  // JavaScriptファイルはキャッシュを無効化
  if (c.req.path.endsWith('.js')) {
    c.header('Cache-Control', 'no-cache, no-store, must-revalidate')
    c.header('Pragma', 'no-cache')
    c.header('Expires', '0')
  }
}, serveStatic({ root: './public' }))

// レンダリング設定（削除）
// app.use(renderer)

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

// 始業時刻で丸める関数（早朝業務フラグがOFFの場合に使用）
function roundToStandardStartTime(clockInTime: string, standardStartTime: string, isEarlyWork: boolean): string {
  // 早朝業務フラグがONの場合、丸めない
  if (isEarlyWork) {
    return clockInTime
  }
  
  // ISO形式の時刻から時間部分を抽出
  let clockInHHMM: string
  if (clockInTime.includes('T')) {
    // ISO形式: "2026-01-10T07:50:00+09:00"
    const timeMatch = clockInTime.match(/T(\d{2}:\d{2})/)
    if (timeMatch) {
      clockInHHMM = timeMatch[1]
    } else {
      return clockInTime // パース失敗時はそのまま返す
    }
  } else {
    // HH:MM形式: "07:50"
    clockInHHMM = clockInTime
  }
  
  // 時刻を分に変換して比較
  const [clockInHour, clockInMin] = clockInHHMM.split(':').map(Number)
  const [standardHour, standardMin] = standardStartTime.split(':').map(Number)
  
  const clockInTotalMin = clockInHour * 60 + clockInMin
  const standardTotalMin = standardHour * 60 + standardMin
  
  // 始業時刻より早い場合は始業時刻に丸める
  if (clockInTotalMin < standardTotalMin) {
    // ISO形式の場合は時刻部分を置換
    if (clockInTime.includes('T')) {
      return clockInTime.replace(/T\d{2}:\d{2}/, `T${standardStartTime}`)
    } else {
      return standardStartTime
    }
  }
  
  // 始業時刻以降の場合はそのまま（遅刻含む）
  return clockInTime
}

// 勤務時間を計算する関数
function calculateWorkMinutes(startTime: string, endTime: string, breakMinutes: number = 0): number {
  // ISO形式の日時文字列の場合（日付跨ぎ対応）
  if (startTime.includes('T') && endTime.includes('T')) {
    const startDate = new Date(startTime)
    const endDate = new Date(endTime)
    const totalMinutes = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60))
    const workMinutes = Math.max(0, totalMinutes - breakMinutes)
    return workMinutes
  }
  
  // HH:MM形式の場合（日付跨ぎなし）
  const [startHour, startMin] = startTime.split(':').map(Number)
  const [endHour, endMin] = endTime.split(':').map(Number)
  
  let startTotalMin = startHour * 60 + startMin
  let endTotalMin = endHour * 60 + endMin
  
  // 日付跨ぎの判定（退勤時刻が出勤時刻より小さい場合）
  if (endTotalMin < startTotalMin) {
    endTotalMin += 24 * 60  // 24時間分を加算
  }
  
  const workMinutes = Math.max(0, endTotalMin - startTotalMin - breakMinutes)
  return workMinutes
}

// 残業時間を計算する関数
function calculateOvertimeMinutes(clockIn: string, clockOut: string, breakMinutes: number = 0): number {
  if (typeof clockIn === 'string' && clockIn.includes('T')) {
    // ISO形式の場合
    const clockInTime = new Date(clockIn)
    const clockOutTime = new Date(clockOut)
    const workMinutes = Math.ceil((clockOutTime.getTime() - clockInTime.getTime()) / (1000 * 60)) - breakMinutes
    
    // 8時間（480分）を超えた分を残業とする
    const overtimeMinutes = Math.max(0, workMinutes - 480)
    return overtimeMinutes
  } else {
    // 時刻文字列の場合（HH:MM形式）
    const workMinutes = calculateWorkMinutes(clockIn, clockOut, breakMinutes)
    const overtimeMinutes = Math.max(0, workMinutes - 480)
    return overtimeMinutes
  }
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

// ===== 認証API =====
// ログイン
app.post('/api/auth/login', async (c) => {
  try {
    const { username, password, employee_number } = await c.req.json()
    
    // employee_numberまたはusernameでログイン
    const loginField = employee_number || username
    const query = employee_number 
      ? `SELECT uc.*, e.name, e.id as employee_id, e.employee_number
         FROM user_credentials uc 
         JOIN employees e ON uc.employee_id = e.id 
         WHERE e.employee_number = ? AND uc.is_active = 1`
      : `SELECT uc.*, e.name, e.id as employee_id, e.employee_number
         FROM user_credentials uc 
         JOIN employees e ON uc.employee_id = e.id 
         WHERE uc.username = ? AND uc.is_active = 1`
    
    const user = await c.env.DB.prepare(query).bind(loginField).first()
    
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return c.json({ error: 'ログイン情報が正しくありません' }, 401)
    }
    
    // セッショントークン生成
    const sessionToken = generateSessionToken()
    const expiresAt = getJSTFuture(24 * 60 * 60 * 1000) // 24時間後の日本時間
    
    await c.env.DB.prepare(
      `INSERT INTO user_sessions (session_token, employee_id, role, expires_at)
       VALUES (?, ?, ?, ?)`
    ).bind(sessionToken, user.employee_id, user.role, expiresAt).run()
    
    return c.json({
      success: true,
      session_token: sessionToken,
      user: {
        id: user.employee_id,
        name: user.name,
        role: user.role
      }
    })
  } catch (error) {
    console.error('Login error:', error)
    return c.json({ error: 'ログインに失敗しました' }, 500)
  }
})

// ログアウト
app.post('/api/auth/logout', async (c) => {
  try {
    const sessionToken = c.req.header('Authorization')?.replace('Bearer ', '') || 
                        c.req.query('session')
    
    if (sessionToken) {
      await c.env.DB.prepare('DELETE FROM user_sessions WHERE session_token = ?')
        .bind(sessionToken).run()
    }
    
    return c.json({ success: true })
  } catch (error) {
    return c.json({ error: 'ログアウトに失敗しました' }, 500)
  }
})

// セッション確認
app.get('/api/auth/me', async (c) => {
  const session = await validateSession(c)
  
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  
  return c.json({
    user: {
      id: session.employee_id,
      name: session.name,
      role: session.role
    }
  })
})

// 社員一覧取得（認証が必要）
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

// 個別従業員取得
app.get('/api/employees/:id', async (c) => {
  try {
    const employeeId = c.req.param('id')
    const employee = await c.env.DB.prepare(
      'SELECT * FROM employees WHERE id = ?'
    ).bind(employeeId).first()
    
    if (!employee) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }
    
    return c.json(employee)
  } catch (error) {
    console.error('Error fetching employee:', error)
    return c.json({ error: 'Failed to fetch employee' }, 500)
  }
})

// 従業員追加（管理者のみ）
app.post('/api/employees', async (c) => {
  try {
    // 認証確認
    const authHeader = c.req.header('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const token = authHeader.split(' ')[1]
    const session = await c.env.DB.prepare(
      'SELECT * FROM user_sessions WHERE session_token = ?'
    ).bind(token).first()
    
    if (!session || session.role !== 'admin') {
      return c.json({ error: 'Admin access required' }, 403)
    }

    const { 
      employee_number, 
      name, 
      email, 
      phone,
      department, 
      position, 
      employee_type = 'employee',
      hourly_wage,
      monthly_salary,
      standard_start_time,
      annual_paid_leave_days,
      paid_leave_grant_year,
      driver_capable,
      sc_capable
    } = await c.req.json()

    // 必須項目チェック
    if (!name) {
      return c.json({ error: '名前は必須です' }, 400)
    }

    // 名前の重複チェック（本番DBに UNIQUE 制約があるため）
    const nameExists = await c.env.DB.prepare(
      'SELECT id, name, active FROM employees WHERE name = ?'
    ).bind(name).first() as { id: number; name: string; active: number } | null
    
    if (nameExists) {
      // 無効な従業員が存在する場合は復活オプションを提示
      if (nameExists.active === 0) {
        return c.json({ 
          error: 'inactive_employee_exists',
          message: `「${name}」は無効な従業員として登録されています。復活させますか？`,
          employee_id: nameExists.id,
          can_reactivate: true
        }, 409) // 409 Conflict
      }
      return c.json({ error: 'この名前は既に登録されています。別の名前を入力してください。' }, 400)
    }

    // 社員番号の重複チェック
    if (employee_number) {
      const existing = await c.env.DB.prepare(
        'SELECT id FROM employees WHERE employee_number = ?'
      ).bind(employee_number).first()
      
      if (existing) {
        return c.json({ error: '社員番号が既に使用されています' }, 400)
      }
    }

    // メールアドレスの重複チェック（メールアドレスが入力されている場合のみ）
    if (email) {
      const emailExists = await c.env.DB.prepare(
        'SELECT id FROM employees WHERE email = ? AND email IS NOT NULL'
      ).bind(email).first()
      
      if (emailExists) {
        return c.json({ error: 'メールアドレスが既に使用されています' }, 400)
      }
    }

    // 新しい社員番号を生成（指定されていない場合）
    let newEmployeeNumber = employee_number
    if (!newEmployeeNumber) {
      // 既存の従業員番号から最大値を取得
      // employee_numberが数値のみの場合にのみ考慮
      const { results } = await c.env.DB.prepare(
        'SELECT employee_number FROM employees WHERE employee_number IS NOT NULL ORDER BY CAST(employee_number AS INTEGER) DESC LIMIT 1'
      ).all()
      
      let maxNum = 0
      if (results && results.length > 0) {
        const empNum = results[0].employee_number
        // 数値のみかチェック
        if (empNum && /^\d+$/.test(empNum)) {
          maxNum = parseInt(empNum, 10)
        }
      }
      
      const nextNumber = maxNum + 1
      newEmployeeNumber = nextNumber.toString().padStart(4, '0')
    }

    // 従業員を追加
    const now = getJSTNow()
    const defaultStartTime = standard_start_time || (employee_type === 'employee' ? '08:00' : '09:00')
    const result = await c.env.DB.prepare(
      `INSERT INTO employees (
        employee_number, name, email, phone, department, position, 
        employee_type, hourly_wage, monthly_salary, standard_start_time, 
        annual_paid_leave_days, paid_leave_grant_year, driver_capable, sc_capable,
        active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).bind(
      newEmployeeNumber, name, email || null, phone || null, department || null, position || null,
      employee_type, hourly_wage || null, monthly_salary || null,
      defaultStartTime,
      annual_paid_leave_days || 10,
      paid_leave_grant_year || new Date().getFullYear(),
      driver_capable ? 1 : 0,
      sc_capable ? 1 : 0,
      now, now
    ).run()

    const newEmployeeId = result.meta.last_row_id

    // 認証情報を自動作成（デフォルトパスワード: 123456）
    // パスワードハッシュは '123456' に対応
    const defaultPasswordHash = '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi'
    
    await c.env.DB.prepare(
      `INSERT INTO user_credentials (employee_id, username, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 'employee', 1, ?, ?)`
    ).bind(newEmployeeId, name, defaultPasswordHash, now, now).run()

    return c.json({
      success: true,
      employee: {
        id: newEmployeeId,
        employee_number: newEmployeeNumber,
        name,
        email,
        department,
        position,
        employee_type,
        hourly_wage,
        monthly_salary,
        standard_start_time: employee_type === 'employee' ? '08:00' : '09:00'
      },
      message: `従業員を追加しました。ログインパスワードは「123456」です。`
    })

  } catch (error) {
    console.error('Error adding employee:', error)
    return c.json({ error: 'Failed to add employee' }, 500)
  }
})

// 従業員更新（管理者のみ）
app.put('/api/employees/:id', async (c) => {
  try {
    // 認証確認
    const authHeader = c.req.header('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const token = authHeader.split(' ')[1]
    const session = await c.env.DB.prepare(
      'SELECT * FROM user_sessions WHERE session_token = ?'
    ).bind(token).first()
    
    if (!session || session.role !== 'admin') {
      return c.json({ error: 'Admin access required' }, 403)
    }

    const employeeId = c.req.param('id')
    const updateData = await c.req.json()

    // 従業員存在確認
    const existing = await c.env.DB.prepare(
      'SELECT * FROM employees WHERE id = ?'
    ).bind(employeeId).first()
    
    if (!existing) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }

    // 既存の値とマージ（送信されていない項目は既存値を保持）
    const merged = {
      employee_number: updateData.employee_number !== undefined ? updateData.employee_number : existing.employee_number,
      name: updateData.name !== undefined ? updateData.name : existing.name,
      email: updateData.email !== undefined ? (updateData.email || null) : existing.email,
      department: updateData.department !== undefined ? (updateData.department || null) : existing.department,
      position: updateData.position !== undefined ? (updateData.position || null) : existing.position,
      employee_type: updateData.employee_type !== undefined ? updateData.employee_type : existing.employee_type,
      hourly_wage: updateData.hourly_wage !== undefined ? (updateData.hourly_wage || null) : existing.hourly_wage,
      monthly_salary: updateData.monthly_salary !== undefined ? (updateData.monthly_salary || null) : existing.monthly_salary,
      standard_start_time: updateData.standard_start_time !== undefined ? updateData.standard_start_time : (existing.standard_start_time || '09:00'),
      active: updateData.active !== undefined ? (updateData.active ? 1 : 0) : existing.active,
      annual_paid_leave_days: updateData.annual_paid_leave_days !== undefined ? updateData.annual_paid_leave_days : (existing.annual_paid_leave_days || 10),
      paid_leave_grant_year: updateData.paid_leave_grant_year !== undefined ? updateData.paid_leave_grant_year : (existing.paid_leave_grant_year || new Date().getFullYear()),
      driver_capable: updateData.driver_capable !== undefined ? (updateData.driver_capable ? 1 : 0) : existing.driver_capable,
      sc_capable: updateData.sc_capable !== undefined ? (updateData.sc_capable ? 1 : 0) : existing.sc_capable,
      phone: updateData.phone !== undefined ? (updateData.phone || null) : existing.phone
    }

    // 更新実行
    await c.env.DB.prepare(
      `UPDATE employees SET 
        employee_number = ?, name = ?, email = ?, department = ?, position = ?,
        employee_type = ?, hourly_wage = ?, monthly_salary = ?, 
        standard_start_time = ?, active = ?, 
        annual_paid_leave_days = ?, paid_leave_grant_year = ?,
        driver_capable = ?, sc_capable = ?, phone = ?,
        updated_at = ?
       WHERE id = ?`
    ).bind(
      merged.employee_number, merged.name, merged.email, merged.department, merged.position,
      merged.employee_type, merged.hourly_wage, merged.monthly_salary,
      merged.standard_start_time, merged.active,
      merged.annual_paid_leave_days, merged.paid_leave_grant_year,
      merged.driver_capable, merged.sc_capable, merged.phone,
      getJSTNow(), employeeId
    ).run()

    return c.json({ success: true, message: '従業員情報を更新しました' })

  } catch (error) {
    console.error('Error updating employee:', error)
    return c.json({ error: 'Failed to update employee' }, 500)
  }
})

// 従業員削除（管理者のみ）
app.delete('/api/employees/:id', async (c) => {
  try {
    // 認証確認
    const authHeader = c.req.header('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const token = authHeader.split(' ')[1]
    const session = await c.env.DB.prepare(
      'SELECT * FROM user_sessions WHERE session_token = ?'
    ).bind(token).first()
    
    if (!session || session.role !== 'admin') {
      return c.json({ error: 'Admin access required' }, 403)
    }

    const employeeId = c.req.param('id')

    // 従業員存在確認
    const existing = await c.env.DB.prepare(
      'SELECT * FROM employees WHERE id = ?'
    ).bind(employeeId).first()
    
    if (!existing) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }

    // 論理削除（activeを0に設定）
    await c.env.DB.prepare(
      'UPDATE employees SET active = 0, updated_at = ? WHERE id = ?'
    ).bind(getJSTNow(), employeeId).run()

    return c.json({ success: true, message: '従業員を削除しました' })

  } catch (error) {
    console.error('Error deleting employee:', error)
    return c.json({ error: 'Failed to delete employee' }, 500)
  }
})

// 従業員復活（管理者のみ）
app.post('/api/employees/:id/reactivate', async (c) => {
  try {
    // 認証確認
    const authHeader = c.req.header('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const token = authHeader.split(' ')[1]
    const session = await c.env.DB.prepare(
      'SELECT * FROM user_sessions WHERE session_token = ?'
    ).bind(token).first()
    
    if (!session || session.role !== 'admin') {
      return c.json({ error: 'Admin access required' }, 403)
    }

    const employeeId = c.req.param('id')

    // 従業員存在確認
    const existing = await c.env.DB.prepare(
      'SELECT * FROM employees WHERE id = ?'
    ).bind(employeeId).first() as any
    
    if (!existing) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }

    if (existing.active === 1) {
      return c.json({ error: 'この従業員は既に有効です' }, 400)
    }

    // 復活（activeを1に設定）
    await c.env.DB.prepare(
      'UPDATE employees SET active = 1, updated_at = ? WHERE id = ?'
    ).bind(getJSTNow(), employeeId).run()

    return c.json({ 
      success: true, 
      message: `従業員「${existing.name}」を復活しました`,
      employee: {
        id: existing.id,
        name: existing.name,
        employee_number: existing.employee_number
      }
    })

  } catch (error) {
    console.error('Error reactivating employee:', error)
    return c.json({ error: 'Failed to reactivate employee' }, 500)
  }
})

// 出勤打刻（連続勤務制限チェック付き）
app.post('/api/attendance/clock-in', async (c) => {
  try {
    const { employee_id, location, is_holiday_work, is_early_work, is_flexible_work, client_time, login_source, login_location } = await c.req.json()
    // クライアント時間を使用、フォールバックでサーバー時間
    const now = client_time || getJSTNow()
    const today = now.split('T')[0]
    
    // IPアドレスを取得（Cloudflare Workers）
    const clientIP = c.req.header('CF-Connecting-IP') || c.req.header('X-Real-IP') || 'unknown'
    
    // ログイン情報（デフォルト値）
    const source = login_source || 'unknown'
    const loginLoc = login_location || 'unknown'
    
    // 従業員情報を取得（所定始業時刻を含む）
    const employee = await c.env.DB.prepare(
      'SELECT standard_start_time FROM employees WHERE id = ?'
    ).bind(employee_id).first()
    
    if (!employee) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }
    
    // 始業時刻で丸める（早朝業務フラグがOFFの場合）
    const standardStartTime = employee.standard_start_time || '09:00'
    const roundedClockIn = roundToStandardStartTime(now, standardStartTime, is_early_work || false)
    
    // 遅刻判定（早朝業務でもフレックス勤務でもない場合のみ）
    let isLate = false
    let lateMinutes = 0
    
    if (!is_early_work && !is_flexible_work) {
      // nowの形式: "2026-01-22T09:15:00+09:00" または "2026-01-22T09:15:00"
      // 時刻部分を抽出（HH:MM）- タイムゾーン記号の前まで
      const timeMatch = now.match(/T(\d{2}):(\d{2})/)
      if (timeMatch) {
        const actualHour = parseInt(timeMatch[1])
        const actualMinute = parseInt(timeMatch[2])
        
        // 定時を解析
        const [standardHour, standardMinute] = standardStartTime.split(':').map(Number)
        
        // 分単位で比較
        const actualMinutes = actualHour * 60 + actualMinute
        const standardMinutes = standardHour * 60 + standardMinute
        
        if (actualMinutes > standardMinutes) {
          isLate = true
          lateMinutes = actualMinutes - standardMinutes
        }
      }
    }
    
    // 既存の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (existing && existing.clock_in_time) {
      return c.json({ error: '既に出勤打刻済みです' }, 400)
    }
    
    // 連続勤務チェック（休日出勤でない場合）
    let warningMessage = ''
    let consecutiveDays = 0
    if (!is_holiday_work) {
      consecutiveDays = await checkConsecutiveWorkDays(c.env.DB, employee_id, today)
      if (consecutiveDays >= 5) {
        warningMessage = `⚠️ 連続勤務${consecutiveDays}日目です。休日取得を検討してください。`
      } else if (consecutiveDays === 4) {
        warningMessage = '⚠️ 連続勤務4日目です。明日は休日を推奨します。'
      }
    }
    
    // 出勤記録を挿入または更新
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO attendance_records 
       (employee_id, date, clock_in_time, location, is_holiday_work, is_early_work, is_flexible_work, is_late, late_minutes, login_source, login_location, client_ip, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(employee_id, today, roundedClockIn, location, is_holiday_work || false, is_early_work || false, is_flexible_work || false, isLate ? 1 : 0, lateMinutes, source, loginLoc, clientIP, now).run()
    
    // メッセージの組み立て
    let message = '出勤打刻完了'
    if (isLate && warningMessage) {
      message = `遅刻しています（${lateMinutes}分遅刻）\n${warningMessage}`
    } else if (isLate) {
      message = `遅刻しています（${lateMinutes}分遅刻）`
    } else if (warningMessage) {
      message = `出勤打刻完了\n${warningMessage}`
    }
    
    return c.json({ 
      message, 
      clock_in_time: roundedClockIn,
      actual_clock_in_time: now,
      rounded: roundedClockIn !== now,
      is_late: isLate,
      late_minutes: lateMinutes,
      warning: warningMessage || undefined,
      consecutive_days: consecutiveDays > 0 ? consecutiveDays : undefined
    })
  } catch (error) {
    console.error('Clock in error:', error)
    const errorMessage = error instanceof Error ? error.message : '出勤打刻に失敗しました'
    return c.json({ 
      error: '出勤打刻に失敗しました',
      details: errorMessage,
      debug: error instanceof Error ? error.stack : String(error)
    }, 500)
  }
})

// 退勤打刻（残業・深夜勤務時間計算付き）
app.post('/api/attendance/clock-out', async (c) => {
  try {
    const { employee_id, client_time, break_minutes } = await c.req.json()
    
    // 休憩時間のバリデーション
    if (break_minutes === undefined || break_minutes === null) {
      return c.json({ 
        error: '休憩時間を入力してください',
        require_break_input: true 
      }, 400)
    }
    
    if (break_minutes < 0) {
      return c.json({ error: '休憩時間は0分以上で入力してください' }, 400)
    }
    
    // クライアント時間を使用、フォールバックでサーバー時間
    const now = client_time || getJSTNow()
    const today = now.split('T')[0]
    
    // 既存の記録をチェック（今日または昨日の出勤記録を探す）
    // 日付跨ぎ対応: 退勤時刻が翌日になる場合、出勤日は前日
    const yesterday = new Date(new Date(today).getTime() - 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    
    let existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ? AND clock_in_time IS NOT NULL AND clock_out_time IS NULL'
    ).bind(employee_id, today).first()
    
    // 今日の記録がなければ昨日の記録を確認（日付跨ぎの場合）
    if (!existing) {
      existing = await c.env.DB.prepare(
        'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ? AND clock_in_time IS NOT NULL AND clock_out_time IS NULL'
      ).bind(employee_id, yesterday).first()
    }
    
    if (!existing || !existing.clock_in_time) {
      return c.json({ error: '出勤打刻が見つかりません' }, 400)
    }
    
    if (existing.clock_out_time) {
      return c.json({ error: '既に退勤打刻済みです' }, 400)
    }
    
    // 残業時間と深夜勤務時間を計算（入力された休憩時間を使用）
    const workMinutes = calculateWorkMinutes(existing.clock_in_time, now, break_minutes)
    const overtimeMinutes = calculateOvertimeMinutes(existing.clock_in_time, now, break_minutes)
    const nightShiftMinutes = calculateNightShiftMinutes(existing.clock_in_time, now)
    
    // 退勤記録を更新（break_minutes、work_minutes、overtime_minutesも更新）
    await c.env.DB.prepare(
      `UPDATE attendance_records 
       SET clock_out_time = ?, break_minutes = ?, work_minutes = ?, overtime_minutes = ?, night_shift_minutes = ?, updated_at = ? 
       WHERE id = ?`
    ).bind(now, break_minutes, workMinutes, overtimeMinutes, nightShiftMinutes, now, existing.id).run()
    
    return c.json({ 
      message: '退勤打刻完了', 
      clock_out_time: now,
      break_minutes: break_minutes,
      work_minutes: workMinutes,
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
    const today = getJSTDate()
    const now = getJSTNow()
    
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
    const today = getJSTDate()
    const now = getJSTNow()
    
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing || !existing.break_start_time) {
      return c.json({ error: '休憩開始記録が見つかりません' }, 400)
    }
    
    // 休憩時間を計算
    const breakStart = new Date(existing.break_start_time)
    const breakEnd = new Date(now)
    const breakMinutes = Math.ceil((breakEnd.getTime() - breakStart.getTime()) / (1000 * 60))
    
    await c.env.DB.prepare(
      'UPDATE attendance_records SET break_end_time = ?, break_minutes = ?, updated_at = ? WHERE id = ?'
    ).bind(now, breakMinutes, now, existing.id).run()
    
    return c.json({ message: '休憩終了', break_end_time: now, break_minutes: breakMinutes })
  } catch (error) {
    console.error('Break end error:', error)
    return c.json({ error: '休憩終了に失敗しました' }, 500)
  }
})

// ===== 従業員個人の勤怠確認API =====

// 今日の勤怠取得
app.get('/api/attendance/my-today', async (c) => {
  try {
    const session = await validateSession(c, 'employee')
    if (!session) {
      return c.json({ error: '認証が必要です' }, 401)
    }

    const employee_id = session.employee_id
    const today = getJSTNow().split('T')[0]

    // 今日の勤怠記録を取得
    const record = await c.env.DB.prepare(
      `SELECT * FROM attendance_records 
       WHERE employee_id = ? AND date = ?`
    ).bind(employee_id, today).first()

    if (!record) {
      return c.json({ 
        date: today,
        clock_in_time: null,
        clock_out_time: null,
        break_start_time: null,
        break_end_time: null,
        work_minutes: 0,
        overtime_minutes: 0
      })
    }

    // 勤務時間を計算
    let work_minutes = 0
    let overtime_minutes = 0

    if (record.clock_in_time && record.clock_out_time) {
      const break_minutes = record.break_minutes || 0
      work_minutes = calculateWorkMinutes(record.clock_in_time, record.clock_out_time, break_minutes)
      overtime_minutes = calculateOvertimeMinutes(record.clock_in_time, record.clock_out_time, break_minutes)
    }

    return c.json({
      date: record.date,
      clock_in_time: record.clock_in_time,
      clock_out_time: record.clock_out_time,
      break_start_time: record.break_start_time,
      break_end_time: record.break_end_time,
      break_minutes: record.break_minutes || 0,
      work_minutes,
      overtime_minutes,
      is_holiday_work: record.is_holiday_work || false
    })
  } catch (error) {
    console.error('My today error:', error)
    return c.json({ error: '今日の勤怠取得に失敗しました' }, 500)
  }
})

// 勤怠履歴取得（過去2ヶ月対応）
app.get('/api/attendance/my-history', async (c) => {
  try {
    const session = await validateSession(c, 'employee')
    if (!session) {
      return c.json({ error: '認証が必要です' }, 401)
    }

    const employee_id = session.employee_id
    const month = c.req.query('month') || getJSTMonth()

    // 月の開始日と終了日を計算
    const [year, monthNum] = month.split('-')
    const startDate = `${year}-${monthNum}-01`
    const endDate = `${year}-${monthNum}-31`

    // 月の勤怠記録を取得
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM attendance_records 
       WHERE employee_id = ? AND date >= ? AND date <= ?
       ORDER BY date DESC`
    ).bind(employee_id, startDate, endDate).all()

    // 各レコードに勤務時間と残業時間を計算して追加
    const records_with_times = results.map(record => {
      let work_minutes = 0
      let overtime_minutes = 0

      if (record.clock_in_time && record.clock_out_time) {
        const break_minutes = record.break_minutes || 0
        work_minutes = calculateWorkMinutes(record.clock_in_time, record.clock_out_time, break_minutes)
        overtime_minutes = calculateOvertimeMinutes(record.clock_in_time, record.clock_out_time, break_minutes)
      }

      return {
        ...record,
        work_minutes,
        overtime_minutes
      }
    })

    // 月次サマリーを計算
    const total_work_days = records_with_times.filter(r => r.clock_in_time && r.clock_out_time).length
    const total_work_minutes = records_with_times.reduce((sum, r) => sum + r.work_minutes, 0)
    const total_overtime_minutes = records_with_times.reduce((sum, r) => sum + r.overtime_minutes, 0)
    const total_holiday_work = records_with_times.filter(r => r.is_holiday_work).length

    // 有給取得日数を取得
    const paidLeaveResult = await c.env.DB.prepare(
      `SELECT COUNT(*) as count FROM paid_leaves 
       WHERE employee_id = ? AND strftime('%Y-%m', leave_date) = ? AND approved = TRUE`
    ).bind(employee_id, month).first()
    
    const total_paid_leaves = paidLeaveResult?.count || 0

    return c.json({
      month,
      records: records_with_times,
      summary: {
        total_work_days,
        total_work_minutes,
        total_work_hours: (total_work_minutes / 60).toFixed(2),
        total_overtime_minutes,
        total_overtime_hours: (total_overtime_minutes / 60).toFixed(2),
        total_holiday_work,
        total_paid_leaves,
        average_work_hours: total_work_days > 0 ? ((total_work_minutes / total_work_days) / 60).toFixed(2) : '0.00'
      }
    })
  } catch (error) {
    console.error('My history error:', error)
    return c.json({ error: '勤怠履歴取得に失敗しました' }, 500)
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
      `INSERT INTO paid_leaves (employee_id, leave_date, reason, approved) 
       VALUES (?, ?, ?, FALSE)`
    ).bind(employee_id, leave_date, reason).run()
    
    return c.json({ message: '有給申請が完了しました', remaining_leaves: paidLeaveData.remainingPaidLeaves - 1 })
  } catch (error) {
    console.error('Paid leave request error:', error)
    return c.json({ error: '有給申請に失敗しました' }, 500)
  }
})

// 有給残高取得
app.get('/api/paid-leaves/balance/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const year = c.req.query('year') || getJSTYear()
    
    // 年間で取得した有給日数を計算
    const { results } = await c.env.DB.prepare(
      `SELECT COUNT(*) as used_count FROM paid_leaves 
       WHERE employee_id = ? AND strftime('%Y', leave_date) = ? AND approved = TRUE`
    ).bind(employee_id, year).all()
    
    const used = results[0]?.used_count || 0
    const remaining = Math.max(0, 5 - used) // 年間5日制限
    
    return c.json({ used, remaining })
  } catch (error) {
    console.error('Paid leave balance error:', error)
    return c.json({ error: '有給残高取得に失敗しました' }, 500)
  }
})

// 有給履歴取得
app.get('/api/paid-leaves', async (c) => {
  try {
    const year = c.req.query('year') || getJSTYear()
    
    const { results } = await c.env.DB.prepare(
      `SELECT pl.*, e.name as employee_name,
              1 as days
       FROM paid_leaves pl
       JOIN employees e ON pl.employee_id = e.id
       WHERE strftime('%Y', pl.leave_date) = ?
       ORDER BY pl.leave_date DESC`
    ).bind(year).all()
    
    return c.json({ paid_leaves: results })
  } catch (error) {
    console.error('Paid leaves fetch error:', error)
    return c.json({ error: '有給履歴取得に失敗しました' }, 500)
  }
})

// 有給承認/却下
app.post('/api/paid-leaves/approve', async (c) => {
  try {
    const { leave_id, approved, approved_by } = await c.req.json()
    const now = getJSTNow()
    
    await c.env.DB.prepare(
      'UPDATE paid_leaves SET approved = ?, approved_at = ?, approved_by = ? WHERE id = ?'
    ).bind(approved, now, approved_by, leave_id).run()
    
    return c.json({ message: approved ? '有給を承認しました' : '有給を却下しました' })
  } catch (error) {
    console.error('Paid leave approval error:', error)
    return c.json({ error: '有給承認処理に失敗しました' }, 500)
  }
})

// ===== 有給休暇管理API（強制取得機能） =====

// 有給取得状況確認API（全従業員）
app.get('/api/paid-leaves/status/:year', async (c) => {
  try {
    const session = await validateSession(c, 'admin')
    if (!session) {
      return c.json({ error: '管理者権限が必要です' }, 403)
    }

    const year = parseInt(c.req.param('year'))
    const startDate = `${year}-01-01`
    const endDate = `${year}-12-31`
    const now = new Date()
    
    // 全アクティブ従業員を取得
    const { results: employees } = await c.env.DB.prepare(
      `SELECT id, name, annual_paid_leave_days, paid_leave_grant_year 
       FROM employees 
       WHERE active = 1 
       ORDER BY id`
    ).all()
    
    // 各従業員の取得状況を計算
    const statusList = []
    
    for (const employee of employees) {
      // その年度の取得済み日数を計算
      const { results: takenLeaves } = await c.env.DB.prepare(
        `SELECT COUNT(*) as count 
         FROM paid_leaves 
         WHERE employee_id = ? 
         AND leave_date >= ? 
         AND leave_date <= ? 
         AND approved = TRUE`
      ).bind(employee.id, startDate, endDate).all()
      
      const usedDays = takenLeaves[0]?.count || 0
      const grantDays = employee.annual_paid_leave_days || 10
      const remainingDays = grantDays - usedDays
      
      // 年5日取得義務があるか（10日以上付与の場合）
      const mandatoryRequired = grantDays >= 10
      const mandatoryRequiredDays = mandatoryRequired ? 5 : 0
      const daysToTake = Math.max(0, mandatoryRequiredDays - usedDays)
      
      // 期限までの日数
      const deadline = new Date(`${year}-12-31`)
      const daysUntilDeadline = Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      
      // 警告レベルを判定
      let alertLevel = 'normal'
      if (mandatoryRequired && usedDays < mandatoryRequiredDays) {
        if (daysUntilDeadline <= 14) {
          alertLevel = 'critical'  // 🔴 緊急: 2週間以内
        } else if (daysUntilDeadline <= 30) {
          alertLevel = 'warning'   // 🟠 警告: 1ヶ月以内
        } else if (daysUntilDeadline <= 90) {
          alertLevel = 'attention' // 🟡 注意: 3ヶ月以内
        }
      }
      
      statusList.push({
        employee_id: employee.id,
        employee_name: employee.name,
        grant_date: startDate,
        grant_days: grantDays,
        used_days: usedDays,
        remaining_days: remainingDays,
        mandatory_required: mandatoryRequired,
        mandatory_required_days: mandatoryRequiredDays,
        days_to_take: daysToTake,
        deadline: endDate,
        days_until_deadline: daysUntilDeadline,
        alert_level: alertLevel
      })
    }
    
    // 警告レベル別の集計
    const summary = {
      total: statusList.length,
      critical: statusList.filter(s => s.alert_level === 'critical').length,
      warning: statusList.filter(s => s.alert_level === 'warning').length,
      attention: statusList.filter(s => s.alert_level === 'attention').length,
      normal: statusList.filter(s => s.alert_level === 'normal').length
    }
    
    return c.json({
      year,
      summary,
      employees: statusList
    })
  } catch (error) {
    console.error('Paid leave status error:', error)
    return c.json({ error: '有給取得状況の取得に失敗しました' }, 500)
  }
})

// 強制取得設定API
app.post('/api/paid-leaves/assign-mandatory', async (c) => {
  try {
    const session = await validateSession(c, 'admin')
    if (!session) {
      return c.json({ error: '管理者権限が必要です' }, 403)
    }

    const { employee_id, leave_dates, mandatory_reason, assigned_by } = await c.req.json()
    
    if (!employee_id || !leave_dates || !Array.isArray(leave_dates) || leave_dates.length === 0) {
      return c.json({ error: '従業員IDと取得日が必要です' }, 400)
    }
    
    const now = getJSTNow()
    const year = new Date(leave_dates[0]).getFullYear()
    
    // 従業員情報を取得
    const employee = await c.env.DB.prepare(
      'SELECT id, name, annual_paid_leave_days FROM employees WHERE id = ?'
    ).bind(employee_id).first()
    
    if (!employee) {
      return c.json({ error: '従業員が見つかりません' }, 404)
    }
    
    // 各日付について強制取得を設定
    const insertedDates = []
    const skippedDates = []
    
    for (const leaveDate of leave_dates) {
      // 既に申請がある日付はスキップ
      const existing = await c.env.DB.prepare(
        'SELECT id FROM paid_leaves WHERE employee_id = ? AND leave_date = ?'
      ).bind(employee_id, leaveDate).first()
      
      if (existing) {
        skippedDates.push(leaveDate)
        continue
      }
      
      // 強制取得として挿入
      await c.env.DB.prepare(
        `INSERT INTO paid_leaves 
         (employee_id, leave_date, leave_type, reason, approved, approved_at, approved_by,
          grant_date, grant_days, expiry_date, is_mandatory, mandatory_reason, assigned_by, created_at) 
         VALUES (?, ?, 'paid_leave', ?, TRUE, ?, ?,
                 ?, ?, ?, TRUE, ?, ?, ?)`
      ).bind(
        employee_id,
        leaveDate,
        mandatory_reason || '管理者による強制取得',
        now,
        assigned_by,
        `${year}-01-01`,
        employee.annual_paid_leave_days,
        `${year + 1}-12-31`,
        mandatory_reason || '年5日取得義務達成のため',
        assigned_by,
        now
      ).run()
      
      insertedDates.push(leaveDate)
    }
    
    return c.json({
      message: '強制取得を設定しました',
      employee_name: employee.name,
      inserted_dates: insertedDates,
      skipped_dates: skippedDates,
      total_inserted: insertedDates.length
    })
  } catch (error) {
    console.error('Assign mandatory leave error:', error)
    return c.json({ error: '強制取得の設定に失敗しました' }, 500)
  }
})

// 強制取得一覧API（従業員用）
app.get('/api/paid-leaves/mandatory/:employee_id', async (c) => {
  try {
    const session = await validateSession(c, 'employee')
    if (!session) {
      return c.json({ error: '認証が必要です' }, 401)
    }

    const employee_id = parseInt(c.req.param('employee_id'))
    
    // 自分の情報のみ取得可能
    if (session.role !== 'admin' && session.employee_id !== employee_id) {
      return c.json({ error: 'アクセス権限がありません' }, 403)
    }
    
    // 強制取得の有給一覧を取得（未来の日付のみ）
    const now = getJSTNow().split('T')[0]
    const { results } = await c.env.DB.prepare(
      `SELECT pl.*, e.name as assigned_by_name
       FROM paid_leaves pl
       LEFT JOIN employees e ON pl.assigned_by = e.id
       WHERE pl.employee_id = ? 
       AND pl.is_mandatory = TRUE 
       AND pl.leave_date >= ?
       ORDER BY pl.leave_date ASC`
    ).bind(employee_id, now).all()
    
    return c.json({
      mandatory_leaves: results,
      count: results.length
    })
  } catch (error) {
    console.error('Get mandatory leaves error:', error)
    return c.json({ error: '強制取得一覧の取得に失敗しました' }, 500)
  }
})

// 勤怠記録取得（月別）
app.get('/api/attendance', async (c) => {
  try {
    const month = c.req.query('month') || getJSTMonth()
    const employee_id = c.req.query('employee_id')
    
    let query = `
      SELECT ar.*, e.name as employee_name
      FROM attendance_records ar
      JOIN employees e ON ar.employee_id = e.id
      WHERE strftime('%Y-%m', ar.date) = ?
    `
    let params = [month]
    
    if (employee_id) {
      query += ' AND ar.employee_id = ?'
      params.push(employee_id)
    }
    
    query += ' ORDER BY ar.date DESC, ar.clock_in_time DESC'
    
    const { results } = await c.env.DB.prepare(query).bind(...params).all()
    
    // レスポンス形式を統一
    const records = results.map(record => {
      // ISO形式の日時をJavaScriptのDateオブジェクトに変換して時刻を抽出
      // ブラウザ側でtoLocaleTimeStringを使用して日本時間で表示される
      const startTime = record.clock_in_time ? record.clock_in_time : null
      const endTime = record.clock_out_time ? record.clock_out_time : null
      
      // 勤務時間を再計算（データベースの値が正しくない場合）
      let workMinutes = record.work_minutes || 0
      let overtimeMinutes = record.overtime_minutes || 0
      
      if (record.clock_in_time && record.clock_out_time) {
        const clockInTime = new Date(record.clock_in_time)
        const clockOutTime = new Date(record.clock_out_time)
        const totalMinutes = Math.ceil((clockOutTime.getTime() - clockInTime.getTime()) / (1000 * 60))
        workMinutes = Math.max(0, totalMinutes - (record.break_minutes || 0))
        overtimeMinutes = Math.max(0, workMinutes - 480) // 8時間を超えた分
      }
      
      return {
        id: record.id,
        employee_id: record.employee_id,
        date: record.date,
        employee_name: record.employee_name,
        start_time: startTime,
        end_time: endTime,
        break_start_time: record.break_start_time || null,
        break_end_time: record.break_end_time || null,
        break_minutes: record.break_minutes || 0,
        work_minutes: workMinutes,
        overtime_minutes: overtimeMinutes,
        notes: record.notes || '',
        login_source: record.login_source || 'unknown',
        login_location: record.login_location || 'unknown',
        client_ip: record.client_ip || null,
        is_late: record.is_late || 0,
        late_minutes: record.late_minutes || 0
      }
    })
    
    return c.json({ records })
  } catch (error) {
    console.error('Error fetching attendance records:', error)
    return c.json({ error: 'Failed to fetch attendance records' }, 500)
  }
})

// 勤怠記録追加（手動入力用）
app.post('/api/attendance', async (c) => {
  try {
    const { employee_id, date, start_time, end_time, break_minutes, notes } = await c.req.json()
    
    // 勤務時間計算
    const workMinutes = calculateWorkMinutes(start_time, end_time, break_minutes || 0)
    const overtimeMinutes = calculateOvertimeMinutes(start_time, end_time, break_minutes || 0)
    
    const now = getJSTNow()
    
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO attendance_records 
       (employee_id, date, clock_in_time, clock_out_time, break_minutes, work_minutes, overtime_minutes, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      employee_id,
      date,
      date + 'T' + start_time + ':00',
      date + 'T' + end_time + ':00',
      break_minutes || 0,
      workMinutes,
      overtimeMinutes,
      notes || '',
      now
    ).run()
    
    return c.json({ message: '勤怠記録を追加しました' })
  } catch (error) {
    console.error('Error adding attendance record:', error)
    return c.json({ error: 'Failed to add attendance record' }, 500)
  }
})

// 有給一覧取得
app.get('/api/paid-leaves/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const year = c.req.query('year') || getJSTYear()
    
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
    ).bind(employee_id, date, shift_type, client_name, is_driver, is_sc, notes, getJSTNow()).run()
    
    return c.json({ message: 'シフトを保存しました' })
  } catch (error) {
    console.error('Shift creation error:', error)
    return c.json({ error: 'シフト作成に失敗しました' }, 500)
  }
})

// シフト一覧取得
app.get('/api/shifts', async (c) => {
  try {
    const month = c.req.query('month') || getJSTMonth()
    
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
    ).bind(date, client_name, required_vehicles, sc_required, notes, getJSTNow()).run()
    
    return c.json({ message: 'クライアント台数情報を保存しました' })
  } catch (error) {
    console.error('Client schedule error:', error)
    return c.json({ error: 'クライアント台数情報の保存に失敗しました' }, 500)
  }
})

// クライアント台数一覧取得
app.get('/api/client-schedules', async (c) => {
  try {
    const month = c.req.query('month') || getJSTMonth()
    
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
    const month = c.req.query('month') || getJSTMonth()
    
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
    
    // JavaScriptで期待される形式に変換
    const attendanceFormatted = attendance.map(record => ({
      id: record.id,
      date: record.date,
      start_time: record.clock_in_time ? record.clock_in_time.slice(11, 16) : null,
      end_time: record.clock_out_time ? record.clock_out_time.slice(11, 16) : null,
      work_minutes: record.work_minutes || 0,
      break_minutes: record.break_minutes || 0,
      overtime_minutes: record.overtime_minutes || 0,
      notes: record.notes || ''
    }))
    
    const report = {
      employee_id,
      month,
      summary: {
        total_work_days: totalWorkDays,
        total_work_minutes: attendance.reduce((sum, r) => sum + (r.work_minutes || 0), 0),
        total_break_minutes: totalBreakMinutes,
        total_overtime_minutes: totalOvertimeMinutes,
        paid_leaves_taken: paidLeaveData.paidLeavesTaken
      },
      attendance: attendanceFormatted
    }
    
    return c.json(report)
  } catch (error) {
    console.error('Error generating monthly report:', error)
    return c.json({ error: 'Failed to generate monthly report' }, 500)
  }
})

// 休憩開始打刻
app.post('/api/attendance/break-start', async (c) => {
  try {
    const { employee_id, location, client_time } = await c.req.json()
    // クライアント時間を使用、フォールバックでサーバー時間
    const now = client_time || getJSTNow()
    const today = now.split('T')[0]
    
    // 既存の今日の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing) {
      return c.json({ error: '出勤記録がありません。先に出勤打刻してください。' }, 400)
    }
    
    if (!existing.clock_in_time) {
      return c.json({ error: '出勤記録がありません。先に出勤打刻してください。' }, 400)
    }
    
    if (existing.break_start_time) {
      return c.json({ error: '既に休憩開始済みです' }, 400)
    }
    
    // 休憩開始記録を更新
    await c.env.DB.prepare(
      `UPDATE attendance_records 
       SET break_start_time = ?, updated_at = ? 
       WHERE id = ?`
    ).bind(now, now, existing.id).run()
    
    return c.json({ 
      message: '休憩開始打刻完了', 
      break_start_time: now
    })
  } catch (error) {
    console.error('Error recording break start:', error)
    return c.json({ error: 'Failed to record break start' }, 500)
  }
})

// 休憩終了打刻
app.post('/api/attendance/break-end', async (c) => {
  try {
    const { employee_id, location, client_time } = await c.req.json()
    // クライアント時間を使用、フォールバックでサーバー時間
    const now = client_time || getJSTNow()
    const today = now.split('T')[0]
    
    // 既存の今日の記録をチェック
    const existing = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND date = ?'
    ).bind(employee_id, today).first()
    
    if (!existing || !existing.break_start_time) {
      return c.json({ error: '休憩開始記録がありません。先に休憩開始打刻してください。' }, 400)
    }
    
    if (existing.break_end_time) {
      return c.json({ error: '既に休憩終了済みです' }, 400)
    }
    
    // 休憩時間を計算（分単位）
    const breakStartTime = new Date(existing.break_start_time)
    const breakEndTime = new Date(now)
    const breakMinutes = Math.ceil((breakEndTime.getTime() - breakStartTime.getTime()) / (1000 * 60))
    
    // 休憩終了記録を更新
    await c.env.DB.prepare(
      `UPDATE attendance_records 
       SET break_end_time = ?, break_minutes = ?, updated_at = ? 
       WHERE id = ?`
    ).bind(now, breakMinutes, now, existing.id).run()
    
    return c.json({ 
      message: '休憩終了打刻完了', 
      break_end_time: now,
      break_minutes: breakMinutes
    })
  } catch (error) {
    console.error('Error recording break end:', error)
    return c.json({ error: 'Failed to record break end' }, 500)
  }
})

// 勤怠データ修正API（管理者のみ）
app.put('/api/admin/attendance/:id', async (c) => {
  const session = await validateSession(c, 'admin')
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  
  try {
    const recordId = c.req.param('id')
    const updateData = await c.req.json()
    
    // 既存記録を取得
    const existingRecord = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE id = ?'
    ).bind(recordId).first()
    
    if (!existingRecord) {
      return c.json({ error: '勤怠記録が見つかりません' }, 404)
    }
    
    // 部分更新: 送信された項目のみを更新、未送信の項目は既存値を保持
    // clear_break_timesフラグがtrueの場合、休憩開始/終了時刻をNULLにクリア（管理者修正時）
    const clearBreakTimes = updateData.clear_break_times === true
    
    const mergedData = {
      clock_in_time: updateData.clock_in_time !== undefined ? updateData.clock_in_time : existingRecord.clock_in_time,
      clock_out_time: updateData.clock_out_time !== undefined ? updateData.clock_out_time : existingRecord.clock_out_time,
      break_start_time: clearBreakTimes ? null : (updateData.break_start_time !== undefined ? updateData.break_start_time : existingRecord.break_start_time),
      break_end_time: clearBreakTimes ? null : (updateData.break_end_time !== undefined ? updateData.break_end_time : existingRecord.break_end_time),
      break_minutes: updateData.break_minutes !== undefined ? updateData.break_minutes : existingRecord.break_minutes,
      work_minutes: updateData.work_minutes !== undefined ? updateData.work_minutes : existingRecord.work_minutes,
      overtime_minutes: updateData.overtime_minutes !== undefined ? updateData.overtime_minutes : existingRecord.overtime_minutes,
      notes: updateData.notes !== undefined ? updateData.notes : existingRecord.notes
    }
    
    // 修正履歴を記録
    await c.env.DB.prepare(
      `INSERT INTO attendance_modifications 
       (attendance_record_id, modified_by_employee_id, modification_type, old_values, new_values, reason)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(
      recordId,
      session.employee_id,
      'update',
      JSON.stringify(existingRecord),
      JSON.stringify(mergedData),
      updateData.modification_reason || '管理者による修正'
    ).run()
    
    // 勤怠記録を更新
    const now = getJSTNow()
    await c.env.DB.prepare(
      `UPDATE attendance_records 
       SET clock_in_time = ?, clock_out_time = ?, break_start_time = ?, break_end_time = ?, 
           break_minutes = ?, work_minutes = ?, overtime_minutes = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      mergedData.clock_in_time, mergedData.clock_out_time, 
      mergedData.break_start_time, mergedData.break_end_time,
      mergedData.break_minutes, mergedData.work_minutes, 
      mergedData.overtime_minutes, mergedData.notes, now, recordId
    ).run()
    
    return c.json({ message: '勤怠記録を修正しました' })
  } catch (error) {
    console.error('Attendance modification error:', error)
    return c.json({ error: '修正に失敗しました' }, 500)
  }
})

// 勤怠データ削除API（管理者のみ）
app.delete('/api/admin/attendance/:id', async (c) => {
  const session = await validateSession(c, 'admin')
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  
  try {
    const recordId = c.req.param('id')
    const { reason } = await c.req.json()
    
    // 既存記録を取得
    const existingRecord = await c.env.DB.prepare(
      'SELECT * FROM attendance_records WHERE id = ?'
    ).bind(recordId).first()
    
    if (!existingRecord) {
      return c.json({ error: '勤怠記録が見つかりません' }, 404)
    }
    
    // 修正履歴を記録
    await c.env.DB.prepare(
      `INSERT INTO attendance_modifications 
       (attendance_record_id, modified_by_employee_id, modification_type, old_values, reason)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(
      recordId,
      session.employee_id,
      'delete',
      JSON.stringify(existingRecord),
      reason || '管理者による削除'
    ).run()
    
    // 勤怠記録を削除
    await c.env.DB.prepare('DELETE FROM attendance_records WHERE id = ?').bind(recordId).run()
    
    return c.json({ message: '勤怠記録を削除しました' })
  } catch (error) {
    console.error('Attendance deletion error:', error)
    return c.json({ error: '削除に失敗しました' }, 500)
  }
})

// 修正履歴取得API（管理者のみ）
app.get('/api/admin/attendance/:id/modifications', async (c) => {
  const session = await validateSession(c, 'admin')
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  
  try {
    const recordId = c.req.param('id')
    
    const { results } = await c.env.DB.prepare(
      `SELECT am.*, e.name as modified_by_name
       FROM attendance_modifications am
       JOIN employees e ON am.modified_by_employee_id = e.id
       WHERE am.attendance_record_id = ?
       ORDER BY am.created_at DESC`
    ).bind(recordId).all()
    
    return c.json({ modifications: results })
  } catch (error) {
    console.error('Modification history error:', error)
    return c.json({ error: '修正履歴の取得に失敗しました' }, 500)
  }
})

// 管理者機能 - データバックアップ
app.get('/api/admin/backup/:type', async (c) => {
  try {
    const backupType = c.req.param('type') // all, employees, attendance
    const timestamp = getJSTNow()
    
    let backup: any = {
      timestamp,
      type: backupType,
      version: '1.0'
    }
    
    if (backupType === 'all' || backupType === 'employees') {
      const { results: employees } = await c.env.DB.prepare('SELECT * FROM employees ORDER BY id').all()
      backup.employees = employees
    }
    
    if (backupType === 'all' || backupType === 'attendance') {
      const { results: attendance } = await c.env.DB.prepare('SELECT * FROM attendance_records ORDER BY date DESC, created_at DESC').all()
      backup.attendance_records = attendance
    }
    
    if (backupType === 'all') {
      const { results: paidLeaves } = await c.env.DB.prepare('SELECT * FROM paid_leaves ORDER BY created_at DESC').all()
      const { results: shifts } = await c.env.DB.prepare('SELECT * FROM shifts ORDER BY date DESC').all()
      backup.paid_leaves = paidLeaves
      backup.shifts = shifts
    }
    
    return c.json(backup)
  } catch (error) {
    console.error('Backup error:', error)
    return c.json({ error: 'Failed to create backup' }, 500)
  }
})

// 管理者機能 - データインポート
app.post('/api/admin/import', async (c) => {
  try {
    const data = await c.req.json()
    
    if (!data.timestamp || !data.type) {
      return c.json({ error: 'Invalid backup format' }, 400)
    }
    
    let imported = 0
    
    // 従業員データのインポート
    if (data.employees) {
      for (const emp of data.employees) {
        await c.env.DB.prepare(`
          INSERT OR REPLACE INTO employees 
          (id, name, driver_capable, sc_capable, active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          emp.id, emp.name, emp.driver_capable, emp.sc_capable, 
          emp.active, emp.created_at, emp.updated_at
        ).run()
        imported++
      }
    }
    
    // 勤怠記録のインポート
    if (data.attendance_records) {
      for (const record of data.attendance_records) {
        await c.env.DB.prepare(`
          INSERT OR REPLACE INTO attendance_records 
          (id, employee_id, date, clock_in_time, clock_out_time, break_start_time, break_end_time, 
           break_minutes, work_minutes, overtime_minutes, night_shift_minutes, location, 
           is_holiday_work, notes, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          record.id, record.employee_id, record.date, record.clock_in_time, record.clock_out_time,
          record.break_start_time, record.break_end_time, record.break_minutes, record.work_minutes,
          record.overtime_minutes, record.night_shift_minutes, record.location, record.is_holiday_work,
          record.notes, record.created_at, record.updated_at
        ).run()
        imported++
      }
    }
    
    return c.json({ 
      message: `${imported}件のデータをインポートしました`,
      imported_count: imported 
    })
  } catch (error) {
    console.error('Import error:', error)
    return c.json({ error: 'Failed to import data' }, 500)
  }
})

// 管理者機能 - データリセット
app.post('/api/admin/reset/:type', async (c) => {
  try {
    // 管理者認証チェック
    const session = await validateSession(c, 'admin')
    if (!session) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const resetType = c.req.param('type')
    let deleted = 0
    
    switch (resetType) {
      case 'attendance':
        // attendance_modificationsを先に削除（FOREIGN KEY制約）
        await c.env.DB.prepare('DELETE FROM attendance_modifications').run()
        const attendanceResult = await c.env.DB.prepare('DELETE FROM attendance_records').run()
        deleted = attendanceResult.meta?.changes || 0
        break
        
      case 'paid-leaves':
        const paidLeavesResult = await c.env.DB.prepare('DELETE FROM paid_leaves').run()
        deleted = paidLeavesResult.meta?.changes || 0
        break
        
      case 'shifts':
        const shiftsResult = await c.env.DB.prepare('DELETE FROM shifts').run()
        deleted = shiftsResult.meta?.changes || 0
        break
        
      default:
        return c.json({ error: 'Invalid reset type' }, 400)
    }
    
    return c.json({ 
      message: `${deleted}件のデータを削除しました`,
      deleted_count: deleted 
    })
  } catch (error) {
    console.error('Reset error:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return c.json({ error: 'Failed to reset data', details: errorMessage }, 500)
  }
})

// 管理者機能 - システム情報取得
app.get('/api/admin/stats', async (c) => {
  try {
    const currentMonth = getJSTMonth()
    const currentYear = getJSTYear()
    
    const [employeeCount, attendanceCount, paidLeaveCount, shiftCount] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) as count FROM employees WHERE active = 1').first(),
      c.env.DB.prepare(`SELECT COUNT(*) as count FROM attendance_records WHERE strftime('%Y-%m', date) = ?`).bind(currentMonth).first(),
      c.env.DB.prepare(`SELECT COUNT(*) as count FROM paid_leaves WHERE strftime('%Y', leave_date) = ?`).bind(currentYear).first(),
      c.env.DB.prepare(`SELECT COUNT(*) as count FROM shifts WHERE strftime('%Y-%m', date) = ?`).bind(currentMonth).first()
    ])
    
    return c.json({
      employees: employeeCount?.count || 0,
      attendance_records: attendanceCount?.count || 0,
      paid_leaves: paidLeaveCount?.count || 0,
      shifts: shiftCount?.count || 0
    })
  } catch (error) {
    console.error('Stats error:', error)
    return c.json({ error: 'Failed to get stats' }, 500)
  }
})

// 業務制約チェックAPI
app.get('/api/business-constraints/:employee_id', async (c) => {
  try {
    const employee_id = c.req.param('employee_id')
    const today = getJSTDate()
    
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
    const month = c.req.query('month') || getJSTMonth()
    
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
    const today = getJSTDate()
    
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

// ===== Frontend Routes =====
// ログイン画面
app.get('/', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html lang="ja">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>勤怠管理システム - ログイン</title>
        <link href="/static/styles.css" rel="stylesheet">
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
        <script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
    </head>
    <body class="bg-gradient-to-br from-blue-50 to-indigo-100 min-h-screen flex items-center justify-center">
        <div class="max-w-md w-full mx-4">
            <div class="bg-white rounded-lg shadow-xl p-8">
                <div class="text-center mb-8">
                    <div class="inline-flex items-center justify-center w-16 h-16 bg-blue-600 rounded-full mb-4">
                        <i class="fas fa-clock text-2xl text-white"></i>
                    </div>
                    <h1 class="text-2xl font-bold text-gray-800">勤怠管理システム</h1>
                    <p class="text-gray-600 mt-2">ログインしてください</p>
                </div>
                
                <form id="loginForm" class="space-y-6">
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-2">ユーザー名</label>
                        <input type="text" id="username" name="username" required
                               class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                               placeholder="ユーザー名を入力">
                    </div>
                    
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-2">パスワード</label>
                        <input type="password" id="password" name="password" required
                               class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                               placeholder="パスワードを入力">
                    </div>
                    
                    <button type="submit" 
                            class="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors">
                        <i class="fas fa-sign-in-alt mr-2"></i>
                        ログイン
                    </button>
                </form>
                
                <div id="errorMessage" class="mt-4 hidden p-3 bg-red-100 border border-red-400 text-red-700 rounded"></div>
                
                <div class="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                    <p class="text-sm text-blue-800 text-center">
                        <i class="fas fa-info-circle mr-2"></i>
                        従業員の方は、お名前とパスワード <strong>123456</strong> でログインしてください
                    </p>
                </div>
            </div>
        </div>
        
        <script>
            // URLパラメータを取得してlocalStorageに保存
            const urlParams = new URLSearchParams(window.location.search);
            const source = urlParams.get('source');
            const loginLocation = urlParams.get('location');
            
            if (source) {
                localStorage.setItem('login_source', source);
            }
            if (loginLocation) {
                localStorage.setItem('login_location', loginLocation);
            }
            
            document.getElementById('loginForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                
                const username = document.getElementById('username').value;
                const password = document.getElementById('password').value;
                const errorDiv = document.getElementById('errorMessage');
                
                try {
                    const response = await axios.post('/api/auth/login', {
                        username,
                        password
                    });
                    
                    if (response.data.success) {
                        localStorage.setItem('session_token', response.data.session_token);
                        localStorage.setItem('user', JSON.stringify(response.data.user));
                        
                        // 役割に応じてリダイレクト
                        if (response.data.user.role === 'admin') {
                            window.location.href = '/dashboard';
                        } else {
                            window.location.href = '/employee?confirm=' + encodeURIComponent(response.data.user.name);
                        }
                    }
                } catch (error) {
                    errorDiv.textContent = error.response?.data?.error || 'ログインに失敗しました';
                    errorDiv.classList.remove('hidden');
                }
            });
        </script>
    </body>
    </html>
  `)
})

// 従業員用打刻画面
app.get('/employee', (c) => {
  const confirmName = c.req.query('confirm')
  
  return c.html(`
    <!DOCTYPE html>
    <html lang="ja">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>勤怠管理システム - 打刻</title>
        <link href="/static/styles.css" rel="stylesheet">
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
        <script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
    </head>
    <body class="bg-gradient-to-br from-green-50 to-blue-100 min-h-screen">
        <div class="container mx-auto px-4 py-8">
            <div class="max-w-md mx-auto">
                <div class="bg-white rounded-lg shadow-xl p-8">
                    <div class="text-center mb-8">
                        <div class="inline-flex items-center justify-center w-16 h-16 bg-green-600 rounded-full mb-4">
                            <i class="fas fa-user-check text-2xl text-white"></i>
                        </div>
                        <h1 class="text-2xl font-bold text-gray-800">打刻画面</h1>
                    </div>
                    
                    <div id="confirmSection" class="mb-8 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                        <p class="text-center font-medium text-gray-800 mb-4">
                            <i class="fas fa-question-circle text-yellow-600 mr-2"></i>
                            あなたの名前は「<span id="userName" class="font-bold text-blue-600">${confirmName || ''}</span>」で間違いありませんか？
                        </p>
                        <div class="flex space-x-4">
                            <button id="confirmYes" class="flex-1 bg-green-600 text-white py-2 px-4 rounded hover:bg-green-700">
                                <i class="fas fa-check mr-2"></i>はい
                            </button>
                            <button id="confirmNo" class="flex-1 bg-red-600 text-white py-2 px-4 rounded hover:bg-red-700">
                                <i class="fas fa-times mr-2"></i>いいえ
                            </button>
                        </div>
                    </div>
                    
                    <div id="clockSection" class="hidden space-y-4">
                        <div class="text-center mb-6">
                            <div id="currentTime" class="text-3xl font-bold text-gray-800 mb-2"></div>
                            <div id="currentDate" class="text-gray-600"></div>
                        </div>
                        
                        <!-- 早朝業務チェックボックス -->
                        <div class="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                            <label class="flex items-center cursor-pointer">
                                <input type="checkbox" id="isEarlyWork" class="w-5 h-5 text-blue-600 border-gray-300 rounded focus:ring-blue-500 mr-3">
                                <div>
                                    <div class="font-medium text-gray-800">
                                        <i class="fas fa-sun text-orange-500 mr-2"></i>早朝業務
                                    </div>
                                    <div class="text-xs text-gray-600 mt-1">
                                        始業時刻より前から業務を開始する場合はチェック
                                    </div>
                                </div>
                            </label>
                        </div>
                        
                        <!-- フレックス勤務チェックボックス -->
                        <div class="mb-4 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                            <label class="flex items-center cursor-pointer">
                                <input type="checkbox" id="isFlexibleWork" class="w-5 h-5 text-purple-600 border-gray-300 rounded focus:ring-purple-500 mr-3">
                                <div>
                                    <div class="font-medium text-gray-800">
                                        <i class="fas fa-clock text-purple-500 mr-2"></i>フレックス勤務
                                    </div>
                                    <div class="text-xs text-gray-600 mt-1">
                                        午後出勤・夜勤など定時以外の勤務の場合はチェック（遅刻判定なし）
                                    </div>
                                </div>
                            </label>
                        </div>
                        
                        <!-- 休憩時間の説明 -->
                        <div class="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                            <div class="flex items-start">
                                <i class="fas fa-info-circle text-yellow-600 mr-2 mt-1"></i>
                                <div class="text-sm text-gray-700">
                                    <div class="font-medium mb-1">休憩時間について</div>
                                    <div>退勤ボタンを押すと休憩時間の入力が求められます。休憩時間を入力してから退勤してください。</div>
                                </div>
                            </div>
                        </div>
                        
                        <div class="grid grid-cols-2 gap-4">
                            <button id="clockInBtn" class="bg-blue-600 text-white py-4 px-4 rounded-lg hover:bg-blue-700 transition-colors">
                                <i class="fas fa-sign-in-alt text-2xl mb-2"></i>
                                <div class="font-medium">出勤</div>
                            </button>
                            <button id="clockOutBtn" class="bg-red-600 text-white py-4 px-4 rounded-lg hover:bg-red-700 transition-colors">
                                <i class="fas fa-sign-out-alt text-2xl mb-2"></i>
                                <div class="font-medium">退勤</div>
                                <div class="text-xs mt-1">※休憩時間を入力</div>
                            </button>
                        </div>
                        
                        <button id="logoutBtn" class="w-full mt-6 bg-gray-600 text-white py-2 px-4 rounded hover:bg-gray-700">
                            <i class="fas fa-sign-out-alt mr-2"></i>ログアウト
                        </button>
                    </div>
                    
                    <div id="messageArea" class="mt-4"></div>
                </div>
                
                <!-- 今日の勤怠 -->
                <div id="todayAttendance" class="max-w-md mx-auto mt-4"></div>
                
                <!-- 月次サマリー -->
                <div id="monthlySummary" class="max-w-md mx-auto mt-4"></div>
                
                <!-- 勤怠履歴 -->
                <div class="max-w-md mx-auto mt-4">
                    <div class="bg-white rounded-lg shadow p-4 mb-4">
                        <div class="flex justify-between items-center mb-3">
                            <h3 class="text-lg font-bold text-gray-800">
                                <i class="fas fa-history mr-2"></i>勤怠履歴
                            </h3>
                            <select id="monthSelector" class="px-3 py-1 border border-gray-300 rounded text-sm">
                                <option value="${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}">${new Date().getFullYear()}年${new Date().getMonth() + 1}月</option>
                                <option value="${new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear()}-${String(new Date().getMonth() === 0 ? 12 : new Date().getMonth()).padStart(2, '0')}">${new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear()}年${new Date().getMonth() === 0 ? 12 : new Date().getMonth()}月</option>
                                <option value="${new Date().getMonth() <= 1 ? new Date().getFullYear() - 1 : new Date().getFullYear()}-${String(new Date().getMonth() <= 1 ? (new Date().getMonth() === 0 ? 11 : 12) : new Date().getMonth() - 1).padStart(2, '0')}">${new Date().getMonth() <= 1 ? new Date().getFullYear() - 1 : new Date().getFullYear()}年${new Date().getMonth() <= 1 ? (new Date().getMonth() === 0 ? 11 : 12) : new Date().getMonth() - 1}月</option>
                            </select>
                        </div>
                    </div>
                    <div id="historyTable"></div>
                </div>
            </div>
        </div>
        
        <script src="/static/employee.js"></script>
    </body>
    </html>
  `)
})

// 管理者ダッシュボード
app.get('/dashboard', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html lang="ja">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>勤怠管理システム - 管理画面</title>
        <link href="/static/styles.css" rel="stylesheet">
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
        <script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
    </head>
    <body class="bg-gray-100 min-h-screen">
        <div class="container mx-auto px-4 py-8">
            <div class="mb-6">
                <div class="flex justify-between items-center">
                    <h1 class="text-3xl font-bold text-gray-800">
                        <i class="fas fa-tachometer-alt mr-3"></i>
                        管理画面
                    </h1>
                    <button id="logoutBtn" class="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700">
                        <i class="fas fa-sign-out-alt mr-2"></i>ログアウト
                    </button>
                </div>
            </div>

            <!-- タブナビゲーション -->
            <div class="mb-6">
                <nav class="bg-white rounded-lg shadow-md">
                    <div class="flex space-x-1 p-2">
                        <button id="tabAttendance" onclick="window.adminApp?.switchTab('attendance')" class="tab-button active px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 rounded-md">
                            <i class="fas fa-clock mr-2"></i>
                            出退勤管理
                        </button>
                        <button id="tabShifts" onclick="window.adminApp?.switchTab('shifts')" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
                            <i class="fas fa-calendar-alt mr-2"></i>
                            シフト管理
                        </button>
                        <button id="tabPaidLeaves" onclick="window.adminApp?.switchTab('paidleaves')" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
                            <i class="fas fa-umbrella-beach mr-2"></i>
                            有給管理
                        </button>
                        <button id="tabReports" onclick="window.adminApp?.switchTab('reports')" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
                            <i class="fas fa-chart-bar mr-2"></i>
                            レポート
                        </button>
                        <button id="tabAdmin" onclick="window.adminApp?.switchTab('admin')" class="tab-button px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-md">
                            <i class="fas fa-cog mr-2"></i>
                            管理
                        </button>
                    </div>
                </nav>
            </div>

            <!-- 出退勤管理タブ -->
            <div id="tabContentAttendance" class="tab-content">
                <!-- 社員選択セクション -->
                <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-user-check mr-2"></i>
                        社員選択
                    </h2>
                    <select id="employeeSelect" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                        <option value="">社員を選択してください</option>
                    </select>
                </div>

                <!-- 業務制約チェック表示 -->
                <div id="constraintsSection" class="bg-white rounded-lg shadow-md p-6 mb-6" style="display: none;">
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-exclamation-triangle mr-2"></i>
                        業務制約チェック
                    </h2>
                    <div id="constraintsContent"></div>
                </div>

                <!-- 出退勤打刻セクション -->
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

                <!-- 全社員の今日の勤怠状況 -->
                <div id="todayStatus" class="mb-6">
                    <!-- JavaScriptで動的に更新される全社員の今日の状況 -->
                </div>

                <!-- 月次勤怠記録（編集機能付き） -->
                <div id="attendanceRecords">
                    <!-- JavaScriptで動的に更新される月次勤怠記録 -->
                </div>
            </div>

            <!-- シフト管理タブ -->
            <div id="tabContentShifts" class="tab-content" style="display: none;">
                <!-- シフト作成・編集セクション -->
                <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-calendar-plus mr-2"></i>
                        シフト作成・編集
                    </h2>
                    
                    <form id="shiftForm" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">社員選択</label>
                                <select id="shiftEmployeeSelect" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                                    <option value="">社員を選択してください</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">日付</label>
                                <input type="date" id="shiftDate" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">シフト種別</label>
                                <select id="shiftType" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                                    <option value="work">勤務</option>
                                    <option value="rest">休日</option>
                                    <option value="paid_leave">有給</option>
                                </select>
                            </div>
                        </div>
                        
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">クライアント名</label>
                                <input type="text" id="clientName" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="クライアント名を入力">
                            </div>
                            <div class="flex items-center space-x-4 mt-6">
                                <label class="flex items-center">
                                    <input type="checkbox" id="isDriver" class="mr-2">
                                    <span class="text-sm font-medium text-gray-700">ドライバー</span>
                                </label>
                                <label class="flex items-center">
                                    <input type="checkbox" id="isSc" class="mr-2">
                                    <span class="text-sm font-medium text-gray-700">助手</span>
                                </label>
                            </div>
                        </div>
                        
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">備考</label>
                            <textarea id="shiftNotes" rows="2" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="備考があれば入力してください"></textarea>
                        </div>
                        
                        <button type="submit" class="bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700 transition-colors">
                            <i class="fas fa-save mr-2"></i>
                            シフト保存
                        </button>
                    </form>
                </div>
                
                <!-- シフト一覧表示 -->
                <div class="bg-white rounded-lg shadow-md p-6">
                    <div class="flex justify-between items-center mb-4">
                        <h3 class="text-xl font-bold text-gray-800">
                            <i class="fas fa-calendar-alt mr-2"></i>
                            シフト一覧
                        </h3>
                        <div class="flex items-center space-x-2">
                            <label class="text-sm font-medium text-gray-700">月を選択:</label>
                            <input type="month" id="shiftMonthSelector" class="px-3 py-1 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                        </div>
                    </div>
                    <div id="shiftsTable" class="overflow-x-auto">
                        <!-- JavaScriptで動的に更新されるシフト一覧 -->
                    </div>
                </div>
            </div>

            <!-- 有給管理タブ -->
            <div id="tabContentPaidLeaves" class="tab-content" style="display: none;">
                <!-- 有給取得状況管理セクション -->
                <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                    <div class="flex justify-between items-center mb-4">
                        <h2 class="text-xl font-bold text-gray-800">
                            <i class="fas fa-exclamation-triangle mr-2"></i>
                            有給取得状況管理
                        </h2>
                        <div class="flex items-center space-x-2">
                            <label class="text-sm font-medium text-gray-700">年度:</label>
                            <select id="statusYearSelector" class="px-3 py-1 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                                <option value="2024">2024年</option>
                                <option value="2025">2025年</option>
                                <option value="2026" selected>2026年</option>
                            </select>
                            <button id="refreshStatusBtn" class="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm">
                                <i class="fas fa-sync-alt mr-1"></i>
                                更新
                            </button>
                        </div>
                    </div>
                    
                    <!-- 統計サマリー -->
                    <div id="statusSummary" class="grid grid-cols-4 gap-4 mb-6">
                        <!-- JavaScriptで動的に更新 -->
                    </div>
                    
                    <!-- 従業員別取得状況テーブル -->
                    <div id="statusTable" class="overflow-x-auto">
                        <!-- JavaScriptで動的に更新 -->
                    </div>
                </div>
                
                <!-- 有給申請セクション -->
                <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-calendar-plus mr-2"></i>
                        有給申請
                    </h2>
                    
                    <form id="paidLeaveForm" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">社員選択</label>
                                <select id="leaveEmployeeSelect" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                                    <option value="">社員を選択してください</option>
                                </select>
                            </div>
                            <div id="leaveBalanceDisplay" class="p-4 bg-blue-50 rounded-md" style="display: none;">
                                <h4 class="font-medium text-blue-800 mb-2">有給残高</h4>
                                <div class="text-sm text-blue-700">
                                    <p>残り日数: <span id="remainingLeaves" class="font-bold">-</span>日</p>
                                    <p>使用済み: <span id="usedLeaves" class="font-bold">-</span>日</p>
                                </div>
                            </div>
                        </div>
                        
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">開始日</label>
                                <input type="date" id="leaveStartDate" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">終了日</label>
                                <input type="date" id="leaveEndDate" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" required>
                            </div>
                        </div>
                        
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">申請理由</label>
                            <textarea id="leaveReason" rows="3" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="有給取得の理由を入力してください" required></textarea>
                        </div>
                        
                        <button type="submit" class="bg-green-600 text-white px-6 py-2 rounded-md hover:bg-green-700 transition-colors">
                            <i class="fas fa-paper-plane mr-2"></i>
                            有給申請
                        </button>
                    </form>
                </div>
                
                <!-- 有給申請履歴 -->
                <div class="bg-white rounded-lg shadow-md p-6">
                    <div class="flex justify-between items-center mb-4">
                        <h3 class="text-xl font-bold text-gray-800">
                            <i class="fas fa-history mr-2"></i>
                            有給申請履歴
                        </h3>
                        <div class="flex items-center space-x-2">
                            <label class="text-sm font-medium text-gray-700">年を選択:</label>
                            <select id="leaveYearSelector" class="px-3 py-1 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                                <option value="2024">2024年</option>
                                <option value="2025" selected>2025年</option>
                                <option value="2026">2026年</option>
                            </select>
                        </div>
                    </div>
                    <div id="paidLeavesTable" class="overflow-x-auto">
                        <!-- JavaScriptで動的に更新される有給申請履歴 -->
                    </div>
                </div>
            </div>

            <!-- レポートタブ -->
            <div id="tabContentReports" class="tab-content" style="display: none;">
                <!-- レポート選択セクション -->
                <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-chart-line mr-2"></i>
                        レポート生成
                    </h2>
                    
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">社員選択</label>
                            <select id="reportEmployeeSelect" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                                <option value="">社員を選択してください</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">対象月</label>
                            <input type="month" id="reportMonth" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                        </div>
                    </div>
                    
                    <button id="generateReportBtn" class="bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700 transition-colors">
                        <i class="fas fa-chart-bar mr-2"></i>
                        レポート生成
                    </button>
                </div>
                
                <!-- 月次統計サマリー -->
                <div id="reportSummary" class="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6" style="display: none;">
                    <div class="bg-blue-50 rounded-lg p-6 text-center">
                        <div class="text-blue-600 text-3xl font-bold" id="totalWorkDays">-</div>
                        <div class="text-blue-800 font-medium mt-2">出勤日数</div>
                    </div>
                    <div class="bg-green-50 rounded-lg p-6 text-center">
                        <div class="text-green-600 text-3xl font-bold" id="totalWorkHours">- h</div>
                        <div class="text-green-800 font-medium mt-2">総勤務時間</div>
                    </div>
                    <div class="bg-gray-50 rounded-lg p-6 text-center">
                        <div class="text-gray-600 text-3xl font-bold" id="totalBreakHours">- h</div>
                        <div class="text-gray-800 font-medium mt-2">総休憩時間</div>
                    </div>
                    <div class="bg-orange-50 rounded-lg p-6 text-center">
                        <div class="text-orange-600 text-3xl font-bold" id="totalOvertimeHours">- h</div>
                        <div class="text-orange-800 font-medium mt-2">総残業時間</div>
                    </div>
                    <div class="bg-purple-50 rounded-lg p-6 text-center">
                        <div class="text-purple-600 text-3xl font-bold" id="totalPaidLeaves">-</div>
                        <div class="text-purple-800 font-medium mt-2">有給使用日数</div>
                    </div>
                </div>
                
                <!-- 詳細レポートテーブル -->
                <div id="reportDetails" class="bg-white rounded-lg shadow-md p-6" style="display: none;">
                    <div class="flex justify-between items-center mb-4">
                        <h3 class="text-xl font-bold text-gray-800">
                            <i class="fas fa-table mr-2"></i>
                            詳細勤怠記録
                        </h3>
                        <button id="exportReportBtn" class="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 transition-colors">
                            <i class="fas fa-download mr-2"></i>
                            CSVエクスポート
                        </button>
                    </div>
                    <div id="reportTable" class="overflow-x-auto">
                        <!-- JavaScriptで動的に更新される詳細レポート -->
                    </div>
                </div>
            </div>

            <!-- 管理タブ -->
            <div id="tabContentAdmin" class="tab-content" style="display: none;">
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <!-- データバックアップ -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-download mr-2 text-blue-600"></i>
                            データバックアップ
                        </h2>
                        <div id="backupSection">
                            <p class="text-gray-600 mb-4">システムのデータをJSON形式でバックアップします。</p>
                            <div class="space-y-3">
                                <button id="backupAllBtn" class="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors">
                                    <i class="fas fa-database mr-2"></i>
                                    全データバックアップ
                                </button>
                                <button id="backupEmployeesBtn" class="w-full px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors">
                                    <i class="fas fa-users mr-2"></i>
                                    従業員データのみ
                                </button>
                                <button id="backupAttendanceBtn" class="w-full px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors">
                                    <i class="fas fa-clock mr-2"></i>
                                    勤怠記録のみ
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- データインポート -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-upload mr-2 text-green-600"></i>
                            データインポート
                        </h2>
                        <div id="importSection">
                            <p class="text-gray-600 mb-4">JSONファイルからデータをインポートします。</p>
                            <div class="space-y-3">
                                <div class="border-2 border-dashed border-gray-300 rounded-lg p-4">
                                    <input type="file" id="importFileInput" accept=".json" class="hidden" />
                                    <div class="text-center">
                                        <i class="fas fa-cloud-upload-alt text-4xl text-gray-400 mb-2"></i>
                                        <p class="text-gray-600 mb-2">JSONファイルを選択してください</p>
                                        <button id="selectFileBtn" class="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700">
                                            ファイル選択
                                        </button>
                                    </div>
                                </div>
                                <button id="importDataBtn" class="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors" disabled>
                                    <i class="fas fa-upload mr-2"></i>
                                    データをインポート
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- 従業員管理 -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-users mr-2 text-blue-600"></i>
                            従業員管理
                        </h2>
                        <div id="employeeManagementSection">
                            <p class="text-gray-600 mb-4">
                                従業員の追加、編集、削除ができます。
                            </p>
                            
                            <div class="mb-4">
                                <button id="addEmployeeBtn" class="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors">
                                    <i class="fas fa-plus mr-2"></i>
                                    新しい従業員を追加
                                </button>
                            </div>
                            
                            <!-- 従業員一覧 -->
                            <div class="overflow-x-auto">
                                <table class="min-w-full bg-white border border-gray-200 rounded-lg">
                                    <thead class="bg-gray-50">
                                        <tr>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">社員番号</th>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">氏名</th>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">部署</th>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">役職</th>
                                            <th class="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">有給付与日数</th>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">ステータス</th>
                                            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
                                        </tr>
                                    </thead>
                                    <tbody id="employeeTableBody" class="bg-white divide-y divide-gray-200">
                                        <!-- 従業員データはJavaScriptで動的に生成 -->
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    <!-- TKC給与エクスポート -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-file-export mr-2 text-purple-600"></i>
                            TKC給与エクスポート
                        </h2>
                        <div id="tkcExportSection">
                            <p class="text-gray-600 mb-4">
                                TKC給与計算ソフト用にCSV形式でデータをエクスポートします。<br>
                                <span class="text-blue-600 font-medium">※ データがある月: 2025-01, 2025-08, 2025-10, 2025-12</span>
                            </p>
                            
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">対象月</label>
                                    <input type="month" id="tkcExportMonth" value="2025-12" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500">
                                </div>
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">給与体系</label>
                                    <select id="tkcEmployeeType" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500">
                                        <option value="employee">従業員</option>
                                        <option value="miscellaneous">雑給</option>
                                    </select>
                                </div>
                            </div>
                            
                            <div class="space-y-3">
                                <button id="tkcPreviewBtn" class="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors">
                                    <i class="fas fa-eye mr-2"></i>
                                    データ確認
                                </button>
                                <button id="tkcExportBtn" class="w-full px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors">
                                    <i class="fas fa-download mr-2"></i>
                                    CSVダウンロード
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- データリセット -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-trash-alt mr-2 text-red-600"></i>
                            データリセット
                        </h2>
                        <div id="resetSection">
                            <p class="text-gray-600 mb-4 text-sm">⚠️ 注意: この操作は元に戻せません。必要に応じて事前にバックアップを取得してください。</p>
                            <div class="space-y-3">
                                <button id="resetAttendanceBtn" class="w-full px-4 py-2 bg-yellow-600 text-white rounded hover:bg-yellow-700 transition-colors">
                                    <i class="fas fa-clock mr-2"></i>
                                    勤怠記録のリセット
                                </button>
                                <button id="resetPaidLeavesBtn" class="w-full px-4 py-2 bg-orange-600 text-white rounded hover:bg-orange-700 transition-colors">
                                    <i class="fas fa-umbrella-beach mr-2"></i>
                                    有給記録のリセット
                                </button>
                                <button id="resetShiftsBtn" class="w-full px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition-colors">
                                    <i class="fas fa-calendar-alt mr-2"></i>
                                    シフト記録のリセット
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- システム情報 -->
                    <div class="bg-white rounded-lg shadow-md p-6">
                        <h2 class="text-xl font-bold text-gray-800 mb-4">
                            <i class="fas fa-info-circle mr-2 text-gray-600"></i>
                            システム情報
                        </h2>
                        <div id="systemInfo" class="space-y-3">
                            <div class="flex justify-between py-2 border-b">
                                <span class="text-gray-600">従業員数:</span>
                                <span id="employeeCount" class="font-semibold">-</span>
                            </div>
                            <div class="flex justify-between py-2 border-b">
                                <span class="text-gray-600">今月の勤怠記録数:</span>
                                <span id="attendanceCount" class="font-semibold">-</span>
                            </div>
                            <div class="flex justify-between py-2 border-b">
                                <span class="text-gray-600">今年の有給申請数:</span>
                                <span id="paidLeaveCount" class="font-semibold">-</span>
                            </div>
                            <div class="flex justify-between py-2 border-b">
                                <span class="text-gray-600">今月のシフト数:</span>
                                <span id="shiftCount" class="font-semibold">-</span>
                            </div>
                            <button id="refreshInfoBtn" class="w-full px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors mt-4">
                                <i class="fas fa-sync-alt mr-2"></i>
                                情報を更新
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- メッセージ表示エリア -->
            <div id="messageArea" class="fixed bottom-4 right-4 max-w-md"></div>
            
            <!-- 従業員編集モーダル -->
            <div id="employeeEditModal" class="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full hidden z-50">
                <div class="relative top-20 mx-auto p-5 border w-11/12 md:w-3/4 lg:w-1/2 shadow-lg rounded-md bg-white">
                    <div class="mt-3">
                        <div class="flex justify-between items-center mb-4">
                            <h3 class="text-lg font-medium text-gray-900">
                                <i class="fas fa-user-edit mr-2"></i>
                                従業員情報編集
                            </h3>
                            <button id="closeEmployeeModal" class="text-gray-400 hover:text-gray-600">
                                <i class="fas fa-times text-xl"></i>
                            </button>
                        </div>
                        
                        <form id="employeeEditForm" class="space-y-4">
                            <input type="hidden" id="editEmployeeId" />
                            
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">氏名 *</label>
                                    <input type="text" id="editEmployeeName" required
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">社員番号</label>
                                    <input type="text" id="editEmployeeNumber" 
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                            </div>
                            
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">部署</label>
                                    <input type="text" id="editEmployeeDepartment" 
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">役職</label>
                                    <input type="text" id="editEmployeePosition" 
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                            </div>
                            
                            <!-- 有給休暇設定 -->
                            <div class="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                                <h4 class="text-sm font-bold text-blue-800 mb-3">
                                    <i class="fas fa-umbrella-beach mr-2"></i>
                                    有給休暇設定
                                </h4>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label class="block text-sm font-medium text-gray-700 mb-2">
                                            年間有給取得可能日数 *
                                            <i class="fas fa-info-circle text-gray-400 ml-1" title="従業員の勤続年数に応じて設定してください"></i>
                                        </label>
                                        <input type="number" id="editAnnualPaidLeaveDays" min="0" max="40" required
                                               class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                        <p class="text-xs text-gray-500 mt-1">
                                            ※ 入社1年目:10日、2年目:11日、...、6年目以降:20日
                                        </p>
                                    </div>
                                    <div>
                                        <label class="block text-sm font-medium text-gray-700 mb-2">付与年度</label>
                                        <input type="number" id="editPaidLeaveGrantYear" min="2020" max="2030"
                                               class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                    </div>
                                </div>
                            </div>
                            
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">メールアドレス</label>
                                    <input type="email" id="editEmployeeEmail" 
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">電話番号</label>
                                    <input type="tel" id="editEmployeePhone" 
                                           class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                </div>
                            </div>
                            
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label class="flex items-center cursor-pointer">
                                        <input type="checkbox" id="editDriverCapable" class="mr-2" />
                                        <span class="text-sm font-medium text-gray-700">ドライバー可能</span>
                                    </label>
                                </div>
                                <div>
                                    <label class="flex items-center cursor-pointer">
                                        <input type="checkbox" id="editScCapable" class="mr-2" />
                                        <span class="text-sm font-medium text-gray-700">SC可能</span>
                                    </label>
                                </div>
                            </div>
                            
                            <div>
                                <label class="flex items-center cursor-pointer">
                                    <input type="checkbox" id="editEmployeeActive" class="mr-2" />
                                    <span class="text-sm font-medium text-gray-700">アクティブ（退職済みの場合はチェックを外す）</span>
                                </label>
                            </div>
                            
                            <div class="flex justify-end space-x-3 pt-4">
                                <button type="button" id="cancelEmployeeEdit" class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400">
                                    キャンセル
                                </button>
                                <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                                    <i class="fas fa-save mr-2"></i>
                                    保存
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
            
            <!-- 編集モーダル（改善版） -->
            <div id="editModal" class="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full hidden z-50">
                <div class="relative top-10 mx-auto p-5 border w-11/12 md:w-3/4 lg:w-1/2 max-w-2xl shadow-lg rounded-md bg-white">
                    <div class="mt-3">
                        <div class="flex justify-between items-center mb-4">
                            <h3 class="text-lg font-bold text-gray-900">
                                <i class="fas fa-edit mr-2 text-blue-600"></i>勤怠記録修正
                            </h3>
                            <button id="closeModal" class="text-gray-400 hover:text-gray-600">
                                <i class="fas fa-times text-xl"></i>
                            </button>
                        </div>
                        
                        <form id="editForm" class="space-y-4">
                            <input type="hidden" id="editRecordId" />
                            <input type="hidden" id="editRecordDate" />
                            
                            <!-- 基本情報（参考表示） -->
                            <div class="p-4 bg-blue-50 rounded-lg border border-blue-200">
                                <h4 class="font-medium text-blue-800 mb-2">
                                    <i class="fas fa-info-circle mr-1"></i>基本情報
                                </h4>
                                <div class="text-sm text-blue-700 space-y-1">
                                    <p>従業員: <span id="editEmployeeName" class="font-bold">-</span></p>
                                    <p>日付: <span id="editDateDisplay" class="font-bold">-</span></p>
                                </div>
                            </div>
                            
                            <!-- 休憩記録の参考情報 -->
                            <div id="breakRecordInfo" class="p-4 bg-yellow-50 rounded-lg border border-yellow-200 hidden">
                                <h4 class="font-medium text-yellow-800 mb-2">
                                    <i class="fas fa-clock mr-1"></i>元の休憩記録（参考）
                                </h4>
                                <div class="text-sm text-yellow-700 space-y-1">
                                    <p id="breakButtonRecord">休憩ボタン記録: <span class="font-bold">-</span></p>
                                    <p id="breakReportedValue">退勤時申告: <span class="font-bold">-</span></p>
                                </div>
                            </div>
                            
                            <!-- 修正項目 -->
                            <div class="p-4 bg-gray-50 rounded-lg border border-gray-200">
                                <h4 class="font-medium text-gray-800 mb-3">
                                    <i class="fas fa-pencil-alt mr-1"></i>修正項目
                                </h4>
                                
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label class="block text-sm font-medium text-gray-700 mb-1">出勤時刻</label>
                                        <input type="time" id="editClockInTime" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                    </div>
                                    <div>
                                        <label class="block text-sm font-medium text-gray-700 mb-1">
                                            退勤時刻
                                            <span id="nextDayIndicator" class="ml-2 text-xs text-orange-600 hidden">（翌日）</span>
                                        </label>
                                        <input type="time" id="editClockOutTime" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" />
                                    </div>
                                </div>
                                
                                <div class="mt-4">
                                    <label class="block text-sm font-medium text-gray-700 mb-1">
                                        休憩時間（分）
                                        <span id="legalBreakHint" class="ml-2 text-xs text-gray-500"></span>
                                    </label>
                                    <input type="number" id="editBreakMinutes" min="0" max="480" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="例: 60" />
                                </div>
                            </div>
                            
                            <!-- 自動計算結果（リアルタイム表示） -->
                            <div class="p-4 bg-green-50 rounded-lg border border-green-200">
                                <h4 class="font-medium text-green-800 mb-2">
                                    <i class="fas fa-calculator mr-1"></i>自動計算結果
                                </h4>
                                <div class="grid grid-cols-2 gap-4 text-sm">
                                    <div>
                                        <span class="text-green-700">勤務時間:</span>
                                        <span id="calcWorkTime" class="font-bold text-green-800 ml-1">-</span>
                                    </div>
                                    <div>
                                        <span class="text-green-700">残業時間:</span>
                                        <span id="calcOvertimeTime" class="font-bold text-green-800 ml-1">-</span>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- 警告表示エリア -->
                            <div id="editWarnings" class="hidden">
                                <!-- 警告は動的に追加される -->
                            </div>
                            
                            <!-- 備考 -->
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">備考</label>
                                <textarea id="editNotes" rows="2" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="必要に応じて備考を入力"></textarea>
                            </div>
                            
                            <!-- 修正理由（必須） -->
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">
                                    修正理由 <span class="text-red-500">*</span>
                                </label>
                                <textarea id="editReason" rows="2" required class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500" placeholder="例: 従業員より休憩60分との報告を受け修正"></textarea>
                            </div>
                            
                            <div class="flex justify-end space-x-3 pt-4 border-t">
                                <button type="button" id="cancelEdit" class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400">
                                    <i class="fas fa-times mr-1"></i>キャンセル
                                </button>
                                <button type="submit" id="saveEditBtn" class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                                    <i class="fas fa-save mr-1"></i>保存
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- 強制取得設定モーダル -->
        <div id="mandatoryLeaveModal" class="fixed inset-0 bg-gray-600 bg-opacity-50 hidden overflow-y-auto h-full w-full z-50">
            <div class="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
                <div class="mt-3">
                    <div class="flex justify-between items-center mb-4">
                        <h3 class="text-lg font-bold text-gray-900">
                            <i class="fas fa-calendar-check mr-2"></i>
                            強制取得設定
                        </h3>
                        <button id="closeMandatoryModal" class="text-gray-400 hover:text-gray-600">
                            <i class="fas fa-times text-2xl"></i>
                        </button>
                    </div>
                    
                    <div id="mandatoryLeaveForm">
                        <!-- 従業員情報 -->
                        <div class="mb-4 p-4 bg-blue-50 rounded-md">
                            <h4 class="font-medium text-blue-800 mb-2">対象従業員</h4>
                            <div class="text-sm text-blue-700">
                                <p>氏名: <span id="modalEmployeeName" class="font-bold">-</span></p>
                                <p>付与日数: <span id="modalGrantDays" class="font-bold">-</span>日</p>
                                <p>使用済み: <span id="modalUsedDays" class="font-bold">-</span>日</p>
                                <p>残り: <span id="modalRemainingDays" class="font-bold">-</span>日</p>
                                <p class="text-red-600 font-bold mt-2">強制取得必要: <span id="modalRequiredDays">-</span>日</p>
                            </div>
                        </div>
                        
                        <!-- 日付選択 -->
                        <div class="mb-4">
                            <label class="block text-sm font-medium text-gray-700 mb-2">
                                取得日を選択（複数選択可）
                            </label>
                            <div class="grid grid-cols-7 gap-2 mb-4">
                                <!-- カレンダーヘッダー -->
                                <div class="text-center text-xs font-bold text-red-600">日</div>
                                <div class="text-center text-xs font-bold">月</div>
                                <div class="text-center text-xs font-bold">火</div>
                                <div class="text-center text-xs font-bold">水</div>
                                <div class="text-center text-xs font-bold">木</div>
                                <div class="text-center text-xs font-bold">金</div>
                                <div class="text-center text-xs font-bold text-blue-600">土</div>
                            </div>
                            <div id="calendarGrid" class="grid grid-cols-7 gap-2">
                                <!-- JavaScriptで動的に生成 -->
                            </div>
                        </div>
                        
                        <!-- 選択された日付一覧 -->
                        <div class="mb-4">
                            <label class="block text-sm font-medium text-gray-700 mb-2">
                                選択された日付 (<span id="selectedCount">0</span>日)
                            </label>
                            <div id="selectedDates" class="flex flex-wrap gap-2 min-h-[40px] p-2 border border-gray-300 rounded-md">
                                <!-- 選択された日付のバッジが表示される -->
                            </div>
                        </div>
                        
                        <!-- 理由 -->
                        <div class="mb-4">
                            <label class="block text-sm font-medium text-gray-700 mb-2">理由</label>
                            <textarea id="mandatoryReason" rows="2" class="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">年5日取得義務達成のため</textarea>
                        </div>
                        
                        <!-- ボタン -->
                        <div class="flex justify-end space-x-3">
                            <button type="button" id="cancelMandatory" class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400">
                                キャンセル
                            </button>
                            <button type="button" id="saveMandatory" class="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700">
                                <i class="fas fa-check mr-2"></i>
                                強制取得を設定
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        
        <script src="/static/admin.js?v=20260127-paid-leave-fields"></script>
    </body>
    </html>
  `)
})

// TKC給与システムエクスポート
app.get('/api/export/tkc/:employee_type', async (c) => {
  try {
    const employee_type = c.req.param('employee_type') // 'employee' または 'temp'
    const month = c.req.query('month') || getJSTMonth()
    
    // 指定された給与体系の従業員を取得
    const { results: employees } = await c.env.DB.prepare(
      `SELECT * FROM employees WHERE employee_type = ? AND active = 1 ORDER BY employee_number`
    ).bind(employee_type).all()
    
    if (employees.length === 0) {
      return c.json({ error: '該当する従業員が見つかりません' }, 404)
    }
    
    // TKCフォーマットのデータを生成
    const tkcData = []
    
    for (const employee of employees) {
      // 当月の勤怠データを取得
      const { results: attendance } = await c.env.DB.prepare(
        `SELECT * FROM attendance_records 
         WHERE employee_id = ? AND strftime('%Y-%m', date) = ?
         ORDER BY date`
      ).bind(employee.id, month).all()
      
      // 有給取得数を計算
      const paidLeaveCount = await c.env.DB.prepare(
        `SELECT COUNT(*) as count FROM paid_leaves 
         WHERE employee_id = ? AND strftime('%Y-%m', leave_date) = ? AND approved = TRUE`
      ).bind(employee.id, month).first()
      
      // 勤怠データを集計
      const summary = calculateMonthlySummary(attendance)
      
      // TKCフォーマットに変換（小数点形式: 分単位で正確に計算、切り上げ・切り捨てなし）
      const tkcRecord = {
        // 基本情報
        '社員番号(必須)': employee.employee_number || employee.id,
        '社員氏名(ﾃﾝﾌﾟﾚｰﾄ項目)': employee.name,
        
        // 出勤関連
        '平日出勤': summary.weekdayWorkDays,
        '休日出勤': summary.holidayWorkDays, 
        '出勤時間': (summary.totalWorkMinutes / 60).toFixed(2),
        
        // 時間外・深夜労働
        '時間外労働': (summary.totalOvertimeMinutes / 60).toFixed(2),
        '深夜労働': (summary.totalNightShiftMinutes / 60).toFixed(2),
        
        // 休暇関連
        '有休日数': paidLeaveCount?.count || 0,
        '公休': summary.regularHolidays,
        'その他の休日': summary.otherHolidays,
        '欠勤日数': summary.absentDays,
        
        // 労働時間詳細
        '法定内': (summary.regularWorkMinutes / 60).toFixed(2),
        '平日': (summary.weekdayOvertimeMinutes / 60).toFixed(2),
        '平日深夜': (summary.weekdayNightMinutes / 60).toFixed(2),
        '休日': (summary.holidayOvertimeMinutes / 60).toFixed(2),
        '休日深夜': (summary.holidayNightMinutes / 60).toFixed(2),
        
        // 所定労働
        '要出勤日数': summary.requiredWorkDays,
        '要出勤時間': summary.requiredWorkHours,
        '所定労働日数': summary.scheduledWorkDays,
        '所定労働時間': summary.scheduledWorkHours
      }
      
      // 給与体系に応じて特定項目を追加
      if (employee_type === 'employee') {
        tkcRecord['代休'] = summary.compensatoryHolidays || 0
      } else if (employee_type === 'temp') {
        tkcRecord['週40h超'] = (summary.over40HoursMinutes / 60).toFixed(2) || '0.00'
      }
      
      // その他の項目は0またはnullで初期化
      const otherFields = [
        '生理休暇', '休職日数', '日額表用勤務日数', '控除日数', '控除時間',
        '時間外手当時間Ｆ', '時間外手当時間Ｇ',
        '回数手当回数Ⅰ', '回数手当回数Ⅱ', '回数手当回数Ⅲ', '回数手当回数Ⅳ', '回数手当回数Ⅴ',
        '有休日数残繰越分', '有休日数残当年分', '有休時間', '６０ｈ超', 
        '有休１日の時間数', '有休時間残繰越分', '有休時間残当年分', '代替休暇',
        '当月60超残業時間', '換算率', '前月代替休暇時間残', '前々月代替休暇時間残',
        '当月消化代替休暇時間数', 'うち時間単位分'
      ]
      
      otherFields.forEach(field => {
        if (!tkcRecord[field]) {
          tkcRecord[field] = 0
        }
      })
      
      tkcData.push(tkcRecord)
    }
    
    return c.json({ 
      employee_type,
      month,
      count: tkcData.length,
      data: tkcData
    })
  } catch (error) {
    console.error('TKC export error:', error)
    return c.json({ error: 'TKCエクスポートに失敗しました' }, 500)
  }
})

// 勤怠データ集計用ヘルパー関数
function calculateMonthlySummary(attendanceRecords) {
  const summary = {
    weekdayWorkDays: 0,
    holidayWorkDays: 0, 
    totalWorkMinutes: 0,
    totalOvertimeMinutes: 0,
    totalNightShiftMinutes: 0,
    regularHolidays: 0,
    otherHolidays: 0,
    absentDays: 0,
    regularWorkMinutes: 0,
    weekdayOvertimeMinutes: 0,
    weekdayNightMinutes: 0,
    holidayOvertimeMinutes: 0,
    holidayNightMinutes: 0,
    compensatoryHolidays: 0,
    over40HoursMinutes: 0,
    requiredWorkDays: 22, // 標準的な月間出勤日数
    requiredWorkHours: 176, // 22日 × 8時間
    scheduledWorkDays: 22,
    scheduledWorkHours: 176
  }
  
  attendanceRecords.forEach(record => {
    if (record.clock_in_time) {
      const isHoliday = record.is_holiday_work || isWeekend(record.date)
      
      if (isHoliday) {
        summary.holidayWorkDays++
        summary.holidayOvertimeMinutes += record.overtime_minutes || 0
        summary.holidayNightMinutes += record.night_shift_minutes || 0
      } else {
        summary.weekdayWorkDays++
        summary.weekdayOvertimeMinutes += record.overtime_minutes || 0
        summary.weekdayNightMinutes += record.night_shift_minutes || 0
      }
      
      // 勤務時間の計算（出勤・退勤時間から）
      if (record.clock_in_time && record.clock_out_time && 
          record.clock_out_time !== 'null' && record.clock_out_time !== null) {
        let workMinutes = 0
        
        // ISO形式かローカル日時形式かを判定して時間計算
        if (record.clock_in_time.includes('T')) {
          // ISO形式の場合：直接Date型で計算
          const clockIn = new Date(record.clock_in_time)
          const clockOut = new Date(record.clock_out_time)
          workMinutes = Math.ceil((clockOut - clockIn) / (1000 * 60)) - (record.break_minutes || 0)
        } else {
          // ローカル日時形式の場合：既存ロジック使用
          workMinutes = calculateWorkMinutes(
            record.clock_in_time.slice(11, 16),
            record.clock_out_time.slice(11, 16), 
            record.break_minutes || 0
          )
        }
        
        if (workMinutes > 0) {
          summary.totalWorkMinutes += workMinutes
          summary.regularWorkMinutes += Math.min(workMinutes, 480) // 8時間まで
        }
      }
      
      summary.totalOvertimeMinutes += record.overtime_minutes || 0
      summary.totalNightShiftMinutes += record.night_shift_minutes || 0
    }
  })
  
  return summary
}

// CSV形式でTKCデータをエクスポート
app.get('/api/export/tkc/:employee_type/csv', async (c) => {
  try {
    const employee_type = c.req.param('employee_type')
    const month = c.req.query('month') || getJSTMonth()
    
    // JSONエンドポイントのロジックを直接実行（fetch呼び出し回避）
    const { env } = c
    
    // 全従業員を取得
    const employees = await env.DB.prepare('SELECT * FROM employees WHERE active = 1 ORDER BY id').all()
    
    const tkcData = []
    
    for (const employee of employees.results) {
      // 月次勤怠データを取得
      const attendance = await env.DB.prepare(`
        SELECT * FROM attendance_records 
        WHERE employee_id = ? AND strftime('%Y-%m', date) = ?
        ORDER BY date
      `).bind(employee.id, month).all()
      
      // 有給取得数を取得
      const paidLeavesQuery = await env.DB.prepare(`
        SELECT COUNT(*) as count FROM paid_leaves 
        WHERE employee_id = ? AND strftime('%Y-%m', leave_date) = ? AND approved = 1
      `).bind(employee.id, month).all()
      
      const paidLeavesTaken = paidLeavesQuery.results[0]?.count || 0
      
      // 月次サマリーを計算（calculateMonthlySummary関数と同じロジック）
      const summary = calculateMonthlySummary(attendance.results || [])
      
      const record = {
        '社員番号(必須)': employee.id.toString().padStart(4, '0'),
        '社員氏名(ﾃﾝﾌﾟﾚｰﾄ項目)': employee.name,
        '平日出勤': summary.weekdayWorkDays,
        '休日出勤': summary.holidayWorkDays,
        '出勤時間': (summary.totalWorkMinutes / 60).toFixed(2),
        '時間外労働': (summary.totalOvertimeMinutes / 60).toFixed(2),
        '深夜労働': (summary.totalNightShiftMinutes / 60).toFixed(2),
        '有休日数': paidLeavesTaken,
        ...(employee_type === 'employee' ? { '代休': 0 } : { '週40h超': (summary.over40HoursMinutes / 60).toFixed(2) }),
        '公休': summary.regularHolidays,
        'その他の休日': summary.otherHolidays,
        '生理休暇': 0,
        '休職日数': 0,
        '欠勤日数': summary.absentDays,
        '日額表用勤務日数': 0,
        '控除日数': 0,
        '控除時間': 0,
        '法定内': (summary.regularWorkMinutes / 60).toFixed(2),
        '平日': ((summary.weekdayRegularMinutes || 0) / 60).toFixed(2),
        '平日深夜': ((summary.weekdayNightMinutes || 0) / 60).toFixed(2),
        '休日': ((summary.holidayRegularMinutes || 0) / 60).toFixed(2),
        '休日深夜': ((summary.holidayNightMinutes || 0) / 60).toFixed(2),
        '時間外手当時間Ｆ': 0,
        '時間外手当時間Ｇ': 0,
        '回数手当回数Ⅰ': 0,
        '回数手当回数Ⅱ': 0,
        '回数手当回数Ⅲ': 0,
        '回数手当回数Ⅳ': 0,
        '回数手当回数Ⅴ': 0,
        '要出勤日数': 22,
        '要出勤時間': 176,
        '所定労働日数': 22,
        '所定労働時間': 176,
        '有休日数残繰越分': 0,
        '有休日数残当年分': 5,
        '有休時間': 0,
        '６０ｈ超': ((summary.over40HoursMinutes || 0) / 60).toFixed(2),
        '有休１日の時間数': 8,
        '有休時間残繰越分': 0,
        '有休時間残当年分': 0,
        '代替休暇': 0,
        '当月60超残業時間': 0,
        '換算率': 0,
        '前月代替休暇時間残': 0,
        '前々月代替休暇時間残': 0,
        '当月消化代替休暇時間数': 0,
        'うち時間単位分': 0
      }
      
      tkcData.push(record)
    }
    
    
    // CSVヘッダーの定義
    const csvHeaders = [
      '社員番号(必須)', '社員氏名(ﾃﾝﾌﾟﾚｰﾄ項目)', '平日出勤', '休日出勤', 
      '出勤時間', '時間外労働', '深夜労働', '有休日数',
      employee_type === 'employee' ? '代休' : '週40h超',
      '公休', 'その他の休日', '生理休暇', '休職日数', '欠勤日数', 
      '日額表用勤務日数', '控除日数', '控除時間', '法定内', '平日', '平日深夜',
      '休日', '休日深夜', '時間外手当時間Ｆ', '時間外手当時間Ｇ', '回数手当回数Ⅰ', 
      '回数手当回数Ⅱ', '回数手当回数Ⅲ', '回数手当回数Ⅳ', '回数手当回数Ⅴ', 
      '要出勤日数', '要出勤時間', '所定労働日数', '所定労働時間', 
      '有休日数残繰越分', '有休日数残当年分', '有休時間', '６０ｈ超',
      '有休１日の時間数', '有休時間残繰越分', '有休時間残当年分', '代替休暇',
      '当月60超残業時間', '換算率', '前月代替休暇時間残', '前々月代替休暇時間残',
      '当月消化代替休暇時間数', 'うち時間単位分'
    ]
    
    // CSVコンテンツの生成（BOM付きUTF-8で日本語対応）
    let csvContent = '\ufeff' + csvHeaders.join(',') + '\n' // BOM追加
    
    tkcData.forEach(record => {
      const values = csvHeaders.map(header => {
        const value = record[header]
        // 文字列の場合はダブルクォートで囲む（カンマやスペース対応）
        if (typeof value === 'string' && (value.includes(',') || value.includes(' ') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`
        }
        return value !== undefined && value !== null ? value : 0
      })
      csvContent += values.join(',') + '\n'
    })
    
    // ユーザーエージェントでExcel判定し、適切なエンコーディングを選択
    const userAgent = c.req.header('User-Agent') || ''
    const isExcel = userAgent.includes('Excel') || userAgent.includes('Microsoft')
    
    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''tkc_export_${employee_type}_${month}.csv`,
        // Excelでの文字化け回避のため追加ヘッダー
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      }
    })
    
  } catch (error) {
    console.error('CSV export error:', error)
    return c.json({ error: 'CSVエクスポートに失敗しました' }, 500)
  }
})
// 週末判定ヘルパー関数
function isWeekend(dateString) {
  const date = new Date(dateString)
  const dayOfWeek = date.getDay()
  return dayOfWeek === 0 || dayOfWeek === 6 // 日曜日(0)または土曜日(6)
}

export default app