// Chess rules on a 0x88 board. Shared by the UI and the engine worker.
export const WHITE = 0, BLACK = 1;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const EP = 1, CASTLE = 2, DOUBLE = 4;

const KNIGHT_DIRS = [33, 31, 18, 14, -14, -18, -31, -33];
const BISHOP_DIRS = [17, 15, -15, -17];
const ROOK_DIRS = [16, -16, 1, -1];
const KING_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];
const DIRS = [, , KNIGHT_DIRS, BISHOP_DIRS, ROOK_DIRS, KING_DIRS, KING_DIRS];
const PROMOS = [QUEEN, KNIGHT, ROOK, BISHOP];

// Moves are packed ints: from | to << 7 | promo << 14 | flags << 18
export const FROM = m => m & 127;
export const TO = m => (m >> 7) & 127;
export const PROMO = m => (m >> 14) & 15;
const FLAGS = m => m >> 18;
const encode = (from, to, promo = 0, flags = 0) => from | to << 7 | promo << 14 | flags << 18;

const sqName = sq => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
export const toUci = m => sqName(FROM(m)) + sqName(TO(m)) + (PROMO(m) ? ' nbrq'[PROMO(m) - 1] : '');

const CASTLE_MASK = new Uint8Array(128).fill(15);
Object.assign(CASTLE_MASK, { 0: 13, 4: 12, 7: 14, 112: 7, 116: 3, 119: 11 });

