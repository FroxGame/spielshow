'use strict';

const crypto = require('crypto');

const MAX_LABEL_LENGTH = 20;
const MIN_PAUSE_MS = 5000;      // Mindestabstand zwischen zwei Wuerfen (Laenge der Animation, siehe FLIP_MS in public/shared/coinflip.js)

/**
 * Coinflip: Der Admin wirft in jedem Spiel eine Muenze. Der Server entscheidet das Ergebnis (50/50)
 * und schickt es an Admin, Zuschauer und Spieler mit Team (Spieler ohne Team bekommen nichts), damit alle dieselbe Animation sehen.
 * Der Wurf liegt nicht im gameState (nur ein einmaliges Ereignis `coinflip`).
 * Optional kann der Admin beide Seiten beschriften. Leere Texte bedeuten: Standard (Kopf / Zahl).
 */
function createCoinflip(ctx) {
    const { io, audienceIds, isAdmin, utils } = ctx;
    let flipCounter = 0;
    let lastFlipAt = 0;

    const cleanLabel = text => (typeof text === 'string' ? utils.sanitizeString(text, MAX_LABEL_LENGTH).replace(/\s+/g, ' ').trim() : '');

    function register(socket) {
        socket.on('adminCoinflip', ({ heads, tails } = {}) => {
            if (!isAdmin(socket)) return;
            const now = Date.now();
            if (now - lastFlipAt < MIN_PAUSE_MS) return;
            lastFlipAt = now;
            flipCounter += 1;
            const flip = {
                id: flipCounter,
                result: crypto.randomInt(2) === 0 ? 'HEADS' : 'TAILS',
                heads: cleanLabel(heads),
                tails: cleanLabel(tails)
            };
            audienceIds().forEach(id => io.to(id).emit('coinflip', flip));
        });
    }

    return { register };
}

module.exports = { createCoinflip };
