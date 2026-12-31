/** generateBinDetails from the real app.js: which container each material goes to. */
const fs = require('fs');
const path = require('path');
const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

let generateBinDetails;
let translations;

beforeAll(() => {
    document.body.innerHTML = read('index.html').split(/<body[^>]*>/)[1].split('<!-- JavaScript files -->')[0];
    window.AppConfig = require('../../src/js/config');
    const { RelayVisionClient } = require('../../src/js/relay-client');
    ({ generateBinDetails, translations } = new Function('RelayVisionClient',
        `${read('src/js/translations.js')}\n${read('src/js/app.js')}\nreturn { generateBinDetails, translations };`)(RelayVisionClient));
});

const bin = (material, country, type = 'recyclable') => generateBinDetails(type, material, country).binColorClassKey;

test.each(['Glass', 'glass bottle', 'brown glass'])('German glass (%s) goes to the glass container', material => {
    const details = generateBinDetails('recyclable', material, 'de');
    expect(details.binColorClassKey).toBe('de-recyclable-glass');
    expect(details.regionalBinName).toBe('Altglascontainer');
    for (const language of ['en', 'de', 'it', 'pt']) {
        expect(translations[language][details.binNameKey]).toBeTruthy();
        expect(translations[language][details.specificInstructionKey]).toContain('Altglas');
    }
});

test.each([
    ['de', 'PET', 'de-recyclable-yellow'], ['de', 'Aluminium', 'de-recyclable-yellow'],
    ['de', 'Cardboard', 'de-recyclable-paper'], ['de', 'Tetra Pak', 'de-recyclable-yellow'],
    ['it', 'Glass', 'it-recyclable-glass'], ['it', 'HDPE', 'it-recyclable-plastic_metal'],
    ['it', 'Steel', 'it-recyclable-plastic_metal'], ['it', 'Paper', 'it-recyclable-paper'],
    ['br', 'Glass', 'br-recyclable-glass'], ['br', 'Paper', 'br-recyclable-paper'],
    ['br', 'HDPE', 'br-recyclable-plastic'], ['br', 'Polypropylene', 'br-recyclable-plastic'],
    ['br', 'Aluminium', 'br-recyclable-metal'], ['br', 'Tin', 'br-recyclable-metal'],
    ['us', 'Glass', 'us-recyclable']
])('%s: %s -> %s', (country, material, expected) => {
    expect(bin(material, country)).toBe(expected);
});

test('glass that is not recyclable stays in general waste', () => {
    expect(bin('Glass', 'de', 'general-waste')).toBe('de-general-waste');
});