const rand32 = () => (Math.random() * 2 ** 32) | 0;
const Z_PIECE = Int32Array.from({ length: 16 * 128 }, rand32);
const Z_CASTLE = Int32Array.from({ length: 16 }, rand32);
const Z_EP = Int32Array.from({ length: 8 }, rand32);
const Z_SIDE = rand32();

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class Position {
    constructor(fen = START_FEN) {
        const [placement, turn, castling, ep, half] = fen.split(' ');
        this.board = new Int8Array(128);
        this.kings = [0, 0];
        placement.split('/').forEach((row, i) => {
            let sq = (7 - i) * 16;
            for (const ch of row) {
                if (/\d/.test(ch)) { sq += +ch; continue; }
                const type = ' pnbrqk'.indexOf(ch.toLowerCase());
                const color = ch === ch.toLowerCase() ? BLACK : WHITE;
                this.board[sq] = type | color << 3;
                if (type === KING) this.kings[color] = sq;
                sq++;
            }
        });
        this.turn = turn === 'b' ? BLACK : WHITE;
        this.castling = [...'KQkq'].reduce((c, ch, i) => castling.includes(ch) ? c | 1 << i : c, 0);
        this.ep = ep === '-' ? -1 : (ep.charCodeAt(0) - 97) + (ep[1] - 1) * 16;
        this.half = +half || 0;
        this.stack = [];
        this.hash = this.computeHash();
    }

    computeHash() {
        let h = this.turn ? Z_SIDE : 0;
        for (let sq = 0; sq < 128; sq++) if (this.board[sq]) h ^= Z_PIECE[this.board[sq] * 128 + sq];
        return h ^ Z_CASTLE[this.castling] ^ (this.ep >= 0 ? Z_EP[this.ep & 7] : 0);
    }

    attacked(sq, by) {
        const b = this.board, c = by << 3;
        const pawn = PAWN | c, pd = by ? 1 : -1;
        if (b[sq + 15 * pd] === pawn || b[sq + 17 * pd] === pawn) return true;
        for (const d of KNIGHT_DIRS) if (!((sq + d) & 0x88) && b[sq + d] === (KNIGHT | c)) return true;
        for (const d of KING_DIRS) if (!((sq + d) & 0x88) && b[sq + d] === (KING | c)) return true;
        for (const [dirs, slider] of [[ROOK_DIRS, ROOK], [BISHOP_DIRS, BISHOP]]) {
            for (const d of dirs) {
                for (let t = sq + d; !(t & 0x88); t += d) {
                    const p = b[t];
                    if (!p) continue;
                    if (p === (slider | c) || p === (QUEEN | c)) return true;
                    break;
                }
            }
        }
        return false;
    }

    inCheck() { return this.attacked(this.kings[this.turn], this.turn ^ 1); }
    leftInCheck() { return this.attacked(this.kings[this.turn ^ 1], this.turn); }
    isCapture(m) { return this.board[TO(m)] !== 0 || (FLAGS(m) & EP) !== 0; }
    pieceAt(sq) { return this.board[sq]; }

    // Pseudo-legal moves; the king may be left in check.
    moves(capturesOnly = false) {
        const b = this.board, us = this.turn, list = [];
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = b[sq];
            if (!p || p >> 3 !== us) continue;
            const type = p & 7;
            if (type === PAWN) {
                const dir = us ? -16 : 16, one = sq + dir;
                const lastRank = us ? 0 : 7, promoting = one >> 4 === lastRank;
                const push = (to, flags = 0) => {
                    if (promoting) for (const pr of PROMOS) list.push(encode(sq, to, pr, flags));
                    else list.push(encode(sq, to, 0, flags));
                };
                if (!b[one]) {
                    if (!capturesOnly || promoting) push(one);
                    if (!capturesOnly && sq >> 4 === (us ? 6 : 1) && !b[one + dir]) list.push(encode(sq, one + dir, 0, DOUBLE));
                }
                for (const to of [one - 1, one + 1]) {
                    if (to & 0x88) continue;
                    if (b[to] && b[to] >> 3 !== us) push(to);
                    else if (to === this.ep) list.push(encode(sq, to, 0, EP));
                }
                continue;
            }
            const slides = type === BISHOP || type === ROOK || type === QUEEN;
            for (const d of DIRS[type]) {
                for (let to = sq + d; !(to & 0x88); to += d) {
                    if (b[to]) { if (b[to] >> 3 !== us) list.push(encode(sq, to)); break; }
                    if (!capturesOnly) list.push(encode(sq, to));
                    if (!slides) break;
                }
            }
            if (type === KING && !capturesOnly) this.castleMoves(sq, list);
        }
        return list;
    }

    castleMoves(king, list) {
        const b = this.board, them = this.turn ^ 1, base = this.turn ? 112 : 0;
        if (king !== base + 4 || this.attacked(king, them)) return;
        if (this.castling & (this.turn ? 4 : 1) && !b[base + 5] && !b[base + 6]
            && !this.attacked(base + 5, them) && !this.attacked(base + 6, them)) list.push(encode(king, base + 6, 0, CASTLE));
        if (this.castling & (this.turn ? 8 : 2) && !b[base + 1] && !b[base + 2] && !b[base + 3]
            && !this.attacked(base + 3, them) && !this.attacked(base + 2, them)) list.push(encode(king, base + 2, 0, CASTLE));
    }

    legalMoves() {
        return this.moves().filter(m => {
            this.make(m);
            const ok = !this.leftInCheck();
            this.unmake();
            return ok;
        });
    }

    make(m) {
        const b = this.board, from = FROM(m), to = TO(m), flags = FLAGS(m), us = this.turn;
        const piece = b[from], capSq = flags & EP ? to + (us ? 16 : -16) : to, captured = b[capSq];
        this.stack.push({ m, captured, castling: this.castling, ep: this.ep, half: this.half, hash: this.hash });

        let h = this.hash ^ Z_SIDE ^ Z_CASTLE[this.castling] ^ (this.ep >= 0 ? Z_EP[this.ep & 7] : 0);
        if (captured) { b[capSq] = 0; h ^= Z_PIECE[captured * 128 + capSq]; }
        const placed = PROMO(m) ? PROMO(m) | us << 3 : piece;
        b[from] = 0; b[to] = placed;
        h ^= Z_PIECE[piece * 128 + from] ^ Z_PIECE[placed * 128 + to];
        if (flags & CASTLE) {
            const [rf, rt] = to > from ? [to + 1, to - 1] : [to - 2, to + 1], rook = b[rf];
            b[rt] = rook; b[rf] = 0;
            h ^= Z_PIECE[rook * 128 + rf] ^ Z_PIECE[rook * 128 + rt];
        }
        if ((piece & 7) === KING) this.kings[us] = to;
        this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
        this.ep = flags & DOUBLE ? (from + to) >> 1 : -1;
        this.half = (piece & 7) === PAWN || captured ? 0 : this.half + 1;
        this.turn ^= 1;
        this.hash = h ^ Z_CASTLE[this.castling] ^ (this.ep >= 0 ? Z_EP[this.ep & 7] : 0);
    }

    unmake() {
        const { m, captured, castling, ep, half, hash } = this.stack.pop();
        const b = this.board, from = FROM(m), to = TO(m), flags = FLAGS(m);
        const us = this.turn ^= 1;
        const piece = PROMO(m) ? PAWN | us << 3 : b[to];
        b[from] = piece; b[to] = 0;
        if (captured) b[flags & EP ? to + (us ? 16 : -16) : to] = captured;
        if (flags & CASTLE) {
            const [rf, rt] = to > from ? [to + 1, to - 1] : [to - 2, to + 1];
            b[rf] = b[rt]; b[rt] = 0;
        }
        if ((piece & 7) === KING) this.kings[us] = from;
        Object.assign(this, { castling, ep, half, hash });
    }

    makeNull() {
        this.stack.push({ m: 0, castling: this.castling, ep: this.ep, half: this.half, hash: this.hash });
        this.hash ^= Z_SIDE ^ (this.ep >= 0 ? Z_EP[this.ep & 7] : 0);
        this.ep = -1;
        this.turn ^= 1;
    }

    unmakeNull() {
        const { ep, hash } = this.stack.pop();
        Object.assign(this, { ep, hash });
        this.turn ^= 1;
    }

    repetitions() {
        let count = 0;
        for (let i = this.stack.length - 2, stop = this.stack.length - this.half; i >= 0 && i >= stop; i -= 2) {
            if (this.stack[i].hash === this.hash) count++;
        }
        return count;
    }

    insufficientMaterial() {
        const minors = [];
        for (let sq = 0; sq < 128; sq++) {
            const t = this.board[sq] & 7;
            if (t === PAWN || t === ROOK || t === QUEEN) return false;
            if (t === KNIGHT || t === BISHOP) minors.push(t);
        }
        return minors.length <= 1;
    }

    // null while the game is on, otherwise { winner: WHITE | BLACK | null, reason }
    result() {
        if (!this.legalMoves().length) {
            return this.inCheck() ? { winner: this.turn ^ 1, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
        }
        if (this.half >= 100) return { winner: null, reason: '50-move rule' };
        if (this.repetitions() >= 2) return { winner: null, reason: 'repetition' };
        if (this.insufficientMaterial()) return { winner: null, reason: 'insufficient material' };
        return null;
    }

    san(m, legal = this.legalMoves()) {
        const from = FROM(m), to = TO(m), type = this.board[from] & 7;
        let s;
        if (FLAGS(m) & CASTLE) s = to > from ? 'O-O' : 'O-O-O';
        else if (type === PAWN) {
            s = (this.isCapture(m) ? sqName(from)[0] + 'x' : '') + sqName(to) + (PROMO(m) ? '=' + ' PNBRQ'[PROMO(m)] : '');
        } else {
            const rivals = legal.filter(o => o !== m && TO(o) === to && this.board[FROM(o)] === this.board[from]);
            let dis = '';
            if (rivals.length) {
                if (!rivals.some(o => (FROM(o) & 7) === (from & 7))) dis = sqName(from)[0];
                else if (!rivals.some(o => FROM(o) >> 4 === from >> 4)) dis = sqName(from)[1];
                else dis = sqName(from);
            }
            s = ' PNBRQK'[type] + dis + (this.isCapture(m) ? 'x' : '') + sqName(to);
        }
        this.make(m);
        if (this.inCheck()) s += this.legalMoves().length ? '+' : '#';
        this.unmake();
        return s;
    }

    fromSan(san) {
        const clean = s => s.replace(/[+#!?]/g, '').replace(/0/g, 'O');
        const legal = this.legalMoves();
        return legal.find(m => clean(this.san(m, legal)) === clean(san)) ?? null;
    }

    fromUci(uci) {
        return this.legalMoves().find(m => toUci(m) === uci) ?? null;
    }
}

// Returns [{ white, black, moves: [san...] }] for each game in a PGN file.
export function parsePgn(text) {
    return text.split(/\r?\n\s*\r?\n(?=\[)/).map(chunk => {
        const tag = name => (chunk.match(new RegExp(`\\[${name} "([^"]*)"\\]`)) || [])[1];
        const body = chunk.replace(/\[[^\]]*\]/g, '').replace(/\{[^}]*\}|\([^)]*\)/g, '')
            .replace(/\d+\.(\.\.)?/g, ' ').replace(/1-0|0-1|1\/2-1\/2|\*/g, '');
        return { white: tag('White'), black: tag('Black'), moves: body.split(/\s+/).filter(Boolean) };
    }).filter(g => g.moves.length);
}
