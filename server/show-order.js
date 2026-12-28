'use strict';

const fs = require('fs');
const path = require('path');

const SHOW_SIZE = 9;
const DEFAULT_FILE = path.join(__dirname, '..', 'spielreihenfolge.json');

/** Vergleichsform fuer Namen: ohne Gross-/Kleinschreibung, Umlaute und Sonderzeichen ("Du sagst" = DU_SAGST). */
const normalize = text => String(text)
    .toLowerCase()
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

/**
 * Welche Spiele laufen in der aktuellen Spielshow und mit welcher Nummer erscheinen sie in der Intro-Animation?
 * Datei (Standard spielreihenfolge.json, per Umgebungsvariable SHOW_ORDER_FILE aenderbar): JSON-Array mit Spiel-IDs oder Titeln.
 * Eintrag 1 = "Spiel 1" ... Eintrag 9 = "Spiel 9".
 * Spiele, die nicht in der Datei stehen, bekommen die Nummer 0. Die Datei wird bei jedem Spielstart neu gelesen.
 */
function createShowOrder(games) {
    const filePath = process.env.SHOW_ORDER_FILE || DEFAULT_FILE;

    function findGame(entry) {
        const wanted = normalize(entry);
        return games.find(game => normalize(game.id) === wanted || normalize(game.title) === wanted) || null;
    }

    function readEntries() {
        try {
            const entries = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            if (!Array.isArray(entries) || entries.some(entry => typeof entry !== 'string')) {
                throw new Error('erwartet wird ein JSON-Array aus Spiel-IDs oder Titeln');
            }
            return entries.map(entry => entry.trim()).filter(Boolean);
        } catch (error) {
            console.warn(`Spielreihenfolge nicht lesbar (${filePath}): ${error.message}. Alle Spiele bekommen Nummer 0.`);
            return [];
        }
    }

    /** Liefert { [spielId]: Nummer 1..9 } aus der Datei und gibt Hinweise zu Problemen auf der Konsole aus. */
    function load() {
        const order = {};
        readEntries().forEach(entry => {
            const game = findGame(entry);
            const position = Object.keys(order).length + 1;
            if (!game) { console.warn(`Spielreihenfolge: "${entry}" ist kein bekanntes Spiel und wird ignoriert.`); return; }
            if (order[game.id]) { console.warn(`Spielreihenfolge: "${entry}" steht mehrfach in der Datei, nur der erste Eintrag zaehlt.`); return; }
            if (position > SHOW_SIZE) { console.warn(`Spielreihenfolge: "${entry}" ist Eintrag ${position}, es zaehlen nur die ersten ${SHOW_SIZE}.`); return; }
            order[game.id] = position;
        });
        return order;
    }

    /** Nummer fuer die Intro-Animation: 1..9 oder 0 fuer Spiele, die nicht in der Spielshow stehen. */
    const numberFor = gameId => load()[gameId] || 0;

    return { numberFor, load, filePath };
}

module.exports = { createShowOrder, SHOW_SIZE };
