#!/usr/bin/env node
/**
 * Checks the country packs that next/core/packs.js reads.
 *
 *   node tools/validate-packs.js                 all packs in next/data/countries, wording and index
 *   node tools/validate-packs.js path/to/x.json  only these files
 *   node tools/validate-packs.js --write-index   also rebuild next/data/countries.json (after adding a pack)
 *
 * Exit code 1 when anything is wrong. Warnings do not fail.
 *
 * Pack format, next/data/countries/<id>.json
 *   id, version       lower case ISO code ("fr", "gb-eng"); whole number, raise it with each change
 *   level             A  a binding or uniform national system: every route has an official source
 *                     B  national guidance, towns differ
 *                     C  no national system: only batteries, electronics and hazardous waste
 *   checked           YYYY-MM-DD, when the sources were read
 *   localLanguages, timeZones
 *   sources           [{ id, url, publisher, supports: [what it proves] }]; "color" for bin colours
 *   evidence          { category: { source, kind: "official" | "secondary", quote } }; the quote is verbatim.
 *                     "deposit" and the keys of exceptions and kinds need an entry too
 *   bins              [{ id, kind: "bin" | "drop", color, colorSource, concept, steps, note, printed }]
 *                     color is a name in PALETTE and needs a colorSource, or null when nobody states it;
 *                     printed is what the real bin says, { language: text }
 *   routes            { category: bin id }. A category left out is answered with "ask locally"
 *   soiled            { category: bin id } for dirty items
 *   deposit           { categories, bin } to send them back, or { categories, step } for a hint only
 *   exceptions        { item id: bin id }
 *   kinds             { "drink-bottle": bin id }, the bin for plastic drink bottles where they are collected apart;
 *                     { "aerosol": bin id }, where even an empty spray can is hazardous waste: a drop-off point that
 *                     takes no household category. Without it an empty can goes with its material
 *   varies            [categories that differ by town]
 *   notes             [{ when: category or key of exceptions or kinds, text }], an extra step for a category,
 *                     or the steps for an exception in place of the bin's own
 *   householdAllowed  { battery: { source, quote, confirmedBy } }, see DANGEROUS in packs.js
 *   unverified        [routes without a source]; only the gaps in LEGACY_UNVERIFIED are accepted
 * concept, steps, note and text are keys in next/data/phrases/<language>.json. A key with a country in it
 * ("step.us.loose") is only for that country.
 */
const fs = require('fs');
const path = require('path');
const { CATEGORIES, DANGEROUS, SOILABLE, PALETTE, NEUTRAL, ID, phraseKeys } = require('../next/core/packs.js');

// Otherwise a cleaner bottle or spray can follows a fixed rule for every country: hazardous waste until empty.
const ROUTABLE_KINDS = ['drink-bottle', 'aerosol'];

const DATA = path.join(__dirname, '../next/data');
const ROUTABLE = CATEGORIES.filter(category => category !== 'unknown');
// Without these a pack cannot call itself A or B.
const CORE = ['paper', 'glass', 'plastic', 'metal', 'residual', 'battery', 'electronics'];

/**
 * Gaps taken over from the first version of the app, which had these routes before sources were required.
 * Do not add to this list: find a source, or leave the route out.
 */
const LEGACY_UNVERIFIED = {
    us: ['wrapper'],
    br: ['carton', 'textile', 'wrapper'],
    de: [],
    it: []
};

const FIELDS = {
    pack: ['id', 'version', 'level', 'checked', 'localLanguages', 'timeZones', 'sources', 'bins', 'routes', 'soiled', 'deposit',
        'exceptions', 'kinds', 'varies', 'notes', 'evidence', 'householdAllowed', 'unverified'],
    source: ['id', 'url', 'publisher', 'supports'],
    bin: ['id', 'kind', 'color', 'colorSource', 'concept', 'steps', 'note', 'printed'],
    deposit: ['categories', 'bin', 'step'],
    note: ['when', 'text'],
    evidence: ['source', 'kind', 'quote'],
    householdAllowed: ['source', 'quote', 'confirmedBy']
};

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim() !== '';
const isTexts = value => Array.isArray(value) && value.every(isText);
const isUrl = value => {
    try {
        return isText(value) && /^https?:$/.test(new URL(value).protocol);
    } catch (_) {
        return false;
    }
};
const own = (object, key) => (isObject(object) && Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined);

