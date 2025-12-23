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
        document.getElementById('breakStartBtn').addEventListener('click', () => this.handleBreakStart());
        document.getElementById('breakEndBtn').addEventListener('click', () => this.handleBreakEnd());
        
        // ログアウト
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());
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
            const response = await axios.post('/api/attendance/clock-in', {
                employee_id: this.user.id,
                location: 'モバイル'
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            if (response.data.warning) {
                this.showMessage(response.data.message, 'warning');
            } else {
                this.showMessage('出勤打刻が完了しました', 'success');
            }
        } catch (error) {
            const message = error.response?.data?.error || '出勤打刻に失敗しました';
            this.showMessage(message, 'error');
        }
    }
    
    async handleClockOut() {
        try {
            const response = await axios.post('/api/attendance/clock-out', {
                employee_id: this.user.id,
                location: 'モバイル'
            }, {
                headers: { Authorization: `Bearer ${this.sessionToken}` }
            });
            
            this.showMessage('退勤打刻が完了しました', 'success');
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