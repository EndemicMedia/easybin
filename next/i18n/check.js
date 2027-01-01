/*
 * Checks the catalogues against English:  node next/i18n/check.js [folder]
 * Errors (exit code 1) break the app or mislead. Warnings want a look by a person.
 */
const fs = require('fs');
const path = require('path');
const { LANGUAGES, FALLBACK } = require('./i18n.js');

const STATUSES = ['source', 'machine', 'person'];
const PLACEHOLDER = /\{(\w+)\}/g;
// Scripts of the languages not written in Latin letters.
const SCRIPTS = {
    bg: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, ru: /\p{Script=Cyrillic}/u, el: /\p{Script=Greek}/u,
    ar: /\p{Script=Arabic}/u, he: /\p{Script=Hebrew}/u, hi: /\p{Script=Devanagari}/u, th: /\p{Script=Thai}/u,
    ko: /\p{Script=Hangul}/u, ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
    'zh-Hans': /\p{Script=Han}/u, 'zh-Hant': /\p{Script=Han}/u
};

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const placeholders = text => new Set([...text.matchAll(PLACEHOLDER)].map(found => found[1]));
const forms = entry => (typeof entry === 'string' ? [['', entry]] : Object.entries(entry));

/** Keys written twice in one object; JSON.parse keeps the last one without a word. */
function repeatedKeys(json) {
    const open = [];
    const repeated = [];
    for (const [token, string, colon] of json.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}]/g)) {
        if (token === '{') open.push(new Set());
        else if (token === '}') open.pop();
        else if (colon) {
            const key = JSON.parse(string);
            if (open[open.length - 1].has(key)) repeated.push(key);
            open[open.length - 1].add(key);
        }
    }
    return repeated;
}

/** The forms a language uses for everyday numbers. Others (Italian "many": millions) are optional. */
function needed(language) {
    const rules = new Intl.PluralRules(language);
    const found = new Set(['other']);
    for (let n = 0; n <= 1000; n++) found.add(rules.select(n));
    return [...found];
}

/** Whether a plural category stands for one whole number only (from `from` on), so "{n}" may be left out. */
function singleNumber(language, category, from = 0) {
    const rules = new Intl.PluralRules(language);
    let count = 0;
    for (let n = from; n <= 1000; n++) if (rules.select(n) === category) count++;
    return count === 1;
}

function read(file) {
    const json = fs.readFileSync(file, 'utf8');
    const catalogue = JSON.parse(json);
    if (!isObject(catalogue)) throw new Error('not an object of keys');
    return { catalogue, repeated: repeatedKeys(json) };
}

function check(folder = __dirname) {
    const errors = [];
    const warnings = [];
    const error = (language, key, type, detail = '') => errors.push({ language, key, type, detail });
    const warn = (language, key, type, detail = '') => warnings.push({ language, key, type, detail });

    const files = new Map();
    for (const name of fs.readdirSync(folder).filter(file => file.endsWith('.json')).sort()) {
        const language = name.slice(0, -5);
        try {
            files.set(language, read(path.join(folder, name)));
        } catch (problem) {
            error(language, null, 'unreadable', problem.message);
        }
    }
    const english = files.get(FALLBACK)?.catalogue;
    if (!english) {
        error(FALLBACK, null, 'no-english');
        return { errors, warnings, languages: [...files.keys()] };
    }

    for (const [language, { catalogue, repeated }] of files) {
        if (!Object.prototype.hasOwnProperty.call(LANGUAGES, language)) {
            error(language, null, 'unknown-language');
            continue;
        }
        repeated.forEach(key => error(language, key, 'repeated-key'));
        const meta = catalogue['@meta'];
        const allowed = language === FALLBACK ? ['source'] : STATUSES.slice(1);
        if (!allowed.includes(meta?.status)) error(language, '@meta', 'status', `status must be ${allowed.join(' or ')}`);

        const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
        const required = needed(language);
        for (const key of Object.keys(english)) {
            if (key !== '@meta' && !Object.prototype.hasOwnProperty.call(catalogue, key)) error(language, key, 'missing-key');
        }

        for (const [key, entry] of Object.entries(catalogue)) {
            if (key === '@meta') continue;
            if (!Object.prototype.hasOwnProperty.call(english, key)) {
                error(language, key, 'extra-key');
                continue;
            }
            const source = english[key];
            const plural = isObject(entry);
            if (!(typeof entry === 'string' || plural) || forms(entry).some(([, text]) => typeof text !== 'string')) {
                error(language, key, 'not-text');
                continue;
            }
            const wanted = new Set(forms(source).flatMap(([, text]) => [...placeholders(text)]));
            if (plural) {
                required.filter(c => !(c in entry)).forEach(c => error(language, key, 'plural-form-missing', c));
                Object.keys(entry).filter(c => !categories.includes(c)).forEach(c => error(language, key, 'plural-form-unknown', c));
                if (!wanted.has('n')) error(language, key, 'plural-without-n', 'English has no {n} to choose the form by');
            } else if (isObject(source) && required.length > 1) {
                error(language, key, 'plural-form-missing', required.join(', '));
            } else if (wanted.has('n') && required.length > 1) {
                warn(language, key, 'maybe-plural', 'one text for every number');
            }

            for (const [form, text] of forms(entry)) {
                const at = form ? `${form}: ` : '';
                if (!text.trim()) {
                    error(language, key, 'empty', at);
                    continue;
                }
                const used = placeholders(text);
                // Where English itself leaves {n} out ("Every week"), the count is never 0, which French
                // and Portuguese put into "one" as well.
                const optional = name => name === 'n' && form && categories.includes(form)
                    && singleNumber(language, form, source[form] && !placeholders(source[form]).has('n') ? 1 : 0);
                const lost = [...wanted].filter(name => !used.has(name) && !optional(name));
                const added = [...used].filter(name => !wanted.has(name));
                if (lost.length || added.length || /[{}]|%[sd]|\$\{/.test(text.replace(PLACEHOLDER, ''))) {
                    error(language, key, 'placeholder', `${at}expected {${[...wanted].join('}, {')}}, got "${text}"`);
                }
                if (text.includes('—')) error(language, key, 'em-dash', at);
                if (language === FALLBACK) continue;

                const model = typeof source === 'string' ? source : source[form] ?? source.other ?? '';
                if (text === model) warn(language, key, 'same-as-english', `${at}"${text}"`);
                // Short texts sit on buttons and chips.
                if (model.length >= 5 && model.length <= 25 && text.length > model.length * 1.6) {
                    warn(language, key, 'long', `${at}${text.length} characters, English has ${model.length}`);
                }
                if (SCRIPTS[language] && !SCRIPTS[language].test(text)) warn(language, key, 'script', `${at}"${text}"`);
            }
        }
    }
    return { errors, warnings, languages: [...files.keys()] };
}

if (require.main === module) {
    const { errors, warnings, languages } = check(process.argv[2] && path.resolve(process.argv[2]));
    const line = level => ({ language, key, type, detail }) => console.log(`${level} ${language} ${key || ''} ${type} ${detail}`);
    warnings.forEach(line('warning'));
    errors.forEach(line('ERROR'));
    console.log(`${languages.length} languages, ${errors.length} errors, ${warnings.length} warnings`);
    process.exitCode = errors.length ? 1 : 0;
}

module.exports = { check };
