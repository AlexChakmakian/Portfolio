import { Position, WHITE, BLACK, QUEEN, KNIGHT, ROOK, BISHOP, FROM, TO, PROMO, toUci } from './chess-core.js';

const $ = id => document.getElementById(id);
const boardEl = $('board');
const thinkMs = () => 500 + Math.random() * 1100;
const pieceCode = p => (p >> 3 ? 'b' : 'w') + ' PNBRQK'[p & 7];
const squareAt = (row, col) => (7 - row) * 16 + col;
const place = (el, sq) => { el.style.transform = `translate(${(sq & 7) * 100}%, ${(7 - (sq >> 4)) * 100}%)`; };

let pos, played, legal, lastMove, selected, drag, promotion, worker, thinkingSince = null, requestId = 0;
let pieces = new Map();
const squares = [];

const sounds = Object.fromEntries(['Move', 'Capture', 'move-check'].map(name => [name, new Audio(`sounds/${name}.mp3`)]));
const playSound = name => { const a = sounds[name]; a.currentTime = 0; a.play().catch(() => {}); };

// --- Board rendering ---
function buildBoard() {
    for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
            const el = document.createElement('div');
            el.className = `sq ${(row + col) % 2 ? 'dark' : 'light'}`;
            if (col === 0) el.dataset.rank = 8 - row;
            if (row === 7) el.dataset.file = 'abcdefgh'[col];
            boardEl.append(el);
            squares[squareAt(row, col)] = el;
        }
    }
}

// Reuse piece elements where possible so moves glide instead of re-rendering.
function renderPieces() {
    const pool = new Map(pieces), next = new Map(), missing = [];
    for (let sq = 0; sq < 128; sq++) {
        const p = pos.pieceAt(sq);
        if (!p) continue;
        const el = pool.get(sq);
        if (el?.dataset.code === pieceCode(p)) { next.set(sq, el); pool.delete(sq); }
        else missing.push([sq, pieceCode(p)]);
    }
    for (const [sq, code] of missing) {
        let from = null, best = Infinity;
        for (const [s, el] of pool) {
            const d = Math.abs((s & 7) - (sq & 7)) + Math.abs((s >> 4) - (sq >> 4));
            if (el.dataset.code === code && d < best) [from, best] = [s, d];
        }
        let el = pool.get(from);
        pool.delete(from);
        if (!el) {
            el = Object.assign(document.createElement('img'), { className: 'piece', src: `pieces/${code}.svg`, alt: '', draggable: false });
            el.dataset.code = code;
            boardEl.append(el);
        }
        next.set(sq, el);
    }
    pool.forEach(el => el.remove());
    next.forEach((el, sq) => place(el, sq));
    pieces = next;
}

function renderSquares() {
    const targets = new Set(selected == null ? [] : legal.filter(m => FROM(m) === selected).map(TO));
    const checkSq = pos.inCheck() ? pos.kings[pos.turn] : -1;
    squares.forEach((el, sq) => {
        el.classList.toggle('last', lastMove?.includes(sq) ?? false);
        el.classList.toggle('selected', sq === selected);
        el.classList.toggle('target', targets.has(sq) && !pos.pieceAt(sq));
        el.classList.toggle('capture', targets.has(sq) && !!pos.pieceAt(sq));
        el.classList.toggle('check', sq === checkSq);
    });
}

function renderMoves() {
    const list = $('moveList');
    list.replaceChildren(...Array.from({ length: Math.ceil(played.length / 2) }, (_, i) => {
        const li = document.createElement('li');
        li.append(...played.slice(i * 2, i * 2 + 2).map(({ san }) => Object.assign(document.createElement('span'), { textContent: san })));
        return li;
    }));
    list.scrollTop = list.scrollHeight;
}

function renderStatus() {
    const result = pos.result(), thinking = thinkingSince !== null;
    let text = thinking ? 'Thinking…' : 'Your move';
    if (result?.winner === WHITE) text = 'You won by checkmate! ♜🎉';
    else if (result?.winner === BLACK) text = 'Checkmate. I win! ♜😎';
    else if (result) text = `Draw by ${result.reason} 🤝`;
    else if (pos.inCheck() && !thinking) text += ' — you are in check';
    $('statusText').textContent = text;
    $('status').classList.toggle('thinking', thinking);
    $('undoBtn').disabled = $('newBtn').disabled = !played.length;
    return result;
}

function update() {
    legal = pos.legalMoves();
    renderPieces();
    renderSquares();
    renderMoves();
    const result = renderStatus();
    if (result?.winner === WHITE) setTimeout(celebrate, 400);
    else if (!result && pos.turn === BLACK) requestBotMove();
}

