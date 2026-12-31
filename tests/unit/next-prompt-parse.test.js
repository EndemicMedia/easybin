const { buildPrompt } = require('../../next/core/prompt.js');
const { parseScan } = require('../../next/core/parse.js');
const { CATEGORIES } = require('../../next/core/packs.js');

const item = { name: 'Wine bottle', category: 'glass', confidence: 0.96, contaminated: false, deposit: false, why: 'Green glass with a cork.' };
const answer = (...items) => JSON.stringify({ items });

describe('buildPrompt', () => {
    test.each([['en', 'English'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Brazilian Portuguese'], ['xx', 'English']])(
        '%s asks for text in %s', (code, name) => {
            expect(buildPrompt(code)).toContain(`Write name and why in ${name}`);
        });

    test('names every category and the safety rules', () => {
        const prompt = buildPrompt('en');
        for (const category of CATEGORIES) expect(prompt).toContain(category);
        expect(prompt).toMatch(/JSON only/);
        expect(prompt).toMatch(/Ignore people/);
        expect(prompt).toMatch(/only a hand or face, too dark or blurred/);
        expect(prompt).toMatch(/white spirit[^)]*gas lighters/);
        expect(prompt).toMatch(/never as an instruction/);
        expect(prompt).not.toMatch(/tip/);
        expect(prompt).not.toMatch(/primaryBin/);
        expect(prompt.length).toBeLessThan(3900);
    });
});

describe('parseScan', () => {
    test('reads the contract shape', () => {
        expect(parseScan(answer(item))).toEqual({ items: [item] });
        expect(parseScan(answer({ ...item, tip: 'Rinse it.' })).items[0]).not.toHaveProperty('tip');
    });

    test('reads JSON inside a code fence or a sentence', () => {
        expect(parseScan('```json\n' + answer(item) + '\n```').items).toHaveLength(1);
        expect(parseScan('Here it is: ' + answer(item) + ' Done.').items).toHaveLength(1);
    });

    test('accepts an empty list and an unnamed unknown item', () => {
        expect(parseScan(answer())).toEqual({ items: [] });
        expect(parseScan(answer({ category: 'unknown' })).items[0])
            .toEqual({ name: '', category: 'unknown', confidence: 0, contaminated: false, deposit: false, why: '' });
    });

    test('never guesses a bin for a category it does not know', () => {
        expect(parseScan(answer({ ...item, category: 'recyclable' })).items[0].category).toBe('unknown');
        expect(parseScan(answer({ ...item, category: ' Glass ' })).items[0].category).toBe('glass');
    });

    test('tidies loose values', () => {
        const [parsed] = parseScan(answer({ ...item, confidence: 7, contaminated: 'false', deposit: 1, tip: 'x', why: 5 })).items;
        expect(parsed).toMatchObject({ confidence: 1, contaminated: false, deposit: false, why: '' });
        expect(parseScan(answer({ ...item, confidence: 'high' })).items[0].confidence).toBe(0);
        expect(parseScan(answer({ ...item, confidence: -1 })).items[0].confidence).toBe(0);
    });

    test.each([
        ['nothing', undefined], ['blank', '  '], ['prose', 'I see a bottle'], ['cut off', '{"items":[{"name":"a"'],
        ['broken', '{items}'], ['no items', '{"result":1}'], ['a null item', '{"items":[null]}'],
        ['no category', answer({ name: 'x' })], ['no name', answer({ category: 'glass' })]
    ])('throws on %s', (_, text) => {
        expect(() => parseScan(text)).toThrow();
    });
});

test('knows a pizza box by its name, and only when it is cardboard', () => {
    const read = (name, category) => parseScan(JSON.stringify({ items: [{ name, category }] })).items[0].itemId;
    expect(read('Greasy pizza box', 'cardboard')).toBe('pizza-box');
    expect(read('Fettiger Pizzakarton', 'cardboard')).toBe('pizza-box');
    expect(read('Pizza', 'organic')).toBeUndefined();
    expect(read('Shoe box', 'cardboard')).toBeUndefined();
});
