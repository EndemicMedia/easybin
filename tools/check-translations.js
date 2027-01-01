/*
 * Checks the machine translations of the next app:  node tools/check-translations.js
 * Builds on next/i18n/check.js (keys, placeholders, plural forms, em dash) and adds the rule
 * phrases, leftover English, button length, the form of address and the safety texts.
 * It cannot judge meaning: a person or a second reviewer still has to read the texts.
 * Errors give exit code 1. Problems in de, it and pt outside next/i18n/check.js only warn.
 */
const fs = require('fs');
const path = require('path');
const { check } = require('../next/i18n/check.js');
const { SHIPPED, FALLBACK } = require('../next/i18n/i18n.js');

const NEXT = path.join(__dirname, '../next');
const STRICT = ['es', 'fr', 'nl'];

// Words that are the same as English, or English names that stay.
const SAME = {
    es: ['No', 'Color', 'Metal'],
    fr: ['Photo', 'Papier', 'Carton', 'Question'],
    nl: ['Privacy', 'Offline', 'Desktop', 'Camera', 'Plastic', 'Papier', 'Karton', 'Glas', 'Metaal']
};
// Words no Spanish, French or Dutch sentence has.
const ENGLISH = /(?<![\p{L}])(the|and|your|you|with|bin|this|please|empty|never)(?![\p{L}])/iu;
const ADDRESS = {
    es: /(?<![\p{L}])(usted(es)?|vosotr[oa]s|vuestr[oa]s?)(?![\p{L}])/iu, // tú; "vosotros" is not used in Latin America
    fr: /(?<![\p{L}])(tu|toi|ton|ta|tes)(?![\p{L}])/iu, // vous
    nl: /(?<![\p{L}])(u|uw)(?![\p{L}])/iu // je
};
// Texts on buttons and chips: at most 1.6 times English. Up to 12 characters fits anyway.
const BUTTONS = ['phone.close', 'phone.tryAgain', 'phone.newPicture', 'phone.yes', 'phone.no', 'phone.photo', 'phone.history',
    'phone.scanAgain', 'phone.check', 'phone.cancel', 'phone.notNow', 'phone.installNow', 'phone.copyLink', 'phone.locate',
    'phone.clearAll', 'phone.useCamera', 'phone.searchAgain', 'phone.upgradeActivate', 'phone.upgradeSubscribe',
    'phone.suggestChoose', 'phone.suggestAnother', 'phone.share', 'station.save', 'station.cancel', 'station.check'];

// Each safety text must say all of this. The negation ("never", "only", "not") comes first.
const NEVER = { es: /\b(nunca|no)\b/i, fr: /\b(ne|jamais|pas)\b/i, nl: /\b(nooit|niet|geen)\b/i, de: /\b(nie|niemals|nicht|keine)\b/i, it: /\b(mai|non|senza)\b/i, pt: /\b(nunca|não|sem)\b/i };
const ONLY = { es: /^solo\b/i, fr: /^seulement\b/i, nl: /^alleen\b/i };
const onlyIf = word => ({ es: [ONLY.es, word.es], fr: [ONLY.fr, word.fr], nl: [ONLY.nl, word.nl] });
const EMPTY = { es: /vací/i, fr: /vide/i, nl: /leeg/i };
const all = (...rules) => Object.fromEntries(STRICT.map(l => [l, rules.map(rule => rule[l])]));
const words = (es, fr, nl) => ({ es, fr, nl });

const SAFETY = {
    'step.neverHousehold': all(NEVER, words(/contenedor/i, /poubelle|bac/i, /afvalbak/i)),
    'step.keepClosed': all(NEVER, words(/cerrad/i, /fermé/i, /gesloten/i), words(/desagüe/i, /canalisation|évier/i, /afvoer|gootsteen/i)),
    'step.tapeTerminals': all(words(/cinta/i, /adhésif|scotch/i, /tape/i), words(/contactos/i, /contacts|bornes/i, /polen|contacten/i), words(/litio/i, /lithium/i, /lithium/i)),
    'ask.onlyContainer': onlyIf(EMPTY),
    'ask.onlyEmpty': onlyIf(EMPTY),
    'ask.onlyFibre': onlyIf(words(/limpio.*seco/i, /propre.*sec/i, /schoon.*droog/i)),
    'ask.empty': all(EMPTY),
    'step.doNotCrush': all(NEVER, words(/aplast/i, /écras/i, /indruk|plet/i)),
    'step.noPlasticBags': all(words(/sin bolsas/i, /pas de sacs/i, /geen plastic zakken/i)),
    'step.bottlesOnly': all(words(/solo/i, /uniquement|seul/i, /alleen/i), words(/sin bolsa/i, /sans sac/i, /zonder zak/i)),
    'step.soiledContainer': all(NEVER, words(/recicl/i, /recycl/i, /recycl/i)),
    'step.soiledPaper': all(NEVER, words(/recicl/i, /recycl/i, /recycl/i)),
    'step.us.loose': all(NEVER, words(/bolsa/i, /sac/i, /zak/i)),
    'step.us.plasticBags': all(NEVER, words(/contenedor/i, /bac/i, /bak/i)),
    'step.wrapSharp': all(words(/envuelve/i, /emball|envelopp/i, /verpak|wikkel/i), words(/afilado/i, /coupant|tranchant/i, /scherp/i), words(/roto/i, /cassé|brisé/i, /kapot|gebroken/i)),
    'step.wipeData': all(words(/borra/i, /effac/i, /wis/i), words(/pilas|baterías/i, /piles|batteries/i, /batterijen/i)),
    'phone.mineSafe': all(NEVER, words(/pilas/i, /piles/i, /batterijen/i)),
    'phone.privacyText1': all(words(/no incluyas|ni personas/i, /ne photographiez|ni personnes/i, /buiten beeld/i), words(/personas/i, /personnes/i, /mensen/i), words(/documentos/i, /documents/i, /documenten/i)),
    'station.notice': all(words(/sin caras/i, /pas de visages/i, /geen gezichten/i))
};

