const fs = require('fs');
const path = require('path');
const { translations, tr } = require('../../src/js/translations');
const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

const languages = ['en', 'de', 'it', 'pt'];
const used = new Set();
for (const file of ['index.html', 'src/js/app.js', 'src/js/modern-features.js']) {
    const source = read(file);
    for (const match of source.matchAll(/data-i18n(?:-aria|-title)?="(\w+)"|\btr\('(\w+)'/g)) used.add(match[1] || match[2]);
    for (const match of source.matchAll(/updateAppStatus\('(\w+)'|title: '(achievement\w+)'|'(flashLabel|flipLabel|zoomLabel)'/g)) {
        used.add(match[1] || match[2] || match[3]);
    }
}
for (const tip of ['Photos', 'Rules', 'Region', 'Multiple', 'Offline']) used.add(`tip${tip}Title`).add(`tip${tip}Text`);

test.each(languages)('%s has every interface string', language => {
    expect([...used].filter(key => !translations[language][key])).toEqual([]);
});

test('tr follows the page language, fills placeholders and falls back to English', () => {
    document.documentElement.lang = 'de';
    expect(tr('openCamera')).toBe('Kamera öffnen');
    expect(tr('scansLeft', { n: 7 })).toContain('7');
    document.documentElement.lang = 'xx';
    expect(tr('openCamera')).toBe('Open Camera');
    expect(tr('no-such-key')).toBe('no-such-key');
});
