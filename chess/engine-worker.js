// Alpha-beta engine + opening book built from Alex's own games. Runs off the main thread.
import { Position, parsePgn, FROM, TO, PROMO, toUci, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING } from './chess-core.js';

// PeSTO tapered evaluation: [midgame, endgame] material and piece-square tables (a8..h1, White's view).
const MATERIAL = { [PAWN]: [82, 94], [KNIGHT]: [337, 281], [BISHOP]: [365, 297], [ROOK]: [477, 512], [QUEEN]: [1025, 936], [KING]: [0, 0] };
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const PST = {
    [PAWN]: [[
        0, 0, 0, 0, 0, 0, 0, 0, 98, 134, 61, 95, 68, 126, 34, -11, -6, 7, 26, 31, 65, 56, 25, -20, -14, 13, 6, 21, 23, 12, 17, -23,
        -27, -2, -5, 12, 17, 6, 10, -25, -26, -4, -4, -10, 3, 3, 33, -12, -35, -1, -20, -23, -15, 24, 38, -22, 0, 0, 0, 0, 0, 0, 0, 0,
    ], [
        0, 0, 0, 0, 0, 0, 0, 0, 178, 173, 158, 134, 147, 132, 165, 187, 94, 100, 85, 67, 56, 53, 82, 84, 32, 24, 13, 5, -2, 4, 17, 17,
        13, 9, -3, -7, -7, -8, 3, -1, 4, 7, -6, 1, 0, -5, -1, -8, 13, 8, 8, 10, 13, 0, 2, -7, 0, 0, 0, 0, 0, 0, 0, 0,
    ]],
    [KNIGHT]: [[
        -167, -89, -34, -49, 61, -97, -15, -107, -73, -41, 72, 36, 23, 62, 7, -17, -47, 60, 37, 65, 84, 129, 73, 44, -9, 17, 19, 53, 37, 69, 18, 22,
        -13, 4, 16, 13, 28, 19, 21, -8, -23, -9, 12, 10, 19, 17, 25, -16, -29, -53, -12, -3, -1, 18, -14, -19, -105, -21, -58, -33, -17, -28, -19, -23,
    ], [
        -58, -38, -13, -28, -31, -27, -63, -99, -25, -8, -25, -2, -9, -25, -24, -52, -24, -20, 10, 9, -1, -9, -19, -41, -17, 3, 22, 22, 22, 11, 8, -18,
        -18, -6, 16, 25, 16, 17, 4, -18, -23, -3, -1, 15, 10, -3, -20, -22, -42, -20, -10, -5, -2, -20, -23, -44, -29, -51, -23, -15, -22, -18, -50, -64,
    ]],
    [BISHOP]: [[
        -29, 4, -82, -37, -25, -42, 7, -8, -26, 16, -18, -13, 30, 59, 18, -47, -16, 37, 43, 40, 35, 50, 37, -2, -4, 5, 19, 50, 37, 37, 7, -2,
        -6, 13, 13, 26, 34, 12, 10, 4, 0, 15, 15, 15, 14, 27, 18, 10, 4, 15, 16, 0, 7, 21, 33, 1, -33, -3, -14, -21, -13, -12, -39, -21,
    ], [
        -14, -21, -11, -8, -7, -9, -17, -24, -8, -4, 7, -12, -3, -13, -4, -14, 2, -8, 0, -1, -2, 6, 0, 4, -3, 9, 12, 9, 14, 10, 3, 2,
        -6, 3, 13, 19, 7, 10, -3, -9, -12, -3, 8, 10, 13, 3, -7, -15, -14, -18, -7, -1, 4, -9, -15, -27, -23, -9, -23, -5, -9, -16, -5, -17,
    ]],
    [ROOK]: [[
        32, 42, 32, 51, 63, 9, 31, 43, 27, 32, 58, 62, 80, 67, 26, 44, -5, 19, 26, 36, 17, 45, 61, 16, -24, -11, 7, 26, 24, 35, -8, -20,
        -36, -26, -12, -1, 9, -7, 6, -23, -45, -25, -16, -17, 3, 0, -5, -33, -44, -16, -20, -9, -1, 11, -6, -71, -19, -13, 1, 17, 16, 7, -37, -26,
    ], [
        13, 10, 18, 15, 12, 12, 8, 5, 11, 13, 13, 11, -3, 3, 8, 3, 7, 7, 7, 5, 4, -3, -5, -3, 4, 3, 13, 1, 2, 1, -1, 2,
        3, 5, 8, 4, -5, -6, -8, -11, -4, 0, -5, -1, -7, -12, -8, -16, -6, -6, 0, 2, -9, -9, -11, -3, -9, 2, 3, -1, -5, -13, 4, -20,
    ]],
    [QUEEN]: [[
        -28, 0, 29, 12, 59, 44, 43, 45, -24, -39, -5, 1, -16, 57, 28, 54, -13, -17, 7, 8, 29, 56, 47, 57, -27, -27, -16, -16, -1, 17, -2, 1,
        -9, -26, -9, -10, -2, -4, 3, -3, -14, 2, -11, -2, -5, 2, 14, 5, -35, -8, 11, 2, 8, 15, -3, 1, -1, -18, -9, 10, -15, -25, -31, -50,
    ], [
        -9, 22, 22, 27, 27, 19, 10, 20, -17, 20, 32, 41, 58, 25, 30, 0, -20, 6, 9, 49, 47, 35, 19, 9, 3, 22, 24, 45, 57, 40, 57, 36,
        -18, 28, 19, 47, 31, 34, 39, 23, -16, -27, 15, 6, 9, 17, 10, 5, -22, -23, -30, -16, -16, -23, -36, -32, -33, -28, -22, -43, -5, -32, -20, -41,
    ]],
    [KING]: [[
        -65, 23, 16, -15, -56, -34, 2, 13, 29, -1, -20, -7, -8, -4, -38, -29, -9, 24, 2, -16, -20, 6, 22, -22, -17, -20, -12, -27, -30, -25, -14, -36,
        -49, -1, -27, -39, -46, -44, -33, -51, -14, -14, -22, -46, -44, -30, -15, -27, 1, 7, -8, -64, -43, -16, 9, 8, -15, 36, 12, -54, 8, -28, 24, 14,
    ], [
        -74, -35, -18, -18, -11, 15, 4, -17, -12, 17, 14, 17, 17, 38, 23, 11, 10, 17, 23, 15, 20, 45, 44, 13, -8, 22, 24, 27, 26, 33, 26, 3,
        -18, -4, 21, 24, 27, 23, 9, -11, -19, -3, 11, 21, 23, 16, 7, -9, -27, -11, 4, 13, 14, 4, -5, -17, -53, -34, -21, -11, -28, -14, -24, -43,
    ]],
};

