// 従業員用打刻システム
class EmployeeApp {
    constructor() {
        this.user = null;
        this.sessionToken = localStorage.getItem('session_token');
        
        this.init();
    }
    
    async init() {
        // セッション確認
        if (!this.sessionToken) {
            window.location.href = '/';
            return;
        }
        
        try {
            const response = await axios.get('/api/auth/me', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.user = response.data.user;
            
            if (this.user.role === 'admin') {
                window.location.href = '/dashboard';
                return;
            }
            
            this.setupEventListeners();
            this.updateTime();
            setInterval(() => this.updateTime(), 1000);
            
            // 勤怠履歴を表示
            await this.loadTodayAttendance();
            await this.loadMonthlyHistory();
            await this.loadMandatoryLeaveNotification(); // 強制取得通知を表示
            
        } catch (error) {
            console.error('認証エラー:', error);
            localStorage.removeItem('session_token');
            localStorage.removeItem('user');
            window.location.href = '/';
        }
    }
    
    setupEventListeners() {
        // 名前確認
        document.getElementById('confirmYes').addEventListener('click', () => {
            document.getElementById('confirmSection').classList.add('hidden');
            document.getElementById('clockSection').classList.remove('hidden');
        });
        
        document.getElementById('confirmNo').addEventListener('click', () => {
            alert('ログイン画面に戻ります');
            this.logout();
        });
        
        // 打刻ボタン
        document.getElementById('clockInBtn').addEventListener('click', () => this.handleClockIn());
        document.getElementById('clockOutBtn').addEventListener('click', () => this.handleClockOut());
        
        // ログアウト
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());
        
        // 月選択
        const monthSelector = document.getElementById('monthSelector');
        if (monthSelector) {
            monthSelector.addEventListener('change', () => this.loadMonthlyHistory());
        }
        
        // サマリー折りたたみ
        const summaryToggle = document.getElementById('summaryToggle');
        if (summaryToggle) {
            summaryToggle.addEventListener('click', () => {
                const summaryContent = document.getElementById('summaryContent');
                const toggleIcon = summaryToggle.querySelector('.toggle-icon');
                summaryContent.classList.toggle('hidden');
                toggleIcon.textContent = summaryContent.classList.contains('hidden') ? '▼' : '▲';
            });
        }
    }
    
    updateTime() {
        const now = new Date();
        const timeString = now.toLocaleTimeString('ja-JP', { 
            hour: '2-digit', 
            minute: '2-digit',
            second: '2-digit'
        });
        const dateString = now.toLocaleDateString('ja-JP', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long'
        });
        
