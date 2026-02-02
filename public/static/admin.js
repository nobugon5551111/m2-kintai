class AdminApp {
    constructor() {
        this.sessionToken = localStorage.getItem('session_token');
        this.currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        this.currentTab = 'attendance';
        this.employees = [];
        this.selectedEmployeeId = null;
        this.currentMonth = new Date().toISOString().slice(0, 7);
        
        // DOM読み込み確認後に初期化
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.init());
        } else {
            this.init();
        }
    }
    
    async init() {
        // 認証チェック
        if (!this.sessionToken || this.currentUser.role !== 'admin') {
            window.location.href = '/';
            return;
        }
        
        console.log('AdminApp initializing...');
        
        // DOM要素が存在するか確認
        this.waitForElements([
            'tabAttendance', 'tabShifts', 'tabPaidLeaves', 'tabReports', 'tabAdmin',
            'logoutBtn', 'employeeSelect'
        ]).then(() => {
            this.setupEventListeners();
            this.loadEmployees();
            this.loadTodayStatus();
            this.loadAttendanceRecords();
            this.loadSystemInfo();
            this.setupQRCodeButton();
            
            // TKCエクスポートの初期化
            this.initializeTkcExport();
        }).catch(error => {
            console.error('Required DOM elements not found:', error);
            setTimeout(() => this.init(), 1000); // 1秒後に再試行
        });
    }
    
    // DOM要素の存在を待機する関数
    waitForElements(elementIds, timeout = 5000) {
        return new Promise((resolve, reject) => {
            const startTime = Date.now();
            
            const checkElements = () => {
                const missingElements = elementIds.filter(id => !document.getElementById(id));
                
                if (missingElements.length === 0) {
                    resolve();
                } else if (Date.now() - startTime > timeout) {
                    reject(new Error(`Timeout waiting for elements: ${missingElements.join(', ')}`));
                } else {
                    setTimeout(checkElements, 100);
                }
            };
            
            checkElements();
        });
    }
    
    setupEventListeners() {
        console.log('Setting up event listeners...');
        
        try {
            // タブ切り替え - クリックハンドラーを直接設定
            this.setupTabEventListeners();
            
            // ログアウト
            const logoutBtn = document.getElementById('logoutBtn');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.logout();
                });
                console.log('Logout event listener added');
            }
            
            // 社員選択
            const employeeSelect = document.getElementById('employeeSelect');
            if (employeeSelect) {
                employeeSelect.addEventListener('change', (e) => {
                    this.selectedEmployeeId = e.target.value;
                    if (this.selectedEmployeeId) {
                        this.loadConstraints();
                        this.loadAttendanceRecords();
                    } else {
                        this.hideConstraints();
                    }
                });
                console.log('Employee select event listener added');
            }
            
            // 打刻ボタン
            this.setupClockButtons();
            
            // 管理機能ボタン
            this.setupAdminButtons();
            
            // 編集モーダル
            this.setupEditModal();
            
        } catch (error) {
            console.error('Error setting up event listeners:', error);
        }
    }
    
    setupTabEventListeners() {
        // タブボタンにクリックイベントを設定
        const setupTabButton = (buttonId, tabName) => {
            const button = document.getElementById(buttonId);
            if (button) {
                // 既存のイベントリスナーを削除
                button.replaceWith(button.cloneNode(true));
                const newButton = document.getElementById(buttonId);
                
                newButton.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log(`Tab clicked: ${tabName}`);
                    this.switchTab(tabName);
                });
                console.log(`Event listener added for ${buttonId}`);
                return true;
            } else {
                console.warn(`Tab button not found: ${buttonId}`);
                return false;
            }
        };
        
        // 各タブボタンを設定
        setupTabButton('tabAttendance', 'attendance');
        setupTabButton('tabShifts', 'shifts');
        setupTabButton('tabPaidLeaves', 'paidleaves');
        setupTabButton('tabReports', 'reports');
        setupTabButton('tabAdmin', 'admin');
        
        // グローバルイベントリスナーも追加（フォールバック用）
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('tab-button')) {
                e.preventDefault();
                const buttonId = e.target.id;
                const tabNameMap = {
                    'tabAttendance': 'attendance',
                    'tabShifts': 'shifts',
                    'tabPaidLeaves': 'paidleaves',
                    'tabReports': 'reports',
                    'tabAdmin': 'admin'
                };
                
                const tabName = tabNameMap[buttonId];
                if (tabName) {
                    console.log(`Global tab click handler: ${tabName}`);
                    this.switchTab(tabName);
                }
            }
        });
    }
    
    setupClockButtons() {
        const clockButtons = [
            { id: 'clockInBtn', action: () => this.clockIn() },
            { id: 'clockOutBtn', action: () => this.clockOut() },
            { id: 'breakStartBtn', action: () => this.breakStart() },
            { id: 'breakEndBtn', action: () => this.breakEnd() }
        ];
        
        clockButtons.forEach(btn => {
            const element = document.getElementById(btn.id);
            if (element) {
                element.addEventListener('click', btn.action);
                console.log(`Clock button event listener added: ${btn.id}`);
            }
        });
    }
    
    setupAdminButtons() {
        // バックアップボタン
        const backupButtons = [
            { id: 'backupAllBtn', type: 'all' },
            { id: 'backupEmployeesBtn', type: 'employees' },
            { id: 'backupAttendanceBtn', type: 'attendance' }
        ];
        
        backupButtons.forEach(btn => {
            const element = document.getElementById(btn.id);
            if (element) {
                element.addEventListener('click', () => this.backup(btn.type));
            }
        });
        
        // その他の管理ボタン
        const adminButtons = [
            { id: 'selectFileBtn', action: () => document.getElementById('importFileInput')?.click() },
            { id: 'importDataBtn', action: () => this.importData() },
            { id: 'resetAttendanceBtn', action: () => this.resetData('attendance') },
            { id: 'resetPaidLeavesBtn', action: () => this.resetData('paid-leaves') },
            { id: 'resetShiftsBtn', action: () => this.resetData('shifts') },
            { id: 'refreshInfoBtn', action: () => this.loadSystemInfo() },
            
            // TKCエクスポート機能
            { id: 'tkcPreviewBtn', action: () => this.previewTkcData() },
            { id: 'tkcExportBtn', action: () => this.exportTkcData() }
        ];
        
        adminButtons.forEach(btn => {
            const element = document.getElementById(btn.id);
            if (element) {
                element.addEventListener('click', btn.action);
            }
        });
        
        // ファイル選択
        const fileInput = document.getElementById('importFileInput');
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    const importBtn = document.getElementById('importDataBtn');
                    const selectBtn = document.getElementById('selectFileBtn');
                    if (importBtn) importBtn.disabled = false;
                    if (selectBtn) selectBtn.textContent = file.name;
                }
            });
        }
        
        // 新機能のボタンイベント
        this.setupNewTabButtons();
    }
    
    setupEditModal() {
        const modalElements = [
            { id: 'closeModal', action: () => this.closeEditModal() },
            { id: 'cancelEdit', action: () => this.closeEditModal() },
            { id: 'editForm', action: (e) => this.saveEdit(e), event: 'submit' }
        ];
        
        modalElements.forEach(el => {
            const element = document.getElementById(el.id);
            if (element) {
                const eventType = el.event || 'click';
                element.addEventListener(eventType, el.action);
            }
        });
        
        // 勤怠編集モーダルの背景クリック処理
        const editModal = document.getElementById('editModal');
        if (editModal) {
            editModal.addEventListener('click', (e) => {
                if (e.target === editModal) {
                    // フォームに変更があるかチェック
                    const clockIn = document.getElementById('editClockIn')?.value;
                    const clockOut = document.getElementById('editClockOut')?.value;
                    const breakMinutes = document.getElementById('editBreakMinutes')?.value;
                    const notes = document.getElementById('editNotes')?.value?.trim();
                    const reason = document.getElementById('editReason')?.value?.trim();
                    
                    const hasChanges = clockIn || clockOut || breakMinutes || notes || reason;
                    
                    if (hasChanges) {
                        if (confirm('入力中のデータがあります。閉じてもよろしいですか？')) {
                            this.closeEditModal();
                        }
                    } else {
                        this.closeEditModal();
                    }
                }
            });
        }
        
        // 強制有給モーダルの背景クリック処理
        const mandatoryModal = document.getElementById('mandatoryLeaveModal');
        if (mandatoryModal) {
            mandatoryModal.addEventListener('click', (e) => {
                if (e.target === mandatoryModal) {
                    // 日付選択があるかチェック
                    const selectedDates = document.querySelectorAll('#mandatoryLeaveModal input[type="checkbox"]:checked');
                    
                    if (selectedDates.length > 0) {
                        if (confirm('選択中の日付があります。閉じてもよろしいですか？')) {
                            mandatoryModal.classList.add('hidden');
                        }
                    } else {
                        mandatoryModal.classList.add('hidden');
                    }
                }
            });
        }
        
        // 従業員編集モーダルの背景クリック処理
        const employeeEditModal = document.getElementById('employeeEditModal');
        if (employeeEditModal) {
            employeeEditModal.addEventListener('click', (e) => {
                if (e.target === employeeEditModal) {
                    // フォームに入力があるかチェック
                    const name = document.getElementById('editEmployeeName')?.value?.trim();
                    const email = document.getElementById('editEmployeeEmail')?.value?.trim();
                    const phone = document.getElementById('editEmployeePhone')?.value?.trim();
                    
                    const hasInput = name || email || phone;
                    
                    if (hasInput) {
                        if (confirm('入力中のデータがあります。閉じてもよろしいですか？')) {
                            employeeEditModal.classList.add('hidden');
                        }
                    } else {
                        employeeEditModal.classList.add('hidden');
                    }
                }
            });
        }
    }
    
    switchTab(tabName) {
        console.log(`Switching to tab: ${tabName}`);
        
        try {
            // タブボタンの状態を更新
            document.querySelectorAll('.tab-button').forEach(button => {
                button.classList.remove('active', 'text-blue-600', 'bg-blue-50');
                button.classList.add('text-gray-500');
            });
            
            // アクティブなタブボタンを強調表示
            const tabIdMap = {
                'attendance': 'tabAttendance',
                'shifts': 'tabShifts', 
                'paidleaves': 'tabPaidLeaves',
                'reports': 'tabReports',
                'admin': 'tabAdmin'
            };
            
            const activeButton = document.getElementById(tabIdMap[tabName]);
            if (activeButton) {
                activeButton.classList.add('active', 'text-blue-600', 'bg-blue-50');
                activeButton.classList.remove('text-gray-500');
            }
            
            // タブコンテンツの表示/非表示
            document.querySelectorAll('.tab-content').forEach(content => {
                content.style.display = 'none';
            });
            
            const contentIdMap = {
                'attendance': 'tabContentAttendance',
                'shifts': 'tabContentShifts',
                'paidleaves': 'tabContentPaidLeaves', 
                'reports': 'tabContentReports',
                'admin': 'tabContentAdmin'
            };
            
            const activeContent = document.getElementById(contentIdMap[tabName]);
            if (activeContent) {
                activeContent.style.display = 'block';
                console.log(`Tab content displayed: ${contentIdMap[tabName]}`);
                
                // タブ切り替え時にデータを読み込み
                this.loadTabData(tabName);
            } else {
                console.error(`Tab content not found: ${contentIdMap[tabName]}`);
            }
            
            this.currentTab = tabName;
        } catch (error) {
            console.error('Error switching tabs:', error);
        }
    }
    
    async loadEmployees() {
        console.log('=== loadEmployees() START ===');
        try {
            console.log('Fetching /api/employees with token:', this.sessionToken ? 'present' : 'missing');
            const response = await axios.get('/api/employees', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            console.log('API response received:', response.data);
            this.employees = response.data.employees;
            console.log('Employees array length:', this.employees.length);
            
            // メイン社員選択
            const select = document.getElementById('employeeSelect');
            if (select) {
                select.innerHTML = '<option value="">社員を選択してください</option>';
                
                this.employees.forEach(emp => {
                    const option = document.createElement('option');
                    option.value = emp.id;
                    option.textContent = emp.name;
                    select.appendChild(option);
                });
            }
            
            // シフト管理の社員選択
            this.updateShiftEmployeeSelect();
            
            // 有給管理の社員選択
            this.updateLeaveEmployeeSelect();
            
            // レポートの社員選択
            this.updateReportEmployeeSelect();
            
            // 従業員管理テーブルの更新（管理タブ用）
            console.log('Calling displayEmployees with', this.employees.length, 'employees');
            this.displayEmployees(this.employees);
            console.log('=== loadEmployees() END ===');
            
        } catch (error) {
            console.error('Error loading employees:', error);
            console.error('Error details:', error.response || error.stack);
            this.showMessage('社員一覧の取得に失敗しました', 'error');
        }
    }
    
    async loadConstraints() {
        if (!this.selectedEmployeeId) return;
        
        try {
            const response = await axios.get(`/api/business-constraints/${this.selectedEmployeeId}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const constraints = response.data.constraints;
            this.displayConstraints(constraints);
        } catch (error) {
            console.error('制約チェックエラー:', error);
        }
    }
    
    displayConstraints(constraints) {
        const section = document.getElementById('constraintsSection');
        const content = document.getElementById('constraintsContent');
        
        if (!section || !content) return;
        
        let html = '<div class="space-y-4">';
        
        // 連続勤務チェック
        const consecutive = constraints.consecutive_work_days;
        const consecutiveColor = consecutive.status === 'violation' ? 'text-red-600' : 
                                consecutive.status === 'warning' ? 'text-yellow-600' : 'text-green-600';
        
        html += `
            <div class="p-4 border rounded-lg ${consecutive.status === 'violation' ? 'border-red-200 bg-red-50' : 
                                                consecutive.status === 'warning' ? 'border-yellow-200 bg-yellow-50' : 'border-green-200 bg-green-50'}">
                <div class="flex items-center mb-2">
                    <i class="fas fa-calendar-week mr-2 ${consecutiveColor}"></i>
                    <span class="font-medium">連続勤務日数</span>
                </div>
                <p class="${consecutiveColor}">${consecutive.message}</p>
                <p class="text-sm text-gray-600 mt-1">現在: ${consecutive.current}日 / 制限: ${consecutive.limit}日</p>
            </div>
        `;
        
        // 月間休日チェック
        const monthly = constraints.monthly_rest_days;
        const monthlyColor = monthly.status === 'warning' ? 'text-yellow-600' : 'text-green-600';
        
        html += `
            <div class="p-4 border rounded-lg ${monthly.status === 'warning' ? 'border-yellow-200 bg-yellow-50' : 'border-green-200 bg-green-50'}">
                <div class="flex items-center mb-2">
                    <i class="fas fa-calendar-day mr-2 ${monthlyColor}"></i>
                    <span class="font-medium">月間休日数</span>
                </div>
                <p class="${monthlyColor}">${monthly.message}</p>
                <p class="text-sm text-gray-600 mt-1">勤務: ${monthly.current_work_days}日 / 休日: ${monthly.current_rest_days}日</p>
            </div>
        `;
        
        // 有給取得状況
        const paidLeave = constraints.paid_leaves;
        const paidLeaveColor = paidLeave.status === 'warning' ? 'text-yellow-600' : 'text-green-600';
        
        html += `
            <div class="p-4 border rounded-lg ${paidLeave.status === 'warning' ? 'border-yellow-200 bg-yellow-50' : 'border-green-200 bg-green-50'}">
                <div class="flex items-center mb-2">
                    <i class="fas fa-umbrella-beach mr-2 ${paidLeaveColor}"></i>
                    <span class="font-medium">有給取得状況</span>
                </div>
                <p class="${paidLeaveColor}">${paidLeave.message}</p>
                <p class="text-sm text-gray-600 mt-1">取得済み: ${paidLeave.taken}日 / 残り: ${paidLeave.remaining}日</p>
            </div>
        `;
        
        html += '</div>';
        content.innerHTML = html;
        section.style.display = 'block';
    }
    
    hideConstraints() {
        const section = document.getElementById('constraintsSection');
        if (section) {
            section.style.display = 'none';
        }
    }
    
    async loadTodayStatus() {
        try {
            const response = await axios.get('/api/attendance/today/all', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const todayAttendance = response.data.today_attendance;
            this.displayTodayStatus(todayAttendance);
        } catch (error) {
            console.error('今日の勤怠状況取得エラー:', error);
        }
    }
    
    displayTodayStatus(attendance) {
        const container = document.getElementById('todayStatus');
        if (!container) return;
        
        let html = `
            <div class="bg-white rounded-lg shadow-md p-6">
                <h3 class="text-xl font-bold text-gray-800 mb-4">
                    <i class="fas fa-users mr-2"></i>
                    全社員の今日の勤怠状況 (${new Date().toLocaleDateString('ja-JP')})
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full divide-y divide-gray-200">
                        <thead class="bg-gray-50">
                            <tr>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">社員名</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">出勤</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">退勤</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">休憩</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状態</th>
                            </tr>
                        </thead>
                        <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        attendance.forEach(emp => {
            // 日時文字列から時刻部分を抽出（両形式に対応）
            // - タイムゾーンなし: 2026-01-02T20:32:51.317 → 20:32
            // - UTCタイムゾーン: 2026-01-02T11:31:52.342Z → JST変換 → 20:31
            const clockIn = emp.clock_in_time ? (() => {
                if (emp.clock_in_time.endsWith('Z')) {
                    // UTC形式の場合、Date objectに変換してJST表示
                    return new Date(emp.clock_in_time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
                }
                // タイムゾーンなしの場合、直接抽出
                const parts = emp.clock_in_time.split('T')[1]?.split(':');
                return parts ? `${parts[0]}:${parts[1]}` : '-';
            })() : '-';
            const clockOut = emp.clock_out_time ? (() => {
                if (emp.clock_out_time.endsWith('Z')) {
                    return new Date(emp.clock_out_time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
                }
                const parts = emp.clock_out_time.split('T')[1]?.split(':');
                return parts ? `${parts[0]}:${parts[1]}` : '-';
            })() : '-';
            
            let breakStatus = '-';
            if (emp.break_start_time && emp.break_end_time) {
                breakStatus = '終了';
            } else if (emp.break_start_time) {
                breakStatus = '休憩中';
            }
            
            let status = '未出勤';
            let statusColor = 'text-gray-600';
            
            if (emp.clock_out_time) {
                status = '退勤済み';
                statusColor = 'text-blue-600';
            } else if (emp.break_start_time && !emp.break_end_time) {
                status = '休憩中';
                statusColor = 'text-yellow-600';
            } else if (emp.clock_in_time) {
                status = '勤務中';
                statusColor = 'text-green-600';
            }
            
            html += `
                <tr>
                    <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${emp.name}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${clockIn}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${clockOut}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${breakStatus}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-sm font-medium ${statusColor}">${status}</td>
                </tr>
            `;
        });
        
        html += `
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        
        container.innerHTML = html;
    }
    
    async loadAttendanceRecords() {
        try {
            let url = `/api/attendance?month=${this.currentMonth}`;
            if (this.selectedEmployeeId) {
                url += `&employee_id=${this.selectedEmployeeId}`;
            }
            
            const response = await axios.get(url, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const records = response.data.records;
            this.displayAttendanceRecords(records);
        } catch (error) {
            console.error('勤怠記録取得エラー:', error);
        }
    }
    
    displayAttendanceRecords(records) {
        const container = document.getElementById('attendanceRecords');
        if (!container) return;
        
        let html = `
            <div class="bg-white rounded-lg shadow-md p-6">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-xl font-bold text-gray-800">
                        <i class="fas fa-list mr-2"></i>
                        勤怠記録履歴 (${this.currentMonth})
                    </h3>
                    <div class="flex items-center space-x-2">
                        <label class="text-sm font-medium text-gray-700">月を選択:</label>
                        <input type="month" id="monthSelector" value="${this.currentMonth}" 
                               class="px-3 py-1 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500">
                    </div>
                </div>
                <div class="overflow-x-auto">
                    <table class="min-w-full divide-y divide-gray-200">
                        <thead class="bg-gray-50">
                            <tr>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">日付</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">社員名</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">出勤</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">退勤</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">休憩</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">勤務時間</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">残業</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">ログイン</th>
                                <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
                            </tr>
                        </thead>
                        <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        if (records.length === 0) {
            html += `
                <tr>
                    <td colspan="9" class="px-6 py-4 text-center text-gray-500">記録がありません</td>
                </tr>
            `;
        } else {
            records.forEach(record => {
                const workHours = Math.floor(record.work_minutes / 60) + ':' + String(record.work_minutes % 60).padStart(2, '0');
                const overtimeHours = Math.floor(record.overtime_minutes / 60) + ':' + String(record.overtime_minutes % 60).padStart(2, '0');
                const breakHours = Math.floor(record.break_minutes / 60) + ':' + String(record.break_minutes % 60).padStart(2, '0');
                
                // ISO形式の日時を時刻として表示（両形式に対応）
                const startTime = record.start_time ? (() => {
                    if (record.start_time.endsWith('Z')) {
                        // UTC形式の場合、JST変換
                        return new Date(record.start_time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
                    }
                    // タイムゾーンなしの場合、直接抽出
                    const parts = record.start_time.split('T')[1]?.split(':');
                    return parts ? `${parts[0]}:${parts[1]}` : '-';
                })() : '-';
                const endTime = record.end_time ? (() => {
                    if (record.end_time.endsWith('Z')) {
                        return new Date(record.end_time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
                    }
                    const parts = record.end_time.split('T')[1]?.split(':');
                    return parts ? `${parts[0]}:${parts[1]}` : '-';
                })() : '-';
                
                // ログイン情報の表示
                const loginSource = record.login_source || 'unknown';
                const loginLocation = record.login_location || 'unknown';
                let loginBadge = '';
                
                if (loginSource === 'qr') {
                    loginBadge = `<span class="px-2 py-1 text-xs font-medium bg-green-100 text-green-800 rounded">QR</span>`;
                } else if (loginSource === 'bookmark') {
                    loginBadge = `<span class="px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 rounded">ブックマーク</span>`;
                } else {
                    loginBadge = `<span class="px-2 py-1 text-xs font-medium bg-gray-100 text-gray-800 rounded">不明</span>`;
                }
                
                let locationText = '';
                if (loginLocation === 'office') {
                    locationText = '事務所';
                } else if (loginLocation.startsWith('site-')) {
                    locationText = `現場${loginLocation.split('-')[1].toUpperCase()}`;
                } else if (loginLocation !== 'unknown') {
                    locationText = loginLocation;
                }
                
                // 遅刻バッジ
                const lateBadge = record.is_late ? `<span class="px-2 py-1 text-xs font-medium bg-red-100 text-red-800 rounded ml-2">遅刻 ${record.late_minutes}分</span>` : '';
                
                // フレックス勤務バッジ
                const flexibleBadge = record.is_flexible_work ? `<span class="px-2 py-1 text-xs font-medium bg-purple-100 text-purple-800 rounded ml-2"><i class="fas fa-clock mr-1"></i>フレックス</span>` : '';
                
                // 早朝業務バッジ
                const earlyWorkBadge = record.is_early_work ? `<span class="px-2 py-1 text-xs font-medium bg-orange-100 text-orange-800 rounded ml-2"><i class="fas fa-sun mr-1"></i>早朝</span>` : '';
                
                html += `
                    <tr>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${record.date}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${record.employee_name}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            ${startTime}${lateBadge}${flexibleBadge}${earlyWorkBadge}
                        </td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${endTime}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${breakHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${workHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${overtimeHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm">
                            <div class="flex flex-col space-y-1">
                                ${loginBadge}
                                ${locationText ? `<span class="text-xs text-gray-600">${locationText}</span>` : ''}
                            </div>
                        </td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            <div class="flex space-x-2">
                                <button onclick="adminApp.editRecord(${record.id})" 
                                        class="text-blue-600 hover:text-blue-800">
                                    <i class="fas fa-edit"></i> 編集
                                </button>
                                <button onclick="adminApp.deleteRecord(${record.id})" 
                                        class="text-red-600 hover:text-red-800">
                                    <i class="fas fa-trash"></i> 削除
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            });
        }
        
        html += `
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        
        container.innerHTML = html;
        
        // 月選択のイベントリスナーを再設定
        const monthSelector = document.getElementById('monthSelector');
        if (monthSelector) {
            monthSelector.addEventListener('change', (e) => {
                this.currentMonth = e.target.value;
                this.loadAttendanceRecords();
            });
        }
    }
    
    async editRecord(recordId) {
        try {
            // 現在の記録を取得
            const response = await axios.get(`/api/attendance?month=${this.currentMonth}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const record = response.data.records.find(r => r.id === recordId);
            if (!record) {
                this.showMessage('記録が見つかりません', 'error');
                return;
            }
            
            // 編集中のレコード情報を保持
            this.editingRecord = record;
            
            // モーダルにデータを設定
            document.getElementById('editRecordId').value = recordId;
            document.getElementById('editRecordDate').value = record.date;
            
            // 基本情報を表示
            document.getElementById('editEmployeeName').textContent = record.employee_name || '-';
            document.getElementById('editDateDisplay').textContent = record.date || '-';
            
            // 出勤・退勤時刻をHH:MM形式で設定
            const clockInTimeEl = document.getElementById('editClockInTime');
            const clockOutTimeEl = document.getElementById('editClockOutTime');
            
            if (record.start_time) {
                // ISO形式からHH:MM部分を抽出
                const startTimeStr = record.start_time.includes('T') 
                    ? record.start_time.slice(11, 16) 
                    : record.start_time.slice(0, 5);
                clockInTimeEl.value = startTimeStr;
            } else {
                clockInTimeEl.value = '';
            }
            
            if (record.end_time) {
                // ISO形式からHH:MM部分を抽出
                const endTimeStr = record.end_time.includes('T') 
                    ? record.end_time.slice(11, 16) 
                    : record.end_time.slice(0, 5);
                clockOutTimeEl.value = endTimeStr;
            } else {
                clockOutTimeEl.value = '';
            }
            
            // 休憩時間
            document.getElementById('editBreakMinutes').value = record.break_minutes || 0;
            
            // 休憩記録の参考情報を表示
            this.displayBreakRecordInfo(record);
            
            // 備考・修正理由をリセット
            document.getElementById('editNotes').value = record.notes || '';
            document.getElementById('editReason').value = '';
            
            // リアルタイム計算用のイベントリスナーを設定
            this.setupEditModalCalculation();
            
            // 初期計算を実行
            this.calculateWorkTime();
            
            // モーダルを表示
            document.getElementById('editModal').classList.remove('hidden');
        } catch (error) {
            console.error('編集準備エラー:', error);
            this.showMessage('編集の準備に失敗しました', 'error');
        }
    }
    
    // 休憩記録の参考情報を表示
    displayBreakRecordInfo(record) {
        const breakInfoDiv = document.getElementById('breakRecordInfo');
        const breakButtonRecordEl = document.getElementById('breakButtonRecord');
        const breakReportedValueEl = document.getElementById('breakReportedValue');
        
        let hasBreakInfo = false;
        
        // 休憩ボタン記録（break_start_time, break_end_time がある場合）
        if (record.break_start_time || record.break_end_time) {
            const startTime = record.break_start_time 
                ? (record.break_start_time.includes('T') ? record.break_start_time.slice(11, 16) : record.break_start_time.slice(0, 5))
                : '-';
            const endTime = record.break_end_time 
                ? (record.break_end_time.includes('T') ? record.break_end_time.slice(11, 16) : record.break_end_time.slice(0, 5))
                : '-';
            
            // 休憩ボタンで記録された時間を計算
            let buttonMinutes = '-';
            if (record.break_start_time && record.break_end_time) {
                const start = new Date(record.break_start_time);
                const end = new Date(record.break_end_time);
                buttonMinutes = Math.ceil((end - start) / (1000 * 60)) + '分';
            }
            
            breakButtonRecordEl.innerHTML = `休憩ボタン記録: <span class="font-bold">${startTime}〜${endTime}（${buttonMinutes}）</span>`;
            hasBreakInfo = true;
        } else {
            breakButtonRecordEl.innerHTML = `休憩ボタン記録: <span class="font-bold text-gray-400">なし</span>`;
        }
        
        // 現在の休憩時間（退勤時申告または休憩ボタンからの計算値）
        const currentBreakMinutes = record.break_minutes || 0;
        breakReportedValueEl.innerHTML = `現在の記録値: <span class="font-bold">${currentBreakMinutes}分</span>`;
        
        // 休憩情報があれば表示
        if (hasBreakInfo || currentBreakMinutes > 0) {
            breakInfoDiv.classList.remove('hidden');
        } else {
            breakInfoDiv.classList.add('hidden');
        }
    }
    
    // 編集モーダルのリアルタイム計算設定
    setupEditModalCalculation() {
        const clockInTimeEl = document.getElementById('editClockInTime');
        const clockOutTimeEl = document.getElementById('editClockOutTime');
        const breakMinutesEl = document.getElementById('editBreakMinutes');
        
        // 既存のリスナーを削除（重複防止）
        const newClockInEl = clockInTimeEl.cloneNode(true);
        const newClockOutEl = clockOutTimeEl.cloneNode(true);
        const newBreakEl = breakMinutesEl.cloneNode(true);
        
        clockInTimeEl.parentNode.replaceChild(newClockInEl, clockInTimeEl);
        clockOutTimeEl.parentNode.replaceChild(newClockOutEl, clockOutTimeEl);
        breakMinutesEl.parentNode.replaceChild(newBreakEl, breakMinutesEl);
        
        // 新しいリスナーを追加
        newClockInEl.addEventListener('input', () => this.calculateWorkTime());
        newClockOutEl.addEventListener('input', () => this.calculateWorkTime());
        newBreakEl.addEventListener('input', () => this.calculateWorkTime());
    }
    
    // 勤務時間のリアルタイム計算
    calculateWorkTime() {
        const clockInTime = document.getElementById('editClockInTime').value;
        const clockOutTime = document.getElementById('editClockOutTime').value;
        const breakMinutes = parseInt(document.getElementById('editBreakMinutes').value) || 0;
        const recordDate = document.getElementById('editRecordDate').value;
        
        const calcWorkTimeEl = document.getElementById('calcWorkTime');
        const calcOvertimeEl = document.getElementById('calcOvertimeTime');
        const nextDayIndicator = document.getElementById('nextDayIndicator');
        const legalBreakHint = document.getElementById('legalBreakHint');
        const warningsDiv = document.getElementById('editWarnings');
        
        // 警告をクリア
        warningsDiv.innerHTML = '';
        warningsDiv.classList.add('hidden');
        
        if (!clockInTime || !clockOutTime) {
            calcWorkTimeEl.textContent = '-';
            calcOvertimeEl.textContent = '-';
            nextDayIndicator.classList.add('hidden');
            legalBreakHint.textContent = '';
            return;
        }
        
        // 時刻を分に変換
        const [inHour, inMin] = clockInTime.split(':').map(Number);
        const [outHour, outMin] = clockOutTime.split(':').map(Number);
        
        let inTotalMin = inHour * 60 + inMin;
        let outTotalMin = outHour * 60 + outMin;
        
        // 日付跨ぎ判定
        let isNextDay = false;
        if (outTotalMin <= inTotalMin) {
            outTotalMin += 24 * 60; // 翌日扱い
            isNextDay = true;
        }
        
        // 翌日インジケーター
        if (isNextDay) {
            nextDayIndicator.classList.remove('hidden');
        } else {
            nextDayIndicator.classList.add('hidden');
        }
        
        // 勤務時間計算
        const totalMinutes = outTotalMin - inTotalMin;
        const workMinutes = Math.max(0, totalMinutes - breakMinutes);
        const overtimeMinutes = Math.max(0, workMinutes - 480); // 8時間超過分
        
        // 表示（時間:分形式）
        const workHours = Math.floor(workMinutes / 60);
        const workMins = workMinutes % 60;
        const overtimeHours = Math.floor(overtimeMinutes / 60);
        const overtimeMins = overtimeMinutes % 60;
        
        calcWorkTimeEl.textContent = `${workHours}時間${workMins}分`;
        calcOvertimeEl.textContent = overtimeMinutes > 0 ? `${overtimeHours}時間${overtimeMins}分` : '0分';
        
        // 法定休憩時間のヒント表示
        if (workMinutes >= 480) { // 8時間以上
            legalBreakHint.textContent = '（法定: 60分以上）';
            legalBreakHint.className = 'ml-2 text-xs text-orange-600';
        } else if (workMinutes >= 360) { // 6時間以上
            legalBreakHint.textContent = '（法定: 45分以上）';
            legalBreakHint.className = 'ml-2 text-xs text-orange-600';
        } else {
            legalBreakHint.textContent = '';
        }
        
        // 警告チェック
        const warnings = [];
        
        // 12時間超勤務警告
        if (totalMinutes > 720) {
            warnings.push({
                type: 'warning',
                icon: 'exclamation-triangle',
                message: `勤務時間が12時間を超えています（${Math.floor(totalMinutes / 60)}時間${totalMinutes % 60}分）`
            });
        }
        
        // 法定休憩時間不足警告
        if (workMinutes >= 480 && breakMinutes < 60) {
            warnings.push({
                type: 'error',
                icon: 'times-circle',
                message: `8時間以上の勤務には60分以上の休憩が必要です（現在: ${breakMinutes}分）`
            });
        } else if (workMinutes >= 360 && breakMinutes < 45) {
            warnings.push({
                type: 'error',
                icon: 'times-circle',
                message: `6時間以上の勤務には45分以上の休憩が必要です（現在: ${breakMinutes}分）`
            });
        }
        
        // 残業4時間超警告
        if (overtimeMinutes > 240) {
            warnings.push({
                type: 'warning',
                icon: 'exclamation-triangle',
                message: `残業時間が4時間を超えています（${overtimeHours}時間${overtimeMins}分）`
            });
        }
        
        // 警告を表示
        if (warnings.length > 0) {
            warningsDiv.classList.remove('hidden');
            warningsDiv.innerHTML = warnings.map(w => `
                <div class="p-3 ${w.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-yellow-50 border-yellow-200 text-yellow-700'} rounded-lg border mb-2">
                    <i class="fas fa-${w.icon} mr-2"></i>${w.message}
                </div>
            `).join('');
        }
    }
    
    async saveEdit(e) {
        e.preventDefault();
        
        const recordId = document.getElementById('editRecordId').value;
        const recordDate = document.getElementById('editRecordDate').value;
        const clockInTime = document.getElementById('editClockInTime').value;
        const clockOutTime = document.getElementById('editClockOutTime').value;
        const breakMinutesInput = document.getElementById('editBreakMinutes').value;
        const notes = document.getElementById('editNotes').value;
        const reason = document.getElementById('editReason').value;
        
        // 修正理由の必須チェック
        if (!reason.trim()) {
            this.showMessage('修正理由を入力してください', 'error');
            return;
        }
        
        // 時刻を分に変換して日付跨ぎを判定
        const [inHour, inMin] = clockInTime.split(':').map(Number);
        const [outHour, outMin] = clockOutTime.split(':').map(Number);
        
        let inTotalMin = inHour * 60 + inMin;
        let outTotalMin = outHour * 60 + outMin;
        
        // 日付跨ぎ判定
        let isNextDay = false;
        if (outTotalMin <= inTotalMin) {
            outTotalMin += 24 * 60;
            isNextDay = true;
        }
        
        // 勤務時間・残業時間を計算
        const breakMinutes = parseInt(breakMinutesInput) || 0;
        const totalMinutes = outTotalMin - inTotalMin;
        const workMinutes = Math.max(0, totalMinutes - breakMinutes);
        const overtimeMinutes = Math.max(0, workMinutes - 480);
        
        // 出勤・退勤時刻をISO形式に変換
        const clockInDateTime = `${recordDate}T${clockInTime}:00`;
        
        // 退勤日時（日付跨ぎの場合は翌日）
        let clockOutDate = recordDate;
        if (isNextDay) {
            const nextDay = new Date(recordDate);
            nextDay.setDate(nextDay.getDate() + 1);
            clockOutDate = nextDay.toISOString().split('T')[0];
        }
        const clockOutDateTime = `${clockOutDate}T${clockOutTime}:00`;
        
        // 送信データを構築
        const updateData = {
            clock_in_time: clockInDateTime,
            clock_out_time: clockOutDateTime,
            break_minutes: breakMinutes,
            work_minutes: workMinutes,
            overtime_minutes: overtimeMinutes,
            notes: notes,
            modification_reason: reason,
            // 管理者修正時は休憩開始/終了時刻をNULLクリア
            clear_break_times: true
        };
        
        console.log('送信データ:', updateData);
        
        try {
            await axios.put(`/api/admin/attendance/${recordId}`, updateData, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage('勤怠記録を修正しました', 'success');
            this.closeEditModal();
            await this.loadAttendanceRecords();
        } catch (error) {
            console.error('更新エラー:', error);
            this.showMessage(error.response?.data?.error || '更新に失敗しました', 'error');
        }
    }
    
    async deleteRecord(recordId) {
        if (!confirm('この勤怠記録を削除しますか？この操作は元に戻せません。')) {
            return;
        }
        
        const reason = prompt('削除理由を入力してください:');
        if (!reason) {
            return;
        }
        
        try {
            await axios.delete(`/api/admin/attendance/${recordId}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` },
                data: { reason }
            });
            
            this.showMessage('勤怠記録を削除しました', 'success');
            await this.loadAttendanceRecords();
        } catch (error) {
            console.error('削除エラー:', error);
            this.showMessage(error.response?.data?.error || '削除に失敗しました', 'error');
        }
    }
    
    closeEditModal() {
        const modal = document.getElementById('editModal');
        const form = document.getElementById('editForm');
        if (modal) modal.classList.add('hidden');
        if (form) form.reset();
        
        // 編集中のレコード情報をクリア
        this.editingRecord = null;
        
        // 警告エリアをクリア
        const warningsDiv = document.getElementById('editWarnings');
        if (warningsDiv) {
            warningsDiv.innerHTML = '';
            warningsDiv.classList.add('hidden');
        }
        
        // 計算結果をリセット
        const calcWorkTimeEl = document.getElementById('calcWorkTime');
        const calcOvertimeEl = document.getElementById('calcOvertimeTime');
        if (calcWorkTimeEl) calcWorkTimeEl.textContent = '-';
        if (calcOvertimeEl) calcOvertimeEl.textContent = '-';
    }
    
    async clockIn() {
        if (!this.selectedEmployeeId) {
            this.showMessage('社員を選択してください', 'error');
            return;
        }
        
        const location = document.getElementById('locationSelect')?.value || '本社';
        const isHolidayWork = document.getElementById('holidayWorkCheckbox')?.checked || false;
        
        try {
            const response = await axios.post('/api/attendance/clock-in', {
                employee_id: this.selectedEmployeeId,
                location,
                is_holiday_work: isHolidayWork
                // client_time削除: サーバー側のgetJSTNow()を使用
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, response.data.warning ? 'warning' : 'success');
            await this.loadTodayStatus();
            await this.loadAttendanceRecords();
            await this.loadConstraints();
        } catch (error) {
            this.showMessage(error.response?.data?.error || '出勤打刻に失敗しました', 'error');
        }
    }
    
    async clockOut() {
        if (!this.selectedEmployeeId) {
            this.showMessage('社員を選択してください', 'error');
            return;
        }
        
        try {
            const response = await axios.post('/api/attendance/clock-out', {
                employee_id: this.selectedEmployeeId
                // client_time削除: サーバー側のgetJSTNow()を使用
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            await this.loadTodayStatus();
            await this.loadAttendanceRecords();
        } catch (error) {
            this.showMessage(error.response?.data?.error || '退勤打刻に失敗しました', 'error');
        }
    }
    
    async breakStart() {
        if (!this.selectedEmployeeId) {
            this.showMessage('社員を選択してください', 'error');
            return;
        }
        
        try {
            const response = await axios.post('/api/attendance/break-start', {
                employee_id: this.selectedEmployeeId
                // client_time削除: サーバー側のgetJSTNow()を使用
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            await this.loadTodayStatus();
        } catch (error) {
            this.showMessage(error.response?.data?.error || '休憩開始に失敗しました', 'error');
        }
    }
    
    async breakEnd() {
        if (!this.selectedEmployeeId) {
            this.showMessage('社員を選択してください', 'error');
            return;
        }
        
        try {
            const response = await axios.post('/api/attendance/break-end', {
                employee_id: this.selectedEmployeeId
                // client_time削除: サーバー側のgetJSTNow()を使用
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            await this.loadTodayStatus();
            await this.loadAttendanceRecords();
        } catch (error) {
            this.showMessage(error.response?.data?.error || '休憩終了に失敗しました', 'error');
        }
    }
    
    async backup(type) {
        try {
            const response = await axios.get(`/api/admin/backup/${type}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const data = response.data;
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `attendance-backup-${type}-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            this.showMessage('バックアップを作成しました', 'success');
        } catch (error) {
            this.showMessage('バックアップの作成に失敗しました', 'error');
        }
    }
    
    async importData() {
        const fileInput = document.getElementById('importFileInput');
        const file = fileInput?.files[0];
        
        if (!file) {
            this.showMessage('ファイルを選択してください', 'error');
            return;
        }
        
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            
            const response = await axios.post('/api/admin/import', data, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            await this.loadEmployees();
            await this.loadAttendanceRecords();
            await this.loadSystemInfo();
        } catch (error) {
            this.showMessage('インポートに失敗しました', 'error');
        }
    }
    
    async resetData(type) {
        const typeNames = {
            'attendance': '勤怠記録',
            'paid-leaves': '有給記録',
            'shifts': 'シフト記録'
        };
        
        if (!confirm(`${typeNames[type]}をすべて削除しますか？この操作は元に戻せません。`)) {
            return;
        }
        
        try {
            const response = await axios.post(`/api/admin/reset/${type}`, {}, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            await this.loadAttendanceRecords();
            await this.loadSystemInfo();
        } catch (error) {
            this.showMessage('リセットに失敗しました', 'error');
        }
    }
    
    async loadSystemInfo() {
        try {
            const response = await axios.get('/api/admin/stats', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const stats = response.data;
            const elements = {
                'employeeCount': stats.employees,
                'attendanceCount': stats.attendance_records,
                'paidLeaveCount': stats.paid_leaves,
                'shiftCount': stats.shifts
            };
            
            Object.entries(elements).forEach(([id, value]) => {
                const element = document.getElementById(id);
                if (element) element.textContent = value;
            });
        } catch (error) {
            console.error('システム情報取得エラー:', error);
        }
    }
    
    setupQRCodeButton() {
        // QRコード生成ボタンを管理タブに動的に追加
        setTimeout(() => {
            const adminTab = document.getElementById('tabContentAdmin');
            if (adminTab && !document.getElementById('generateQRBtn')) {
                const qrSection = document.createElement('div');
                qrSection.className = 'bg-white rounded-lg shadow-md p-6 col-span-full';
                qrSection.innerHTML = `
                    <h2 class="text-xl font-bold text-gray-800 mb-4">
                        <i class="fas fa-qrcode mr-2 text-indigo-600"></i>
                        QRコード生成
                    </h2>
                    <p class="text-gray-600 mb-4">従業員用の打刻ページへのQRコードを生成します。</p>
                    <div class="space-y-4">
                        <button id="generateQRBtn" class="w-full px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors">
                            <i class="fas fa-qrcode mr-2"></i>
                            従業員用QRコードを生成
                        </button>
                        <div id="qrCodeContainer" class="text-center hidden">
                            <div class="border border-gray-300 rounded-lg p-4 inline-block bg-white">
                                <div id="qrCode"></div>
                                <p class="text-sm text-gray-600 mt-2">従業員用打刻ページ</p>
                            </div>
                        </div>
                    </div>
                `;
                
                const gridContainer = adminTab.querySelector('.grid');
                if (gridContainer) {
                    gridContainer.appendChild(qrSection);
                    
                    // QRコード生成イベント
                    const generateBtn = document.getElementById('generateQRBtn');
                    if (generateBtn) {
                        generateBtn.addEventListener('click', () => {
                            this.generateQRCode();
                        });
                    }
                }
            }
        }, 2000);
    }
    
    generateQRCode() {
        const qrContainer = document.getElementById('qrCode');
        const qrCodeContainer = document.getElementById('qrCodeContainer');
        
        if (!qrContainer || !qrCodeContainer) return;
        
        // 現在のページのURLを基に従業員ページのURLを生成
        const currentUrl = window.location.origin;
        const employeeUrl = currentUrl + '/employee';
        
        // 既存のQRコードをクリア
        qrContainer.innerHTML = '';
        
        // QRコード用のGoogle Chart APIを使用
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(employeeUrl)}`;
        const img = document.createElement('img');
        img.src = qrUrl;
        img.alt = 'Employee Login QR Code';
        img.className = 'max-w-full h-auto';
        qrContainer.appendChild(img);
        
        // URL表示も追加
        const urlDisplay = document.createElement('div');
        urlDisplay.className = 'mt-4 p-3 bg-gray-100 rounded text-sm';
        urlDisplay.innerHTML = `
            <p class="font-medium text-gray-700 mb-2">従業員用URL:</p>
            <a href="${employeeUrl}" target="_blank" class="text-blue-600 hover:text-blue-800 break-all">
                ${employeeUrl}
            </a>
        `;
        qrContainer.appendChild(urlDisplay);
        
        qrCodeContainer.classList.remove('hidden');
        this.showMessage('QRコードを生成しました', 'success');
    }
    
    async logout() {
        try {
            await axios.post('/api/auth/logout', {}, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
        } catch (error) {
            console.error('ログアウトエラー:', error);
        }
        
        localStorage.removeItem('session_token');
        localStorage.removeItem('user');
        window.location.href = '/';
    }
    
    setupNewTabButtons() {
        // シフト管理のイベントリスナー
        this.setupShiftEvents();
        
        // 有給管理のイベントリスナー
        this.setupPaidLeaveEvents();
        
        // レポート生成のイベントリスナー
        this.setupReportEvents();
    }
    
    setupShiftEvents() {
        // シフトフォームの送信
        const shiftForm = document.getElementById('shiftForm');
        if (shiftForm) {
            shiftForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.submitShift();
            });
        }
        
        // シフト月選択
        const shiftMonthSelector = document.getElementById('shiftMonthSelector');
        if (shiftMonthSelector) {
            shiftMonthSelector.value = new Date().toISOString().slice(0, 7);
            shiftMonthSelector.addEventListener('change', (e) => {
                this.loadShifts(e.target.value);
            });
        }
    }
    
    setupPaidLeaveEvents() {
        // 有給申請フォームの送信
        const paidLeaveForm = document.getElementById('paidLeaveForm');
        if (paidLeaveForm) {
            paidLeaveForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.submitPaidLeave();
            });
        }
        
        // 有給社員選択変更
        const leaveEmployeeSelect = document.getElementById('leaveEmployeeSelect');
        if (leaveEmployeeSelect) {
            leaveEmployeeSelect.addEventListener('change', (e) => {
                this.loadPaidLeaveBalance(e.target.value);
            });
        }
        
        // 有給年度選択
        const leaveYearSelector = document.getElementById('leaveYearSelector');
        if (leaveYearSelector) {
            leaveYearSelector.addEventListener('change', (e) => {
                this.loadPaidLeaves(e.target.value);
            });
        }
    }
    
    setupReportEvents() {
        // レポート生成ボタン
        const generateReportBtn = document.getElementById('generateReportBtn');
        if (generateReportBtn) {
            generateReportBtn.addEventListener('click', () => {
                this.generateReport();
            });
        }
        
        // CSVエクスポートボタン
        const exportReportBtn = document.getElementById('exportReportBtn');
        if (exportReportBtn) {
            exportReportBtn.addEventListener('click', () => {
                this.exportReportCSV();
            });
        }
        
        // レポート月の初期値設定
        const reportMonth = document.getElementById('reportMonth');
        if (reportMonth) {
            reportMonth.value = new Date().toISOString().slice(0, 7);
        }
    }
    
    // ===== シフト管理機能 =====
    
    updateShiftEmployeeSelect() {
        const select = document.getElementById('shiftEmployeeSelect');
        if (select && this.employees) {
            select.innerHTML = '<option value="">社員を選択してください</option>';
            
            this.employees.forEach(emp => {
                const option = document.createElement('option');
                option.value = emp.id;
                option.textContent = emp.name;
                select.appendChild(option);
            });
        }
    }
    
    async submitShift() {
        try {
            const employeeId = document.getElementById('shiftEmployeeSelect').value;
            const date = document.getElementById('shiftDate').value;
            const shiftType = document.getElementById('shiftType').value;
            const clientName = document.getElementById('clientName').value;
            const isDriver = document.getElementById('isDriver').checked;
            const isSc = document.getElementById('isSc').checked;
            const notes = document.getElementById('shiftNotes').value;
            
            if (!employeeId || !date || !shiftType) {
                this.showMessage('必須項目を入力してください', 'error');
                return;
            }
            
            const shiftData = {
                employee_id: parseInt(employeeId),
                date,
                shift_type: shiftType,
                client_name: clientName,
                is_driver: isDriver,
                is_sc: isSc,
                notes
            };
            
            const response = await axios.post('/api/shifts', shiftData, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            
            // フォームリセット
            document.getElementById('shiftForm').reset();
            
            // シフト一覧を再読み込み
            const currentMonth = document.getElementById('shiftMonthSelector').value;
            await this.loadShifts(currentMonth);
            
        } catch (error) {
            console.error('Shift submission error:', error);
            this.showMessage(error.response?.data?.error || 'シフトの保存に失敗しました', 'error');
        }
    }
    
    async loadShifts(month) {
        try {
            const response = await axios.get(`/api/shifts?month=${month}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const shifts = response.data.shifts;
            this.displayShifts(shifts);
            
        } catch (error) {
            console.error('Error loading shifts:', error);
            this.showMessage('シフト一覧の取得に失敗しました', 'error');
        }
    }
    
    displayShifts(shifts) {
        const container = document.getElementById('shiftsTable');
        if (!container) return;
        
        let html = `
            <table class="min-w-full divide-y divide-gray-200">
                <thead class="bg-gray-50">
                    <tr>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">日付</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">社員名</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">シフト種別</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">クライアント</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">役割</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">備考</th>
                    </tr>
                </thead>
                <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        if (shifts.length === 0) {
            html += `
                <tr>
                    <td colspan="6" class="px-6 py-4 text-center text-gray-500">シフトがありません</td>
                </tr>
            `;
        } else {
            shifts.forEach(shift => {
                const shiftTypeText = {
                    'work': '勤務',
                    'rest': '休日',
                    'paid_leave': '有給'
                }[shift.shift_type] || shift.shift_type;
                
                let roles = [];
                if (shift.is_driver) roles.push('ドライバー');
                if (shift.is_sc) roles.push('助手');
                const roleText = roles.length > 0 ? roles.join(', ') : '-';
                
                html += `
                    <tr>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${shift.date}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${shift.employee_name}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${shiftTypeText}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${shift.client_name || '-'}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${roleText}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${shift.notes || '-'}</td>
                    </tr>
                `;
            });
        }
        
        html += `
                </tbody>
            </table>
        `;
        
        container.innerHTML = html;
    }
    
    // ===== 有給管理機能 =====
    
    updateLeaveEmployeeSelect() {
        const select = document.getElementById('leaveEmployeeSelect');
        if (select && this.employees) {
            select.innerHTML = '<option value="">社員を選択してください</option>';
            
            this.employees.forEach(emp => {
                const option = document.createElement('option');
                option.value = emp.id;
                option.textContent = emp.name;
                select.appendChild(option);
            });
        }
    }
    
    async loadPaidLeaveBalance(employeeId) {
        if (!employeeId) {
            document.getElementById('leaveBalanceDisplay').style.display = 'none';
            return;
        }
        
        try {
            const year = new Date().getFullYear();
            const response = await axios.get(`/api/paid-leaves/balance/${employeeId}?year=${year}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const balance = response.data;
            document.getElementById('remainingLeaves').textContent = balance.remaining || 5;
            document.getElementById('usedLeaves').textContent = balance.used || 0;
            document.getElementById('leaveBalanceDisplay').style.display = 'block';
            
        } catch (error) {
            console.error('Error loading paid leave balance:', error);
            document.getElementById('leaveBalanceDisplay').style.display = 'none';
        }
    }
    
    async submitPaidLeave() {
        try {
            const employeeId = document.getElementById('leaveEmployeeSelect').value;
            const startDate = document.getElementById('leaveStartDate').value;
            const endDate = document.getElementById('leaveEndDate').value;
            const reason = document.getElementById('leaveReason').value;
            
            if (!employeeId || !startDate || !endDate || !reason) {
                this.showMessage('すべての項目を入力してください', 'error');
                return;
            }
            
            const leaveData = {
                employee_id: parseInt(employeeId),
                leave_date: startDate, // APIは1日分の申請のため
                reason
            };
            
            const response = await axios.post('/api/paid-leaves/request', leaveData, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(response.data.message, 'success');
            
            // フォームリセット
            document.getElementById('paidLeaveForm').reset();
            document.getElementById('leaveBalanceDisplay').style.display = 'none';
            
            // 有給履歴を再読み込み
            const currentYear = document.getElementById('leaveYearSelector').value;
            await this.loadPaidLeaves(currentYear);
            
        } catch (error) {
            console.error('Paid leave submission error:', error);
            this.showMessage(error.response?.data?.error || '有給申請に失敗しました', 'error');
        }
    }
    
    async loadPaidLeaves(year) {
        try {
            const response = await axios.get(`/api/paid-leaves?year=${year}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const leaves = response.data.paid_leaves;
            this.displayPaidLeaves(leaves);
            
        } catch (error) {
            console.error('Error loading paid leaves:', error);
            this.showMessage('有給履歴の取得に失敗しました', 'error');
        }
    }
    
    displayPaidLeaves(leaves) {
        const container = document.getElementById('paidLeavesTable');
        if (!container) return;
        
        // 未承認の申請を先に表示するようにソート
        const sortedLeaves = [...leaves].sort((a, b) => {
            // 未承認を先に
            if (a.approved === 0 && b.approved !== 0) return -1;
            if (a.approved !== 0 && b.approved === 0) return 1;
            // 同じステータスなら日付順（新しい順）
            return new Date(b.leave_date) - new Date(a.leave_date);
        });
        
        // 未承認の申請数をカウント
        const pendingCount = leaves.filter(l => l.approved === 0).length;
        
        let html = '';
        
        // 未承認申請がある場合はアラートを表示
        if (pendingCount > 0) {
            html += `
                <div class="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <div class="flex items-center">
                        <i class="fas fa-exclamation-circle text-yellow-600 mr-2"></i>
                        <span class="font-medium text-yellow-800">未承認の有給申請が ${pendingCount} 件あります</span>
                    </div>
                </div>
            `;
        }
        
        html += `
            <table class="min-w-full divide-y divide-gray-200">
                <thead class="bg-gray-50">
                    <tr>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状態</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">社員名</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">取得日</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">理由</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">申請日</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">種別</th>
                        <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
                    </tr>
                </thead>
                <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        if (sortedLeaves.length === 0) {
            html += `
                <tr>
                    <td colspan="7" class="px-4 py-4 text-center text-gray-500">有給申請がありません</td>
                </tr>
            `;
        } else {
            sortedLeaves.forEach(leave => {
                // 承認状態のバッジ
                let statusBadge = '';
                let rowClass = '';
                if (leave.approved === 1) {
                    statusBadge = '<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800"><i class="fas fa-check mr-1"></i>承認済</span>';
                } else if (leave.approved === 0) {
                    statusBadge = '<span class="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800"><i class="fas fa-clock mr-1"></i>未承認</span>';
                    rowClass = 'bg-yellow-50';
                } else {
                    statusBadge = '<span class="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800"><i class="fas fa-times mr-1"></i>却下</span>';
                }
                
                // 種別（強制取得かどうか）
                const typeLabel = leave.is_mandatory 
                    ? '<span class="px-2 py-1 text-xs font-medium rounded-full bg-purple-100 text-purple-800">強制取得</span>'
                    : '<span class="px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-800">通常申請</span>';
                
                // 操作ボタン（未承認の場合のみ表示）
                let actionButtons = '';
                if (leave.approved === 0) {
                    actionButtons = `
                        <div class="flex space-x-2">
                            <button onclick="window.adminApp.approvePaidLeave(${leave.id}, true)" 
                                    class="px-3 py-1 bg-green-600 text-white text-xs rounded hover:bg-green-700 transition-colors">
                                <i class="fas fa-check mr-1"></i>承認
                            </button>
                            <button onclick="window.adminApp.approvePaidLeave(${leave.id}, false)" 
                                    class="px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700 transition-colors">
                                <i class="fas fa-times mr-1"></i>却下
                            </button>
                        </div>
                    `;
                } else {
                    actionButtons = '<span class="text-gray-400 text-sm">-</span>';
                }
                
                html += `
                    <tr class="${rowClass}">
                        <td class="px-4 py-3 whitespace-nowrap">${statusBadge}</td>
                        <td class="px-4 py-3 whitespace-nowrap text-sm font-medium text-gray-900">${leave.employee_name}</td>
                        <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-900">${leave.leave_date}</td>
                        <td class="px-4 py-3 text-sm text-gray-900 max-w-xs truncate" title="${leave.reason || ''}">${leave.reason || '-'}</td>
                        <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-500">${new Date(leave.created_at).toLocaleDateString('ja-JP')}</td>
                        <td class="px-4 py-3 whitespace-nowrap">${typeLabel}</td>
                        <td class="px-4 py-3 whitespace-nowrap">${actionButtons}</td>
                    </tr>
                `;
            });
        }
        
        html += `
                </tbody>
            </table>
        `;
        
        container.innerHTML = html;
    }
    
    // 有給申請の承認/却下
    async approvePaidLeave(leaveId, approved) {
        const action = approved ? '承認' : '却下';
        if (!confirm(`この有給申請を${action}しますか？`)) {
            return;
        }
        
        try {
            await axios.post('/api/paid-leaves/approve', {
                leave_id: leaveId,
                approved: approved ? 1 : -1,
                approved_by: this.currentUser?.id || 1
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(`有給申請を${action}しました`, 'success');
            
            // 現在選択されている年で履歴を再読み込み
            const yearSelector = document.getElementById('leaveYearSelector');
            const currentYear = yearSelector ? yearSelector.value : new Date().getFullYear().toString();
            await this.loadPaidLeaves(currentYear);
            
            // 有給取得状況も更新
            const statusYearSelector = document.getElementById('statusYearSelector');
            if (statusYearSelector) {
                await this.loadPaidLeaveStatus(statusYearSelector.value);
            }
            
        } catch (error) {
            console.error('有給承認エラー:', error);
            this.showMessage(error.response?.data?.error || `有給申請の${action}に失敗しました`, 'error');
        }
    }
    
    // ===== レポート生成機能 =====
    
    updateReportEmployeeSelect() {
        const select = document.getElementById('reportEmployeeSelect');
        if (select && this.employees) {
            select.innerHTML = '<option value="">社員を選択してください</option>';
            
            this.employees.forEach(emp => {
                const option = document.createElement('option');
                option.value = emp.id;
                option.textContent = emp.name;
                select.appendChild(option);
            });
        }
    }
    
    async generateReport() {
        try {
            const employeeId = document.getElementById('reportEmployeeSelect').value;
            const month = document.getElementById('reportMonth').value;
            
            if (!employeeId || !month) {
                this.showMessage('社員と対象月を選択してください', 'error');
                return;
            }
            
            const response = await axios.get(`/api/reports/monthly/${employeeId}?month=${month}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const report = response.data;
            this.displayReport(report);
            
        } catch (error) {
            console.error('Error generating report:', error);
            this.showMessage('レポート生成に失敗しました', 'error');
        }
    }
    
    displayReport(report) {
        // 統計サマリーの表示
        document.getElementById('totalWorkDays').textContent = report.summary.total_work_days;
        document.getElementById('totalWorkHours').textContent = Math.floor(report.summary.total_work_minutes / 60) + 'h ' + (report.summary.total_work_minutes % 60) + 'm';
        document.getElementById('totalBreakHours').textContent = Math.floor((report.summary.total_break_minutes || 0) / 60) + 'h ' + ((report.summary.total_break_minutes || 0) % 60) + 'm';
        document.getElementById('totalOvertimeHours').textContent = Math.floor(report.summary.total_overtime_minutes / 60) + 'h ' + (report.summary.total_overtime_minutes % 60) + 'm';
        document.getElementById('totalPaidLeaves').textContent = report.summary.paid_leaves_taken;
        
        document.getElementById('reportSummary').style.display = 'grid';
        
        // 詳細テーブルの表示
        const container = document.getElementById('reportTable');
        if (!container) return;
        
        let html = `
            <table class="min-w-full divide-y divide-gray-200">
                <thead class="bg-gray-50">
                    <tr>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">日付</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">出勤</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">退勤</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">勤務時間</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">休憩時間</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">残業時間</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">備考</th>
                    </tr>
                </thead>
                <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        if (report.attendance.length === 0) {
            html += `
                <tr>
                    <td colspan="7" class="px-6 py-4 text-center text-gray-500">記録がありません</td>
                </tr>
            `;
        } else {
            report.attendance.forEach(record => {
                const workHours = Math.floor(record.work_minutes / 60) + ':' + String(record.work_minutes % 60).padStart(2, '0');
                const breakHours = Math.floor((record.break_minutes || 0) / 60) + ':' + String((record.break_minutes || 0) % 60).padStart(2, '0');
                const overtimeHours = Math.floor(record.overtime_minutes / 60) + ':' + String(record.overtime_minutes % 60).padStart(2, '0');
                
                html += `
                    <tr>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${record.date}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${record.start_time || '-'}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${record.end_time || '-'}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${workHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">${breakHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${overtimeHours}</td>
                        <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">${record.notes || '-'}</td>
                    </tr>
                `;
            });
        }
        
        html += `
                </tbody>
            </table>
        `;
        
        container.innerHTML = html;
        document.getElementById('reportDetails').style.display = 'block';
        
        // レポートデータを保存（CSV出力用）
        this.currentReport = report;
    }
    
    exportReportCSV() {
        if (!this.currentReport) {
            this.showMessage('エクスポートするレポートがありません', 'error');
            return;
        }
        
        const report = this.currentReport;
        let csv = 'Date,Start Time,End Time,Work Hours,Break Hours,Overtime Hours,Notes\n';
        
        report.attendance.forEach(record => {
            const workHours = Math.floor(record.work_minutes / 60) + ':' + String(record.work_minutes % 60).padStart(2, '0');
            const breakHours = Math.floor((record.break_minutes || 0) / 60) + ':' + String((record.break_minutes || 0) % 60).padStart(2, '0');
            const overtimeHours = Math.floor(record.overtime_minutes / 60) + ':' + String(record.overtime_minutes % 60).padStart(2, '0');
            
            csv += `${record.date},${record.start_time || ''},${record.end_time || ''},${workHours},${breakHours},${overtimeHours},"${record.notes || ''}"\n`;
        });
        
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `attendance-report-${report.employee_id}-${new Date().toISOString().slice(0, 7)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        this.showMessage('CSVファイルをエクスポートしました', 'success');
    }
    
    // ===== TKC給与エクスポート機能 =====
    
    async previewTkcData() {
        try {
            const month = document.getElementById('tkcExportMonth').value || new Date().toISOString().slice(0, 7);
            const employeeType = document.getElementById('tkcEmployeeType').value;
            
            const response = await axios.get(`/api/export/tkc/${employeeType}?month=${month}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const data = response.data;
            this.showTkcPreview(data);
            
        } catch (error) {
            console.error('TKC preview error:', error);
            this.showMessage(error.response?.data?.error || 'データ確認に失敗しました', 'error');
        }
    }
    
    showTkcPreview(data) {
        const modal = document.createElement('div');
        modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50';
        
        const employeeTypeText = data.employee_type === 'employee' ? '従業員' : '雑給';
        
        modal.innerHTML = `
            <div class="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden">
                <div class="px-6 py-4 border-b border-gray-200">
                    <div class="flex justify-between items-center">
                        <h3 class="text-lg font-medium">TKCデータ確認 (${employeeTypeText} - ${data.month})</h3>
                        <button id="closeTkcPreview" class="text-gray-400 hover:text-gray-600">
                            <i class="fas fa-times text-xl"></i>
                        </button>
                    </div>
                    <p class="text-sm text-gray-600 mt-1">対象件数: ${data.count}件</p>
                </div>
                <div class="p-6 overflow-y-auto max-h-[70vh]">
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200 text-xs">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">社員番号</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">氏名</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">平日出勤</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">休日出勤</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">出勤時間</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">時間外労働</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">深夜労働</th>
                                    <th class="px-2 py-2 text-left font-medium text-gray-500">有休日数</th>
                                </tr>
                            </thead>
                            <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        data.data.forEach(record => {
            modal.innerHTML += `
                <tr>
                    <td class="px-2 py-2 whitespace-nowrap">${record['社員番号(必須)']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['社員氏名(ﾃﾝﾌﾟﾚｰﾄ項目)']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['平日出勤']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['休日出勤']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['出勤時間']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['時間外労働']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['深夜労働']}</td>
                    <td class="px-2 py-2 whitespace-nowrap">${record['有休日数']}</td>
                </tr>
            `;
        });
        
        modal.innerHTML += `
                            </tbody>
                        </table>
                    </div>
                </div>
                <div class="px-6 py-4 border-t border-gray-200 flex justify-end space-x-3">
                    <button id="closePreviewBtn" class="px-4 py-2 text-gray-600 hover:text-gray-800">
                        閉じる
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // イベントリスナー設定
        document.getElementById('closeTkcPreview').addEventListener('click', () => {
            document.body.removeChild(modal);
        });
        document.getElementById('closePreviewBtn').addEventListener('click', () => {
            document.body.removeChild(modal);
        });
        
        // 背景クリックで閉じる
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                document.body.removeChild(modal);
            }
        });
    }
    
    async exportTkcData() {
        try {
            const month = document.getElementById('tkcExportMonth').value || new Date().toISOString().slice(0, 7);
            const employeeType = document.getElementById('tkcEmployeeType').value;
            
            // CSVダウンロードURL
            const url = `/api/export/tkc/${employeeType}/csv?month=${month}`;
            
            // 新しいタブでCSVダウンロードを開始
            const link = document.createElement('a');
            link.href = url;
            link.download = `tkc_export_${employeeType}_${month}.csv`;
            link.style.display = 'none';
            
            // 認証ヘッダーを含むfetchを使用
            const response = await fetch(url, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            if (!response.ok) {
                throw new Error('エクスポートに失敗しました');
            }
            
            // UTF-8 BOM付きCSVとしてblobを作成
            const blob = await response.blob();
            const downloadUrl = window.URL.createObjectURL(blob);
            
            // ダウンロードファイル名を設定（既に1617行目で設定済み）
            link.href = downloadUrl;
            
            document.body.appendChild(link);
            link.click();
            
            document.body.removeChild(link);
            window.URL.revokeObjectURL(downloadUrl);
            
            this.showMessage('TKC CSVファイルをダウンロードしました（UTF-8 BOM付き）', 'success');
            
        } catch (error) {
            console.error('TKC export error:', error);
            this.showMessage('CSVエクスポートに失敗しました', 'error');
        }
    }
    
    // === 従業員管理機能 ===
    
    displayEmployees(employees) {
        console.log('displayEmployees called with', employees.length, 'employees');
        const tbody = document.getElementById('employeeTableBody');
        if (!tbody) {
            console.error('employeeTableBody not found');
            return;
        }
        
        tbody.innerHTML = '';
        console.log('Table cleared, adding', employees.length, 'rows');
        
        employees.forEach(employee => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="px-4 py-3 text-sm text-gray-900">${employee.employee_number || '未設定'}</td>
                <td class="px-4 py-3 text-sm text-gray-900">${employee.name}</td>
                <td class="px-4 py-3 text-sm text-gray-900">${employee.department || '未設定'}</td>
                <td class="px-4 py-3 text-sm text-gray-900">${employee.position || '未設定'}</td>
                <td class="px-4 py-3 text-sm">
                    <span class="px-2 py-1 text-xs rounded-full ${employee.active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                        ${employee.active ? '有効' : '無効'}
                    </span>
                </td>
                <td class="px-4 py-3 text-sm">
                    <button onclick="console.log('Edit button clicked for employee:', ${employee.id}); adminApp.editEmployee(${employee.id})" class="text-blue-600 hover:text-blue-900 mr-3">
                        <i class="fas fa-edit"></i> 編集
                    </button>
                    <button onclick="console.log('Delete button clicked for employee:', ${employee.id}); adminApp.deleteEmployee(${employee.id})" class="text-red-600 hover:text-red-900">
                        <i class="fas fa-trash"></i> 削除
                    </button>
                </td>
            `;
            tbody.appendChild(row);
        });
    }
    
    initializeEmployeeManagement() {
        console.log('=== initializeEmployeeManagement called ===');
        
        // 従業員追加ボタンのイベントリスナー
        const addBtn = document.getElementById('addEmployeeBtn');
        if (addBtn) {
            // 既存のイベントリスナーを削除するために、新しいボタンに置き換え
            const newAddBtn = addBtn.cloneNode(true);
            addBtn.parentNode.replaceChild(newAddBtn, addBtn);
            
            // 新しいボタンにイベントリスナーを追加
            newAddBtn.addEventListener('click', () => {
                console.log('=== Add employee button clicked ===');
                this.showEmployeeModal();
            });
            console.log('Employee add button event listener registered');
        }
        
        // 初期データ読み込み
        this.loadEmployees();
    }
    
    showEmployeeModal(employee = null) {
        console.log('=== showEmployeeModal called ===');
        console.log('Employee:', employee);
        
        // 既存のモーダルを削除（重複防止）
        const existingModal = document.querySelector('.fixed.inset-0.bg-black.bg-opacity-50');
        if (existingModal) {
            console.log('Removing existing modal');
            existingModal.remove();
        }
        
        const isEdit = employee !== null;
        const title = isEdit ? '従業員編集' : '新規従業員追加';
        
        const modal = document.createElement('div');
        modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 overflow-y-auto py-4';
        modal.innerHTML = `
            <div class="bg-white rounded-lg p-6 w-full max-w-lg mx-4 my-4 max-h-[90vh] overflow-y-auto">
                <h3 class="text-lg font-bold mb-4 sticky top-0 bg-white pb-2 border-b">${title}</h3>
                <form id="employeeForm">
                    <div class="grid grid-cols-2 gap-4">
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">社員番号</label>
                            <input type="text" id="employeeNumber" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                   value="${employee?.employee_number || ''}" placeholder="自動生成">
                        </div>
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">氏名 *</label>
                            <input type="text" id="employeeName" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                   value="${employee?.name || ''}" required>
                        </div>
                    </div>
                    <div class="mb-3">
                        <label class="block text-sm font-medium text-gray-700 mb-1">メールアドレス</label>
                        <input type="email" id="employeeEmail" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                               value="${employee?.email || ''}" placeholder="例: example@company.com">
                    </div>
                    <div class="mb-3">
                        <label class="block text-sm font-medium text-gray-700 mb-1">電話番号</label>
                        <input type="tel" id="employeePhone" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                               value="${employee?.phone || ''}" placeholder="例: 090-1234-5678">
                    </div>
                    <div class="grid grid-cols-2 gap-4">
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">部署</label>
                            <input type="text" id="employeeDepartment" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                   value="${employee?.department || ''}" placeholder="例: 営業部">
                        </div>
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">役職</label>
                            <input type="text" id="employeePosition" class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                   value="${employee?.position || ''}" placeholder="例: 主任">
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-4">
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">雇用形態</label>
                            <select id="employeeType" class="w-full p-2 border border-gray-300 rounded-md text-sm">
                                <option value="employee" ${employee?.employee_type === 'employee' ? 'selected' : ''}>正社員</option>
                                <option value="miscellaneous" ${employee?.employee_type === 'miscellaneous' ? 'selected' : ''}>雑給</option>
                            </select>
                        </div>
                        <div class="mb-3">
                            <label class="block text-sm font-medium text-gray-700 mb-1">所定始業時刻</label>
                            <select id="standardStartTime" class="w-full p-2 border border-gray-300 rounded-md text-sm">
                                <option value="08:00" ${employee?.standard_start_time === '08:00' ? 'selected' : ''}>08:00</option>
                                <option value="09:00" ${employee?.standard_start_time === '09:00' || !employee?.standard_start_time ? 'selected' : ''}>09:00</option>
                            </select>
                        </div>
                    </div>
                    
                    <!-- 業務能力 -->
                    <div class="mb-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                        <h4 class="text-sm font-bold text-gray-700 mb-2">
                            <i class="fas fa-user-cog mr-1"></i>業務能力
                        </h4>
                        <div class="flex space-x-4">
                            <label class="flex items-center">
                                <input type="checkbox" id="driverCapable" class="mr-2" ${employee?.driver_capable ? 'checked' : ''}>
                                <span class="text-sm">ドライバー可</span>
                            </label>
                            <label class="flex items-center">
                                <input type="checkbox" id="scCapable" class="mr-2" ${employee?.sc_capable ? 'checked' : ''}>
                                <span class="text-sm">SC可</span>
                            </label>
                        </div>
                    </div>
                    
                    <!-- 有給休暇設定 -->
                    <div class="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                        <h4 class="text-sm font-bold text-blue-800 mb-2">
                            <i class="fas fa-umbrella-beach mr-1"></i>有給休暇設定
                        </h4>
                        <div class="grid grid-cols-2 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">年間日数</label>
                                <input type="number" id="annualPaidLeaveDays" min="0" max="40" 
                                       class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                       value="${employee?.annual_paid_leave_days || 10}" required>
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">付与年度</label>
                                <input type="number" id="paidLeaveGrantYear" min="2020" max="2030" 
                                       class="w-full p-2 border border-gray-300 rounded-md text-sm" 
                                       value="${employee?.paid_leave_grant_year || new Date().getFullYear()}">
                            </div>
                        </div>
                    </div>
                    
                    ${isEdit ? `
                    <div class="mb-3">
                        <label class="block text-sm font-medium text-gray-700 mb-1">ステータス</label>
                        <select id="employeeActive" class="w-full p-2 border border-gray-300 rounded-md text-sm">
                            <option value="1" ${employee?.active ? 'selected' : ''}>有効</option>
                            <option value="0" ${!employee?.active ? 'selected' : ''}>無効（退職等）</option>
                        </select>
                    </div>
                    ` : ''}
                    <div class="flex justify-end space-x-3 pt-3 border-t sticky bottom-0 bg-white">
                        <button type="button" id="cancelEmployeeBtn" class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 text-sm">
                            キャンセル
                        </button>
                        <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm" id="submitEmployeeBtn">
                            ${isEdit ? '更新' : '追加'}
                        </button>
                    </div>
                </form>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // キャンセルボタン
        document.getElementById('cancelEmployeeBtn').addEventListener('click', () => {
            console.log('Cancel button clicked');
            document.body.removeChild(modal);
        });
        
        // 送信ボタンのクリックイベント（デバッグ用）
        const submitBtn = document.getElementById('submitEmployeeBtn');
        if (submitBtn) {
            submitBtn.addEventListener('click', (e) => {
                console.log('=== Submit button CLICKED ===');
                console.log('Button type:', submitBtn.type);
                console.log('Form:', submitBtn.form);
            });
        }
        
        // フォーム送信
        const form = document.getElementById('employeeForm');
        console.log('=== Form submit event listener being added ===');
        console.log('Form element:', form);
        
        if (!form) {
            console.error('ERROR: employeeForm not found!');
            return;
        }
        
        console.log('Form is valid, adding submit listener');
        form.addEventListener('submit', async (e) => {
            console.log('=== FORM SUBMIT EVENT FIRED ===');
            console.log('Event:', e);
            e.preventDefault();
            e.stopPropagation();
            console.log('preventDefault called');
            
            const formData = {
                employee_number: document.getElementById('employeeNumber').value,
                name: document.getElementById('employeeName').value,
                email: document.getElementById('employeeEmail').value,
                phone: document.getElementById('employeePhone').value,
                department: document.getElementById('employeeDepartment').value,
                position: document.getElementById('employeePosition').value,
                employee_type: document.getElementById('employeeType').value,
                standard_start_time: document.getElementById('standardStartTime').value,
                annual_paid_leave_days: parseInt(document.getElementById('annualPaidLeaveDays').value) || 10,
                paid_leave_grant_year: parseInt(document.getElementById('paidLeaveGrantYear').value) || new Date().getFullYear(),
                driver_capable: document.getElementById('driverCapable').checked,
                sc_capable: document.getElementById('scCapable').checked,
            };
            
            if (isEdit) {
                formData.active = document.getElementById('employeeActive').value === '1';
            }
            
            try {
                const url = isEdit ? `/api/employees/${employee.id}` : '/api/employees';
                const method = isEdit ? 'PUT' : 'POST';
                
                console.log('=== Sending API request ===');
                console.log('URL:', url);
                console.log('Method:', method);
                console.log('Data:', formData);
                
                const response = await fetch(url, {
                    method: method,
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${this.sessionToken}`
                    },
                    body: JSON.stringify(formData)
                });
                
                console.log('=== API response received ===');
                console.log('Response status:', response.status);
                console.log('Response OK:', response.ok);
                
                if (!response.ok) {
                    const errorData = await response.json();
                    
                    // 無効な従業員が存在する場合は復活オプションを提示
                    if (response.status === 409 && errorData.error === 'inactive_employee_exists') {
                        document.body.removeChild(modal);
                        const shouldReactivate = confirm(
                            `${errorData.message}\n\n「OK」を押すと復活します。\n「キャンセル」を押すと新規登録をキャンセルします。`
                        );
                        
                        if (shouldReactivate) {
                            await this.reactivateEmployee(errorData.employee_id);
                        }
                        return;
                    }
                    
                    throw new Error(errorData.error || errorData.message || '保存に失敗しました');
                }
                
                document.body.removeChild(modal);
                console.log(`従業員を${isEdit ? '更新' : '追加'}しました - loadEmployees()を実行`);
                this.showMessage(`従業員を${isEdit ? '更新' : '追加'}しました`, 'success');
                await this.loadEmployees();
                console.log('loadEmployees() completed');
                
            } catch (error) {
                console.error('Error saving employee:', error);
                console.error('Error details:', error.stack);
                this.showMessage(error.message || '保存に失敗しました', 'error');
                // モーダルは閉じない（エラー時はフォームを残す）
            }
        });
        
        // モーダル外クリックで閉じる（確認ダイアログ付き）
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                // フォームに入力があるかチェック
                const name = document.getElementById('employeeName')?.value?.trim();
                const email = document.getElementById('employeeEmail')?.value?.trim();
                const phone = document.getElementById('employeePhone')?.value?.trim();
                const department = document.getElementById('employeeDepartment')?.value?.trim();
                const position = document.getElementById('employeePosition')?.value?.trim();
                
                const hasInput = name || email || phone || department || position;
                
                if (hasInput) {
                    // 入力がある場合は確認
                    if (confirm('入力中のデータがあります。閉じてもよろしいですか？')) {
                        document.body.removeChild(modal);
                    }
                } else {
                    // 入力がない場合はそのまま閉じる
                    document.body.removeChild(modal);
                }
            }
        });
    }
    
    async editEmployee(employeeId) {
        console.log('=== editEmployee called ===');
        console.log('Employee ID:', employeeId);
        console.log('Session token:', this.sessionToken ? 'present' : 'missing');
        
        try {
            const response = await fetch('/api/employees', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            console.log('Employees list response:', response.status);
            
            if (!response.ok) {
                throw new Error('従業員データの取得に失敗しました');
            }
            
            const data = await response.json();
            console.log('Total employees:', data.employees.length);
            
            const employee = data.employees.find(emp => emp.id === employeeId);
            console.log('Found employee:', employee);
            
            if (employee) {
                this.showEmployeeModal(employee);
            } else {
                this.showMessage('従業員が見つかりません', 'error');
            }
            
        } catch (error) {
            console.error('Error loading employee:', error);
            this.showMessage('従業員データの読み込みに失敗しました', 'error');
        }
    }
    
    async deleteEmployee(employeeId) {
        console.log('=== deleteEmployee called ===');
        console.log('Employee ID:', employeeId);
        
        if (!confirm('この従業員を削除してもよろしいですか？\n※データは論理削除され、復旧可能です。')) {
            console.log('Delete cancelled by user');
            return;
        }
        
        console.log('Delete confirmed, proceeding...');
        
        try {
            const response = await fetch(`/api/employees/${employeeId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            console.log('Delete response status:', response.status);
            
            if (!response.ok) {
                throw new Error('削除に失敗しました');
            }
            
            this.showMessage('従業員を削除しました', 'success');
            console.log('Calling loadEmployees after delete...');
            await this.loadEmployees();
            console.log('loadEmployees completed');
            
        } catch (error) {
            console.error('Error deleting employee:', error);
            this.showMessage(error.message, 'error');
        }
    }
    
    async reactivateEmployee(employeeId) {
        console.log('=== reactivateEmployee called ===');
        console.log('Employee ID:', employeeId);
        
        try {
            const response = await fetch(`/api/employees/${employeeId}/reactivate`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.sessionToken}` 
                }
            });
            
            console.log('Reactivate response status:', response.status);
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || '復活に失敗しました');
            }
            
            const result = await response.json();
            this.showMessage(result.message || '従業員を復活しました', 'success');
            console.log('Calling loadEmployees after reactivate...');
            await this.loadEmployees();
            console.log('loadEmployees completed');
            
        } catch (error) {
            console.error('Error reactivating employee:', error);
            this.showMessage(error.message, 'error');
        }
    }
    
    initializeTkcExport() {
        // TKCエクスポート月の初期値設定
        setTimeout(() => {
            const tkcExportMonth = document.getElementById('tkcExportMonth');
            if (tkcExportMonth) {
                tkcExportMonth.value = new Date().toISOString().slice(0, 7);
            }
        }, 100);
    }
    
    // タブ切り替え時のデータ読み込み
    async loadTabData(tabName) {
        try {
            switch (tabName) {
                case 'shifts':
                    const shiftMonth = document.getElementById('shiftMonthSelector')?.value || new Date().toISOString().slice(0, 7);
                    await this.loadShifts(shiftMonth);
                    break;
                    
                case 'paidleaves':
                    const leaveYear = document.getElementById('leaveYearSelector')?.value || new Date().getFullYear().toString();
                    await this.loadPaidLeaves(leaveYear);
                    break;
                    
                case 'reports':
                    // レポートタブは手動生成のため何もしない
                    break;
                    
                case 'attendance':
                    // 勤怠タブは既に初期化で読み込み済み
                    break;
                    
                case 'admin':
                    // 管理タブの初期化
                    this.initializeEmployeeManagement();
                    this.initializeTkcExport();
                    break;
            }
        } catch (error) {
            console.error(`Error loading ${tabName} tab data:`, error);
        }
    }
    
    showMessage(message, type = 'info') {
        const messageArea = document.getElementById('messageArea');
        if (!messageArea) return;
        
        const messageDiv = document.createElement('div');
        
        const bgColor = {
            success: 'bg-green-100 border-green-400 text-green-700',
            error: 'bg-red-100 border-red-400 text-red-700',
            warning: 'bg-yellow-100 border-yellow-400 text-yellow-700',
            info: 'bg-blue-100 border-blue-400 text-blue-700'
        }[type];
        
        messageDiv.className = `p-4 border rounded-md mb-2 ${bgColor}`;
        messageDiv.textContent = message;
        
        messageArea.appendChild(messageDiv);
        
        setTimeout(() => {
            messageDiv.remove();
        }, 5000);
    }
}

// グローバルアクセス用
let adminApp;

// DOM読み込み完了後に初期化
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOMContentLoaded event fired');
    adminApp = new AdminApp();
    // グローバルにアクセス可能にする
    window.adminApp = adminApp;
});

// フォールバック：DOM読み込みが既に完了している場合
if (document.readyState !== 'loading') {
    console.log('DOM already loaded, initializing immediately');
    adminApp = new AdminApp();
    window.adminApp = adminApp;
}