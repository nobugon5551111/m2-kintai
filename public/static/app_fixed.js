// 勤怠管理システム - 修正版
class AttendanceApp {
    constructor() {
        this.currentDate = new Date();
        this.employees = [];
        this.selectedEmployeeId = null;
        this.currentMonth = this.formatMonth(this.currentDate);
        this.currentYear = this.currentDate.getFullYear();
        
        this.init();
    }

    async init() {
        try {
            console.log('App initialization started...');
            
            // 基本的な要素の存在確認
            const appContainer = document.body;
            if (!appContainer) {
                throw new Error('Body element not found');
            }
            
            console.log('Loading employees...');
            await this.loadEmployees();
            
            console.log('Setting up event listeners...');
            this.setupEventListeners();
            
            console.log('Showing initial tab...');
            this.showInitialTab();
            
            console.log('App initialized successfully!');
        } catch (error) {
            console.error('初期化エラー:', error);
            this.showInitializationError(error);
        }
    }

    showInitializationError(error) {
        const body = document.body;
        const errorDiv = document.createElement('div');
        errorDiv.className = 'container mx-auto px-4 py-8 text-center';
        errorDiv.innerHTML = `
            <div class="bg-red-50 border border-red-200 rounded-lg p-6 max-w-md mx-auto">
                <h2 class="text-2xl font-bold text-red-600 mb-4">
                    <i class="fas fa-exclamation-triangle mr-2"></i>
                    システム初期化エラー
                </h2>
                <p class="text-gray-600 mb-4">アプリケーションの初期化に失敗しました。</p>
                <p class="text-sm text-red-600 mb-4">${error.message}</p>
                <button onclick="location.reload()" class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                    <i class="fas fa-refresh mr-2"></i>
                    再読み込み
                </button>
            </div>
        `;
        
        // 既存コンテンツを置き換え
        const main = body.querySelector('main');
        if (main) {
            main.innerHTML = '';
            main.appendChild(errorDiv);
        } else {
            body.appendChild(errorDiv);
        }
    }

    async loadEmployees() {
        try {
            console.log('Fetching employees from /api/employees...');
            const response = await axios.get('/api/employees');
            console.log('Employees response:', response.data);
            this.employees = response.data.employees || [];
            console.log('Loaded employees:', this.employees.length);
            this.updateEmployeeSelect();
        } catch (error) {
            console.error('従業員データ取得エラー:', error);
            throw new Error(`従業員データの取得に失敗しました: ${error.message}`);
        }
    }

    updateEmployeeSelect() {
        const employeeSelect = document.getElementById('employeeSelect');
        if (employeeSelect) {
            employeeSelect.innerHTML = '<option value="">社員を選択してください</option>';
            this.employees.forEach(emp => {
                const option = document.createElement('option');
                option.value = emp.id;
                option.textContent = emp.name;
                employeeSelect.appendChild(option);
            });
        }
    }