// --- Moves ---
function play(m) {
    const san = pos.san(m, legal), capture = pos.isCapture(m);
    pos.make(m);
    played.push({ m, san });
    lastMove = [FROM(m), TO(m)];
    selected = null;
    playSound(/[+#]/.test(san) ? 'move-check' : capture ? 'Capture' : 'Move');
    update();
}

// Returns false if from→to isn't legal; promotions resolve once a piece is picked.
function tryMove(from, to) {
    const options = legal.filter(m => FROM(m) === from && TO(m) === to);
    if (!options.length) return false;
    if (options.length === 1) play(options[0]);
    else pickPromotion(to).then(type => {
        const move = options.find(m => PROMO(m) === type);
        if (move) play(move);
        else { selected = null; renderPieces(); renderSquares(); }
    });
    return true;
}

function pickPromotion(to) {
    const picker = Object.assign(document.createElement('div'), { className: 'promo' });
    picker.style.left = `${(to & 7) * 12.5}%`;
    return new Promise(resolve => {
        promotion = type => { promotion = null; picker.remove(); resolve(type); };
        for (const type of [QUEEN, KNIGHT, ROOK, BISHOP]) {
            const btn = document.createElement('button');
            btn.innerHTML = `<img src="pieces/w${' PNBRQK'[type]}.svg" alt="">`;
            btn.addEventListener('click', () => promotion(type));
            picker.append(btn);
        }
        boardEl.append(picker);
    });
}

// --- Bot ---
function startWorker() {
    worker?.terminate();
    worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
        if (data.id !== requestId) return;
        setTimeout(() => {
            if (data.id !== requestId) return;
            thinkingSince = null;
            play(pos.fromUci(data.move));
        }, Math.max(0, thinkMs() - (performance.now() - thinkingSince)));
    };
}

function requestBotMove() {
    thinkingSince = performance.now();
    renderStatus();
    worker.postMessage({ id: ++requestId, moves: played.map(({ m }) => toUci(m)), level: $('level').value });
}

function cancelBot() {
    requestId++;
    if (thinkingSince !== null) startWorker();
    thinkingSince = null;
    promotion?.(null);
}

function newGame() {
    if (played?.length && !confirm('Start a new game? This will reset the current game.')) return;
    cancelBot();
    pos = new Position();
    played = [];
    lastMove = selected = null;
    update();
}

function undo() {
    cancelBot();
    while (played.length) {
        pos.unmake();
        played.pop();
        if (pos.turn === WHITE) break;
    }
    const prev = played.at(-1)?.m;
    lastMove = prev ? [FROM(prev), TO(prev)] : null;
    selected = null;
    update();
}

// --- Input: drag or click-to-move ---
function squareFromPoint(e) {
    const r = boardEl.getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left) / r.width * 8), row = Math.floor((e.clientY - r.top) / r.height * 8);
    return col >= 0 && col < 8 && row >= 0 && row < 8 ? squareAt(row, col) : -1;
}

boardEl.addEventListener('pointerdown', e => {
    if (promotion) { if (!e.target.closest('.promo')) promotion(null); return; }
    if (e.button !== 0 || thinkingSince !== null || pos.turn !== WHITE || !legal.length) return;
    const sq = squareFromPoint(e), p = pos.pieceAt(sq);
    if (selected != null && sq !== selected && tryMove(selected, sq)) return;
    if (!p || p >> 3 !== WHITE) { selected = null; renderSquares(); return; }
    drag = { sq, el: pieces.get(sq), x: e.clientX, y: e.clientY, wasSelected: selected === sq, moved: false };
    selected = sq;
    renderSquares();
    boardEl.setPointerCapture(e.pointerId);
});

boardEl.addEventListener('pointermove', e => {
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)) return;
    drag.moved = true;
    const r = boardEl.getBoundingClientRect(), size = r.width / 8;
    drag.el.classList.add('dragging');
    drag.el.style.transform = `translate(${e.clientX - r.left - size / 2}px, ${e.clientY - r.top - size / 2}px) scale(1.1)`;
});

function endDrag(e) {
    if (!drag) return;
    const { sq, el, moved, wasSelected } = drag;
    drag = null;
    el.classList.remove('dragging');
    const target = e.type === 'pointerup' ? squareFromPoint(e) : -1;
    if (moved && target !== sq && tryMove(sq, target)) return;
    place(el, sq);
    if (!moved && wasSelected) { selected = null; renderSquares(); }
}
boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', endDrag);

// --- Victory & leaderboard ---
const SEED = [
    { name: 'Pedro', date: 'March 15, 2024', moves: 32 },
    { name: 'Alexander', date: 'March 14, 2024', moves: 28 },
    { name: 'Isabella', date: 'March 13, 2024', moves: 35 },
    { name: 'Charles', date: 'March 12, 2024', moves: 30 },
];
const loadLeaderboard = () => JSON.parse(localStorage.getItem('chessLeaderboard') || 'null') || SEED;

function showLeaderboard() {
    const rows = loadLeaderboard().sort((a, b) => a.moves - b.moves).map((entry, i) => {
        const tr = document.createElement('tr');
        tr.className = i < 3 ? `rank-${i + 1}` : '';
        const cells = [i + 1, entry.name, entry.level ?? '—', entry.moves, entry.date];
        tr.append(...cells.map(v => Object.assign(document.createElement('td'), { textContent: v })));
        return tr;
    });
    $('leaderboardRows').replaceChildren(...rows);
    $('leaderboard').showModal();
}

function celebrate() {
    const moves = Math.ceil(played.length / 2), level = $('level').value;
    new Audio('https://cdn.freesound.org/previews/411/411089_5121236-lq.mp3').play().catch(() => {});
    if (window.confetti) {
        confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
        setTimeout(() => confetti({ particleCount: 120, spread: 120, origin: { y: 0.4 } }), 350);
    }
    $('victoryText').textContent = `Checkmate in ${moves} moves on ${level}. Add your name to the leaderboard:`;
    $('victoryForm').onsubmit = e => {
        const name = $('winnerName').value.trim();
        if (e.submitter?.value !== 'save' || !name) return;
        const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        const entries = [...loadLeaderboard(), { name, date, moves, level }].sort((a, b) => a.moves - b.moves).slice(0, 10);
        localStorage.setItem('chessLeaderboard', JSON.stringify(entries));
        setTimeout(showLeaderboard);
    };
    $('victory').showModal();
}

$('newBtn').addEventListener('click', newGame);
$('undoBtn').addEventListener('click', undo);
$('leaderboardBtn').addEventListener('click', showLeaderboard);

buildBoard();
startWorker();
newGame();
