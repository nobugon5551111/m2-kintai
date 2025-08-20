// 勤怠管理システム フロントエンド JavaScript

class AttendanceSystem {
  constructor() {
    this.selectedEmployeeId = null;
    this.employees = [];
    this.init();
  }

  async init() {
    try {
      await this.loadEmployees();
      this.bindEvents();
      await this.loadAllEmployeesTodayStatus();
      
      // 5分間隔で全社員の状況を更新
      setInterval(() => {
        this.loadAllEmployeesTodayStatus();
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
      employeeSelect.innerHTML = '<option value="">社員を選択してください</option>';
      
      this.employees.forEach(employee => {
        const option = document.createElement('option');
        option.value = employee.id;
        option.textContent = `${employee.name} ${employee.driver_capable ? '(ドライバー可)' : ''} ${employee.sc_capable ? '(SC可)' : ''}`;
        employeeSelect.appendChild(option);
      });
      
    } catch (error) {
      console.error('社員データ読み込みエラー:', error);
      this.showMessage('社員データの読み込みに失敗しました', 'error');
    }
  }

  bindEvents() {
    // 社員選択変更
    document.getElementById('employeeSelect').addEventListener('change', (e) => {
      this.selectedEmployeeId = e.target.value;
      if (this.selectedEmployeeId) {
        this.loadTodayStatus();
      } else {
        document.getElementById('todayStatus').innerHTML = '社員を選択してください';
      }
    });

    // 打刻ボタン
    document.getElementById('clockInBtn').addEventListener('click', () => this.clockIn());
    document.getElementById('clockOutBtn').addEventListener('click', () => this.clockOut());
    document.getElementById('breakStartBtn').addEventListener('click', () => this.breakStart());
    document.getElementById('breakEndBtn').addEventListener('click', () => this.breakEnd());
  }

  async clockIn() {
    if (!this.selectedEmployeeId) {
      this.showMessage('社員を選択してください', 'warning');
      return;
    }

    const location = document.getElementById('locationSelect').value;
    
    try {
      const response = await axios.post('/api/attendance/clock-in', {
        employee_id: this.selectedEmployeeId,
        location: location
      });
      
      this.showMessage(response.data.message, 'success');
      await this.loadTodayStatus();
      await this.loadAllEmployeesTodayStatus();
      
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
      
      this.showMessage(response.data.message, 'success');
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
        statusHtml += `<p><span class="font-medium text-green-600">出勤:</span> ${clockInTime} (${todayRecord.location})</p>`;
      }
      
      if (todayRecord.clock_out_time) {
        const clockOutTime = new Date(todayRecord.clock_out_time).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        statusHtml += `<p><span class="font-medium text-red-600">退勤:</span> ${clockOutTime}</p>`;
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
        const status = this.getEmployeeStatus(employee);
        
        row.innerHTML = `
          <td class="px-4 py-3 text-sm text-gray-900 font-medium">${employee.name}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockInTime}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${clockOutTime}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${breakStatus}</td>
          <td class="px-4 py-3 text-sm text-gray-700">${location}</td>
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

  showMessage(message, type = 'info') {
    const messageArea = document.getElementById('messageArea');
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
  new AttendanceSystem();
});