// ===========================================
// JANKEN — Jack In The Box
// Best of 3 with crown score tracking
// ===========================================

const HANDS = ['rock', 'paper', 'scissors'];
const WINS_TO_MATCH = 3;     // 先取3勝でマッチ確定

// 添付画像をimagesフォルダに配置して使う
const HAND_IMG = {
  rock:     'images/rock.jpg',
  paper:    'images/paper.jpg',
  scissors: 'images/scissors.jpg'
};

// マッチ確定時に出す画像（添付の写真を保存してね）
const MATCH_IMG = {
  win:  'images/win.jpg',
  lose: 'images/lose.jpg'
};

// 画像を事前にプリロード
const preloadedImages = {};
HANDS.forEach(h => {
  const img = new Image();
  img.src = HAND_IMG[h];
  preloadedImages[h] = img;
});

// DOM要素を取得
const imgYou         = document.getElementById('img-you');
const imgCpu         = document.getElementById('img-cpu');
const cardYou        = document.getElementById('card-you');
const cardCpu        = document.getElementById('card-cpu');
const crownsYou      = document.getElementById('crowns-you');
const crownsCpu      = document.getElementById('crowns-cpu');
const roundIndicator = document.getElementById('round-indicator');
const actionBtn      = document.getElementById('action-btn');
const btnLabel       = actionBtn.querySelector('.btn-label');
const btnSublabel    = actionBtn.querySelector('.btn-sublabel');
const resultOver     = document.getElementById('result-overlay');
const resultPrefix   = document.getElementById('result-prefix');
const resultText     = document.getElementById('result-text');
const matchScore     = document.getElementById('match-score');
const matchImg       = document.getElementById('match-img');
const confettiLayer  = document.getElementById('confetti-layer');
const rhYou          = document.getElementById('rh-you');
const rhCpu          = document.getElementById('rh-cpu');
const btnAgain       = document.getElementById('btn-again');

// ゲーム状態
let state    = 'idle';
let cycleId  = null;
let slowId   = null;
let youHand  = 'rock';
let cpuHand  = 'rock';

// マッチ（3回勝負）の状態
let scoreYou  = 0;
let scoreCpu  = 0;
let roundNum  = 1;
let matchOver = false;

// === BGM (YouTube IFrame API — plays to end then loops) ===
const BGM_VIDEO_ID = 'wNyAPDMKznU';

let ytPlayer    = null;
let ytReady     = false;
let isMuted     = false;
let bgmStarted  = false;

const muteBtn  = document.getElementById('mute-btn');
const muteIcon = document.getElementById('mute-icon');

window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('yt-player', {
    height: '1',
    width: '1',
    videoId: BGM_VIDEO_ID,
    playerVars: {
      autoplay: 0,
      controls: 0,
      disablekb: 1,
      modestbranding: 1,
      playsinline: 1,
      rel: 0,
      origin: window.location.origin
    },
    events: {
      onReady: () => {
        ytReady = true;
        console.log('[BGM] YouTube player ready');
      },
      onStateChange: (e) => {
        // 曲が最後まで終わったら頭から再生し直す（自然なループ）
        if (e.data === YT.PlayerState.ENDED && ytPlayer) {
          ytPlayer.seekTo(0, true);
          ytPlayer.playVideo();
        }
      },
      onError: (e) => {
        const codeMessages = {
          2:   'Invalid video ID',
          5:   'HTML5 player error',
          100: 'Video not found / private',
          101: '埋め込みが制限されています（このサイトでは再生不可）',
          150: '埋め込みが制限されています（このサイトでは再生不可）',
          153: 'YouTube上でのみ再生可能（埋め込み再生不可）'
        };
        const msg = codeMessages[e.data] || ('Unknown error code: ' + e.data);
        console.error('[BGM] YouTube error', e.data, '-', msg);
        showBgmFallback(msg);
      }
    }
  });
};

function showBgmFallback(msg) {
  if (document.getElementById('bgm-fallback')) return;
  const note = document.createElement('div');
  note.id = 'bgm-fallback';
  note.innerHTML =
    '♪ <a href="https://www.youtube.com/watch?v=' + BGM_VIDEO_ID + '" target="_blank" rel="noopener">' +
    'YouTubeで開く</a>' +
    '<span class="bgm-fallback-msg">' + msg + '</span>';
  document.body.appendChild(note);
  if (muteBtn) {
    muteBtn.classList.add('muted');
    muteBtn.disabled = true;
  }
}