// Flatten into per-piece, per-0x88-square lookups: MG[piece * 128 + sq], signed from White's view.
const MG = new Int16Array(16 * 128), EG = new Int16Array(16 * 128);
for (let type = PAWN; type <= KING; type++) {
    for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) continue;
        const rank = sq >> 4, file = sq & 7;
        const w = (7 - rank) * 8 + file, b = rank * 8 + file;
        MG[type * 128 + sq] = MATERIAL[type][0] + PST[type][0][w];
        EG[type * 128 + sq] = MATERIAL[type][1] + PST[type][1][w];
        MG[(type | 8) * 128 + sq] = -(MATERIAL[type][0] + PST[type][0][b]);
        EG[(type | 8) * 128 + sq] = -(MATERIAL[type][1] + PST[type][1][b]);
    }
}

function evaluate(pos) {
    let mg = 0, eg = 0, phase = 0;
    const b = pos.board;
    for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq];
        if (!p) continue;
        mg += MG[p * 128 + sq];
        eg += EG[p * 128 + sq];
        phase += PHASE[p & 7];
    }
    phase = Math.min(phase, 24);
    const score = (mg * phase + eg * (24 - phase)) / 24 | 0;
    return pos.turn ? -score : score;
}

// --- Search ---
const MATE = 30000, INF = 32000, MAX_PLY = 64;
const TT_SIZE = 1 << 20, TT_MASK = TT_SIZE - 1;
const EXACT = 0, LOWER = 1, UPPER = 2;
const ttKey = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE), ttDepth = new Int8Array(TT_SIZE), ttFlag = new Uint8Array(TT_SIZE);
const VALUE = [0, 100, 320, 330, 500, 900, 2000];

let pos, nodes, deadline, stopped, rootBest;
let killers = [], history = new Int32Array(16 * 128);

const hasPieces = p => p.board.some(x => x && x >> 3 === p.turn && (x & 7) > PAWN && (x & 7) < KING);

function orderScore(m, ttM, ply) {
    if (m === ttM) return 1e7;
    const victim = pos.board[TO(m)] & 7, attacker = pos.board[FROM(m)] & 7;
    if (victim || pos.isCapture(m)) return 1e6 + VALUE[victim || PAWN] * 10 - VALUE[attacker];
    if (PROMO(m)) return 9e5 + PROMO(m);
    if (m === killers[ply]?.[0]) return 8e5;
    if (m === killers[ply]?.[1]) return 7e5;
    return history[pos.board[FROM(m)] * 128 + TO(m)];
}

function sortMoves(moves, ttM, ply) {
    const scored = moves.map(m => [orderScore(m, ttM, ply), m]);
    scored.sort((a, b) => b[0] - a[0]);
    return scored.map(s => s[1]);
}

function tick() {
    if ((++nodes & 2047) === 0 && Date.now() > deadline) stopped = true;
    return stopped;
}

function quiesce(alpha, beta, ply) {
    if (tick()) return 0;
    const stand = evaluate(pos);
    if (stand >= beta || ply >= MAX_PLY) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of sortMoves(pos.moves(true), 0, ply)) {
        pos.make(m);
        if (pos.leftInCheck()) { pos.unmake(); continue; }
        const score = -quiesce(-beta, -alpha, ply + 1);
        pos.unmake();
        if (stopped) return 0;
        if (score >= beta) return score;
        if (score > alpha) alpha = score;
    }
    return alpha;
}

