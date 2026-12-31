/*
 * Copies the words of the phone and station screens into the catalogues:
 *   node next/i18n/extract.js [--from <next folder>]
 * The sources are only read. It can be run again whenever they change. It overwrites the texts
 * it finds there and keeps everything else, plural forms and marks included.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ORDER = ['en', 'de', 'it', 'pt']; // the order of the phone layout's lists

function load(folder) {
    const window = {};
    const context = vm.createContext({ window });
    for (const file of ['phone/strings.js', 'station/strings.js']) {
        vm.runInContext(fs.readFileSync(path.join(folder, file), 'utf8'), context, { filename: file });
    }
    return window.EasyBin;
}

/** { en: { 'phone.close': 'Close', ... }, de: ... }. Throws rather than losing a text. */
function extract(folder = path.join(__dirname, '..')) {
    const { phoneStrings, stationStrings } = load(folder);
    const words = Object.fromEntries(ORDER.map(language => [language, {}]));

    for (const [key, entry] of Object.entries(phoneStrings.TEXT)) {
        if (entry.length !== ORDER.length) throw new Error(`phone.${key} has ${entry.length} texts, not ${ORDER.length}`);
        ORDER.forEach((language, index) => { words[language][`phone.${key}`] = entry[index]; });
    }
    const unknown = Object.keys(stationStrings).filter(language => !ORDER.includes(language));
    if (unknown.length) throw new Error(`Station words in unexpected languages: ${unknown}`);
    for (const language of ORDER) {
        for (const [key, text] of Object.entries(stationStrings[language])) words[language][`station.${key}`] = text;
    }
    for (const language of ORDER) {
        const bad = Object.entries(words[language]).find(([, text]) => typeof text !== 'string');
        if (bad) throw new Error(`${language} ${bad[0]} is not a text`);
    }
    return words;
}

/** The new catalogue, given the one already there. */
function merge(language, found, old = {}) {
    const { '@meta': meta = { status: language === 'en' ? 'source' : 'machine' }, ...rest } = old;
    let changed = false;
    const out = {};
    for (const [key, text] of Object.entries(found)) {
        // Plural forms were written by hand in the catalogue; the source has one text only.
        const keep = rest[key] !== null && typeof rest[key] === 'object';
        out[key] = keep ? rest[key] : text;
        if (!keep && rest[key] !== undefined && rest[key] !== text) changed = true;
    }
    for (const [key, entry] of Object.entries(rest)) if (!(key in out)) out[key] = entry;
    // Words a person has not seen must not carry the person's mark.
    const added = Object.keys(found).some(key => !(key in rest)) && Object.keys(rest).length > 0;
    const status = meta.status === 'person' && (changed || added) ? 'machine' : meta.status;
    return { '@meta': { ...meta, status }, ...out };
}

function write(source, target = __dirname) {
    return Object.entries(extract(source)).map(([language, found]) => {
        const file = path.join(target, `${language}.json`);
        const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
        const catalogue = merge(language, found, old);
        fs.writeFileSync(file, `${JSON.stringify(catalogue, null, 2)}\n`);
        const kept = Object.keys(catalogue).filter(key => key !== '@meta' && !(key in found));
        return { language, copied: Object.keys(found).length, kept };
    });
}

if (require.main === module) {
    const from = process.argv.indexOf('--from');
    for (const { language, copied, kept } of write(from > 0 ? path.resolve(process.argv[from + 1]) : undefined)) {
        console.log(`${language}: ${copied} texts copied${kept.length ? `, ${kept.length} not in the sources: ${kept.join(' ')}` : ''}`);
    }
}

module.exports = { extract, merge, write };