function contrast(a, b) {
    const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

function isDate(value) {
    if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * @param {object} pack
 * @param {object} context phrases: { language: { key: text } }; palette and today can be replaced in tests
 * @returns {{ errors: string[], warnings: string[] }}
 */
function validatePack(pack, { phrases, palette = PALETTE, today = new Date() }) {
    const errors = [];
    const warnings = [];
    const need = (ok, message) => { if (!ok) errors.push(message); return Boolean(ok); };
    const fields = (value, kind, where) => {
        for (const key of Object.keys(value)) need(FIELDS[kind].includes(key), `${where}: unknown field "${key}"`);
    };

    if (!need(isObject(pack), 'not an object')) return { errors, warnings };
    fields(pack, 'pack', 'pack');

    // The shape first: the later checks rely on it.
    need(isText(pack.id) && ID.test(pack.id), `id: "${pack.id}" is not a lower case country code`);
    need(Number.isInteger(pack.version) && pack.version > 0, 'version: must be a whole number from 1');
    need(['A', 'B', 'C'].includes(pack.level), 'level: must be A, B or C');
    need(isTexts(pack.localLanguages) && pack.localLanguages.length, 'localLanguages: missing');
    need(isTexts(pack.timeZones), 'timeZones: must be a list');
    for (const key of ['sources', 'bins']) need(Array.isArray(pack[key]) && pack[key].length && pack[key].every(isObject), `${key}: missing`);
    for (const key of ['routes', 'evidence']) need(isObject(pack[key]), `${key}: missing`);
    for (const key of ['soiled', 'exceptions', 'kinds', 'deposit', 'householdAllowed']) need(pack[key] === undefined || isObject(pack[key]), `${key}: must be an object`);
    for (const key of ['varies', 'unverified']) need(pack[key] === undefined || isTexts(pack[key]), `${key}: must be a list`);
    need(pack.notes === undefined || (Array.isArray(pack.notes) && pack.notes.every(isObject)), 'notes: must be a list');
    if (pack.deposit) need(isTexts(pack.deposit.categories), 'deposit.categories: must be a list');
    if (errors.length) return { errors, warnings };
    for (const bin of pack.bins) need(isTexts(bin.steps) && bin.steps.length, `bin ${bin.id}: needs at least one step`);
    for (const source of pack.sources) need(isTexts(source.supports) && source.supports.length, `source ${source.id}: supports nothing`);
    if (errors.length) return { errors, warnings };

    const legacy = own(LEGACY_UNVERIFIED, pack.id) || [];
    const { bins, routes, evidence, sources } = pack;
    const soiled = pack.soiled || {};
    const exceptions = pack.exceptions || {};
    const kinds = pack.kinds || {};
    const binOf = id => bins.find(bin => bin.id === id);
    const sourceOf = id => sources.find(source => source.id === id);

    // Date
    if (need(isText(pack.checked) && isDate(pack.checked), 'checked: must be a date, YYYY-MM-DD')) {
        const days = (today - new Date(`${pack.checked}T00:00:00Z`)) / 86400000;
        need(days > -1, `checked: ${pack.checked} is in the future`);
        if (days > 548) warnings.push(`checked: ${pack.checked} is more than 18 months ago`);
    }

    // Sources
    need(new Set(sources.map(source => source.id)).size === sources.length, 'sources: an id is used twice');
    for (const source of sources) {
        fields(source, 'source', `source ${source.id}`);
        need(isText(source.id), 'source: id missing');
        need(isUrl(source.url), `source ${source.id}: url missing or not a web address`);
        need(isText(source.publisher), `source ${source.id}: publisher missing`);
    }

    // Bins
    need(new Set(bins.map(bin => bin.id)).size === bins.length, 'bins: an id is used twice');
    for (const bin of bins) {
        const where = `bin ${bin.id}`;
        fields(bin, 'bin', where);
        need(isText(bin.id) && /^[a-z][a-z0-9-]*$/.test(bin.id) && !['unknown', 'ask'].includes(bin.id), `${where}: not a usable id`);
        need(['bin', 'drop'].includes(bin.kind), `${where}: kind must be "bin" or "drop"`);
        need(isText(bin.concept), `${where}: concept missing`);
        need(bin.note === null || bin.note === undefined || isText(bin.note), `${where}: note must be a phrase key or null`);
        if (bin.color !== null) {
            const pair = own(palette, bin.color);
            if (need(pair, `${where}: color "${bin.color}" is not in the palette (use null if unknown)`)) {
                need(contrast(...pair) >= 4.5, `${where}: weak contrast for ${bin.color}`);
            }
            if (bin.colorSource === undefined) {
                if (own(LEGACY_UNVERIFIED, pack.id)) warnings.push(`${where}: no source for the colour`);
                else need(false, `${where}: a colour needs a colorSource, otherwise use null`);
            }
        }
        if (bin.colorSource !== undefined) {
            need(sourceOf(bin.colorSource)?.supports.includes('color'), `${where}: colorSource "${bin.colorSource}" is not a source that supports "color"`);
        }
        if (bin.printed !== undefined) {
            need(isObject(bin.printed) && Object.keys(bin.printed).length && Object.values(bin.printed).every(isText)
                && Object.keys(bin.printed).every(language => pack.localLanguages.includes(language)),
            `${where}: printed must be { local language: text }`);
        }
    }

    // Wording
    const ownKey = new RegExp(`^(bin|step|note)\\.(${pack.id.slice(0, 2)}\\.)?[A-Za-z]+$`);
    for (const key of new Set(phraseKeys(pack))) {
        need(ownKey.test(key), `phrase "${key}": not a key, or it belongs to another country`);
        for (const [language, texts] of Object.entries(phrases)) need(isText(own(texts, key)), `phrase "${key}": missing in ${language}`);
    }

    // Where things go
    const destination = (binId, where) => need(binOf(binId), `${where}: unknown bin "${binId}"`);
    for (const [category, binId] of Object.entries(routes)) {
        need(ROUTABLE.includes(category), `routes: unknown category "${category}"`);
        destination(binId, `routes.${category}`);
    }
    for (const [category, binId] of Object.entries(soiled)) {
        need(SOILABLE.includes(category), `soiled: "${category}" cannot be soiled`);
        if (destination(binId, `soiled.${category}`)) {
            const fits = [routes.residual, ...(['paper', 'cardboard'].includes(category) ? [routes.organic] : [])];
            need(fits.includes(binId), `soiled.${category}: must go where residual waste goes${fits.length > 1 ? ', or organic' : ''}`);
        }
    }
    for (const [item, binId] of Object.entries(exceptions)) destination(binId, `exceptions.${item}`);
    for (const [kind, binId] of Object.entries(kinds)) {
        need(ROUTABLE_KINDS.includes(kind), `kinds: "${kind}" cannot have its own bin`);
        need(own(exceptions, kind) === undefined, `kinds: "${kind}" is also an exception`);
        if (destination(binId, `kinds.${kind}`) && kind === 'aerosol') {
            need(binOf(binId).kind === 'drop', `kinds.aerosol: leads to a household bin ("${binId}")`);
            const shared = Object.keys(routes).filter(category => !DANGEROUS.includes(category) && routes[category] === binId);
            need(!shared.length, `kinds.aerosol: "${binId}" also takes ${shared.join(', ')}`);
        }
    }
    for (const category of pack.varies || []) need(own(routes, category), `varies: "${category}" has no route`);
    for (const note of pack.notes || []) {
        fields(note, 'note', 'note');
        need(own(routes, note.when) || own(exceptions, note.when) || own(kinds, note.when), `note "${note.text}": "${note.when}" has no route`);
        need(isText(note.text), 'note: text missing');
    }
    if (pack.deposit) {
        const { categories, bin, step } = pack.deposit;
        fields(pack.deposit, 'deposit', 'deposit');
        need(categories.length && categories.every(category => ['glass', 'plastic', 'metal', 'carton'].includes(category)), 'deposit: categories can be glass, plastic, metal and carton');
        need((bin === undefined) !== (step === undefined), 'deposit: needs either a bin or a step');
        if (bin !== undefined && destination(bin, 'deposit')) need(binOf(bin).kind === 'drop', 'deposit: the bin must be a drop-off point');
    }

    // Safety
    for (const [category, allowed] of Object.entries(pack.householdAllowed || {})) {
        const where = `householdAllowed.${category}`;
        need(DANGEROUS.includes(category), `${where}: not needed`);
        if (!need(isObject(allowed), `${where}: must be an object`)) continue;
        fields(allowed, 'householdAllowed', where);
        need(sourceOf(allowed.source) && own(evidence, category)?.kind === 'official', `${where}: needs an official source`);
        need(isText(allowed.quote), `${where}: quote missing`);
        need(isText(allowed.confirmedBy), `${where}: needs a second check (confirmedBy)`);
    }
    for (const category of DANGEROUS) {
        const bin = binOf(own(routes, category));
        if (bin && bin.kind !== 'drop') {
            need(own(pack.householdAllowed, category), `routes.${category}: leads to a household bin ("${bin.id}")`);
        }
    }

    // Evidence
    const claims = [...Object.keys(routes), ...Object.keys(exceptions), ...Object.keys(kinds), ...(pack.deposit ? ['deposit'] : [])];
    const unverified = pack.unverified || [];
    for (const claim of claims) {
        const proof = own(evidence, claim);
        if (proof === undefined) {
            if (unverified.includes(claim) && legacy.includes(claim)) warnings.push(`${claim}: no source yet`);
            else need(false, `${claim}: no source`);
            continue;
        }
        const where = `evidence.${claim}`;
        if (!need(isObject(proof), `${where}: must be an object`)) continue;
        fields(proof, 'evidence', where);
        need(['official', 'secondary'].includes(proof.kind), `${where}: kind must be "official" or "secondary"`);
        need(isText(proof.quote), `${where}: quote missing`);
        const source = sourceOf(proof.source);
        if (need(source, `${where}: unknown source "${proof.source}"`)) {
            need(source.supports.includes(claim), `${where}: source ${source.id} does not list it in supports`);
        }
        need(!unverified.includes(claim), `unverified: "${claim}" has a source`);
    }
    const supported = source => source.supports.filter(claim => claim !== 'color');
    for (const claim of [...Object.keys(evidence), ...unverified, ...sources.flatMap(supported)]) {
        need(claims.includes(claim), `evidence: "${claim}" is not a route of this pack`);
    }
    for (const source of sources) {
        for (const claim of supported(source)) need(own(evidence, claim)?.source === source.id, `source ${source.id}: no quote for "${claim}"`);
    }

    // Level
    if (pack.level === 'C') {
        need(DANGEROUS.some(category => own(routes, category)), 'level C: needs a route for batteries, electronics or hazardous waste');
        need(Object.keys(routes).every(category => DANGEROUS.includes(category)) && !pack.deposit && !Object.keys(exceptions).length && !Object.keys(kinds).length,
            'level C: only batteries, electronics and hazardous waste may have a route');
    } else {
        for (const category of CORE) need(own(routes, category), `level ${pack.level}: no route for ${category}`);
    }
    if (pack.level === 'A') {
        need(!(pack.varies || []).length, 'level A: nothing may vary by town');
        need(claims.every(claim => own(evidence, claim)?.kind === 'official'), 'level A: every route needs an official source');
    }
    const open = ROUTABLE.filter(category => !own(routes, category));
    if (open.length) warnings.push(`answers "ask locally" for ${open.join(', ')}`);
    const used = [...Object.values(routes), ...Object.values(exceptions), ...Object.values(kinds), pack.deposit?.bin];
    for (const bin of bins) if (!used.includes(bin.id)) warnings.push(`bin ${bin.id}: nothing leads to it`);

    return { errors, warnings };
}

/** Every language file must have the same keys. */
function validatePhrases(phrases) {
    const errors = [];
    const keys = Object.keys(phrases.en || {});
    // Used by packs.js itself, whatever the pack says.
    for (const key of ['bin.unknown', 'step.unknown', 'bin.ask', 'step.askLocally', 'step.neverHousehold', 'note.town',
        'step.justPutIn', 'step.soiledPaper', 'step.soiledContainer', 'step.soiledTextile', 'ask.empty', 'ask.onlyEmpty',
        'ask.cleanContainer', 'ask.cleanFibre', 'ask.onlyContainer', 'ask.onlyFibre']) if (!keys.includes(key)) errors.push(`en: "${key}" missing`);
    for (const [language, texts] of Object.entries(phrases)) {
        for (const key of keys) if (!isText(own(texts, key))) errors.push(`${language}: "${key}" missing`);
        for (const key of Object.keys(texts)) if (!keys.includes(key)) errors.push(`${language}: "${key}" is not in en`);
    }
    return errors;
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const readFolder = name => Object.fromEntries(fs.readdirSync(path.join(DATA, name)).filter(file => file.endsWith('.json')).sort()
    .map(file => [path.basename(file, '.json'), readJson(path.join(DATA, name, file))]));
const readPhrases = () => readFolder('phrases');
const readPacks = () => readFolder('countries');

const buildIndex = packs => Object.values(packs)
    .map(({ id, level, checked, localLanguages, timeZones }) => ({ id, level, checked, localLanguages, timeZones }));
const indexText = packs => `[\n${buildIndex(packs).map(entry => `  ${JSON.stringify(entry)}`).join(',\n')}\n]\n`;

function main(args) {
    const indexFile = path.join(DATA, 'countries.json');
    const files = args.filter(arg => !arg.startsWith('--'));
    const phrases = readPhrases();
    const packs = files.length ? Object.fromEntries(files.map(file => [path.basename(file, '.json'), readJson(file)])) : readPacks();
    let failed = 0;
    const report = (name, errors, warnings = []) => {
        failed += errors.length;
        console.log(`${errors.length ? 'FAIL' : 'ok  '} ${name}`);
        for (const error of errors) console.log(`       error: ${error}`);
        for (const warning of warnings) console.log(`       note:  ${warning}`);
    };

    report('phrases', [
        ...validatePhrases(phrases),
        ...(contrast(...NEUTRAL) >= 4.5 ? [] : ['the neutral colour has weak contrast'])
    ]);
    for (const [name, pack] of Object.entries(packs)) {
        const { errors, warnings } = validatePack(pack, { phrases });
        if (pack.id !== name) errors.unshift(`the file is ${name}.json but the id is "${pack.id}"`);
        report(`${name} (level ${pack.level})`, errors, warnings);
    }
    if (!files.length) {
        if (args.includes('--write-index') && !failed) fs.writeFileSync(indexFile, indexText(packs));
        const current = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8') : '';
        report('countries.json', current === indexText(packs) ? [] : ['out of date, run with --write-index']);
    }
    return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { validatePack, validatePhrases, readPhrases, readPacks, buildIndex, contrast, CORE, LEGACY_UNVERIFIED };
