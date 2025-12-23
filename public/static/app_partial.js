// 勤怠管理システム 拡張版フロントエンド JavaScript

class AttendanceSystemExtended {
  constructor() {
    this.selectedEmployeeId = null;
    this.employees = [];
    this.currentTab = 'attendance';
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
        is_holiday_work: isHolidayWork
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
        employee_id: this.selectedEmployeeId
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
        employee_id: this.selectedEmployeeId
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
        employee_id: this.selectedEmployeeId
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

  async loadShiftsData() {
    // シフト管理データの読み込み
    const shiftsContent = document.getElementById('shiftsContent');
    if (shiftsContent) {
      shiftsContent.innerHTML = `
        <div class="text-center text-gray-500 py-8">
          <i class="fas fa-calendar-alt text-4xl mb-4"></i>
          <p>シフト管理機能は開発中です</p>
          <p class="text-sm mt-2">連続勤務5日制限とクライアント台数連携を含む予定です</p>
        </div>
      `;
    }
  }

  async loadPaidLeavesData() {
    // 有給管理データの読み込み
    const paidLeavesContent = document.getElementById('paidLeavesContent');
    if (paidLeavesContent) {
      paidLeavesContent.innerHTML = `
        <div class="text-center text-gray-500 py-8">
          <i class="fas fa-umbrella-beach text-4xl mb-4"></i>
          <p>有給管理機能は開発中です</p>
          <p class="text-sm mt-2">年5日制限と申請・承認フローを含む予定です</p>
        </div>
      `;
    }
  }

  async loadReportsData() {
    // レポートデータの読み込み
    const reportsContent = document.getElementById('reportsContent');
    if (reportsContent) {
      if (!this.selectedEmployeeId) {
        reportsContent.innerHTML = `
          <div class="text-center text-gray-500 py-8">
            <i class="fas fa-chart-bar text-4xl mb-4"></i>
            <p>社員を選択してください</p>
          </div>
        `;
        return;
      }

      try {
        const response = await axios.get(`/api/reports/monthly/${this.selectedEmployeeId}`);
        const report = response.data.report;
        
        reportsContent.innerHTML = `
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div class="bg-blue-50 p-4 rounded-lg">
              <div class="flex items-center">
                <i class="fas fa-calendar-check text-blue-600 text-2xl mr-3"></i>
                <div>
                  <div class="text-2xl font-bold text-blue-600">${report.total_work_days}</div>
                  <div class="text-sm text-gray-600">出勤日数</div>
                </div>
              </div>
            </div>
            <div class="bg-purple-50 p-4 rounded-lg">
              <div class="flex items-center">
                <i class="fas fa-clock text-purple-600 text-2xl mr-3"></i>
                <div>
                  <div class="text-2xl font-bold text-purple-600">${report.total_overtime_hours}h</div>
                  <div class="text-sm text-gray-600">残業時間</div>
                </div>
              </div>
            </div>
            <div class="bg-indigo-50 p-4 rounded-lg">
              <div class="flex items-center">
                <i class="fas fa-moon text-indigo-600 text-2xl mr-3"></i>
                <div>
                  <div class="text-2xl font-bold text-indigo-600">${report.total_night_shift_hours}h</div>
                  <div class="text-sm text-gray-600">深夜勤務</div>
                </div>
              </div>
            </div>
            <div class="bg-green-50 p-4 rounded-lg">
              <div class="flex items-center">
                <i class="fas fa-umbrella-beach text-green-600 text-2xl mr-3"></i>
                <div>
                  <div class="text-2xl font-bold text-green-600">${report.paid_leaves_taken}</div>
                  <div class="text-sm text-gray-600">有給取得日数</div>
                </div>
              </div>
            </div>
          </div>
          <div class="text-center text-gray-500">
            <p class="text-sm">詳細レポート機能は今後実装予定です</p>
          </div>
        `;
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

// DOMが読み込まれたら初期化
document.addEventListener('DOMContentLoaded', () => {
  new AttendanceSystemExtended();
});