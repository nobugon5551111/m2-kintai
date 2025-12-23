// 勤怠管理システム 完全機能版フロントエンド JavaScript

class AttendanceSystemFull {
  constructor() {
    this.selectedEmployeeId = null;
    this.employees = [];
    this.currentTab = 'attendance';
    this.currentMonth = new Date().toISOString().slice(0, 7);
    this.shifts = [];
    this.paidLeaves = [];
    this.clientSchedules = [];
    this.init();
  }

  async init() {
    try {
      await this.loadEmployees();
      this.bindEvents();
      await this.loadAllEmployeesTodayStatus();
      
      // 5分間隔で全社員の状況を更新
      setInterval(() => {
        if (this.currentTab === 'attendance') {
          this.loadAllEmployeesTodayStatus();
        }
      }, 300000); // 5分 = 300,000ms
      
    } catch (error) {
      console.error('初期化エラー:', error);
      this.showMessage('システムの初期化に失敗しました', 'error');
    }
  }

  async loadEmployees() {
    try {
      const response = await axios.get('/api/employees');
      this.employees = response.data.employees;
      
      const employeeSelect = document.getElementById('employeeSelect');
      if (employeeSelect) {
        employeeSelect.innerHTML = '<option value="">社員を選択してください</option>';
        
        this.employees.forEach(employee => {
          const option = document.createElement('option');
          option.value = employee.id;
          option.textContent = `${employee.name} ${employee.driver_capable ? '(ドライバー可)' : ''} ${employee.sc_capable ? '(SC可)' : ''}`;
          employeeSelect.appendChild(option);
        });
      }
      
    } catch (error) {
      console.error('社員データ読み込みエラー:', error);
      this.showMessage('社員データの読み込みに失敗しました', 'error');
    }
  }

  bindEvents() {
    // タブ切り替えイベント
    document.querySelectorAll('.tab-button').forEach(button => {
      button.addEventListener('click', (e) => {
        const tabId = e.target.id;
        this.switchTab(tabId);
      });
    });

    // 社員選択変更
    const employeeSelect = document.getElementById('employeeSelect');
    if (employeeSelect) {
      employeeSelect.addEventListener('change', (e) => {
        this.selectedEmployeeId = e.target.value;
        if (this.selectedEmployeeId) {
          this.loadTodayStatus();
          this.loadBusinessConstraints();
          if (this.currentTab === 'reports') {
            this.loadReportsData();
          }
        } else {
          document.getElementById('todayStatus').innerHTML = '社員を選択してください';
          document.getElementById('constraintsSection').style.display = 'none';
        }
      });
    }

    // 打刻ボタン
    const clockInBtn = document.getElementById('clockInBtn');
    const clockOutBtn = document.getElementById('clockOutBtn');
    const breakStartBtn = document.getElementById('breakStartBtn');
    const breakEndBtn = document.getElementById('breakEndBtn');
    
    if (clockInBtn) clockInBtn.addEventListener('click', () => this.clockIn());
    if (clockOutBtn) clockOutBtn.addEventListener('click', () => this.clockOut());
    if (breakStartBtn) breakStartBtn.addEventListener('click', () => this.breakStart());
    if (breakEndBtn) breakEndBtn.addEventListener('click', () => this.breakEnd());
  }

  switchTab(tabId) {
    // すべてのタブボタンとコンテンツを非アクティブにする
    document.querySelectorAll('.tab-button').forEach(btn => {
      btn.classList.remove('active', 'text-blue-600', 'bg-blue-50');
      btn.classList.add('text-gray-500');
    });
    
    document.querySelectorAll('.tab-content').forEach(content => {
      content.style.display = 'none';
    });

    // 選択されたタブをアクティブにする
    const activeButton = document.getElementById(tabId);
    const tabName = tabId.replace('tab', '');
    const contentId = `tabContent${tabName}`;
    
    if (activeButton) {
      activeButton.classList.add('active', 'text-blue-600', 'bg-blue-50');
      activeButton.classList.remove('text-gray-500');
    }
    
    const content = document.getElementById(contentId);
    if (content) {
      content.style.display = 'block';
    }

    this.currentTab = tabName.toLowerCase();

    // タブ切り替え時にデータをロード
    switch (this.currentTab) {
      case 'shifts':
        this.loadShiftsData();
        break;
      case 'paidleaves':
        this.loadPaidLeavesData();
        break;
      case 'reports':
        this.loadReportsData();
        break;
    }
  }

