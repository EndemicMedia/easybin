const { buildPrompt } = require('../../next/core/prompt.js');
const { parseScan } = require('../../next/core/parse.js');
const { CATEGORIES, KINDS } = require('../../next/core/packs.js');

const item = { name: 'Wine bottle', category: 'glass', kind: '', confidence: 0.96, contaminated: false, deposit: false, why: 'Green glass with a cork.' };
const answer = (...items) => JSON.stringify({ items });

describe('buildPrompt', () => {
    test.each([['en', 'English'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Brazilian Portuguese'], ['xx', 'English']])(
        '%s asks for text in %s', (code, name) => {
            expect(buildPrompt(code)).toContain(`Write name and why in ${name}`);
        });

    test('names every category and the safety rules', () => {
        const prompt = buildPrompt('en');
        for (const category of CATEGORIES) expect(prompt).toContain(category);
        for (const kind of KINDS) expect(prompt).toContain(`"${kind}" (`);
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
            .toEqual({ name: '', category: 'unknown', kind: '', confidence: 0, contaminated: false, deposit: false, why: '' });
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

describe('kind', () => {
    const read = more => parseScan(answer({ ...item, ...more })).items[0].kind;

    test('takes the three it knows; anything else is empty', () => {
        for (const kind of KINDS) expect(read({ kind: ` ${kind.toUpperCase()} ` })).toBe(kind);
        for (const kind of ['bottle', 'toString', 7, null, undefined, ['aerosol']]) expect(read({ kind })).toBe('');
    });

    test.each([
        ['cleaner', 'plastic', ['Drain cleaner bottle', 'WC NET toilet cleaner bottle', 'Bleach bottle', 'Cleaning spray', 'Disinfectant', 'Spray bottle',
            'Rohrreiniger-Flasche', 'WC-Reiniger', 'Bleichmittelflasche', 'Glasreiniger', 'Entkalker', 'Sprühflasche', 'Spruehflasche',
            'Flacone di candeggina', 'Detergente per il bagno', 'Detergente WC', 'Sgrassatore', 'Anticalcare', 'Disgorgante',
            'Garrafa de água sanitária', 'Garrafa de a\u0301gua sanita\u0301ria', 'Desinfetante', 'Limpador multiuso', 'Limpa-vidros', 'Desentupidor químico', 'Produto de limpeza', 'Eau de Javel',
            'Botella de lejía', 'Limpiador multiusos', 'Limpiacristales', 'Limpiavidrios', 'Limpiahornos', 'Desinfectante', 'Desatascador', 'Destapador de cañerías', 'Desengrasante',
            'Antical', 'Producto de limpieza', 'Botella de límpido', 'Blanqueador', 'Pulverizador vacío',
            'Nettoyant multi-usages', 'Désinfectant', 'Déboucheur de canalisation', 'Dégraissant', 'Détartrant', 'Anticalcaire', 'Produit ménager', 'Produit d’entretien', 'Lave-vitres', 'Flacon vaporisateur',
            'Schoonmaakmiddel', 'Allesreiniger', 'WC-reiniger', 'Fles bleekmiddel', 'Ontsmettingsmiddel', 'Gootsteenontstopper', 'Ontvetter', 'Ontkalker', 'Sproeiflacon', 'Sprayfles',
            'Klorinflaska', 'Rengöringsspray', 'Toalettrengöring', 'WC-rent', 'Ugnsrengöring', 'Fönsterputs', 'Propplösare', 'Avloppsrens', 'Kalkborttagare', 'Desinfektionsmedel', 'Sprayflaska',
            'Klorinflaske', 'Rengjøringsmiddel', 'Toalettrens', 'Ovnsrens', 'Vindusvask', 'Avløpsåpner', 'Avløpsrens', 'Avkalkingsmiddel', 'Desinfeksjonsmiddel',
            'Rengøringsmiddel', 'Toiletrens', 'Ovnrens', 'Vinduesrens', 'Afløbsrens', 'Kalkfjerner', 'Blegemiddel',
            'Wybielacz', 'Butelka po płynie do czyszczenia', 'Butelka płynu do szyb', 'Płyn do mycia podłóg', 'Środek czyszczący', 'Butelka po środku do czyszczenia', 'Odkamieniacz', 'Środek do udrażniania rur', 'Butelka ze spryskiwaczem',
            'Çamaşır suyu şişesi', 'ÇAMAŞIR SUYU', 'Yüzey temizleyici', 'Lavabo açıcı', 'Kireç sökücü', 'Tuz ruhu', 'Yağ çözücü', 'Temizlik ürünü', 'Dezenfektan', 'Fısfıs şişesi',
            'Відбілювач', 'Пляшка від засобу для чищення', 'Засіб для миття скла', 'Чистячий засіб', 'Миючий засіб', 'Засіб для унітаза', 'Засіб від накипу', 'Пляшка від білизни', 'Дезінфікуючий засіб', 'Пляшка з розпилювачем']],
        ['aerosol', 'metal', ['Deodorant spray', 'Deodorant can', 'Hairspray', 'Spray paint can', 'Aerosol can', 'Batiste dry shampoo', 'Air freshener',
            'Deospray', 'Deodose', 'Haarspray', 'Sprühdose', 'Spruehsahne', 'Trockenshampoo', 'Rasierschaum',
            'Bomboletta', 'Deodorante', 'Lacca per capelli', 'Shampoo secco', 'Lata de aerossol', 'Desodorante', 'Laquê', 'Shampoo a seco',
            'Bote de spray', 'Aerosol vacío', 'Champú seco', 'Laca para el pelo', 'Espuma de afeitar', 'Ambientador', 'Pintura en spray',
            'Bombe aérosol', 'Bombe de peinture', 'Bombe de chantilly', 'Laque pour cheveux', 'Déodorant', 'Mousse à raser', 'Désodorisant',
            'Spuitbus', 'Lege spuitbussen', 'Droogshampoo', 'Haarlak', 'Scheerschuim', 'Luchtverfrisser', 'Spuitverf',
            'Sprejburk', 'Hårlack', 'Torrschampo', 'Raklödder', 'Rakskum', 'Luftfräschare', 'Sprayboks', 'Hårlakk', 'Tørrsjampo', 'Barberskum', 'Spraydåse', 'Hårlak', 'Tørshampoo', 'Luftfrisker',
            'Puszka po aerozolu', 'Puszka po dezodorancie', 'Lakier do włosów', 'Puszka po lakierze do włosów', 'Pianka do golenia', 'Suchy szampon', 'Odświeżacz powietrza',
            'Sprey kutusu', 'Tıraş köpüğü', 'TIRAŞ KÖPÜĞÜ', 'Saç spreyi', 'Kuru şampuan', 'Oda parfümü',
            'Аерозольний балон', 'Балончик', 'Спрей', 'Дезодорант', 'Лак для волосся', 'Піна для гоління', 'Сухий шампунь', 'Освіжувач повітря']]
    ])('finds a missed %s by its name', (kind, category, names) => {
        for (const name of names) for (const given of [undefined, '', 'drink-bottle']) expect([name, read({ name, category, kind: given })]).toEqual([name, kind]);
    });

    test('leaves other things alone', () => {
        for (const [name, category] of [['Ocean Spray juice bottle', 'plastic'], ['Water bottle', 'plastic'], ['Shampoo bottle', 'plastic'], ['Waschmittelflasche', 'plastic'],
            ['Deodorant stick', 'plastic'], ['Flacone del detersivo', 'plastic'], ['Garrafa de detergente', 'plastic'], ['Unbleached paper cup', 'residual'], ['Pipe cleaner', 'residual'],
            ['Toilet cleaner box', 'cardboard'], ['Cleaning cloth', 'textile'], ['Vacuum cleaner', 'electronics'], ['Tomato tin', 'metal'], ['Video cassette', 'residual'],
            ['Botella de detergente', 'plastic'], ['Bote de champú', 'plastic'], ['Limpiador facial', 'plastic'], ['Esponja limpiadora', 'residual'], ['Lata de refresco', 'metal'], ['Botella de agua', 'plastic'],
            ['Bidon de lessive', 'plastic'], ['Gel nettoyant visage', 'plastic'], ['Flacon de shampooing', 'plastic'], ['Boîte de conserve', 'metal'], ['Lingette', 'residual'], ['Flacon de liquide vaisselle', 'plastic'],
            ['Wasmiddelfles', 'plastic'], ['Gezichtsreiniger', 'plastic'], ['Shampoofles', 'plastic'], ['Conservenblik', 'metal'], ['Afwasmiddelfles', 'plastic'], ['Stofzuiger', 'electronics'],
            ['Tvättmedelsflaska', 'plastic'], ['Ansiktsrengöring', 'plastic'], ['Rengöringssvamp', 'residual'], ['Diskmedelsflaska', 'plastic'], ['Ølboks', 'metal'], ['Rengjøringsklut', 'residual'], ['Vaskemiddelflaske', 'plastic'], ['Ansigtsrens', 'plastic'], ['Rengøringsklud', 'residual'], ['Konservesdåse', 'metal'],
            ['Butelka po płynie do naczyń', 'plastic'], ['Butelka po płynie do prania', 'plastic'], ['Papier toaletowy', 'residual'], ['Puszka po napoju', 'metal'], ['Çamaşır deterjanı şişesi', 'plastic'], ['Yüz temizleyici', 'plastic'], ['Kola kutusu', 'metal'],
            ['Пляшка від засобу для посуду', 'plastic'], ['Пляшка від кондиціонера для білизни', 'plastic'], ['Засіб для очищення обличчя', 'plastic'], ['Бляшанка від напою', 'metal'], ['Серветка', 'residual']]) {
            expect([name, read({ name, category })]).toEqual([name, '']);
        }
    });
});

describe('a broken item in the list', () => {
    test('costs only itself', () => {
        expect(parseScan(answer(item, { category: 'plastic' }, null, 'x', { name: 'no category' })).items).toEqual([item]);
        expect(parseScan(answer({ category: 'plastic' }, item)).items).toEqual([item]);
    });

    test('fails only when nothing is left', () => {
        expect(() => parseScan(answer({ category: 'plastic' }, null))).toThrow('missing name');
    });

    test('a dangerous thing without a name is kept', () => {
        expect(parseScan(answer(item, { category: 'battery' })).items[1]).toMatchObject({ name: '', category: 'battery' });
    });
});