function startBgm() {
  if (!ytReady || !ytPlayer || bgmStarted || isMuted) return;
  try {
    ytPlayer.playVideo();
    bgmStarted = true;
  } catch (err) { /* ignore */ }
}

function toggleMute() {
  if (!ytReady || !ytPlayer) {
    isMuted = !isMuted;
    updateMuteUI();
    return;
  }
  if (isMuted) {
    ytPlayer.unMute();
    if (!bgmStarted) {
      ytPlayer.playVideo();
      bgmStarted = true;
    }
  } else {
    ytPlayer.mute();
  }
  isMuted = !isMuted;
  updateMuteUI();
}

function updateMuteUI() {
  if (isMuted) {
    muteBtn.classList.add('muted');
    muteIcon.textContent = '♪̸';
  } else {
    muteBtn.classList.remove('muted');
    muteIcon.textContent = '♪';
  }
}

muteBtn.addEventListener('click', toggleMute);

// =========== Game logic ===========

// 初期描画とイベント登録
updateCrowns();
updateRoundIndicator();
render();
actionBtn.addEventListener('click', onAction);
btnAgain.addEventListener('click', onAgain);

function onAction() {
  if (state === 'idle') {
    startSpin();
  } else if (state === 'spinning') {
    stopSpin();
  }
}

// ① START
function startSpin() {
  startBgm();

  state = 'spinning';
  btnLabel.textContent = 'ストップ';
  btnSublabel.textContent = 'STOP';
  actionBtn.classList.add('active');
  cardYou.classList.add('spinning');
  cardCpu.classList.add('spinning');
  cycleHands(80);
}

function cycleHands(intervalMs) {
  if (cycleId) clearInterval(cycleId);
  cycleId = setInterval(() => {
    youHand = HANDS[Math.floor(Math.random() * 3)];
    cpuHand = HANDS[Math.floor(Math.random() * 3)];
    render();
  }, intervalMs);
}

// ② STOP — slow then lock
function stopSpin() {
  state = 'stopping';
  actionBtn.disabled = true;
  cardYou.classList.remove('spinning');
  cardYou.classList.add('slowing');
  cardCpu.classList.remove('spinning');
  cardCpu.classList.add('slowing');

  let interval = 80;
  slowId = setInterval(() => {
    interval = Math.floor(interval * 1.5);
    cycleHands(interval);
    if (interval > 480) {
      clearInterval(slowId);
      slowId = null;
      finalizeHands();
    }
  }, 240);
}

function finalizeHands() {
  if (cycleId) clearInterval(cycleId);
  youHand = HANDS[Math.floor(Math.random() * 3)];
  cpuHand = HANDS[Math.floor(Math.random() * 3)];
  render();
  cardYou.classList.remove('slowing');
  cardCpu.classList.remove('slowing');
  cardYou.classList.add('locked');
  cardCpu.classList.add('locked');

  setTimeout(() => {
    cardYou.classList.remove('locked');
    cardCpu.classList.remove('locked');
    const result = judge(youHand, cpuHand);
    showResult(result);
  }, 600);
}

// 勝敗判定
function judge(you, cpu) {
  if (you === cpu) {
    return 'draw';
  }
  if (
    (you === 'rock'     && cpu === 'scissors') ||
    (you === 'paper'    && cpu === 'rock')     ||
    (you === 'scissors' && cpu === 'paper')
  ) {
    return 'win';
  }
  return 'lose';
}