  async loadBusinessConstraints() {
    if (!this.selectedEmployeeId) return;

    try {
      const response = await axios.get(`/api/business-constraints/${this.selectedEmployeeId}`);
      const constraints = response.data.constraints;
      
      let constraintsHtml = '<div class="space-y-4">';
      
      // 連続勤務制限
      const consecutiveStatus = constraints.consecutive_work_days.status;
      const consecutiveColor = consecutiveStatus === 'violation' ? 'text-red-600' : 
                              consecutiveStatus === 'warning' ? 'text-yellow-600' : 'text-green-600';
      
      constraintsHtml += `
        <div class="flex items-center">
          <i class="fas fa-calendar-week mr-3 ${consecutiveColor}"></i>
          <div>
            <div class="font-medium ${consecutiveColor}">連続勤務: ${constraints.consecutive_work_days.current}日</div>
            <div class="text-sm text-gray-600">${constraints.consecutive_work_days.message}</div>
          </div>
        </div>
      `;
      
      // 月間休日
      const monthlyStatus = constraints.monthly_rest_days.status;
      const monthlyColor = monthlyStatus === 'warning' ? 'text-yellow-600' : 'text-green-600';
      
      constraintsHtml += `
        <div class="flex items-center">
          <i class="fas fa-calendar-day mr-3 ${monthlyColor}"></i>
          <div>
            <div class="font-medium ${monthlyColor}">今月の休日: ${constraints.monthly_rest_days.current_rest_days}日</div>
            <div class="text-sm text-gray-600">${constraints.monthly_rest_days.message}</div>
          </div>
        </div>
      `;
      
      // 有給取得状況
      const paidLeaveStatus = constraints.paid_leaves.status;
      const paidLeaveColor = paidLeaveStatus === 'warning' ? 'text-yellow-600' : 'text-green-600';
      
      constraintsHtml += `
        <div class="flex items-center">
          <i class="fas fa-umbrella-beach mr-3 ${paidLeaveColor}"></i>
          <div>
            <div class="font-medium ${paidLeaveColor}">有給取得: ${constraints.paid_leaves.taken}日/年</div>
            <div class="text-sm text-gray-600">${constraints.paid_leaves.message}</div>
          </div>
        </div>
      `;
      
      constraintsHtml += '</div>';
      
      document.getElementById('constraintsContent').innerHTML = constraintsHtml;
      document.getElementById('constraintsSection').style.display = 'block';
      
    } catch (error) {
      console.error('業務制約チェックエラー:', error);
    }
  }