    setupEventListeners() {
        // タブ切り替えボタン
        const tabButtons = document.querySelectorAll('.tab-button');
        tabButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                const tabId = e.target.id;
                console.log('Tab clicked:', tabId);
                this.switchTab(tabId);
            });
        });

        // 社員選択
        const employeeSelect = document.getElementById('employeeSelect');
        if (employeeSelect) {
            employeeSelect.addEventListener('change', (e) => {
                this.selectedEmployeeId = e.target.value ? parseInt(e.target.value) : null;
                console.log('Employee selected:', this.selectedEmployeeId);
                if (this.selectedEmployeeId) {
                    this.loadConstraints();
                } else {
                    this.hideConstraints();
                }
            });
        }

        // 出勤・退勤ボタン
        const clockInBtn = document.getElementById('clockInBtn');
        const clockOutBtn = document.getElementById('clockOutBtn');
        
        if (clockInBtn) {
            clockInBtn.addEventListener('click', () => this.handleClockIn());
        }
        
        if (clockOutBtn) {
            clockOutBtn.addEventListener('click', () => this.handleClockOut());
        }

        // 休憩ボタン
        const breakStartBtn = document.getElementById('breakStartBtn');
        const breakEndBtn = document.getElementById('breakEndBtn');
        
        if (breakStartBtn) {
            breakStartBtn.addEventListener('click', () => this.handleBreakStart());
        }
        
        if (breakEndBtn) {
            breakEndBtn.addEventListener('click', () => this.handleBreakEnd());
        }

        // 管理機能ボタン
        this.setupAdminEventListeners();
    }

    switchTab(tabId) {
        // すべてのタブボタンを非アクティブに
        document.querySelectorAll('.tab-button').forEach(btn => {
            btn.classList.remove('active', 'text-blue-600', 'bg-blue-50');
            btn.classList.add('text-gray-500');
        });

        // すべてのタブコンテンツを非表示に
        document.querySelectorAll('.tab-content').forEach(content => {
            content.style.display = 'none';
        });

        // クリックされたタブボタンをアクティブに
        const activeBtn = document.getElementById(tabId);
        if (activeBtn) {
            activeBtn.classList.add('active', 'text-blue-600', 'bg-blue-50');
            activeBtn.classList.remove('text-gray-500');
        }

        // 対応するタブコンテンツを表示
        let contentId;
        switch (tabId) {
            case 'tabAttendance':
                contentId = 'tabContentAttendance';
                this.loadAttendanceRecords();
                break;
            case 'tabShifts':
                contentId = 'tabContentShifts';
                this.loadShiftsData();
                break;
            case 'tabPaidLeaves':
                contentId = 'tabContentPaidLeaves';
                this.loadPaidLeavesData();
                break;
            case 'tabReports':
                contentId = 'tabContentReports';
                this.loadReportsData();
                break;
            case 'tabAdmin':
                contentId = 'tabContentAdmin';
                this.loadAdminData();
                break;
        }

        const activeContent = document.getElementById(contentId);
        if (activeContent) {
            activeContent.style.display = 'block';
        }
    }

    showInitialTab() {
        // デフォルトで出退勤管理タブを表示
        this.switchTab('tabAttendance');
        
        // 30秒ごとに今日の状況を自動更新
        setInterval(() => {
            if (this.currentTab === 'tabAttendance') {
                this.loadAttendanceRecords();
            }
        }, 30000);
    }

    async loadConstraints() {
        if (!this.selectedEmployeeId) return;

        try {
            const response = await axios.get(`/api/business-constraints/${this.selectedEmployeeId}`);
            const constraints = response.data;
            this.displayConstraints(constraints);
        } catch (error) {
            console.error('制約データ取得エラー:', error);
            this.hideConstraints();
        }
    }

    displayConstraints(constraints) {
        const constraintsSection = document.getElementById('constraintsSection');
        const constraintsContent = document.getElementById('constraintsContent');
        
        if (constraintsSection && constraintsContent) {
            constraintsSection.style.display = 'block';
            
            const html = `
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div class="p-4 border rounded-lg ${this.getConstraintClass(constraints.consecutive_work_days.status)}">
                        <h3 class="font-semibold mb-2">連続勤務制限</h3>
                        <p class="text-sm mb-2">${constraints.consecutive_work_days.message}</p>
                        <div class="text-lg font-bold">
                            ${constraints.consecutive_work_days.current}/${constraints.consecutive_work_days.limit}日
                        </div>
                    </div>
                    <div class="p-4 border rounded-lg ${this.getConstraintClass(constraints.monthly_rest_days.status)}">
                        <h3 class="font-semibold mb-2">月間休日</h3>
                        <p class="text-sm mb-2">${constraints.monthly_rest_days.message}</p>
                        <div class="text-lg font-bold">
                            ${constraints.monthly_rest_days.current_rest_days}日休日
                        </div>
                    </div>
                    <div class="p-4 border rounded-lg ${this.getConstraintClass(constraints.paid_leaves.status)}">
                        <h3 class="font-semibold mb-2">有給取得</h3>
                        <p class="text-sm mb-2">${constraints.paid_leaves.message}</p>
                        <div class="text-lg font-bold">
                            ${constraints.paid_leaves.taken}/${constraints.paid_leaves.annual_target}日
                        </div>
                    </div>
                </div>
            `;
            
            constraintsContent.innerHTML = html;
        }
    }

    getConstraintClass(status) {
        switch (status) {
            case 'violation':
                return 'bg-red-50 border-red-200';
            case 'warning':
                return 'bg-yellow-50 border-yellow-200';
            default:
                return 'bg-green-50 border-green-200';
        }
    }

    hideConstraints() {
        const constraintsSection = document.getElementById('constraintsSection');
        if (constraintsSection) {
            constraintsSection.style.display = 'none';
        }
    }

    async handleClockIn() {
        if (!this.selectedEmployeeId) {
            this.showError('社員を選択してください');
            return;
        }

        try {
            const response = await axios.post('/api/attendance/clock-in', {
                employee_id: this.selectedEmployeeId,
                location: 'オフィス',
                is_holiday_work: false
            });

            if (response.data.warning) {
                this.showWarning(response.data.message);
            } else {
                this.showSuccess(response.data.message);
            }

            this.loadConstraints();
            this.loadAttendanceRecords();
        } catch (error) {
            console.error('出勤打刻エラー:', error);
            const message = error.response?.data?.error || '出勤打刻に失敗しました';
            this.showError(message);
        }
    }

    async handleClockOut() {
        if (!this.selectedEmployeeId) {
            this.showError('社員を選択してください');
            return;
        }

        try {
            const response = await axios.post('/api/attendance/clock-out', {
                employee_id: this.selectedEmployeeId,
                location: 'オフィス'
            });

            this.showSuccess(response.data.message);
            this.loadConstraints();
            this.loadAttendanceRecords();
        } catch (error) {
            console.error('退勤打刻エラー:', error);
            const message = error.response?.data?.error || '退勤打刻に失敗しました';
            this.showError(message);
        }
    }

    async handleBreakStart() {
        if (!this.selectedEmployeeId) {
            this.showError('社員を選択してください');
            return;
        }

        try {
            const response = await axios.post('/api/attendance/break-start', {
                employee_id: this.selectedEmployeeId,
                location: 'オフィス'
            });

            this.showSuccess(response.data.message);
            this.loadConstraints();
            this.loadAttendanceRecords();
        } catch (error) {
            console.error('休憩開始打刻エラー:', error);
            const message = error.response?.data?.error || '休憩開始打刻に失敗しました';
            this.showError(message);
        }
    }

    async handleBreakEnd() {
        if (!this.selectedEmployeeId) {
            this.showError('社員を選択してください');
            return;
        }

        try {
            const response = await axios.post('/api/attendance/break-end', {
                employee_id: this.selectedEmployeeId,
                location: 'オフィス'
            });

            this.showSuccess(response.data.message + ` (休憩時間: ${response.data.break_minutes}分)`);
            this.loadConstraints();
            this.loadAttendanceRecords();
        } catch (error) {
            console.error('休憩終了打刻エラー:', error);
            const message = error.response?.data?.error || '休憩終了打刻に失敗しました';
            this.showError(message);
        }
    }

    async loadAttendanceRecords() {
        try {
            // 今日の全社員状況と月次記録を並行取得
            const [todayResponse, monthlyResponse] = await Promise.all([
                axios.get('/api/attendance/today/all'),
                axios.get(`/api/attendance?month=${this.currentMonth}`)
            ]);
            
            const todayAttendance = todayResponse.data.today_attendance || [];
            const monthlyRecords = monthlyResponse.data.records || [];
            
            this.renderTodayStatus(todayAttendance);
            this.renderMonthlyRecords(monthlyRecords);
        } catch (error) {
            console.error('勤怠記録取得エラー:', error);
            this.showError('勤怠記録の取得に失敗しました');
        }
    }

    renderTodayStatus(todayAttendance) {
        const todayStatusContainer = document.getElementById('todayStatus');
        if (!todayStatusContainer) return;

        const today = new Date().toLocaleDateString('ja-JP', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long'
        });

        const html = `
            <div class="bg-white rounded-lg shadow-md p-6 mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">📅 ${today} - 全社員出勤状況</h3>
                    <button onclick="app.loadAttendanceRecords()" class="px-3 py-1 bg-blue-600 text-white rounded text-sm hover:bg-blue-700">
                        <i class="fas fa-sync-alt mr-1"></i>
                        更新
                    </button>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    ${todayAttendance.map(emp => {
                        const status = this.getEmployeeStatus(emp);
                        return `
                            <div class="bg-white border rounded-lg p-4 ${status.borderColor}">
                                <div class="flex items-center justify-between mb-2">
                                    <h4 class="font-semibold text-gray-800">${emp.name}</h4>
                                    <span class="px-2 py-1 text-xs rounded ${status.statusColor}">
                                        ${status.statusText}
                                    </span>
                                </div>
                                <div class="text-sm text-gray-600 space-y-1">
                                    <div class="flex justify-between">
                                        <span>出勤:</span>
                                        <span class="font-medium">${emp.clock_in_time ? this.formatTime(emp.clock_in_time) : '-'}</span>
                                    </div>
                                    <div class="flex justify-between">
                                        <span>退勤:</span>
                                        <span class="font-medium">${emp.clock_out_time ? this.formatTime(emp.clock_out_time) : '-'}</span>
                                    </div>
                                    ${emp.location ? `
                                        <div class="flex justify-between">
                                            <span>場所:</span>
                                            <span class="font-medium">${emp.location}</span>
                                        </div>
                                    ` : ''}
                                    ${emp.break_start_time ? `
                                        <div class="flex justify-between text-yellow-600">
                                            <span>休憩:</span>
                                            <span class="font-medium">
                                                ${this.formatTime(emp.break_start_time)}${emp.break_end_time ? 
                                                    ` - ${this.formatTime(emp.break_end_time)} (${emp.break_minutes || 0}分)` : 
                                                    ' - 休憩中'
                                                }
                                            </span>
                                        </div>
                                    ` : ''}
                                    ${emp.overtime_minutes > 0 ? `
                                        <div class="flex justify-between text-orange-600">
                                            <span>残業:</span>
                                            <span class="font-medium">${this.formatMinutes(emp.overtime_minutes)}</span>
                                        </div>
                                    ` : ''}
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
        
        todayStatusContainer.innerHTML = html;
    }

    getEmployeeStatus(emp) {
        if (!emp.clock_in_time) {
            return {
                statusText: '未出勤',
                statusColor: 'bg-gray-100 text-gray-800',
                borderColor: 'border-gray-200'
            };
        } else if (emp.clock_in_time && emp.break_start_time && !emp.break_end_time) {
            return {
                statusText: '休憩中',
                statusColor: 'bg-yellow-100 text-yellow-800',
                borderColor: 'border-yellow-200'
            };
        } else if (emp.clock_in_time && !emp.clock_out_time) {
            return {
                statusText: '勤務中',
                statusColor: 'bg-green-100 text-green-800',
                borderColor: 'border-green-200'
            };
        } else if (emp.clock_in_time && emp.clock_out_time) {
            return {
                statusText: '退勤済み',
                statusColor: 'bg-blue-100 text-blue-800',
                borderColor: 'border-blue-200'
            };
        }
        return {
            statusText: '不明',
            statusColor: 'bg-gray-100 text-gray-800',
            borderColor: 'border-gray-200'
        };
    }

    formatTime(isoString) {
        const date = new Date(isoString);
        return date.toLocaleTimeString('ja-JP', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    renderMonthlyRecords(records) {
        const attendanceRecords = document.getElementById('attendanceRecords');
        if (!attendanceRecords) return;

        if (records.length === 0) {
            attendanceRecords.innerHTML = `
                <div class="bg-white rounded-lg p-6">
                    <h3 class="text-lg font-semibold mb-4">📊 ${this.currentMonth} 月次勤怠記録</h3>
                    <p class="text-gray-500 text-center py-4">勤怠記録がありません</p>
                </div>
            `;
        } else {
            const html = `
                <div class="bg-white rounded-lg p-6">
                    <h3 class="text-lg font-semibold mb-4">📊 ${this.currentMonth} 月次勤怠記録</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full border border-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-4 py-2 border-b text-left">日付</th>
                                    <th class="px-4 py-2 border-b text-left">従業員</th>
                                    <th class="px-4 py-2 border-b text-left">出勤時刻</th>
                                    <th class="px-4 py-2 border-b text-left">退勤時刻</th>
                                    <th class="px-4 py-2 border-b text-left">勤務時間</th>
                                    <th class="px-4 py-2 border-b text-left">残業時間</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${records.map(record => `
                                    <tr class="hover:bg-gray-50">
                                        <td class="px-4 py-2 border-b">${this.formatDate(record.date)}</td>
                                        <td class="px-4 py-2 border-b">${record.employee_name}</td>
                                        <td class="px-4 py-2 border-b">${record.start_time || '-'}</td>
                                        <td class="px-4 py-2 border-b">${record.end_time || '-'}</td>
                                        <td class="px-4 py-2 border-b">${this.formatMinutes(record.work_minutes)}</td>
                                        <td class="px-4 py-2 border-b">${this.formatMinutes(record.overtime_minutes)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
            attendanceRecords.innerHTML = html;
        }
    }

    async loadShiftsData() {
        try {
            const response = await axios.get(`/api/shifts?month=${this.currentMonth}`);
            const shifts = response.data.shifts || [];
            this.renderShiftsData(shifts);
        } catch (error) {
            console.error('シフトデータ取得エラー:', error);
            this.showError('シフトデータの取得に失敗しました');
        }
    }

    renderShiftsData(shifts) {
        const shiftsContent = document.getElementById('shiftsContent');
        if (!shiftsContent) return;

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">シフト管理 - ${this.currentMonth}</h3>
                    <div class="flex space-x-2">
                        <button onclick="app.changeMonth(-1)" class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            ← 前月
                        </button>
                        <button onclick="app.changeMonth(1)" class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            次月 →
                        </button>
                    </div>
                </div>

                <!-- シフト追加フォーム -->
                <form id="shiftForm" class="bg-gray-50 p-4 rounded-lg mb-6" onsubmit="app.handleShiftSubmit(event)">
                    <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                            <label class="block text-sm font-medium mb-1">従業員</label>
                            <select name="employee_id" class="w-full p-2 border rounded" required>
                                <option value="">選択してください</option>
                                ${this.employees.map(emp => `<option value="${emp.id}">${emp.name}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium mb-1">日付</label>
                            <input type="date" name="date" class="w-full p-2 border rounded" required>
                        </div>
                        <div>
                            <label class="block text-sm font-medium mb-1">開始時刻</label>
                            <input type="time" name="start_time" class="w-full p-2 border rounded" required>
                        </div>
                        <div>
                            <label class="block text-sm font-medium mb-1">終了時刻</label>
                            <input type="time" name="end_time" class="w-full p-2 border rounded" required>
                        </div>
                    </div>
                    <div class="mt-4">
                        <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                            シフトを追加
                        </button>
                    </div>
                </form>

                <!-- シフト一覧 -->
                <div class="overflow-x-auto">
                    <table class="min-w-full bg-white border border-gray-200">
                        <thead class="bg-gray-50">
                            <tr>
                                <th class="px-4 py-2 border-b text-left">日付</th>
                                <th class="px-4 py-2 border-b text-left">従業員</th>
                                <th class="px-4 py-2 border-b text-left">開始時刻</th>
                                <th class="px-4 py-2 border-b text-left">終了時刻</th>
                                <th class="px-4 py-2 border-b text-left">勤務時間</th>
                                <th class="px-4 py-2 border-b text-left">連続勤務</th>
                                <th class="px-4 py-2 border-b text-left">操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${shifts.length === 0 ? 
                                '<tr><td colspan="7" class="text-center py-4 text-gray-500">シフトデータがありません</td></tr>' :
                                shifts.map(shift => `
                                    <tr class="hover:bg-gray-50">
                                        <td class="px-4 py-2 border-b">${this.formatDate(shift.date)}</td>
                                        <td class="px-4 py-2 border-b">${shift.employee_name}</td>
                                        <td class="px-4 py-2 border-b">${shift.start_time}</td>
                                        <td class="px-4 py-2 border-b">${shift.end_time}</td>
                                        <td class="px-4 py-2 border-b">${shift.work_hours}時間</td>
                                        <td class="px-4 py-2 border-b">
                                            <span class="px-2 py-1 text-xs rounded ${shift.consecutive_days >= 5 ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}">
                                                ${shift.consecutive_days}日連続
                                            </span>
                                        </td>
                                        <td class="px-4 py-2 border-b">
                                            <button onclick="app.deleteShift(${shift.id})" class="text-red-600 hover:text-red-800 text-sm">
                                                削除
                                            </button>
                                        </td>
                                    </tr>
                                `).join('')
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        
        shiftsContent.innerHTML = html;
    }

    async handleShiftSubmit(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        try {
            const data = {
                employee_id: parseInt(formData.get('employee_id')),
                date: formData.get('date'),
                start_time: formData.get('start_time'),
                end_time: formData.get('end_time')
            };

            const response = await axios.post('/api/shifts', data);
            
            if (response.data.warning) {
                this.showWarning(response.data.warning);
            } else {
                this.showSuccess('シフトを追加しました');
            }
            
            e.target.reset();
            this.loadShiftsData();
        } catch (error) {
            console.error('シフト追加エラー:', error);
            if (error.response?.data?.error) {
                this.showError(error.response.data.error);
            } else {
                this.showError('シフトの追加に失敗しました');
            }
        }
    }

    async deleteShift(shiftId) {
        if (!confirm('このシフトを削除しますか？')) return;

        try {
            await axios.delete(`/api/shifts/${shiftId}`);
            this.showSuccess('シフトを削除しました');
            this.loadShiftsData();
        } catch (error) {
            console.error('シフト削除エラー:', error);
            this.showError('シフトの削除に失敗しました');
        }
    }

    async loadPaidLeavesData() {
        if (!this.selectedEmployeeId) {
            this.renderPaidLeavesData([], {});
            return;
        }

        try {
            const [leavesResponse, balanceResponse] = await Promise.all([
                axios.get(`/api/paid-leaves/${this.selectedEmployeeId}?year=${this.currentYear}`),
                axios.get(`/api/paid-leaves/${this.selectedEmployeeId}/balance?year=${this.currentYear}`)
            ]);

            const leaves = leavesResponse.data.leaves || [];
            const balance = balanceResponse.data || {};
            
            this.renderPaidLeavesData(leaves, balance);
        } catch (error) {
            console.error('有給データ取得エラー:', error);
            this.showError('有給データの取得に失敗しました');
        }
    }

    renderPaidLeavesData(leaves, balance) {
        const paidLeavesContent = document.getElementById('paidLeavesContent');
        if (!paidLeavesContent) return;

        const selectedEmployee = this.employees.find(emp => emp.id == this.selectedEmployeeId);

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">有給管理 - ${this.currentYear}年</h3>
                </div>

                <!-- 従業員選択 -->
                <div class="mb-6">
                    <label class="block text-sm font-medium mb-2">従業員を選択</label>
                    <select id="paidLeaveEmployeeSelect" class="w-full md:w-64 p-2 border rounded" onchange="app.onPaidLeaveEmployeeChange(event)">
                        <option value="">従業員を選択してください</option>
                        ${this.employees.map(emp => `
                            <option value="${emp.id}" ${emp.id == this.selectedEmployeeId ? 'selected' : ''}>
                                ${emp.name}
                            </option>
                        `).join('')}
                    </select>
                </div>

                ${this.selectedEmployeeId ? `
                    <!-- 有給残高表示 -->
                    <div class="bg-blue-50 p-4 rounded-lg mb-6">
                        <h4 class="font-semibold mb-2">${selectedEmployee?.name || ''}さんの有給状況</h4>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div class="text-center">
                                <div class="text-2xl font-bold text-blue-600">${balance.remaining || 5}</div>
                                <div class="text-sm text-gray-600">残り日数</div>
                            </div>
                            <div class="text-center">
                                <div class="text-2xl font-bold text-red-600">${balance.used || 0}</div>
                                <div class="text-sm text-gray-600">使用日数</div>
                            </div>
                            <div class="text-center">
                                <div class="text-2xl font-bold text-gray-600">${balance.total || 5}</div>
                                <div class="text-sm text-gray-600">年間付与日数</div>
                            </div>
                        </div>
                    </div>

                    <!-- 有給申請フォーム -->
                    <form id="paidLeaveForm" class="bg-gray-50 p-4 rounded-lg mb-6" onsubmit="app.handlePaidLeaveSubmit(event)">
                        <h4 class="font-semibold mb-4">有給申請</h4>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label class="block text-sm font-medium mb-1">開始日</label>
                                <input type="date" name="start_date" class="w-full p-2 border rounded" required>
                            </div>
                            <div>
                                <label class="block text-sm font-medium mb-1">終了日</label>
                                <input type="date" name="end_date" class="w-full p-2 border rounded" required>
                            </div>
                            <div>
                                <label class="block text-sm font-medium mb-1">理由</label>
                                <input type="text" name="reason" class="w-full p-2 border rounded" placeholder="申請理由">
                            </div>
                        </div>
                        <div class="mt-4">
                            <button type="submit" class="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
                                ${(balance.remaining || 5) === 0 ? 'disabled' : ''}>
                                有給を申請
                            </button>
                            ${(balance.remaining || 5) === 0 ? 
                                '<span class="ml-2 text-red-600 text-sm">有給日数が不足しています</span>' : ''
                            }
                        </div>
                    </form>

                    <!-- 有給履歴 -->
                    <div class="overflow-x-auto">
                        <table class="min-w-full bg-white border border-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-4 py-2 border-b text-left">申請日</th>
                                    <th class="px-4 py-2 border-b text-left">開始日</th>
                                    <th class="px-4 py-2 border-b text-left">終了日</th>
                                    <th class="px-4 py-2 border-b text-left">日数</th>
                                    <th class="px-4 py-2 border-b text-left">理由</th>
                                    <th class="px-4 py-2 border-b text-left">状態</th>
                                    <th class="px-4 py-2 border-b text-left">操作</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${leaves.length === 0 ? 
                                    '<tr><td colspan="7" class="text-center py-4 text-gray-500">有給申請履歴がありません</td></tr>' :
                                    leaves.map(leave => `
                                        <tr class="hover:bg-gray-50">
                                            <td class="px-4 py-2 border-b">${this.formatDate(leave.created_at)}</td>
                                            <td class="px-4 py-2 border-b">${this.formatDate(leave.start_date)}</td>
                                            <td class="px-4 py-2 border-b">${this.formatDate(leave.end_date)}</td>
                                            <td class="px-4 py-2 border-b">${leave.days}日</td>
                                            <td class="px-4 py-2 border-b">${leave.reason || ''}</td>
                                            <td class="px-4 py-2 border-b">
                                                <span class="px-2 py-1 text-xs rounded ${
                                                    leave.status === 'approved' ? 'bg-green-100 text-green-800' :
                                                    leave.status === 'rejected' ? 'bg-red-100 text-red-800' :
                                                    'bg-yellow-100 text-yellow-800'
                                                }">
                                                    ${
                                                        leave.status === 'approved' ? '承認済み' :
                                                        leave.status === 'rejected' ? '拒否' :
                                                        '申請中'
                                                    }
                                                </span>
                                            </td>
                                            <td class="px-4 py-2 border-b">
                                                ${leave.status === 'pending' ? 
                                                    `<button onclick="app.cancelPaidLeave(${leave.id})" class="text-red-600 hover:text-red-800 text-sm">取消</button>` :
                                                    '-'
                                                }
                                            </td>
                                        </tr>
                                    `).join('')
                                }
                            </tbody>
                        </table>
                    </div>
                ` : `
                    <div class="text-center py-8 text-gray-500">
                        <i class="fas fa-user-plus text-4xl mb-4"></i>
                        <p>従業員を選択してください</p>
                    </div>
                `}
            </div>
        `;
        
        paidLeavesContent.innerHTML = html;
    }

    onPaidLeaveEmployeeChange(e) {
        this.selectedEmployeeId = e.target.value ? parseInt(e.target.value) : null;
        this.loadPaidLeavesData();
    }

    async handlePaidLeaveSubmit(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        try {
            const data = {
                employee_id: this.selectedEmployeeId,
                start_date: formData.get('start_date'),
                end_date: formData.get('end_date'),
                reason: formData.get('reason') || ''
            };

            await axios.post('/api/paid-leaves', data);
            this.showSuccess('有給申請を送信しました');
            e.target.reset();
            this.loadPaidLeavesData();
        } catch (error) {
            console.error('有給申請エラー:', error);
            if (error.response?.data?.error) {
                this.showError(error.response.data.error);
            } else {
                this.showError('有給申請に失敗しました');
            }
        }
    }

    async cancelPaidLeave(leaveId) {
        if (!confirm('この有給申請を取り消しますか？')) return;

        try {
            await axios.delete(`/api/paid-leaves/${leaveId}`);
            this.showSuccess('有給申請を取り消しました');
            this.loadPaidLeavesData();
        } catch (error) {
            console.error('有給取消エラー:', error);
            this.showError('有給申請の取り消しに失敗しました');
        }
    }

    async loadReportsData() {
        if (!this.selectedEmployeeId) {
            this.renderReportsData({});
            return;
        }

        try {
            const response = await axios.get(`/api/reports/monthly/${this.selectedEmployeeId}?month=${this.currentMonth}`);
            const reportData = response.data || {};
            this.renderReportsData(reportData);
        } catch (error) {
            console.error('レポートデータ取得エラー:', error);
            this.showError('レポートデータの取得に失敗しました');
        }
    }

    renderReportsData(reportData) {
        const reportsContent = document.getElementById('reportsContent');
        if (!reportsContent) return;

        const selectedEmployee = this.employees.find(emp => emp.id == this.selectedEmployeeId);

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">月次レポート - ${this.currentMonth}</h3>
                    <div class="flex space-x-2">
                        <button onclick="app.changeMonth(-1)" class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            ← 前月
                        </button>
                        <button onclick="app.changeMonth(1)" class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            次月 →
                        </button>
                    </div>
                </div>

                <!-- 従業員選択 -->
                <div class="mb-6">
                    <label class="block text-sm font-medium mb-2">従業員を選択</label>
                    <select id="reportEmployeeSelect" class="w-full md:w-64 p-2 border rounded" onchange="app.onReportEmployeeChange(event)">
                        <option value="">従業員を選択してください</option>
                        ${this.employees.map(emp => `
                            <option value="${emp.id}" ${emp.id == this.selectedEmployeeId ? 'selected' : ''}>
                                ${emp.name}
                            </option>
                        `).join('')}
                    </select>
                </div>

                ${this.selectedEmployeeId && reportData.summary ? `
                    <!-- 統計サマリー -->
                    <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                        <div class="bg-blue-50 p-4 rounded-lg text-center">
                            <div class="text-2xl font-bold text-blue-600">${reportData.summary.total_work_days || 0}</div>
                            <div class="text-sm text-gray-600">出勤日数</div>
                        </div>
                        <div class="bg-green-50 p-4 rounded-lg text-center">
                            <div class="text-2xl font-bold text-green-600">${this.formatMinutes(reportData.summary.total_work_minutes || 0)}</div>
                            <div class="text-sm text-gray-600">総勤務時間</div>
                        </div>
                        <div class="bg-orange-50 p-4 rounded-lg text-center">
                            <div class="text-2xl font-bold text-orange-600">${this.formatMinutes(reportData.summary.total_overtime_minutes || 0)}</div>
                            <div class="text-sm text-gray-600">総残業時間</div>
                        </div>
                        <div class="bg-purple-50 p-4 rounded-lg text-center">
                            <div class="text-2xl font-bold text-purple-600">${reportData.summary.paid_leaves_used || 0}</div>
                            <div class="text-sm text-gray-600">有給使用日数</div>
                        </div>
                    </div>

                    <!-- 詳細レコード -->
                    <div class="bg-white rounded-lg border">
                        <div class="p-4 border-b">
                            <h4 class="font-semibold">詳細記録 - ${selectedEmployee?.name || ''}さん</h4>
                        </div>
                        <div class="overflow-x-auto">
                            <table class="min-w-full">
                                <thead class="bg-gray-50">
                                    <tr>
                                        <th class="px-4 py-2 border-b text-left">日付</th>
                                        <th class="px-4 py-2 border-b text-left">曜日</th>
                                        <th class="px-4 py-2 border-b text-left">出勤</th>
                                        <th class="px-4 py-2 border-b text-left">退勤</th>
                                        <th class="px-4 py-2 border-b text-left">休憩</th>
                                        <th class="px-4 py-2 border-b text-left">勤務時間</th>
                                        <th class="px-4 py-2 border-b text-left">残業</th>
                                        <th class="px-4 py-2 border-b text-left">備考</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${reportData.records && reportData.records.length > 0 ? 
                                        reportData.records.map(record => `
                                            <tr class="hover:bg-gray-50">
                                                <td class="px-4 py-2 border-b">${this.formatDate(record.date)}</td>
                                                <td class="px-4 py-2 border-b">${this.getDayOfWeek(record.date)}</td>
                                                <td class="px-4 py-2 border-b">${record.start_time || '-'}</td>
                                                <td class="px-4 py-2 border-b">${record.end_time || '-'}</td>
                                                <td class="px-4 py-2 border-b">${record.break_minutes || 0}分</td>
                                                <td class="px-4 py-2 border-b">${this.formatMinutes(record.work_minutes)}</td>
                                                <td class="px-4 py-2 border-b">${this.formatMinutes(record.overtime_minutes)}</td>
                                                <td class="px-4 py-2 border-b">${record.notes || ''}</td>
                                            </tr>
                                        `).join('') :
                                        '<tr><td colspan="8" class="text-center py-4 text-gray-500">データがありません</td></tr>'
                                    }
                                </tbody>
                            </table>
                        </div>
                    </div>
                ` : `
                    <div class="text-center py-8 text-gray-500">
                        <i class="fas fa-chart-bar text-4xl mb-4"></i>
                        <p>従業員を選択してください</p>
                    </div>
                `}
            </div>
        `;
        
        reportsContent.innerHTML = html;
    }

    onReportEmployeeChange(e) {
        this.selectedEmployeeId = e.target.value ? parseInt(e.target.value) : null;
        this.loadReportsData();
    }

    getDayOfWeek(dateString) {
        const date = new Date(dateString);
        const days = ['日', '月', '火', '水', '木', '金', '土'];
        return days[date.getDay()];
    }

    // 管理機能
    setupAdminEventListeners() {
        // バックアップボタン
        const backupAllBtn = document.getElementById('backupAllBtn');
        const backupEmployeesBtn = document.getElementById('backupEmployeesBtn');
        const backupAttendanceBtn = document.getElementById('backupAttendanceBtn');
        
        if (backupAllBtn) backupAllBtn.addEventListener('click', () => this.handleBackup('all'));
        if (backupEmployeesBtn) backupEmployeesBtn.addEventListener('click', () => this.handleBackup('employees'));
        if (backupAttendanceBtn) backupAttendanceBtn.addEventListener('click', () => this.handleBackup('attendance'));

        // インポート関連
        const selectFileBtn = document.getElementById('selectFileBtn');
        const importFileInput = document.getElementById('importFileInput');
        const importDataBtn = document.getElementById('importDataBtn');
        
        if (selectFileBtn && importFileInput) {
            selectFileBtn.addEventListener('click', () => importFileInput.click());
            importFileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        }
        if (importDataBtn) importDataBtn.addEventListener('click', () => this.handleImport());

        // リセットボタン
        const resetAttendanceBtn = document.getElementById('resetAttendanceBtn');
        const resetPaidLeavesBtn = document.getElementById('resetPaidLeavesBtn');
        const resetShiftsBtn = document.getElementById('resetShiftsBtn');
        
        if (resetAttendanceBtn) resetAttendanceBtn.addEventListener('click', () => this.handleReset('attendance'));
        if (resetPaidLeavesBtn) resetPaidLeavesBtn.addEventListener('click', () => this.handleReset('paid-leaves'));
        if (resetShiftsBtn) resetShiftsBtn.addEventListener('click', () => this.handleReset('shifts'));

        // システム情報更新
        const refreshInfoBtn = document.getElementById('refreshInfoBtn');
        if (refreshInfoBtn) refreshInfoBtn.addEventListener('click', () => this.loadSystemInfo());
    }

    async loadAdminData() {
        await this.loadSystemInfo();
    }

    async loadSystemInfo() {
        try {
            const response = await axios.get('/api/admin/stats');
            const stats = response.data;
            
            document.getElementById('employeeCount').textContent = `${stats.employees}名`;
            document.getElementById('attendanceCount').textContent = `${stats.attendance_records}件`;
            document.getElementById('paidLeaveCount').textContent = `${stats.paid_leaves}件`;
            document.getElementById('shiftCount').textContent = `${stats.shifts}件`;
        } catch (error) {
            console.error('システム情報取得エラー:', error);
            this.showError('システム情報の取得に失敗しました');
        }
    }

    async handleBackup(type) {
        try {
            const response = await axios.get(`/api/admin/backup/${type}`);
            const data = response.data;
            
            // ファイル名を生成
            const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
            const filename = `attendance_backup_${type}_${timestamp}.json`;
            
            // ダウンロード用のBlobを作成
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            
            // ダウンロードリンクを作成
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            this.showSuccess(`${type === 'all' ? '全データ' : type === 'employees' ? '従業員データ' : '勤怠データ'}のバックアップを作成しました`);
        } catch (error) {
            console.error('バックアップエラー:', error);
            this.showError('バックアップの作成に失敗しました');
        }
    }

    handleFileSelect(e) {
        const file = e.target.files[0];
        const importDataBtn = document.getElementById('importDataBtn');
        
        if (file && file.type === 'application/json') {
            importDataBtn.disabled = false;
            importDataBtn.textContent = `📁 ${file.name} をインポート`;
            this.selectedFile = file;
        } else {
            importDataBtn.disabled = true;
            importDataBtn.textContent = 'データをインポート';
            this.selectedFile = null;
            if (file) {
                this.showError('JSONファイルを選択してください');
            }
        }
    }

    async handleImport() {
        if (!this.selectedFile) {
            this.showError('ファイルが選択されていません');
            return;
        }

        try {
            const fileContent = await this.readFileAsText(this.selectedFile);
            const data = JSON.parse(fileContent);
            
            if (!confirm('データをインポートしますか？既存のデータが上書きされる可能性があります。')) {
                return;
            }

            const response = await axios.post('/api/admin/import', data);
            this.showSuccess(response.data.message);
            
            // ファイル選択をリセット
            document.getElementById('importFileInput').value = '';
            document.getElementById('importDataBtn').disabled = true;
            document.getElementById('importDataBtn').textContent = 'データをインポート';
            this.selectedFile = null;
            
            // システム情報を更新
            await this.loadSystemInfo();
            
        } catch (error) {
            console.error('インポートエラー:', error);
            if (error instanceof SyntaxError) {
                this.showError('無効なJSONファイルです');
            } else {
                this.showError('データのインポートに失敗しました');
            }
        }
    }

    readFileAsText(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = e => resolve(e.target.result);
            reader.onerror = e => reject(e);
            reader.readAsText(file);
        });
    }

    async handleReset(type) {
        const typeNames = {
            'attendance': '勤怠記録',
            'paid-leaves': '有給記録',
            'shifts': 'シフト記録'
        };
        
        const typeName = typeNames[type];
        
        if (!confirm(`⚠️ 警告: ${typeName}を全て削除します。この操作は元に戻せません。\n\n本当に実行しますか？`)) {
            return;
        }
        
        if (!confirm(`最終確認: ${typeName}を完全に削除しますか？`)) {
            return;
        }

        try {
            const response = await axios.post(`/api/admin/reset/${type}`);
            this.showSuccess(response.data.message);
            
            // システム情報を更新
            await this.loadSystemInfo();
            
            // 現在のタブのデータも更新
            if (this.currentTab === 'tabAttendance') {
                this.loadAttendanceRecords();
            }
            
        } catch (error) {
            console.error('リセットエラー:', error);
            this.showError(`${typeName}のリセットに失敗しました`);
        }
    }

    // ユーティリティ関数
    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('ja-JP', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    }

    formatMonth(date) {
        return date.toISOString().slice(0, 7); // YYYY-MM
    }

    formatMinutes(minutes) {
        if (!minutes) return '0時間0分';
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        return `${hours}時間${mins}分`;
    }

    // メッセージ表示
    showSuccess(message) {
        this.showMessage(message, 'success');
    }

    showError(message) {
        this.showMessage(message, 'error');
    }

    showWarning(message) {
        this.showMessage(message, 'warning');
    }

    changeMonth(delta) {
        const currentDate = new Date(this.currentMonth + '-01');
        currentDate.setMonth(currentDate.getMonth() + delta);
        this.currentMonth = this.formatMonth(currentDate);
        
        // 現在のタブに応じてデータを再読み込み
        const activeTab = document.querySelector('.tab-button.active');
        if (activeTab) {
            const tabId = activeTab.id;
            switch (tabId) {
                case 'tabAttendance':
                    this.loadAttendanceRecords();
                    break;
                case 'tabShifts':
                    this.loadShiftsData();
                    break;
                case 'tabReports':
                    this.loadReportsData();
                    break;
            }
        }
    }

    showMessage(message, type) {
        const colors = {
            success: 'bg-green-100 border-green-400 text-green-700',
            error: 'bg-red-100 border-red-400 text-red-700',
            warning: 'bg-yellow-100 border-yellow-400 text-yellow-700'
        };

        const messageEl = document.createElement('div');
        messageEl.className = `fixed top-4 right-4 px-4 py-3 border rounded z-50 ${colors[type]}`;
        messageEl.textContent = message;

        document.body.appendChild(messageEl);

        setTimeout(() => {
            messageEl.remove();
        }, 3000);
    }
}

// アプリケーション初期化
let app;

// Axiosとその他のライブラリがロードされるまで待つ
function waitForDependencies() {
    return new Promise((resolve) => {
        const checkDependencies = () => {
            if (typeof axios !== 'undefined') {
                resolve();
            } else {
                setTimeout(checkDependencies, 100);
            }
        };
        checkDependencies();
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    try {
        console.log('DOM loaded, waiting for dependencies...');
        await waitForDependencies();
        console.log('Dependencies loaded, initializing app...');
        app = new AttendanceApp();
    } catch (error) {
        console.error('App initialization error:', error);
        document.body.innerHTML = `
            <div class="container mx-auto px-4 py-8 text-center">
                <div class="bg-red-50 border border-red-200 rounded-lg p-6 max-w-md mx-auto">
                    <h2 class="text-2xl font-bold text-red-600 mb-4">システム初期化エラー</h2>
                    <p class="text-gray-600 mb-4">アプリケーションの初期化に失敗しました。</p>
                    <p class="text-sm text-red-600 mb-4">${error.message}</p>
                    <button onclick="location.reload()" class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                        再読み込み
                    </button>
                </div>
            </div>
        `;
    }
});