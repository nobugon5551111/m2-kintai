// 完全実装版：出勤管理システム フロントエンド
class AttendanceApp {
    constructor() {
        this.currentDate = new Date();
        this.currentTab = 'attendance';
        this.employees = [];
        this.selectedEmployeeId = null;
        this.currentMonth = this.formatMonth(this.currentDate);
        this.currentYear = this.currentDate.getFullYear();
        
        this.init();
    }

    async init() {
        try {
            console.log('Loading employees...');
            await this.loadEmployees();
            console.log('Setting up event listeners...');
            this.setupEventListeners();
            console.log('Showing attendance tab...');
            this.showTab('attendance');
            console.log('App initialized successfully!');
        } catch (error) {
            console.error('初期化エラー:', error);
            this.showError('システムの初期化に失敗しました: ' + error.message);
            
            // フォールバック表示
            const appContainer = document.getElementById('app');
            if (appContainer) {
                appContainer.innerHTML = `
                    <div class="text-center py-8">
                        <h2 class="text-2xl font-bold text-red-600 mb-4">初期化エラー</h2>
                        <p class="text-gray-600 mb-4">システムの初期化に失敗しました。</p>
                        <p class="text-sm text-red-600 mb-4">${error.message}</p>
                        <button onclick="location.reload()" class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                            再読み込み
                        </button>
                    </div>
                `;
            }
        }
    }

    async loadEmployees() {
        try {
            console.log('Fetching employees from /api/employees...');
            const response = await axios.get('/api/employees');
            console.log('Employees response:', response.data);
            this.employees = response.data.employees || [];
            console.log('Loaded employees:', this.employees.length);
            this.updateEmployeeSelects();
        } catch (error) {
            console.error('従業員データ取得エラー:', error);
            console.error('Error details:', {
                message: error.message,
                status: error.response?.status,
                statusText: error.response?.statusText,
                data: error.response?.data
            });
            throw new Error(`従業員データの取得に失敗しました: ${error.message}`);
        }
    }

    updateEmployeeSelects() {
        const selects = document.querySelectorAll('.employee-select');
        selects.forEach(select => {
            select.innerHTML = '<option value="">従業員を選択</option>';
            this.employees.forEach(emp => {
                const option = document.createElement('option');
                option.value = emp.id;
                option.textContent = emp.name;
                select.appendChild(option);
            });
        });
    }

