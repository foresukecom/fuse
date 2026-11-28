document.addEventListener('DOMContentLoaded', function() {
    const themeSelect = document.getElementById('themeSelect');
    const minutesInput = document.getElementById('minutesInput');
    const secondsInput = document.getElementById('secondsInput');
    const startButton = document.getElementById('startTimer');
    const presetButtons = document.querySelectorAll('.presets button');
    const stopButton = document.getElementById('stopTimer');
    const status = document.getElementById('status');

    function isActiveTimer(state) {
        return Boolean(state && state.isRunning && state.totalSeconds > 0 && typeof state.startTime === 'number');
    }

    // 開始ボタンとワンクリックのボタンは、いつも同じ状態にする
    function setStartEnabled(enabled) {
        startButton.disabled = !enabled;
        presetButtons.forEach((button) => { button.disabled = !enabled; });
    }

    function showState(state) {
        if (!isActiveTimer(state)) {
            setStartEnabled(true);
            stopButton.disabled = true;
            return;
        }
        const elapsed = Math.floor((Date.now() - state.startTime) / 1000);
        const finished = elapsed >= state.totalSeconds;
        // 完了後も各タブに完了メッセージが残っているので、停止ボタンで消せるようにしておく
        setStartEnabled(finished);
        stopButton.disabled = false;
        status.textContent = finished ? '時間になりました' : 'タイマー実行中...';
    }

    // 例: 90 → 「1分30秒」、3600 → 「1時間」
    function formatDuration(totalSeconds) {
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        return [
            hours > 0 ? `${hours}時間` : '',
            minutes > 0 ? `${minutes}分` : '',
            seconds > 0 ? `${seconds}秒` : ''
        ].join('');
    }

    function startTimer(totalSeconds) {
        const timerState = {
            totalSeconds: totalSeconds,
            isRunning: true,
            startTime: Date.now()
        };
        // 各タブは storage.onChanged でタイマーの開始を受け取る
        chrome.storage.local.set({timerState: timerState}).then(() => {
            setStartEnabled(false);
            stopButton.disabled = false;
            status.textContent = `タイマー開始: ${formatDuration(totalSeconds)}`;
        });
    }

    // 保存されたテーマとタイマーの状態を読み込み
    Promise.all([
        chrome.storage.sync.get('selectedTheme'),
        chrome.storage.local.get('timerState')
    ]).then(([sync, local]) => {
        if (sync.selectedTheme) {
            themeSelect.value = sync.selectedTheme;
        }
        showState(local.timerState);
    });

    // テーマ変更はストレージ経由ですべてのタブに反映される
    themeSelect.addEventListener('change', function() {
        chrome.storage.sync.set({selectedTheme: themeSelect.value});
    });

    startButton.addEventListener('click', function() {
        const minutes = Number(minutesInput.value || 0);
        const seconds = Number(secondsInput.value || 0);
        const valid = [minutes, seconds].every((value) => Number.isInteger(value) && value >= 0);
        const totalSeconds = minutes * 60 + seconds;

        if (!valid || totalSeconds <= 0) {
            status.textContent = '時間を正しく設定してください';
            return;
        }
        startTimer(totalSeconds);
    });

    // ワンクリックのボタンは、入力欄をその時間にしてすぐに開始する
    presetButtons.forEach((button) => {
        button.addEventListener('click', function() {
            const minutes = Number(button.dataset.minutes);
            minutesInput.value = minutes;
            secondsInput.value = 0;
            startTimer(minutes * 60);
        });
    });

    stopButton.addEventListener('click', function() {
        chrome.storage.local.set({timerState: {isRunning: false}}).then(() => {
            setStartEnabled(true);
            stopButton.disabled = true;
            status.textContent = 'タイマーを停止しました';
        });
    });
});
