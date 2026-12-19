'use strict';

const utils = require('./utils');

const DEFAULT_TEAMS = {
    'Team 1': { score: 0, color: '#9b59b6' },
    'Team 2': { score: 0, color: '#2ecc71' }
};

/**
 * Gemeinsamer Kontext, den jedes Spielmodul bekommt.
 * Enthaelt den zentralen Zustand und kleine Helfer, die mehrere Spiele brauchen.
 */
function createContext(io) {
    const gameState = {
        currentScreen: 'WAITING',
        notesEnabled: false,
        timer: { enabled: false, duration: 30, remaining: 30, running: false },
        teams: structuredClone(DEFAULT_TEAMS),
        players: {},
        // Aktuelle Max-Punktzahl je Spiel-ID (null = unbegrenzt). Startwerte setzt die Registry, der Admin kann sie aendern.
        maxScores: {}
    };
    const adminSockets = new Set();
    const spectatorSockets = new Set();
    const playerNotes = {};
    const stateDecorators = [];

    const teamNames = () => Object.keys(gameState.teams);

    const createScores = () => Object.fromEntries(teamNames().map(team => [team, 0]));

    const byTeam = createValue => Object.fromEntries(teamNames().map(team => [team, createValue(team)]));

    const getPlayerName = playerId => (gameState.players[playerId] ? gameState.players[playerId].name : 'Unbekannt');

    const addStateDecorator = decorate => { stateDecorators.push(decorate); decorate(); };

    /** Alle Sockets, die Ereignisse sehen duerfen: Admin, Zuschauer und Spieler mit Team. Spieler ohne Team zaehlen als nicht da. */
    const audienceIds = () => new Set([
        ...adminSockets,
        ...spectatorSockets,
        ...Object.values(gameState.players).filter(player => player.team).map(player => player.id)
    ]);

    const getMaxScore = gameId => (gameState.maxScores[gameId] === undefined ? null : gameState.maxScores[gameId]);

    const emitState = () => {
        stateDecorators.forEach(decorate => decorate());
        io.emit('stateUpdate', gameState);
    };

    const isAdmin = socket => adminSockets.has(socket.id);

    function renameKey(map, oldName, newName) {
        if (!map || !Object.prototype.hasOwnProperty.call(map, oldName)) return;
        map[newName] = map[oldName];
        delete map[oldName];
    }

    return {
        io,
        utils,
        gameState,
        adminSockets,
        spectatorSockets,
        playerNotes,
        teamNames,
        createScores,
        byTeam,
        getPlayerName,
        emitState,
        audienceIds,
        getMaxScore,
        addStateDecorator,
        isAdmin,
        renameKey
    };
}

module.exports = { createContext };