  async clockIn() {
    if (!this.selectedEmployeeId) {
      this.showMessage('社員を選択してください', 'warning');
      return;
    }

    const location = document.getElementById('locationSelect').value;
    const isHolidayWork = document.getElementById('holidayWorkCheckbox').checked;
    
    try {
      const response = await axios.post('/api/attendance/clock-in', {
        employee_id: this.selectedEmployeeId,
        location: location,
        is_holiday_work: isHolidayWork,
        client_time: new Date().toISOString() // クライアント時間を送信
      });
      
      this.showMessage(response.data.message, response.data.warning ? 'warning' : 'success');
      await this.loadTodayStatus();
      await this.loadAllEmployeesTodayStatus();
      await this.loadBusinessConstraints();
      
    } catch (error) {
      const message = error.response?.data?.error || '出勤打刻に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  async clockOut() {
    if (!this.selectedEmployeeId) {
      this.showMessage('社員を選択してください', 'warning');
      return;
    }

    try {
      const response = await axios.post('/api/attendance/clock-out', {
        employee_id: this.selectedEmployeeId,
        client_time: new Date().toISOString() // クライアント時間を送信
      });
      
      let message = response.data.message;
      if (response.data.overtime_minutes > 0) {
        message += ` (残業: ${Math.round(response.data.overtime_minutes / 60 * 100) / 100}時間)`;
      }
      if (response.data.night_shift_minutes > 0) {
        message += ` (深夜: ${Math.round(response.data.night_shift_minutes / 60 * 100) / 100}時間)`;
      }
      
      this.showMessage(message, 'success');
      await this.loadTodayStatus();
      await this.loadAllEmployeesTodayStatus();
      
    } catch (error) {
      const message = error.response?.data?.error || '退勤打刻に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  async breakStart() {
    if (!this.selectedEmployeeId) {
      this.showMessage('社員を選択してください', 'warning');
      return;
    }

    try {
      const response = await axios.post('/api/attendance/break-start', {
        employee_id: this.selectedEmployeeId,
        client_time: new Date().toISOString() // クライアント時間を送信
      });
      
      this.showMessage(response.data.message, 'success');
      await this.loadTodayStatus();
      await this.loadAllEmployeesTodayStatus();
      
    } catch (error) {
      const message = error.response?.data?.error || '休憩開始に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  async breakEnd() {
    if (!this.selectedEmployeeId) {
      this.showMessage('社員を選択してください', 'warning');
      return;
    }

    try {
      const response = await axios.post('/api/attendance/break-end', {
        employee_id: this.selectedEmployeeId,
        client_time: new Date().toISOString() // クライアント時間を送信
      });
      
      this.showMessage(`${response.data.message} (${response.data.break_minutes}分間)`, 'success');
      await this.loadTodayStatus();
      await this.loadAllEmployeesTodayStatus();
      
    } catch (error) {
      const message = error.response?.data?.error || '休憩終了に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  async loadTodayStatus() {
    if (!this.selectedEmployeeId) return;

    try {
      const response = await axios.get(`/api/attendance/${this.selectedEmployeeId}`);
      const records = response.data.attendance_records;
      const today = new Date().toISOString().split('T')[0];
      const todayRecord = records.find(record => record.date === today);

      const statusDiv = document.getElementById('todayStatus');
      
      if (!todayRecord) {
        statusDiv.innerHTML = '<p class="text-gray-500">今日の勤怠記録はありません</p>';
        return;
      }

      let statusHtml = '<div class="space-y-2">';
      
      if (todayRecord.clock_in_time) {
        const clockInTime = new Date(todayRecord.clock_in_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        statusHtml += `<p><span class="font-medium text-green-600">出勤:</span> ${clockInTime} (${todayRecord.location})`;
        if (todayRecord.is_holiday_work) {
          statusHtml += ' <span class="text-orange-600 font-medium">[休日出勤]</span>';
        }
        statusHtml += '</p>';
      }
      
      if (todayRecord.clock_out_time) {
        const clockOutTime = new Date(todayRecord.clock_out_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        statusHtml += `<p><span class="font-medium text-red-600">退勤:</span> ${clockOutTime}`;
        if (todayRecord.overtime_minutes > 0) {
          statusHtml += ` <span class="text-purple-600">(残業: ${Math.round(todayRecord.overtime_minutes / 60 * 100) / 100}h)</span>`;
        }
        if (todayRecord.night_shift_minutes > 0) {
          statusHtml += ` <span class="text-indigo-600">(深夜: ${Math.round(todayRecord.night_shift_minutes / 60 * 100) / 100}h)</span>`;
        }
        statusHtml += '</p>';
      }
      
      if (todayRecord.break_start_time) {
        const breakStartTime = new Date(todayRecord.break_start_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        statusHtml += `<p><span class="font-medium text-yellow-600">休憩開始:</span> ${breakStartTime}</p>`;
      }
      
      if (todayRecord.break_end_time) {
        const breakEndTime = new Date(todayRecord.break_end_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        statusHtml += `<p><span class="font-medium text-blue-600">休憩終了:</span> ${breakEndTime} (${todayRecord.break_minutes}分間)</p>`;
      }
      
      statusHtml += '</div>';
      statusDiv.innerHTML = statusHtml;
      
    } catch (error) {
      console.error('今日の勤怠状況読み込みエラー:', error);
      document.getElementById('todayStatus').innerHTML = '<p class="text-red-500">勤怠状況の読み込みに失敗しました</p>';
    }
  }

  async loadAllEmployeesTodayStatus() {
    try {
      const response = await axios.get('/api/attendance/today/all');
      const attendanceData = response.data.today_attendance;
      
      const tableBody = document.getElementById('allEmployeesTable');
      if (!tableBody) return;
      
      tableBody.innerHTML = '';
      
      attendanceData.forEach(employee => {
        const row = document.createElement('tr');
        row.className = 'hover:bg-gray-50';
        
        const clockInTime = employee.clock_in_time 
          ? new Date(employee.clock_in_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'})
          : '-';
          
        const clockOutTime = employee.clock_out_time 
          ? new Date(employee.clock_out_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'})
          : '-';
          
        const breakStatus = this.getBreakStatus(employee);
        const location = employee.location || '-';
        const overtime = employee.overtime_minutes > 0 
          ? `${Math.round(employee.overtime_minutes / 60 * 100) / 100}h` 
          : '-';
        const status = this.getEmployeeStatus(employee);
        
        row.innerHTML = `
          <td class="px-4 py-3 text-sm text-gray-900 font-medium">
            ${employee.name}
            ${employee.is_holiday_work ? ' <span class="text-xs text-orange-600">[休日]</span>' : ''}
          </td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockInTime}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockOutTime}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${breakStatus}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${location}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${overtime}</td>
          <td class="px-4 py-3 text-sm">${status}</td>
        `;
        
        tableBody.appendChild(row);
      });
      
    } catch (error) {
      console.error('全社員勤怠状況読み込みエラー:', error);
    }
  }

  getBreakStatus(employee) {
    if (employee.break_start_time && !employee.break_end_time) {
      return '<span class="text-yellow-600 font-medium">休憩中</span>';
    } else if (employee.break_end_time) {
      return '<span class="text-gray-600">完了</span>';
    }
    return '-';
  }

  getEmployeeStatus(employee) {
    if (!employee.clock_in_time) {
      return '<span class="px-2 py-1 text-xs font-medium bg-gray-100 text-gray-800 rounded-full">未出勤</span>';
    } else if (employee.clock_out_time) {
      return '<span class="px-2 py-1 text-xs font-medium bg-red-100 text-red-800 rounded-full">退勤済み</span>';
    } else if (employee.break_start_time && !employee.break_end_time) {
      return '<span class="px-2 py-1 text-xs font-medium bg-yellow-100 text-yellow-800 rounded-full">休憩中</span>';
    } else {
      return '<span class="px-2 py-1 text-xs font-medium bg-green-100 text-green-800 rounded-full">勤務中</span>';
    }
  }

  // シフト管理機能の完全実装
  async loadShiftsData() {
    const shiftsContent = document.getElementById('shiftsContent');
    if (!shiftsContent) return;

    try {
      const response = await axios.get(`/api/shifts?month=${this.currentMonth}`);
      this.shifts = response.data.shifts;

      shiftsContent.innerHTML = `
        <div class="mb-6">
          <div class="flex flex-col md:flex-row gap-4 mb-4">
            <div class="flex-1">
              <label class="block text-sm font-medium text-gray-700 mb-2">対象月</label>
              <input type="month" id="shiftMonth" value="${this.currentMonth}" 
                     class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
            </div>
            <div class="flex-1">
              <label class="block text-sm font-medium text-gray-700 mb-2">社員選択</label>
              <select id="shiftEmployeeSelect" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                <option value="">全社員</option>
                ${this.employees.map(emp => `<option value="${emp.id}">${emp.name}</option>`).join('')}
              </select>
            </div>
          </div>
          
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">日付</label>
              <input type="date" id="shiftDate" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">シフト種別</label>
              <select id="shiftType" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                <option value="work">勤務</option>
                <option value="rest">休日</option>
                <option value="paid_leave">有給</option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-2">クライアント</label>
              <select id="shiftClient" class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                <option value="">選択してください</option>
                <option value="カッシーナ">カッシーナ</option>
                <option value="アルフレックス">アルフレックス</option>
                <option value="大塚家具">大塚家具</option>
                <option value="KEIZO">KEIZO</option>
                <option value="Minotti">Minotti</option>
                <option value="ARC">ARC</option>
                <option value="ロジボン">ロジボン</option>
                <option value="その他">その他</option>
              </select>
            </div>
            <div class="flex items-end">
              <button id="createShiftBtn" class="w-full bg-blue-500 hover:bg-blue-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
                <i class="fas fa-plus mr-2"></i>
                シフト登録
              </button>
            </div>
          </div>
          
          <div class="flex items-center space-x-4">
            <label class="flex items-center">
              <input type="checkbox" id="shiftDriverCheck" class="mr-2">
              <span class="text-sm">ドライバー担当</span>
            </label>
            <label class="flex items-center">
              <input type="checkbox" id="shiftScCheck" class="mr-2">
              <span class="text-sm">SC担当</span>
            </label>
          </div>
        </div>

        <div class="bg-gray-50 rounded-lg p-4">
          <h3 class="text-lg font-medium text-gray-800 mb-4">
            <i class="fas fa-calendar-alt mr-2"></i>
            ${this.currentMonth} シフト一覧
          </h3>
          <div class="overflow-x-auto">
            <table class="min-w-full bg-white rounded-lg">
              <thead class="bg-gray-100">
                <tr>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">日付</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">社員名</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">シフト種別</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">クライアント</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">役割</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">操作</th>
                </tr>
              </thead>
              <tbody id="shiftsTableBody" class="divide-y divide-gray-200">
                ${this.renderShiftsRows()}
              </tbody>
            </table>
          </div>
        </div>
      `;

      // イベントリスナーを追加
      document.getElementById('shiftMonth').addEventListener('change', (e) => {
        this.currentMonth = e.target.value;
        this.loadShiftsData();
      });

      document.getElementById('createShiftBtn').addEventListener('click', () => {
        this.createShift();
      });

    } catch (error) {
      console.error('シフトデータ読み込みエラー:', error);
      shiftsContent.innerHTML = `
        <div class="text-center text-red-500 py-8">
          <i class="fas fa-exclamation-triangle text-4xl mb-4"></i>
          <p>シフトデータの読み込みに失敗しました</p>
        </div>
      `;
    }
  }

  renderShiftsRows() {
    if (!this.shifts || this.shifts.length === 0) {
      return '<tr><td colspan="6" class="px-4 py-8 text-center text-gray-500">シフトデータがありません</td></tr>';
    }

    return this.shifts.map(shift => {
      const shiftTypeText = shift.shift_type === 'work' ? '勤務' : 
                           shift.shift_type === 'rest' ? '休日' : '有給';
      const shiftTypeColor = shift.shift_type === 'work' ? 'text-green-600' : 
                            shift.shift_type === 'rest' ? 'text-blue-600' : 'text-purple-600';
      
      const roles = [];
      if (shift.is_driver) roles.push('ドライバー');
      if (shift.is_sc) roles.push('SC');
      const roleText = roles.length > 0 ? roles.join(', ') : '-';

      return `
        <tr class="hover:bg-gray-50">
          <td class="px-4 py-3 text-sm text-gray-900">${shift.date}</td>
          <td class="px-4 py-3 text-sm font-medium text-gray-900">${shift.employee_name}</td>
          <td class="px-4 py-3 text-sm ${shiftTypeColor} font-medium">${shiftTypeText}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${shift.client_name || '-'}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${roleText}</td>
          <td class="px-4 py-3 text-sm">
            <button onclick="attendanceSystem.deleteShift(${shift.id})" 
                    class="text-red-600 hover:text-red-800 text-xs">
              <i class="fas fa-trash mr-1"></i>削除
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  async createShift() {
    const employeeId = document.getElementById('shiftEmployeeSelect').value;
    const date = document.getElementById('shiftDate').value;
    const shiftType = document.getElementById('shiftType').value;
    const clientName = document.getElementById('shiftClient').value;
    const isDriver = document.getElementById('shiftDriverCheck').checked;
    const isSc = document.getElementById('shiftScCheck').checked;

    if (!employeeId || !date) {
      this.showMessage('社員と日付を選択してください', 'warning');
      return;
    }

    try {
      const response = await axios.post('/api/shifts', {
        employee_id: employeeId,
        date: date,
        shift_type: shiftType,
        client_name: clientName,
        is_driver: isDriver,
        is_sc: isSc
      });

      this.showMessage(response.data.message, 'success');
      await this.loadShiftsData();

      // フォームリセット
      document.getElementById('shiftDate').value = '';
      document.getElementById('shiftClient').value = '';
      document.getElementById('shiftDriverCheck').checked = false;
      document.getElementById('shiftScCheck').checked = false;

    } catch (error) {
      const message = error.response?.data?.error || 'シフト作成に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  // 有給管理機能の完全実装
  async loadPaidLeavesData() {
    const paidLeavesContent = document.getElementById('paidLeavesContent');
    if (!paidLeavesContent) return;

    if (!this.selectedEmployeeId) {
      paidLeavesContent.innerHTML = `
        <div class="text-center text-gray-500 py-8">
          <i class="fas fa-user-check text-4xl mb-4"></i>
          <p>社員を選択してください</p>
        </div>
      `;
      return;
    }

    try {
      const currentYear = new Date().getFullYear();
      const response = await axios.get(`/api/paid-leaves/${this.selectedEmployeeId}?year=${currentYear}`);
      this.paidLeaves = response.data.paid_leaves;

      // 業務制約も取得
      const constraintsResponse = await axios.get(`/api/business-constraints/${this.selectedEmployeeId}`);
      const paidLeaveConstraints = constraintsResponse.data.constraints.paid_leaves;

      paidLeavesContent.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- 有給申請フォーム -->
          <div class="bg-white rounded-lg border p-6">
            <h3 class="text-lg font-medium text-gray-800 mb-4">
              <i class="fas fa-calendar-plus mr-2"></i>
              有給申請
            </h3>
            
            <div class="space-y-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-2">申請日</label>
                <input type="date" id="paidLeaveDate" 
                       class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
              </div>
              
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-2">理由</label>
                <textarea id="paidLeaveReason" rows="3" 
                          class="w-full p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
                          placeholder="有給取得理由を入力してください"></textarea>
              </div>
              
              <button id="submitPaidLeaveBtn" 
                      class="w-full bg-green-500 hover:bg-green-600 text-white py-3 px-4 rounded-md font-medium transition-colors">
                <i class="fas fa-paper-plane mr-2"></i>
                有給申請
              </button>
            </div>
          </div>

          <!-- 有給取得状況 -->
          <div class="bg-white rounded-lg border p-6">
            <h3 class="text-lg font-medium text-gray-800 mb-4">
              <i class="fas fa-chart-pie mr-2"></i>
              ${currentYear}年度 有給取得状況
            </h3>
            
            <div class="space-y-4">
              <div class="bg-blue-50 p-4 rounded-lg">
                <div class="flex justify-between items-center">
                  <span class="text-sm text-gray-600">取得済み</span>
                  <span class="text-2xl font-bold text-blue-600">${paidLeaveConstraints.taken}日</span>
                </div>
              </div>
              
              <div class="bg-green-50 p-4 rounded-lg">
                <div class="flex justify-between items-center">
                  <span class="text-sm text-gray-600">残り</span>
                  <span class="text-2xl font-bold text-green-600">${paidLeaveConstraints.remaining}日</span>
                </div>
              </div>
              
              <div class="bg-yellow-50 p-4 rounded-lg">
                <div class="flex justify-between items-center">
                  <span class="text-sm text-gray-600">年間目標</span>
                  <span class="text-2xl font-bold text-yellow-600">5日</span>
                </div>
              </div>
              
              <div class="text-center text-sm text-gray-600 mt-4">
                ${paidLeaveConstraints.message}
              </div>
            </div>
          </div>
        </div>

        <!-- 有給申請履歴 -->
        <div class="mt-6 bg-white rounded-lg border p-6">
          <h3 class="text-lg font-medium text-gray-800 mb-4">
            <i class="fas fa-history mr-2"></i>
            有給申請履歴
          </h3>
          
          <div class="overflow-x-auto">
            <table class="min-w-full">
              <thead class="bg-gray-100">
                <tr>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">申請日</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">取得予定日</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">理由</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">状態</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">承認日</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-200">
                ${this.renderPaidLeavesRows()}
              </tbody>
            </table>
          </div>
        </div>
      `;

      // イベントリスナーを追加
      document.getElementById('submitPaidLeaveBtn').addEventListener('click', () => {
        this.submitPaidLeaveRequest();
      });

    } catch (error) {
      console.error('有給データ読み込みエラー:', error);
      paidLeavesContent.innerHTML = `
        <div class="text-center text-red-500 py-8">
          <i class="fas fa-exclamation-triangle text-4xl mb-4"></i>
          <p>有給データの読み込みに失敗しました</p>
        </div>
      `;
    }
  }

  renderPaidLeavesRows() {
    if (!this.paidLeaves || this.paidLeaves.length === 0) {
      return '<tr><td colspan="5" class="px-4 py-8 text-center text-gray-500">有給申請履歴がありません</td></tr>';
    }

    return this.paidLeaves.map(leave => {
      const statusText = leave.approved ? '承認済み' : leave.approved === false ? '却下' : '申請中';
      const statusColor = leave.approved ? 'text-green-600' : leave.approved === false ? 'text-red-600' : 'text-yellow-600';
      const statusBg = leave.approved ? 'bg-green-100' : leave.approved === false ? 'bg-red-100' : 'bg-yellow-100';
      
      const approvedDate = leave.approved_at ? new Date(leave.approved_at).toLocaleDateString('ja-JP') : '-';

      return `
        <tr class="hover:bg-gray-50">
          <td class="px-4 py-3 text-sm text-gray-900">${new Date(leave.created_at).toLocaleDateString('ja-JP')}</td>
          <td class="px-4 py-3 text-sm text-gray-900">${leave.leave_date}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${leave.reason}</td>
          <td class="px-4 py-3 text-sm">
            <span class="px-2 py-1 text-xs font-medium ${statusColor} ${statusBg} rounded-full">
              ${statusText}
            </span>
          </td>
          <td class="px-4 py-3 text-sm text-gray-700">${approvedDate}</td>
        </tr>
      `;
    }).join('');
  }

  async submitPaidLeaveRequest() {
    const leaveDate = document.getElementById('paidLeaveDate').value;
    const reason = document.getElementById('paidLeaveReason').value;

    if (!leaveDate || !reason.trim()) {
      this.showMessage('申請日と理由を入力してください', 'warning');
      return;
    }

    try {
      const response = await axios.post('/api/paid-leaves/request', {
        employee_id: this.selectedEmployeeId,
        leave_date: leaveDate,
        reason: reason
      });

      this.showMessage(response.data.message, 'success');
      await this.loadPaidLeavesData();

      // フォームリセット
      document.getElementById('paidLeaveDate').value = '';
      document.getElementById('paidLeaveReason').value = '';

    } catch (error) {
      const message = error.response?.data?.error || '有給申請に失敗しました';
      this.showMessage(message, 'error');
    }
  }

  // レポート機能の完全実装
  async loadReportsData() {
    const reportsContent = document.getElementById('reportsContent');
    if (!reportsContent) return;

    if (!this.selectedEmployeeId) {
      reportsContent.innerHTML = `
        <div class="text-center text-gray-500 py-8">
          <i class="fas fa-user-check text-4xl mb-4"></i>
          <p>社員を選択してください</p>
        </div>
      `;
      return;
    }

    try {
      const response = await axios.get(`/api/reports/monthly/${this.selectedEmployeeId}?month=${this.currentMonth}`);
      const report = response.data.report;
      
      reportsContent.innerHTML = `
        <div class="mb-6">
          <div class="flex flex-col md:flex-row justify-between items-center mb-4">
            <h3 class="text-lg font-medium text-gray-800">
              <i class="fas fa-chart-line mr-2"></i>
              ${report.month} 月次勤怠レポート
            </h3>
            <div class="mt-2 md:mt-0">
              <input type="month" id="reportMonth" value="${this.currentMonth}" 
                     class="p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          <div class="bg-blue-50 p-6 rounded-lg border">
            <div class="flex items-center">
              <i class="fas fa-calendar-check text-blue-600 text-3xl mr-4"></i>
              <div>
                <div class="text-3xl font-bold text-blue-600">${report.total_work_days}</div>
                <div class="text-sm text-gray-600">出勤日数</div>
              </div>
            </div>
          </div>
          
          <div class="bg-purple-50 p-6 rounded-lg border">
            <div class="flex items-center">
              <i class="fas fa-clock text-purple-600 text-3xl mr-4"></i>
              <div>
                <div class="text-3xl font-bold text-purple-600">${report.total_overtime_hours}h</div>
                <div class="text-sm text-gray-600">残業時間</div>
              </div>
            </div>
          </div>
          
          <div class="bg-indigo-50 p-6 rounded-lg border">
            <div class="flex items-center">
              <i class="fas fa-moon text-indigo-600 text-3xl mr-4"></i>
              <div>
                <div class="text-3xl font-bold text-indigo-600">${report.total_night_shift_hours}h</div>
                <div class="text-sm text-gray-600">深夜勤務時間</div>
              </div>
            </div>
          </div>
          
          <div class="bg-green-50 p-6 rounded-lg border">
            <div class="flex items-center">
              <i class="fas fa-umbrella-beach text-green-600 text-3xl mr-4"></i>
              <div>
                <div class="text-3xl font-bold text-green-600">${report.paid_leaves_taken}</div>
                <div class="text-sm text-gray-600">有給取得日数</div>
              </div>
            </div>
          </div>
        </div>

        <!-- 詳細勤怠記録 -->
        <div class="bg-white rounded-lg border p-6">
          <h4 class="text-lg font-medium text-gray-800 mb-4">
            <i class="fas fa-list mr-2"></i>
            詳細勤怠記録
          </h4>
          
          <div class="overflow-x-auto">
            <table class="min-w-full">
              <thead class="bg-gray-100">
                <tr>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">日付</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">出勤時間</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">退勤時間</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">休憩時間</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">残業時間</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">深夜時間</th>
                  <th class="px-4 py-2 text-left text-sm font-medium text-gray-700">場所</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-200">
                ${this.renderAttendanceRows(report.attendance_records)}
              </tbody>
            </table>
          </div>
        </div>
      `;

      // 月切り替えイベント
      document.getElementById('reportMonth').addEventListener('change', (e) => {
        this.currentMonth = e.target.value;
        this.loadReportsData();
      });

    } catch (error) {
      console.error('レポート読み込みエラー:', error);
      reportsContent.innerHTML = `
        <div class="text-center text-red-500 py-8">
          <i class="fas fa-exclamation-triangle text-4xl mb-4"></i>
          <p>レポートの読み込みに失敗しました</p>
        </div>
      `;
    }
  }

  renderAttendanceRows(records) {
    if (!records || records.length === 0) {
      return '<tr><td colspan="7" class="px-4 py-8 text-center text-gray-500">勤怠記録がありません</td></tr>';
    }

    return records.map(record => {
      const clockIn = record.clock_in_time ? 
        new Date(record.clock_in_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'}) : '-';
      const clockOut = record.clock_out_time ? 
        new Date(record.clock_out_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'}) : '-';
      const breakTime = record.break_minutes ? `${record.break_minutes}分` : '-';
      const overtime = record.overtime_minutes ? `${Math.round(record.overtime_minutes / 60 * 100) / 100}h` : '-';
      const nightShift = record.night_shift_minutes ? `${Math.round(record.night_shift_minutes / 60 * 100) / 100}h` : '-';
      const location = record.location || '-';

      return `
        <tr class="hover:bg-gray-50">
          <td class="px-4 py-3 text-sm text-gray-900">${record.date}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockIn}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockOut}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${breakTime}</td>
          <td class="px-4 py-3 text-sm text-purple-600 font-medium">${overtime}</td>
          <td class="px-4 py-3 text-sm text-indigo-600 font-medium">${nightShift}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${location}</td>
        </tr>
      `;
    }).join('');
  }

  showMessage(message, type = 'info') {
    const messageArea = document.getElementById('messageArea');
    if (!messageArea) return;
    
    const messageDiv = document.createElement('div');
    
    let bgColor, textColor, icon;
    switch (type) {
      case 'success':
        bgColor = 'bg-green-500';
        textColor = 'text-white';
        icon = 'fas fa-check-circle';
        break;
      case 'error':
        bgColor = 'bg-red-500';
        textColor = 'text-white';
        icon = 'fas fa-exclamation-circle';
        break;
      case 'warning':
        bgColor = 'bg-yellow-500';
        textColor = 'text-white';
        icon = 'fas fa-exclamation-triangle';
        break;
      default:
        bgColor = 'bg-blue-500';
        textColor = 'text-white';
        icon = 'fas fa-info-circle';
    }
    
    messageDiv.className = `${bgColor} ${textColor} px-4 py-3 rounded-md shadow-lg mb-2 flex items-center transition-opacity`;
    messageDiv.innerHTML = `
      <i class="${icon} mr-2"></i>
      <span>${message}</span>
    `;
    
    messageArea.appendChild(messageDiv);
    
    // 3秒後にメッセージを削除
    setTimeout(() => {
      messageDiv.style.opacity = '0';
      setTimeout(() => {
        if (messageDiv.parentNode) {
          messageDiv.parentNode.removeChild(messageDiv);
        }
      }, 300);
    }, 3000);
  }
}

// グローバル変数として設定
let attendanceSystem;

// DOMが読み込まれたら初期化
document.addEventListener('DOMContentLoaded', () => {
  attendanceSystem = new AttendanceSystemFull();
});