        document.getElementById('currentTime').textContent = timeString;
        document.getElementById('currentDate').textContent = dateString;
    }
    
    async handleClockIn() {
        try {
            // 早朝業務・フレックス勤務チェックボックスの状態を取得
            const isEarlyWork = document.getElementById('isEarlyWork')?.checked || false;
            const isFlexibleWork = document.getElementById('isFlexibleWork')?.checked || false;
            
            // localStorageからログイン情報を取得
            const loginSource = localStorage.getItem('login_source') || 'bookmark'; // 'qr' or 'bookmark'
            const loginLocation = localStorage.getItem('login_location') || 'unknown'; // 'office', 'site-a', etc.
            
            const response = await axios.post('/api/attendance/clock-in', {
                employee_id: this.user.id,
                location: 'モバイル',
                is_early_work: isEarlyWork,
                is_flexible_work: isFlexibleWork,
                login_source: loginSource,
                login_location: loginLocation
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            // 使用後は削除（次回のログインで新しい値が設定される）
            localStorage.removeItem('login_source');
            localStorage.removeItem('login_location');
            
            // 遅刻判定
            if (response.data.is_late) {
                this.showMessage(
                    `⚠️ 遅刻しています（${response.data.late_minutes}分遅刻）\n出勤時刻: ${response.data.actual_clock_in_time.substring(11, 16)}`, 
                    'warning'
                );
            } else if (response.data.rounded) {
                // 丸め処理の通知
                this.showMessage(
                    `出勤打刻が完了しました\n実打刻: ${response.data.actual_clock_in_time.substring(11, 16)}\n記録時刻: ${response.data.clock_in_time.substring(11, 16)}（始業時刻に丸め）`, 
                    'info'
                );
            } else if (response.data.warning) {
                this.showMessage(response.data.message, 'warning');
            } else {
                this.showMessage('出勤打刻が完了しました', 'success');
            }
            
            // 今日の勤怠を更新
            await this.loadTodayAttendance();
        } catch (error) {
            const message = error.response?.data?.error || '出勤打刻に失敗しました';
            this.showMessage(message, 'error');
        }
    }
    
    async handleClockOut() {
        try {
            // 休憩時間の入力を促す
            const breakMinutesInput = prompt('休憩時間を入力してください（分）:', '60');
            
            if (breakMinutesInput === null) {
                // キャンセルされた場合
                return;
            }
            
            const breakMinutes = parseInt(breakMinutesInput, 10);
            
            if (isNaN(breakMinutes) || breakMinutes < 0) {
                this.showMessage('休憩時間は0分以上の数値で入力してください', 'error');
                return;
            }
            
            const response = await axios.post('/api/attendance/clock-out', {
                employee_id: this.user.id,
                location: 'モバイル',
                break_minutes: breakMinutes
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(`退勤打刻が完了しました（休憩時間: ${breakMinutes}分）`, 'success');
            
            // 今日の勤怠を更新
            await this.loadTodayAttendance();
        } catch (error) {
            const message = error.response?.data?.error || '退勤打刻に失敗しました';
            this.showMessage(message, 'error');
        }
    }
    
    async handleBreakStart() {
        try {
            const response = await axios.post('/api/attendance/break-start', {
                employee_id: this.user.id,
                location: 'モバイル'
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage('休憩開始打刻が完了しました', 'success');
            
            // 今日の勤怠を更新
            await this.loadTodayAttendance();
        } catch (error) {
            const message = error.response?.data?.error || '休憩開始打刻に失敗しました';
            this.showMessage(message, 'error');
        }
    }
    
    async handleBreakEnd() {
        try {
            const response = await axios.post('/api/attendance/break-end', {
                employee_id: this.user.id,
                location: 'モバイル'
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage(`休憩終了打刻が完了しました (休憩時間: ${response.data.break_minutes}分)`, 'success');
            
            // 今日の勤怠を更新
            await this.loadTodayAttendance();
        } catch (error) {
            const message = error.response?.data?.error || '休憩終了打刻に失敗しました';
            this.showMessage(message, 'error');
        }
    }
    
    async logout() {
        try {
            await axios.post('/api/auth/logout', {}, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
        } catch (error) {
            console.error('ログアウトエラー:', error);
        } finally {
            localStorage.removeItem('session_token');
            localStorage.removeItem('user');
            window.location.href = '/';
        }
    }
    
    // 今日の勤怠取得
    async loadTodayAttendance() {
        try {
            const response = await axios.get('/api/attendance/my-today', {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const data = response.data;
            this.displayTodayAttendance(data);
        } catch (error) {
            console.error('今日の勤怠取得エラー:', error);
        }
    }
    
    // 今日の勤怠表示
    displayTodayAttendance(data) {
        const container = document.getElementById('todayAttendance');
        if (!container) return;
        
        const formatTime = (timeStr) => {
            if (!timeStr) return '-';
            return new Date(timeStr).toLocaleTimeString('ja-JP', { 
                hour: '2-digit', 
                minute: '2-digit' 
            });
        };
        
        const formatMinutes = (minutes) => {
            if (!minutes) return '0時間0分';
            const hours = Math.floor(minutes / 60);
            const mins = minutes % 60;
            return `${hours}時間${mins}分 (${(minutes / 60).toFixed(2)}h)`;
        };
        
        const workStatus = data.clock_in_time && !data.clock_out_time ? 
            '<span class="text-green-600 font-bold">勤務中</span>' : 
            (data.clock_out_time ? '<span class="text-gray-600">退勤済み</span>' : '<span class="text-gray-400">未出勤</span>');
        
        container.innerHTML = `
            <div class="bg-white rounded-lg shadow p-4 mb-4">
                <div class="flex justify-between items-center mb-3">
                    <h3 class="text-lg font-bold text-gray-800">
                        <i class="fas fa-calendar-day mr-2"></i>今日の勤怠
                    </h3>
                    ${workStatus}
                </div>
                <div class="grid grid-cols-2 gap-3 text-sm">
                    <div class="bg-blue-50 p-3 rounded">
                        <div class="text-gray-600 mb-1">出勤</div>
                        <div class="font-bold text-blue-600">${formatTime(data.clock_in_time)}</div>
                    </div>
                    <div class="bg-red-50 p-3 rounded">
                        <div class="text-gray-600 mb-1">退勤</div>
                        <div class="font-bold text-red-600">${formatTime(data.clock_out_time)}</div>
                    </div>
                    <div class="bg-yellow-50 p-3 rounded">
                        <div class="text-gray-600 mb-1">休憩開始</div>
                        <div class="font-bold text-yellow-600">${formatTime(data.break_start_time)}</div>
                    </div>
                    <div class="bg-yellow-50 p-3 rounded">
                        <div class="text-gray-600 mb-1">休憩終了</div>
                        <div class="font-bold text-yellow-600">${formatTime(data.break_end_time)}</div>
                    </div>
                </div>
                <div class="mt-4 pt-4 border-t border-gray-200">
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <div class="text-gray-600 text-sm">勤務時間</div>
                            <div class="font-bold text-gray-800">${formatMinutes(data.work_minutes)}</div>
                        </div>
                        <div>
                            <div class="text-gray-600 text-sm">残業時間</div>
                            <div class="font-bold text-orange-600">${formatMinutes(data.overtime_minutes)}</div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
    
    // 月次履歴取得
    async loadMonthlyHistory() {
        try {
            const monthSelector = document.getElementById('monthSelector');
            const month = monthSelector ? monthSelector.value : this.getCurrentMonth();
            
            const response = await axios.get(`/api/attendance/my-history?month=${month}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const data = response.data;
            this.displayMonthlySummary(data.summary, month);
            this.displayHistoryTable(data.records, month);
        } catch (error) {
            console.error('月次履歴取得エラー:', error);
        }
    }
    
    // 月次サマリー表示
    displayMonthlySummary(summary, month) {
        const container = document.getElementById('monthlySummary');
        if (!container) return;
        
        const [year, monthNum] = month.split('-');
        
        container.innerHTML = `
            <div class="bg-white rounded-lg shadow mb-4">
                <div id="summaryToggle" class="p-4 cursor-pointer flex justify-between items-center hover:bg-gray-50">
                    <h3 class="text-lg font-bold text-gray-800">
                        <i class="fas fa-chart-bar mr-2"></i>${year}年${monthNum}月のサマリー
                    </h3>
                    <span class="toggle-icon text-gray-600">▼</span>
                </div>
                <div id="summaryContent" class="hidden p-4 pt-0">
                    <div class="grid grid-cols-2 gap-3 text-sm">
                        <div class="bg-blue-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">出勤日数</div>
                            <div class="font-bold text-blue-600 text-xl">${summary.total_work_days}日</div>
                        </div>
                        <div class="bg-green-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">総勤務時間</div>
                            <div class="font-bold text-green-600 text-xl">${summary.total_work_hours}h</div>
                            <div class="text-gray-500 text-xs mt-1">${Math.floor(summary.total_work_minutes / 60)}時間${summary.total_work_minutes % 60}分</div>
                        </div>
                        <div class="bg-orange-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">総残業時間</div>
                            <div class="font-bold text-orange-600 text-xl">${summary.total_overtime_hours}h</div>
                            <div class="text-gray-500 text-xs mt-1">${Math.floor(summary.total_overtime_minutes / 60)}時間${summary.total_overtime_minutes % 60}分</div>
                        </div>
                        <div class="bg-purple-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">平均勤務時間</div>
                            <div class="font-bold text-purple-600 text-xl">${summary.average_work_hours}h</div>
                        </div>
                        <div class="bg-yellow-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">休日出勤</div>
                            <div class="font-bold text-yellow-600 text-xl">${summary.total_holiday_work}日</div>
                        </div>
                        <div class="bg-pink-50 p-3 rounded">
                            <div class="text-gray-600 mb-1">有給取得</div>
                            <div class="font-bold text-pink-600 text-xl">${summary.total_paid_leaves}日</div>
                        </div>
                    </div>
                    <div class="mt-4 p-3 bg-gray-50 rounded">
                        <div class="text-xs text-gray-600 mb-2">
                            <i class="fas fa-info-circle mr-1"></i>給与計算用データ（TKC形式）
                        </div>
                        <div class="grid grid-cols-3 gap-2 text-xs">
                            <div>
                                <span class="text-gray-600">出勤時間:</span>
                                <span class="font-bold ml-1">${summary.total_work_hours}時間</span>
                            </div>
                            <div>
                                <span class="text-gray-600">時間外労働:</span>
                                <span class="font-bold ml-1">${summary.total_overtime_hours}時間</span>
                            </div>
                            <div>
                                <span class="text-gray-600">有休日数:</span>
                                <span class="font-bold ml-1">${summary.total_paid_leaves}日</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // サマリー折りたたみのイベントリスナーを再設定
        const summaryToggle = document.getElementById('summaryToggle');
        if (summaryToggle) {
            summaryToggle.addEventListener('click', () => {
                const summaryContent = document.getElementById('summaryContent');
                const toggleIcon = summaryToggle.querySelector('.toggle-icon');
                summaryContent.classList.toggle('hidden');
                toggleIcon.textContent = summaryContent.classList.contains('hidden') ? '▼' : '▲';
            });
        }
    }
    
    // 履歴テーブル表示
    displayHistoryTable(records, month) {
        const container = document.getElementById('historyTable');
        if (!container) return;
        
        const formatTime = (timeStr) => {
            if (!timeStr) return '-';
            return new Date(timeStr).toLocaleTimeString('ja-JP', { 
                hour: '2-digit', 
                minute: '2-digit' 
            });
        };
        
        const formatMinutes = (minutes) => {
            if (!minutes) return '-';
            const hours = Math.floor(minutes / 60);
            const mins = minutes % 60;
            return `${hours}h${mins}m`;
        };
        
        const formatDecimalHours = (minutes) => {
            if (!minutes) return '0.00h';
            return `${(minutes / 60).toFixed(2)}h`;
        };
        
        const rows = records.map(record => {
            const date = new Date(record.date + 'T00:00:00+09:00');
            const dateStr = `${date.getMonth() + 1}/${date.getDate()}`;
            const dayOfWeek = ['日', '月', '火', '水', '木', '金', '土'][date.getDay()];
            const dayClass = date.getDay() === 0 ? 'text-red-600' : date.getDay() === 6 ? 'text-blue-600' : '';
            
            const warningClass = record.work_minutes > 600 ? 'bg-yellow-50' : '';
            const holidayClass = record.is_holiday_work ? 'bg-blue-50' : '';
            
            return `
                <tr class="${warningClass} ${holidayClass} hover:bg-gray-50">
                    <td class="px-3 py-2 text-sm">
                        <span class="${dayClass}">${dateStr} (${dayOfWeek})</span>
                        ${record.is_holiday_work ? '<span class="ml-1 text-xs text-blue-600">休日</span>' : ''}
                    </td>
                    <td class="px-3 py-2 text-sm">${formatTime(record.clock_in_time)}</td>
                    <td class="px-3 py-2 text-sm">${formatTime(record.clock_out_time)}</td>
                    <td class="px-3 py-2 text-sm font-bold">${formatDecimalHours(record.work_minutes)}</td>
                    <td class="px-3 py-2 text-sm text-orange-600">${formatDecimalHours(record.overtime_minutes)}</td>
                    ${record.work_minutes > 600 ? '<td class="px-3 py-2 text-xs text-yellow-700"><i class="fas fa-exclamation-triangle"></i></td>' : '<td></td>'}
                </tr>
            `;
        }).join('');
        
        container.innerHTML = `
            <div class="bg-white rounded-lg shadow overflow-hidden">
                <div class="overflow-x-auto max-h-96 overflow-y-auto">
                    <table class="min-w-full divide-y divide-gray-200">
                        <thead class="bg-gray-100 sticky top-0">
                            <tr>
                                <th class="px-3 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">日付</th>
                                <th class="px-3 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">出勤</th>
                                <th class="px-3 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">退勤</th>
                                <th class="px-3 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">勤務</th>
                                <th class="px-3 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">残業</th>
                                <th class="px-3 py-3"></th>
                            </tr>
                        </thead>
                        <tbody class="bg-white divide-y divide-gray-200">
                            ${rows || '<tr><td colspan="6" class="px-3 py-4 text-center text-gray-500">勤怠データがありません</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }
    
    // 現在の月を取得（YYYY-MM形式）
    getCurrentMonth() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        return `${year}-${month}`;
    }
    
    async logout() {
        try {
            await axios.post('/api/auth/logout', {}, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
        } catch (error) {
            console.error('ログアウトエラー:', error);
        } finally {
            localStorage.removeItem('session_token');
            localStorage.removeItem('user');
            window.location.href = '/';
        }
    }
    
    // 強制取得通知を読み込む
    async loadMandatoryLeaveNotification() {
        try {
            const response = await axios.get(`/api/paid-leaves/mandatory/${this.user.employee_id}`, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            const mandatoryLeaves = response.data.mandatory_leaves || [];
            
            if (mandatoryLeaves.length > 0) {
                this.displayMandatoryLeaveNotification(mandatoryLeaves);
            }
        } catch (error) {
            console.error('強制取得通知の読み込みエラー:', error);
        }
    }
    
    // 強制取得通知を表示
    displayMandatoryLeaveNotification(mandatoryLeaves) {
        // clockSectionの最初に通知を挿入
        const clockSection = document.getElementById('clockSection');
        if (!clockSection) return;
        
        const notificationHtml = `
            <div class="mb-4 p-4 bg-red-50 border-2 border-red-300 rounded-lg">
                <div class="flex items-start">
                    <div class="flex-shrink-0">
                        <i class="fas fa-exclamation-triangle text-red-600 text-2xl"></i>
                    </div>
                    <div class="ml-3 flex-1">
                        <h3 class="text-lg font-bold text-red-800 mb-2">
                            <i class="fas fa-calendar-times mr-2"></i>
                            有給休暇の強制取得が設定されています
                        </h3>
                        <p class="text-sm text-red-700 mb-3">
                            管理者により以下の日付が有給休暇として指定されました。これらの日は出勤できません。
                        </p>
                        <div class="space-y-2">
                            ${mandatoryLeaves.map(leave => `
                                <div class="bg-white p-3 rounded border border-red-200">
                                    <div class="flex items-center justify-between">
                                        <div>
                                            <div class="font-bold text-gray-800">
                                                <i class="fas fa-calendar-day mr-2"></i>
                                                ${leave.leave_date}
                                            </div>
                                            <div class="text-sm text-gray-600 mt-1">
                                                理由: ${leave.mandatory_reason || '年5日取得義務達成のため'}
                                            </div>
                                        </div>
                                        <span class="px-3 py-1 bg-red-100 text-red-800 text-xs font-bold rounded-full">
                                            強制取得
                                        </span>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // clockSectionの最初に挿入
        clockSection.insertAdjacentHTML('afterbegin', notificationHtml);
    }
    
    showMessage(message, type = 'info') {
        const colors = {
            success: 'bg-green-100 border-green-400 text-green-700',
            error: 'bg-red-100 border-red-400 text-red-700',
            warning: 'bg-yellow-100 border-yellow-400 text-yellow-700',
            info: 'bg-blue-100 border-blue-400 text-blue-700'
        };
        
        const messageArea = document.getElementById('messageArea');
        messageArea.innerHTML = `
            <div class="p-3 border rounded ${colors[type]}">
                ${message}
            </div>
        `;
        
        setTimeout(() => {
            messageArea.innerHTML = '';
        }, 5000);
    }
}

// アプリ初期化
document.addEventListener('DOMContentLoaded', () => {
    new EmployeeApp();
});