function negamax(depth, alpha, beta, ply, allowNull) {
    if (tick()) return 0;
    if (ply && (pos.half >= 100 || pos.repetitions())) return 0;
    if (ply >= MAX_PLY) return evaluate(pos);
    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return quiesce(alpha, beta, ply);

    const idx = pos.hash & TT_MASK, pvNode = beta - alpha > 1;
    let hashMove = 0;
    if (ttKey[idx] === pos.hash) {
        hashMove = ttMove[idx];
        let s = ttScore[idx];
        if (s > MATE - 100) s -= ply; else if (s < -MATE + 100) s += ply;
        const f = ttFlag[idx];
        if (ply && !pvNode && ttDepth[idx] >= depth && (f === EXACT || (f === LOWER ? s >= beta : s <= alpha))) return s;
    }

    if (allowNull && !pvNode && !inCheck && depth >= 3 && hasPieces(pos) && evaluate(pos) >= beta) {
        pos.makeNull();
        const s = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (stopped) return 0;
        if (s >= beta) return beta;
    }

    const alphaStart = alpha;
    let best = -INF, bestMove = 0, legal = 0;
    for (const m of sortMoves(pos.moves(), hashMove, ply)) {
        const quiet = !pos.isCapture(m) && !PROMO(m);
        pos.make(m);
        if (pos.leftInCheck()) { pos.unmake(); continue; }
        legal++;
        let s;
        if (legal === 1) s = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        else {
            const r = depth >= 3 && legal > 3 && quiet && !inCheck && !pos.inCheck() ? (legal > 10 ? 2 : 1) : 0;
            s = -negamax(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
            if (s > alpha && (r || s < beta)) s = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        }
        pos.unmake();
        if (stopped) return 0;
        if (s <= best) continue;
        best = s;
        bestMove = m;
        if (!ply) rootBest = m;
        if (s <= alpha) continue;
        alpha = s;
        if (s >= beta) {
            if (quiet) {
                killers[ply] = [m, killers[ply]?.[0]];
                history[pos.board[FROM(m)] * 128 + TO(m)] += depth * depth;
            }
            break;
        }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;

    ttKey[idx] = pos.hash;
    ttMove[idx] = bestMove;
    ttScore[idx] = best > MATE - 100 ? best + ply : best < -MATE + 100 ? best - ply : best;
    ttDepth[idx] = depth;
    ttFlag[idx] = best >= beta ? LOWER : best > alphaStart ? EXACT : UPPER;
    return best;
}

function search(timeMs, maxDepth) {
    nodes = 0;
    stopped = false;
    killers = [];
    history.fill(0);
    deadline = Date.now() + timeMs;
    let bestMove = pos.legalMoves()[0], score = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
        rootBest = 0;
        const s = negamax(depth, -INF, INF, 0, false);
        if (rootBest) bestMove = rootBest;
        if (stopped) break;
        score = s;
        if (Math.abs(s) > MATE - 100 || Date.now() > deadline - timeMs / 2) break;
    }
    return { move: bestMove, score };
}

// --- Opening book: Alex's replies, weighted by how often he played them ---
const ALEX = ['TheKingAlex69', 'xKingAIex'], PGN_FILES = [['my-games.pgn', 1], ['my-games2.pgn', 3]], BOOK_PLIES = 24;
const book = new Map();

const bookReady = Promise.all(PGN_FILES.map(([file, weight]) => fetch(file).then(r => r.text()).then(text => ({ text, weight })).catch(() => ({ text: '', weight })))).then(files => {
    for (const { text, weight } of files) {
        for (const game of parsePgn(text)) {
            const alexColor = ALEX.includes(game.black) ? 1 : ALEX.includes(game.white) ? 0 : -1;
            if (alexColor < 0) continue;
            const p = new Position();
            for (const san of game.moves.slice(0, BOOK_PLIES)) {
                const m = p.fromSan(san);
                if (!m) break;
                if (p.turn === alexColor) {
                    const entry = book.get(p.hash) || new Map();
                    entry.set(m, (entry.get(m) || 0) + weight);
                    book.set(p.hash, entry);
                }
                p.make(m);
            }
        }
    }
}).catch(() => {});

function bookMove() {
    const entry = book.get(pos.hash);
    if (!entry) return 0;
    let r = Math.random() * [...entry.values()].reduce((a, b) => a + b, 0);
    for (const [m, n] of entry) if ((r -= n) <= 0) return m;
    return 0;
}

const LEVELS = { easy: { time: 100, depth: 1 }, medium: { time: 400, depth: 4 }, hard: { time: 1500, depth: 64 } };

onmessage = async ({ data: { id, moves, level } }) => {
    await bookReady;
    pos = new Position();
    for (const uci of moves) pos.make(pos.fromUci(uci));
    const fromBook = bookMove();
    const { move } = fromBook ? { move: fromBook } : search(LEVELS[level].time, LEVELS[level].depth);
    postMessage({ id, move: toUci(move), book: !!fromBook });
};