function showResult(result) {
  // あいこ → ② に戻る（ラウンドカウントはしない）
  if (result === 'draw') {
    setTimeout(() => {
      state = 'spinning';
      actionBtn.disabled = false;
      cardYou.classList.add('spinning');
      cardCpu.classList.add('spinning');
      cycleHands(80);
    }, 700);
    return;
  }

  // 勝敗が確定 → スコア加算 + 王冠アニメ
  if (result === 'win') {
    scoreYou++;
  } else {
    scoreCpu++;
  }
  updateCrowns();

  // マッチが決着したか判定（どちらかが3勝で確定）
  matchOver = scoreYou >= WINS_TO_MATCH || scoreCpu >= WINS_TO_MATCH;

  // 結果オーバーレイの内容を組み立て
  rhYou.src = HAND_IMG[youHand];
  rhCpu.src = HAND_IMG[cpuHand];

  if (matchOver) {
    // マッチ全体の勝敗
    let matchResult;
    if (scoreYou > scoreCpu)      matchResult = 'win';
    else if (scoreCpu > scoreYou) matchResult = 'lose';
    else                          matchResult = 'draw';

    resultPrefix.textContent = 'MATCH';
    resultText.textContent   = matchResult === 'win'  ? 'WIN'
                             : matchResult === 'lose' ? 'LOSE'
                             : 'DRAW';
    resultText.className     = 'result-text ' + matchResult;
    btnAgain.textContent     = 'もう一度遊ぶ';

    // マッチ確定 → 画像表示 + 紙吹雪
    resultOver.classList.add('is-match-final');
    if (matchResult === 'win' || matchResult === 'lose') {
      matchImg.src = MATCH_IMG[matchResult];
      matchImg.alt = matchResult === 'win' ? 'WIN' : 'LOSE';
    }
    if (matchResult === 'win') {
      launchConfetti();
    }
  } else {
    // ラウンド単位の勝敗（軽め表示）
    resultPrefix.textContent = 'ROUND ' + roundNum;
    resultText.textContent   = (result === 'win') ? 'WIN' : 'LOSE';
    resultText.className     = 'result-text is-round ' + result;
    btnAgain.textContent     = '次のラウンド';
  }

  // スコア表示（YOU 👑👑 vs 👑 CPU 形式）
  matchScore.innerHTML =
    '<span>YOU</span>' +
    '<span class="ms-crown">' + '👑'.repeat(scoreYou) + '</span>' +
    '<span class="ms-vs">vs</span>' +
    '<span class="ms-crown">' + '👑'.repeat(scoreCpu) + '</span>' +
    '<span>CPU</span>';

  resultOver.classList.add('show');
  resultOver.setAttribute('aria-hidden', 'false');
}

// 結果オーバーレイの「次のラウンド／もう一度遊ぶ」ボタン
function onAgain() {
  resultOver.classList.remove('show');
  resultOver.classList.remove('is-match-final');
  resultOver.setAttribute('aria-hidden', 'true');
  clearConfetti();

  if (matchOver) {
    // マッチ終了 → 全リセット
    scoreYou  = 0;
    scoreCpu  = 0;
    roundNum  = 1;
    matchOver = false;
    updateCrowns();
  } else {
    // 次のラウンドへ
    roundNum++;
  }
  updateRoundIndicator();
  goIdle();
}

// 白い紙吹雪を散らす（マッチWIN時）
function launchConfetti() {
  clearConfetti();
  const count = 90;
  const variants = ['', 'slim', 'tiny'];
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('div');
    const variant = variants[Math.floor(Math.random() * variants.length)];
    piece.className = 'confetti-piece' + (variant ? ' ' + variant : '');
    piece.style.left = Math.random() * 100 + '%';
    piece.style.animationDelay = (Math.random() * 1.2) + 's';
    piece.style.animationDuration = (2.5 + Math.random() * 2.2) + 's';
    piece.style.opacity = (0.6 + Math.random() * 0.4).toString();
    confettiLayer.appendChild(piece);
  }
}

function clearConfetti() {
  if (confettiLayer) confettiLayer.innerHTML = '';
}

function goIdle() {
  state = 'idle';
  actionBtn.disabled = false;
  btnLabel.textContent = 'じゃんけん開始';
  btnSublabel.textContent = 'PRESS START';
  actionBtn.classList.remove('active');
  if (cycleId) { clearInterval(cycleId); cycleId = null; }
  if (slowId)  { clearInterval(slowId);  slowId  = null; }
  youHand = 'rock';
  cpuHand = 'rock';
  render();
}

// 王冠数を反映（アニメ付き）
function updateCrowns() {
  renderCrowns(crownsYou, scoreYou);
  renderCrowns(crownsCpu, scoreCpu);
}

function renderCrowns(container, count) {
  const current = container.querySelectorAll('.crown').length;
  if (count === current) return;
  if (count < current) {
    // リセット時
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const c = document.createElement('span');
      c.className = 'crown';
      c.textContent = '👑';
      container.appendChild(c);
    }
    return;
  }
  // 1つずつ追加（アニメ発火）
  for (let i = current; i < count; i++) {
    const c = document.createElement('span');
    c.className = 'crown';
    c.textContent = '👑';
    container.appendChild(c);
  }
}

function updateRoundIndicator() {
  roundIndicator.textContent = 'ROUND ' + roundNum;
}

function render() {
  imgYou.src = HAND_IMG[youHand];
  imgYou.dataset.hand = youHand;
  imgCpu.src = HAND_IMG[cpuHand];
  imgCpu.dataset.hand = cpuHand;
}