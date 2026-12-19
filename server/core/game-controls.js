'use strict';

/**
 * Standard-Steuerung, die fuer JEDES Spiel gleich ist:
 *   adminAddGamePoint  { team, amount }  Punkte +/- fuer das aktive Spiel
 *   adminResetGame                       Spiel komplett auf Startzustand (auch Max-Punktzahl)
 *   adminSetMaxScore   { value }         Max-Punktzahl des aktiven Spiels aendern (0 = unbegrenzt)
 *   pressBuzzer                          Spieler buzzert (nur Spiele mit buzzer: true)
 *   adminLockBuzzer / adminResetBuzzer   Buzzer sperren bzw. freigeben
 *
 * Ein Spielmodul liefert dafuer nur Metadaten (stateKey, maxScore als Startwert, buzzer)
 * und optionale Hooks (reset, onScoreChanged, onMaxScoreChanged, canBuzz, onBuzz, onBuzzerReset, emitUpdates).
 */
function createGameControls(ctx, games) {
    const { gameState, utils, isAdmin, emitState, getMaxScore } = ctx;
    const MAX_SCORE_LIMIT = 999;

    const activeGame = () => games.byId(gameState.currentScreen);

    function publish(game) {
        emitState();
        if (game.emitUpdates) game.emitUpdates();
    }

    function registerScoreAndReset(socket) {
        socket.on('adminAddGamePoint', ({ team, amount } = {}) => {
            const game = activeGame();
            if (!isAdmin(socket) || !game || !utils.isValidTeamName(team)) return;
            const scores = gameState[game.stateKey].scores;
            const max = getMaxScore(game.id);
            if (!utils.addScore(scores, team, amount, max === null ? Infinity : max)) return;
            if (game.onScoreChanged) game.onScoreChanged(team);
            publish(game);
        });

        socket.on('adminResetGame', () => {
            const game = activeGame();
            if (!isAdmin(socket) || !game) return;
            game.reset();
            gameState.maxScores[game.id] = game.maxScore;
            publish(game);
        });

        // Max-Punktzahl waehrend des Spiels aendern. 0 = unbegrenzt. Zu hohe Punktestaende werden auf das neue Limit gekappt.
        socket.on('adminSetMaxScore', ({ value } = {}) => {
            const game = activeGame();
            if (!isAdmin(socket) || !game || value === '' || value === null || typeof value === 'boolean') return;
            const number = Number(value);
            if (!Number.isInteger(number) || number < 0 || number > MAX_SCORE_LIMIT) return;
            const max = number === 0 ? null : number;
            gameState.maxScores[game.id] = max;
            const scores = gameState[game.stateKey].scores;
            if (max !== null) Object.keys(scores).forEach(team => { scores[team] = Math.min(scores[team], max); });
            if (game.onMaxScoreChanged) game.onMaxScoreChanged();
            publish(game);
        });
    }

    function registerBuzzer(socket) {
        socket.on('pressBuzzer', () => {
            const game = activeGame();
            const player = gameState.players[socket.id];
            if (!game || !game.buzzer || !player || !player.team) return;
            const state = gameState[game.stateKey];
            if (state.buzzerLocked || (game.canBuzz && !game.canBuzz())) return;
            state.buzzerWinner = `${player.name} (${player.team})`;
            state.buzzerTeam = player.team;
            state.buzzerLocked = true;
            if (game.onBuzz) game.onBuzz(player);
            publish(game);
        });

        socket.on('adminLockBuzzer', () => {
            const game = activeGame();
            if (!isAdmin(socket) || !game || !game.buzzer) return;
            gameState[game.stateKey].buzzerLocked = true;
            publish(game);
        });

        socket.on('adminResetBuzzer', () => {
            const game = activeGame();
            if (!isAdmin(socket) || !game || !game.buzzer) return;
            const state = gameState[game.stateKey];
            state.buzzerLocked = false;
            state.buzzerWinner = null;
            state.buzzerTeam = null;
            if (game.onBuzzerReset) game.onBuzzerReset();
            publish(game);
        });
    }

    function register(socket) {
        registerScoreAndReset(socket);
        registerBuzzer(socket);
    }

    return { register };
}

module.exports = { createGameControls };