// The notes of the typed search (next/search/names), by the same rules.
const SEARCH_SAFETY = {
    empty: all(ONLY, EMPTY),
    bigBattery: all(NEVER, words(/no la cargues/i, /ne la rechargez pas/i, /niet op/i)),
    mercury: all(NEVER, words(/mercurio/i, /mercure/i, /kwik/i)),
    oil: all(words(/nunca/i, /jamais/i, /nooit/i)),
    builtIn: all(words(/nunca/i, /jamais/i, /nooit/i), words(/litio/i, /lithium/i, /lithium/i)),
    pharmacy: all(NEVER, words(/inodoro/i, /toilettes/i, /toilet/i)),
    sharp: all(words(/cerrado/i, /fermé/i, /afgesloten/i))
};

const read = file => JSON.parse(fs.readFileSync(path.join(NEXT, file), 'utf8'));
const texts = entry => (typeof entry === 'string' ? [entry] : Object.values(entry));
const placeholders = text => [...new Set(text.match(/\{\w+\}/g) || [])].sort().join();

function checkTranslations({ load = read, languages = SHIPPED } = {}) {
    const errors = [];
    const warnings = [];
    const problem = (language, key, type, detail = '') =>
        (STRICT.includes(language) ? errors : warnings).push({ language, key, type, detail });

    const english = { ...load(`i18n/${FALLBACK}.json`), ...load(`data/phrases/${FALLBACK}.json`) };
    for (const language of languages.filter(l => l !== FALLBACK)) {
        const ui = load(`i18n/${language}.json`);
        const phrases = load(`data/phrases/${language}.json`);
        const catalogue = { ...ui, ...phrases };

        for (const key of Object.keys(load(`data/phrases/${FALLBACK}.json`))) {
            if (!phrases[key]) problem(language, key, 'missing-phrase');
        }
        for (const [key, text] of Object.entries(phrases)) {
            if (!english[key]) problem(language, key, 'extra-phrase');
            else if (placeholders(text) !== placeholders(english[key])) problem(language, key, 'placeholder', text);
            if (text.includes('—')) problem(language, key, 'em-dash');
        }

        for (const [key, entry] of Object.entries(catalogue)) {
            if (key === '@meta' || !english[key]) continue;
            for (const text of texts(entry)) {
                if (STRICT.includes(language)) {
                    const same = texts(english[key]).includes(text) && /\p{L}{2}/u.test(text);
                    if ((same && !SAME[language].includes(text)) || ENGLISH.test(text.replace(/\{\w+\}/g, ''))) {
                        problem(language, key, 'english', text);
                    }
                    if (ADDRESS[language].test(text)) problem(language, key, 'address', text);
                }
                if (BUTTONS.includes(key) && text.length > Math.max(12, texts(english[key])[0].length * 1.6)) {
                    problem(language, key, 'long-button', `${text.length} characters: ${text}`);
                }
            }
        }

        for (const [key, rules] of Object.entries(SAFETY)) {
            const text = catalogue[key];
            if (!english[key]) problem(language, key, 'safety-text-gone');
            else if (!text) problem(language, key, 'safety', 'missing');
            else {
                // For the languages checked before this tool, only the negation.
                const needed = rules[language] || (rules.es.includes(NEVER.es) ? [NEVER[language]] : []);
                needed.filter(rule => !rule.test(text)).forEach(rule => problem(language, key, 'safety', `${rule} not in "${text}"`));
            }
        }

        if (!STRICT.includes(language)) continue;
        const { notes } = load(`search/names/${language}.json`);
        for (const [key, text] of Object.entries(notes)) {
            if (ADDRESS[language].test(text)) problem(language, `search.${key}`, 'address', text);
            if (ENGLISH.test(text)) problem(language, `search.${key}`, 'english', text);
        }
        for (const [key, rules] of Object.entries(SEARCH_SAFETY)) {
            rules[language].filter(rule => !rule.test(notes[key] || ''))
                .forEach(rule => problem(language, `search.${key}`, 'safety', `${rule} not in "${notes[key]}"`));
        }
    }
    return { errors, warnings };
}

if (require.main === module) {
    const base = check();
    const { errors, warnings } = checkTranslations();
    errors.push(...base.errors);
    const line = level => ({ language, key, type, detail }) => console.log(`${level} ${language} ${key || ''} ${type} ${detail}`);
    warnings.forEach(line('warning'));
    errors.forEach(line('ERROR'));
    console.log(`${errors.length} errors, ${warnings.length} warnings`);
    process.exitCode = errors.length ? 1 : 0;
}

module.exports = { checkTranslations, SAFETY, STRICT };