    setupEventListeners() {
        // タブ切り替え
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.showTab(e.target.dataset.tab);
            });
        });

        // 勤怠記録フォーム
        const attendanceForm = document.getElementById('attendanceForm');
        if (attendanceForm) {
            attendanceForm.addEventListener('submit', (e) => this.handleAttendanceSubmit(e));
        }

        // シフト関連イベント
        const shiftForm = document.getElementById('shiftForm');
        if (shiftForm) {
            shiftForm.addEventListener('submit', (e) => this.handleShiftSubmit(e));
        }

        // 有給関連イベント
        const paidLeaveForm = document.getElementById('paidLeaveForm');
        if (paidLeaveForm) {
            paidLeaveForm.addEventListener('submit', (e) => this.handlePaidLeaveSubmit(e));
        }

        // 月切り替えボタン
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('prev-month')) {
                this.changeMonth(-1);
            } else if (e.target.classList.contains('next-month')) {
                this.changeMonth(1);
            }
        });
    }

    showTab(tabName) {
        this.currentTab = tabName;
        
        // タブボタンの状態更新
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('bg-blue-600', 'text-white');
            btn.classList.add('bg-gray-200', 'text-gray-700');
        });
        
        const activeBtn = document.querySelector(`[data-tab="${tabName}"]`);
        if (activeBtn) {
            activeBtn.classList.remove('bg-gray-200', 'text-gray-700');
            activeBtn.classList.add('bg-blue-600', 'text-white');
        }

        // コンテンツの切り替え
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.add('hidden');
        });
        
        const activeContent = document.getElementById(`${tabName}Tab`);
        if (activeContent) {
            activeContent.classList.remove('hidden');
        }

        // データの読み込み
        switch (tabName) {
            case 'attendance':
                this.loadAttendanceData();
                break;
            case 'shifts':
                this.loadShiftsData();
                break;
            case 'paid-leaves':
                this.loadPaidLeavesData();
                break;
            case 'reports':
                this.loadReportsData();
                break;
        }
    }

    // 勤怠管理
    async loadAttendanceData() {
        try {
            const response = await axios.get(`/api/attendance?month=${this.currentMonth}`);
            const records = response.data.records || [];
            this.renderAttendanceRecords(records);
        } catch (error) {
            console.error('勤怠データ取得エラー:', error);
            this.showError('勤怠データの取得に失敗しました');
        }
    }

    renderAttendanceRecords(records) {
        const container = document.getElementById('attendanceRecords');
        if (!container) return;

        if (records.length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center py-4">勤怠記録がありません</p>';
            return;
        }

        const html = `
            <div class="overflow-x-auto">
                <table class="min-w-full bg-white border border-gray-200">
                    <thead class="bg-gray-50">
                        <tr>
                            <th class="px-4 py-2 border-b text-left">日付</th>
                            <th class="px-4 py-2 border-b text-left">従業員</th>
                            <th class="px-4 py-2 border-b text-left">出勤時刻</th>
                            <th class="px-4 py-2 border-b text-left">退勤時刻</th>
                            <th class="px-4 py-2 border-b text-left">休憩時間</th>
                            <th class="px-4 py-2 border-b text-left">勤務時間</th>
                            <th class="px-4 py-2 border-b text-left">残業時間</th>
                            <th class="px-4 py-2 border-b text-left">備考</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records.map(record => `
                            <tr class="hover:bg-gray-50">
                                <td class="px-4 py-2 border-b">${this.formatDate(record.date)}</td>
                                <td class="px-4 py-2 border-b">${record.employee_name}</td>
                                <td class="px-4 py-2 border-b">${record.start_time || '-'}</td>
                                <td class="px-4 py-2 border-b">${record.end_time || '-'}</td>
                                <td class="px-4 py-2 border-b">${record.break_minutes || 0}分</td>
                                <td class="px-4 py-2 border-b">${this.formatMinutes(record.work_minutes)}</td>
                                <td class="px-4 py-2 border-b">${this.formatMinutes(record.overtime_minutes)}</td>
                                <td class="px-4 py-2 border-b">${record.notes || ''}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
        container.innerHTML = html;
    }

    async handleAttendanceSubmit(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        try {
            const data = {
                employee_id: parseInt(formData.get('employee_id')),
                date: formData.get('date'),
                start_time: formData.get('start_time'),
                end_time: formData.get('end_time'),
                break_minutes: parseInt(formData.get('break_minutes')) || 0,
                notes: formData.get('notes') || ''
            };

            await axios.post('/api/attendance', data);
            this.showSuccess('勤怠記録を追加しました');
            e.target.reset();
            this.loadAttendanceData();
        } catch (error) {
            console.error('勤怠記録エラー:', error);
            this.showError('勤怠記録の追加に失敗しました');
        }
    }

    // シフト管理 - 完全実装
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
        const container = document.getElementById('shiftsContent');
        if (!container) return;

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">シフト管理 - ${this.currentMonth}</h3>
                    <div class="flex space-x-2">
                        <button class="prev-month px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            ← 前月
                        </button>
                        <button class="next-month px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            次月 →
                        </button>
                    </div>
                </div>

                <!-- シフト追加フォーム -->
                <form id="shiftForm" class="bg-gray-50 p-4 rounded-lg mb-6">
                    <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                            <label class="block text-sm font-medium mb-1">従業員</label>
                            <select name="employee_id" class="employee-select w-full p-2 border rounded" required>
                                <option value="">選択してください</option>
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
        
        container.innerHTML = html;
        this.updateEmployeeSelects();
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

    // 有給管理 - 完全実装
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
        const container = document.getElementById('paidLeavesContent');
        if (!container) return;

        const selectedEmployee = this.employees.find(emp => emp.id == this.selectedEmployeeId);

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">有給管理 - ${this.currentYear}年</h3>
                </div>

                <!-- 従業員選択 -->
                <div class="mb-6">
                    <label class="block text-sm font-medium mb-2">従業員を選択</label>
                    <select id="paidLeaveEmployeeSelect" class="w-full md:w-64 p-2 border rounded">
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
                    <form id="paidLeaveForm" class="bg-gray-50 p-4 rounded-lg mb-6">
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
        
        container.innerHTML = html;
        
        // 従業員選択イベント
        const employeeSelect = document.getElementById('paidLeaveEmployeeSelect');
        if (employeeSelect) {
            employeeSelect.addEventListener('change', (e) => {
                this.selectedEmployeeId = e.target.value ? parseInt(e.target.value) : null;
                this.loadPaidLeavesData();
            });
        }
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

    // レポート機能 - 完全実装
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
        const container = document.getElementById('reportsContent');
        if (!container) return;

        const selectedEmployee = this.employees.find(emp => emp.id == this.selectedEmployeeId);

        const html = `
            <div class="mb-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-lg font-semibold">月次レポート - ${this.currentMonth}</h3>
                    <div class="flex space-x-2">
                        <button class="prev-month px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            ← 前月
                        </button>
                        <button class="next-month px-3 py-1 bg-gray-200 rounded hover:bg-gray-300">
                            次月 →
                        </button>
                    </div>
                </div>

                <!-- 従業員選択 -->
                <div class="mb-6">
                    <label class="block text-sm font-medium mb-2">従業員を選択</label>
                    <select id="reportEmployeeSelect" class="w-full md:w-64 p-2 border rounded">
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
        
        container.innerHTML = html;
        
        // 従業員選択イベント
        const employeeSelect = document.getElementById('reportEmployeeSelect');
        if (employeeSelect) {
            employeeSelect.addEventListener('change', (e) => {
                this.selectedEmployeeId = e.target.value ? parseInt(e.target.value) : null;
                this.loadReportsData();
            });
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

    getDayOfWeek(dateString) {
        const date = new Date(dateString);
        const days = ['日', '月', '火', '水', '木', '金', '土'];
        return days[date.getDay()];
    }

    changeMonth(delta) {
        const currentDate = new Date(this.currentMonth + '-01');
        currentDate.setMonth(currentDate.getMonth() + delta);
        this.currentMonth = this.formatMonth(currentDate);
        
        // 現在のタブに応じてデータを再読み込み
        switch (this.currentTab) {
            case 'attendance':
                this.loadAttendanceData();
                break;
            case 'shifts':
                this.loadShiftsData();
                break;
            case 'reports':
                this.loadReportsData();
                break;
        }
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
        console.log('Waiting for dependencies...');
        await waitForDependencies();
        console.log('Dependencies loaded, initializing app...');
        app = new AttendanceApp();
    } catch (error) {
        console.error('App initialization error:', error);
        document.body.innerHTML = `
            <div class="container mx-auto px-4 py-8 text-center">
                <h2 class="text-2xl font-bold text-red-600 mb-4">システム初期化エラー</h2>
                <p class="text-gray-600 mb-4">アプリケーションの初期化に失敗しました。</p>
                <button onclick="location.reload()" class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                    再読み込み
                </button>
            </div>
        `;
    }
});