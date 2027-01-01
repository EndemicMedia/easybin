const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ITEMS, ITEM_NOTES } = require('../../next/search/items.js');
const { searchItems, normalizeSearchText } = require('../../next/search/search.js');
const { CATEGORIES, binFor, dirtCheck, load } = require('../../next/core/packs.js');
const REGIONS = require('../../next/data/countries.json').map(country => country.id);
beforeAll(() => Promise.all(REGIONS.map(id => load(id))));

const LANGUAGES = ['en', 'de', 'it', 'pt'];
const DANGEROUS = ['hazardous', 'battery', 'electronics'];
const byId = id => ITEMS.find(item => item.id === id);
const first = (query, lang) => searchItems(query, { lang })[0];

describe('item list', () => {
    test('has about 400 items with unique ids and known categories', () => {
        expect(ITEMS.length).toBeGreaterThanOrEqual(380);
        expect(new Set(ITEMS.map(i => i.id)).size).toBe(ITEMS.length);
        for (const item of ITEMS) {
            expect(CATEGORIES).toContain(item.category);
            expect(item.category).not.toBe('unknown');
            if (item.deposit) expect(['glass', 'plastic', 'metal']).toContain(item.category);
            if (item.note) expect(ITEM_NOTES[item.note]).toBeDefined();
            item.parts.forEach(id => expect(byId(id)).toBeDefined());
        }
    });

    test('has a name in every language, without stray spaces', () => {
        const bad = ITEMS.flatMap(item => LANGUAGES.flatMap(lang => item.names[lang]
            .filter(name => !name || name !== name.trim()).map(name => `${item.id} ${lang} "${name}"`)));
        expect(bad).toEqual([]);
    });

    test('no name means two different answers in one language', () => {
        const seen = new Map();
        const clashes = [];
        for (const item of ITEMS) {
            for (const lang of LANGUAGES) {
                for (const name of item.names[lang]) {
                    const key = `${lang}:${normalizeSearchText(name)}`;
                    const other = seen.get(key);
                    if (other && other !== item.id) clashes.push(`${key} ${other} ${item.id}`);
                    seen.set(key, item.id);
                }
            }
        }
        expect(clashes).toEqual([]);
    });

    test.each(LANGUAGES)('every %s name finds its item, or one with the same answer', lang => {
        const answer = i => `${i.category} ${i.contaminated} ${Boolean(i.dirty)} ${i.deposit}`;
        const wrong = [];
        for (const item of ITEMS) {
            for (const name of item.names[lang]) {
                const hit = first(name, lang);
                if (!hit || (hit.id !== item.id && answer(hit) !== answer(item))) wrong.push(`${name} -> ${hit && hit.id}, not ${item.id}`);
            }
        }
        expect(wrong).toEqual([]);
    });
});

// Words people type for things that can hurt someone, with the only categories allowed first.
const DANGER_QUERIES = {
    en: ['battery', 'batteries', 'old batteries', 'paint', 'paint can', 'tin of paint', 'spray paint', 'solvent', 'solvent bottle',
        'white spirit', 'white spirit bottle', 'bleach', 'bleach bottle', 'medicine', 'medicines', 'medicine bottle', 'pills', 'lamp',
        'light bulb', 'bulb', 'neon tube', 'gas canister', 'gas bottle', 'gas cylinder', 'gas cartridge', 'spray can', 'aerosol',
        'motor oil', 'oil', 'oil can', 'poison', 'acid', 'cleaner', 'petrol', 'lighter', 'syringe', 'mercury', 'phone', 'vape', 'power bank'],
    de: ['Batterie', 'Batterien', 'Akku', 'Farbe', 'Farbdose', 'Lack', 'Lösungsmittel', 'Terpentin', 'Bleichmittel', 'Medikamente',
        'Tabletten', 'Lampe', 'Glühbirne', 'Neonröhre', 'Gasflasche', 'Gaskartusche', 'Spraydose', 'Motoröl', 'Öl', 'Gift', 'Feuerzeug', 'Handy'],
    it: ['pila', 'pile', 'batteria', 'vernice', 'latta di vernice', 'solvente', 'acquaragia', 'candeggina', 'farmaci', 'medicine',
        'lampada', 'lampadina', 'neon', 'bombola', 'bombola del gas', 'bomboletta', 'olio motore', 'olio', 'veleno', 'accendino', 'cellulare'],
    pt: ['pilha', 'pilhas', 'bateria', 'tinta', 'lata de tinta', 'solvente', 'aguarrás', 'água sanitária', 'remédio', 'remédios',
        'lâmpada', 'botijão de gás', 'spray', 'óleo de motor', 'óleo', 'veneno', 'isqueiro', 'celular']
};
const HOUSEHOLD_SAFE = ['incandescent-bulb', 'halogen-bulb', 'empty-bleach-bottle', 'empty-spray-can', 'empty-cream-can', 'medicine-box', 'pill-blister'];

describe('dangerous items', () => {
    test.each(LANGUAGES)('%s danger words never answer with a household bin', lang => {
        const wrong = DANGER_QUERIES[lang].map(q => [q, first(q, lang)])
            .filter(([, hit]) => !hit || !DANGEROUS.includes(hit.category))
            .map(([q, hit]) => `${q} -> ${hit && hit.id}`);
        expect(wrong).toEqual([]);
    });

    // A slip may spell (the start of) another real word, e.g. "pant". Then that is a fair answer.
    // What must not happen: a safe item wins only because the search forgave a typo.
    test.each(LANGUAGES)('%s misspelt danger names are never corrected into a safe answer', lang => {
        const literal = (typed, name) => normalizeSearchText(typed).split(' ')
            .every(word => [name, name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')]
                .some(form => normalizeSearchText(form).split(' ').some(w => w.startsWith(word) || word === `${w}s`)));
        const wrong = [];
        for (const item of ITEMS.filter(i => DANGEROUS.includes(i.category))) {
            for (const name of item.names[lang]) {
                // A slip near the start, in the middle and at the end.
                for (const i of new Set([1, Math.floor(name.length / 2), name.length - 1])) {
                    const typos = [name.slice(0, i) + name.slice(i + 1), name.slice(0, i - 1) + name[i] + name[i - 1] + name.slice(i + 1)];
                    for (const typo of typos) {
                        const hit = first(typo, lang);
                        if (hit && !DANGEROUS.includes(hit.category) && !literal(typo, hit.matched)) {
                            wrong.push(`${typo} (${item.id}) -> ${hit.id}`);
                        }
                    }
                }
            }
        }
        expect(wrong).toEqual([]);
    }, 120000);

    test('a danger word is never read as a slip for a harmless one', () => {
        for (const [query, lang] of [['Gift Flasche', 'de'], ['Säure Flasche', 'de'], ['acid bottle', 'en'], ['bottiglia veleno', 'it'], ['garrafa veneno', 'pt']]) {
            for (const hit of searchItems(query, { lang })) expect([query, DANGEROUS.includes(hit.category)]).toEqual([query, true]);
        }
        expect(first('swollen battery', 'en').category).toBe('battery');
    });

    test('every dangerous item goes to a drop-off point in every region, never a household bin', () => {
        for (const item of ITEMS.filter(i => DANGEROUS.includes(i.category))) {
            for (const region of REGIONS) expect(binFor(item, region).kind).toBe('drop');
        }
    });

    test('things known to be dangerous are filed as such', () => {
        const ids = {
            battery: ['battery', 'aa-battery', 'button-cell', 'rechargeable', 'car-battery', 'power-bank'],
            hazardous: ['paint', 'spray-paint', 'solvent', 'thinner', 'white-spirit', 'bleach', 'medicine', 'pills', 'fluorescent-tube',
                'gas-cylinder', 'camping-gas', 'co2-cylinder', 'fire-extinguisher', 'spray-can', 'motor-oil'],
            electronics: ['led-bulb', 'energy-bulb', 'light-bulb', 'lamp', 'vape']
        };
        for (const [category, list] of Object.entries(ids)) {
            for (const id of list) expect([id, byId(id).category]).toEqual([id, category]);
        }
    });

    test.each([
        ['bigBattery', ['car-battery', 'ebike-battery', 'power-bank']],
        ['appliance', ['fridge', 'washing-machine', 'television']],
        ['mercury', ['fluorescent-tube', 'energy-bulb', 'mercury-thermometer']],
        ['askFirst', ['asbestos', 'fireworks', 'gas-cylinder', 'fire-extinguisher']],
        ['pharmacy', ['medicine', 'pills', 'cough-syrup', 'ointment']],
        ['empty', ['perfume-bottle', 'empty-cleaner-bottle']]
    ])('%s is said where it matters', (note, ids) => {
        for (const id of ids) expect([id, byId(id).note]).toEqual([id, note]);
    });

    test('no dangerous thing is called bulky waste or falls apart into household waste', () => {
        for (const item of ITEMS.filter(i => DANGEROUS.includes(i.category))) {
            expect([item.id, item.note]).not.toEqual([item.id, 'bulky']);
            for (const part of item.parts) expect(DANGEROUS).toContain(byId(part).category);
        }
    });

    test('the only harmless-looking exceptions say empty or are not live lamps', () => {
        for (const id of HOUSEHOLD_SAFE) expect(DANGEROUS).not.toContain(byId(id).category);
        for (const id of ['empty-bleach-bottle', 'empty-spray-can', 'empty-cream-can']) expect(byId(id).note).toBe('empty');
    });
});

// [query, expected item id] as a person would type it, often without accents or with a typo.
const QUERIES = {
    en: [['newspaper', 'newspaper'], ['newpaper', 'newspaper'], ['pizza box', 'pizza-box'], ['piza box', 'pizza-box'], ['egg carton', 'egg-carton'],
        ['milk carton', 'milk-carton'], ['tetrapak', 'drink-carton'], ['wine bottle', 'wine-bottle'], ['wine botle', 'wine-bottle'],
        ['jam jar', 'jam-jar'], ['yoghurt cup', 'yogurt-pot'], ['shampoo', 'shampoo-bottle'], ['plastc bag', 'carrier-bag'],
        ['crisp bag', 'chip-bag'], ['styrofom', 'styrofoam'], ['tin cans', 'food-can'], ['beer can', 'beer-can'], ['aluminum foil', 'alu-foil'],
        ['banana skin', 'banana-peel'], ['coffee grounds', 'coffee-grounds'], ['tea bags', 'tea-bag'], ['nappy', 'diaper'],
        ['recipt', 'receipt'], ['t shirt', 'tshirt'], ['sneakers', 'shoes'], ['batery', 'battery'], ['toaster', 'toaster'],
        ['headphone', 'headphones'], ['empty spray can', 'empty-spray-can'], ['the old mattress', 'mattress'], ['mattres', 'mattress']],
    de: [['Zeitung', 'newspaper'], ['zeitng', 'newspaper'], ['Pizzakarton', 'pizza-box'], ['eierkarton', 'egg-carton'], ['Milchtuete', 'milk-carton'],
        ['tetrapack', 'drink-carton'], ['weinflasche', 'wine-bottle'], ['joghurtbecher', 'yogurt-pot'], ['joghurtbehcer', 'yogurt-pot'],
        ['plastiktuete', 'carrier-bag'], ['chipstute', 'chip-bag'], ['styropor', 'styrofoam'], ['getraenkedose', 'drink-can'],
        ['alufolie', 'alu-foil'], ['bananenschale', 'banana-peel'], ['kaffeesatz', 'coffee-grounds'], ['teebeutel', 'tea-bag'],
        ['windeln', 'diaper'], ['kassenbon', 'receipt'], ['schuhe', 'shoes'], ['kuhlschrank', 'fridge'], ['Kühlschrank', 'fridge'],
        ['loffel', 'cutlery'], ['zahnburste', 'toothbrush'], ['gluhbirne', 'light-bulb'], ['batterie', 'battery'], ['spiegel', 'mirror'],
        ['Glasscherben', 'broken-glass'], ['Haehnchen', null], ['katzenstreu', 'cat-litter']],
    it: [['giornale', 'newspaper'], ['giornle', 'newspaper'], ['cartone della pizza', 'pizza-box'], ['cartone del latte', 'milk-carton'],
        ['bottiglia di vino', 'wine-bottle'], ['botiglia di vino', 'wine-bottle'], ['vasetto yogurt', 'yogurt-pot'], ['sacchetto di plastica', 'carrier-bag'],
        ['polistirolo', 'styrofoam'], ['lattina', 'drink-can'], ['latina di birra', 'beer-can'], ['carta stagnola', 'alu-foil'],
        ['buccia di banana', 'banana-peel'], ['fondi di caffe', 'coffee-grounds'], ['bustina di te', 'tea-bag'], ['pannolini', 'diaper'],
        ['scontrino', 'receipt'], ['scarpe', 'shoes'], ['frigorifero', 'fridge'], ['frigorfero', 'fridge'], ['spazzolino', 'toothbrush'],
        ['pila', 'battery'], ['vernice', 'paint'], ['specchio', 'mirror'], ['capsula caffe', 'coffee-pod-plastic'], ['gusci duovo', null],
        ['gusci d uovo', 'eggshell'], ['mozzicone', 'cigarette'], ['materasso', 'mattress'], ['piatto', 'ceramic-plate']],
    pt: [['jornal', 'newspaper'], ['jornl', 'newspaper'], ['caixa de pizza', 'pizza-box'], ['caixa de leite', 'milk-carton'],
        ['garrafa de vinho', 'wine-bottle'], ['garafa de vinho', 'wine-bottle'], ['pote de iogurte', 'yogurt-pot'], ['sacola plastica', 'carrier-bag'],
        ['isopor', 'styrofoam'], ['lata de cerveja', 'beer-can'], ['papel aluminio', 'alu-foil'], ['casca de banana', 'banana-peel'],
        ['borra de cafe', 'coffee-grounds'], ['saquinho de cha', 'tea-bag'], ['fralda', 'diaper'], ['cupom fiscal', 'receipt'],
        ['sapatos', 'shoes'], ['geladeira', 'fridge'], ['gelaeira', 'fridge'], ['escova de dentes', 'toothbrush'], ['pilha', 'battery'],
        ['oleo de cozinha', 'cooking-oil'], ['remedio', 'medicine'], ['lampada', 'light-bulb'], ['espelho', 'mirror'], ['colchao', 'mattress'],
        ['bituca', 'cigarette'], ['guardanapo', 'napkin'], ['celular', 'phone'], ['televisao', 'television']]
};

describe('search', () => {
    test.each(LANGUAGES)('%s: at least 95% of typed queries have the right first hit', lang => {
        const cases = QUERIES[lang].filter(([, id]) => id);
        const wrong = cases.filter(([q, id]) => (first(q, lang) || {}).id !== id).map(([q]) => `${q} -> ${(first(q, lang) || {}).id}`);
        expect(cases.length).toBeGreaterThanOrEqual(28);
        expect(wrong.length / cases.length <= 0.05 ? [] : wrong).toEqual([]);
    });

    test('returns something binFor understands', () => {
        expect(binFor(first('beer bottle', 'en'), 'de').id).toBe('de-deposit');
        expect(binFor(first('wine bottle', 'en'), 'de').id).toBe('de-glass');
        expect(binFor(first('greasy pizza box', 'en'), 'de').id).toBe('de-residual');
        expect(binFor(first('greasy pizza box', 'en'), 'us').id).toBe('us-recycling');
        // Nobody said it is dirty: the app asks, and the answer decides.
        const box = first('pizza box', 'en');
        expect(dirtCheck(box, 'de')).not.toBeNull();
        expect(binFor({ ...box, dirty: true }, 'de').id).toBe('de-residual');
        expect(dirtCheck(box, 'us')).toBeNull();
        expect(binFor(first('clean pizza box', 'en'), 'de').id).toBe('de-paper');
        expect(binFor(first('styropor', 'de'), 'us').id).toBe('us-trash');
    });

    test('shows the name in the chosen language, also for a word from another one', () => {
        expect(first('pile', 'it').name).toBe('pila');
        expect(first('newspaper', 'de').name).toBe('Zeitung');
    });

    test('gives the parts of things to take apart, and the note', () => {
        const hit = first('jar with lid', 'en');
        expect(hit.parts.map(p => p.category)).toEqual(['glass', 'metal']);
        expect(first('empty spray can', 'de').note).toMatch(/leer/);
    });

    test('answers nothing rather than guessing', () => {
        for (const q of ['', ' ', 'a', 'xqzvbn', 'zzzz bottle', 'radioactive bottle', null, undefined]) {
            expect(searchItems(q, { lang: 'en' })).toEqual([]);
        }
    });

    test('limits the list and falls back to English for unknown languages', () => {
        expect(searchItems('bottle', { limit: 3 })).toHaveLength(3);
        expect(searchItems('battery', { lang: 'sv' })[0].name).toBe('battery');
    });

    test('answers in under 50 ms', () => {
        searchItems('warm up');
        const queries = ['bottiglia di plastica', 'joghurtbehcer', 'ba', 'electric toothbrush', 'garrafa', 'xqzvbnmklp'];
        const start = performance.now();
        for (const lang of LANGUAGES) queries.forEach(q => searchItems(q, { lang }));
        expect((performance.now() - start) / (LANGUAGES.length * queries.length)).toBeLessThan(50);
    });

    test('works as plain browser scripts, without network', () => {
        const context = { window: {} };
        vm.createContext(context);
        for (const file of ['items.js', 'search.js']) {
            vm.runInContext(fs.readFileSync(path.join(__dirname, '../../next/search', file), 'utf8'), context);
        }
        expect(context.window.EasyBin.searchItems('battery')[0].category).toBe('battery');
    });
});

// Everyday dangerous things in four languages, and the words that used to find nothing or the wrong thing.
const NEW_QUERIES = {
    en: [['vape', 'vape'], ['button cell', 'button-cell'], ['power bank', 'power-bank'], ['gas cartridge', 'camping-gas'],
        ['pool chlorine', 'pool-chlorine'], ['hair dye', 'hair-dye'], ['nail polish remover', 'acetone'], ['medicine', 'medicine'],
        ['syringe', 'syringe'], ['thermometer', 'thermometer'], ['printer toner', 'toner'], ['printer ink', 'toner'],
        ['airpods', 'headphones'], ['glue', 'glue'], ['bones', 'bones']],
    de: [['vape', 'vape'], ['knopfzelle', 'button-cell'], ['powerbank', 'power-bank'], ['gaskartusche', 'gas-cylinder'],
        ['poolchlor', 'pool-chlorine'], ['chlor', 'pool-chlorine'], ['haarfarbe', 'hair-dye'], ['nagellackentferner', 'acetone'],
        ['medikamente', 'medicine'], ['spritze', 'syringe'], ['fieberthermometer', 'thermometer'], ['druckerpatrone', 'toner'],
        ['druckertinte', 'toner'], ['pfandflasche', 'pet-bottle'], ['dosenpfand', 'drink-can'], ['airpods', 'headphones'], ['kleber', 'glue']],
    it: [['sigaretta elettronica', 'vape'], ['pila a bottone', 'button-cell'], ['power bank', 'power-bank'], ['cartuccia di gas', 'camping-gas'],
        ['cloro piscina', 'pool-chlorine'], ['tinta per capelli', 'hair-dye'], ['solvente per unghie', 'acetone'], ['farmaci', 'medicine'],
        ['siringa', 'syringe'], ['termometro', 'thermometer'], ['toner', 'toner'], ['inchiostro stampante', 'toner'],
        ['airpods', 'headphones'], ['colla', 'glue']],
    pt: [['cigarro eletronico', 'vape'], ['pilha botao', 'button-cell'], ['carregador portatil', 'power-bank'], ['cartucho de gas', 'camping-gas'],
        ['cloro de piscina', 'pool-chlorine'], ['tintura de cabelo', 'hair-dye'], ['removedor de esmalte', 'acetone'], ['remedio', 'medicine'],
        ['seringa', 'syringe'], ['termometro', 'thermometer'], ['cartucho de tinta', 'toner'], ['tinta de impressora', 'toner'],
        ['airpods', 'headphones'], ['cola', 'glue'], ['ossos', 'bones']]
};

describe('new search words', () => {
    test.each(LANGUAGES)('%s: every one has the right first hit', lang => {
        expect(NEW_QUERIES[lang].filter(([q, id]) => (first(q, lang) || {}).id !== id)).toEqual([]);
    });

    test('a real word is not read as a different word of another language', () => {
        const ids = (q, lang) => searchItems(q, { lang }).map(hit => hit.id);
        expect(ids('glue', 'en')).not.toContain('light-bulb');
        expect(ids('bones', 'en')).not.toContain('hat');
        expect(ids('chlor', 'de')).not.toContain('hair-dye');
    });
});

// Spanish, French and Dutch: names/<lang>.json. As typed: often without accents, sometimes with a slip.
const MORE = ['es', 'fr', 'nl'];
const namesFile = lang => require(`../../next/search/names/${lang}.json`);
const namesOf = (lang, item) => namesFile(lang).items[item.id].split(';');

const MORE_QUERIES = {
    es: [['periodico', 'newspaper'], ['periodco', 'newspaper'], ['revistas', 'magazine'], ['caja de pizza', 'pizza-box'], ['huevera', 'egg-carton'],
        ['brik de leche', 'milk-carton'], ['tetrabrik', 'drink-carton'], ['botella de vino', 'wine-bottle'], ['botela de vino', 'wine-bottle'],
        ['tarro de mermelada', 'jam-jar'], ['envase de yogur', 'yogurt-pot'], ['champu', 'shampoo-bottle'], ['bolsa de plastico', 'carrier-bag'],
        ['bolsa de patatas fritas', 'chip-bag'], ['corcho blanco', 'styrofoam'], ['icopor', 'styrofoam'], ['latas de cerveza', 'beer-can'],
        ['papel de aluminio', 'alu-foil'], ['piel de platano', 'banana-peel'], ['posos de cafe', 'coffee-grounds'], ['bolsita de te', 'tea-bag'],
        ['panales', 'diaper'], ['ticket de compra', 'receipt'], ['camiseta', 'tshirt'], ['zapatillas', 'shoes'], ['pilas', 'battery'],
        ['tostadora', 'toaster'], ['auriculares', 'headphones'], ['colchon', 'mattress'], ['nevera', 'fridge'], ['bombilla', 'light-bulb'],
        ['bombillo', 'light-bulb'], ['aceite de cocina', 'cooking-oil'], ['medicamentos', 'medicine'], ['lejia', 'bleach'], ['pintura', 'paint'],
        ['mechero', 'lighter'], ['jeringa', 'syringe'], ['movil', 'phone'], ['cigarrillo electronico', 'vape'], ['pila de boton', 'button-cell'],
        ['bateria externa', 'power-bank'], ['cartucho de gas', 'camping-gas'], ['tinte de pelo', 'hair-dye'], ['quitaesmalte', 'acetone'],
        ['envase', 'margarine-tub'], ['colilla', 'cigarette'], ['cascara de huevo', 'eggshell'], ['spray vacio', 'empty-spray-can'],
        ['cartucho de tinta', 'toner'], ['el espejo viejo', 'mirror'], ['servilleta', 'napkin'], ['pajita', 'paper-straw'], ['ropa', 'clothes']],
    fr: [['journal', 'newspaper'], ['journaux', 'newspaper'], ['boite a pizza', 'pizza-box'], ['carton de pizza', 'pizza-box'], ['boite a oeufs', 'egg-carton'],
        ['brique de lait', 'milk-carton'], ['tetra pak', 'drink-carton'], ['bouteille de vin', 'wine-bottle'], ['boutielle de vin', 'wine-bottle'],
        ['pot de confiture', 'jam-jar'], ['pot de yaourt', 'yogurt-pot'], ['shampooing', 'shampoo-bottle'], ['sac plastique', 'carrier-bag'],
        ['paquet de chips', 'chip-bag'], ['polystyrene', 'styrofoam'], ['frigolite', 'styrofoam'], ['canette de biere', 'beer-can'],
        ['papier aluminium', 'alu-foil'], ['peau de banane', 'banana-peel'], ['marc de cafe', 'coffee-grounds'], ['sachet de the', 'tea-bag'],
        ['couches', 'diaper'], ['ticket de caisse', 'receipt'], ['t shirt', 'tshirt'], ['chaussures', 'shoes'], ['piles', 'battery'],
        ['grille pain', 'toaster'], ['ecouteurs', 'headphones'], ['matelas', 'mattress'], ['frigo', 'fridge'], ['ampoule', 'light-bulb'],
        ['huile de friture', 'cooking-oil'], ['medicaments', 'medicine'], ['eau de javel', 'bleach'], ['peinture', 'paint'],
        ['briquet', 'lighter'], ['seringue', 'syringe'], ['telephone portable', 'phone'], ['cigarette electronique', 'vape'], ['pile bouton', 'button-cell'],
        ['batterie externe', 'power-bank'], ['cartouche de gaz', 'camping-gas'], ['teinture pour cheveux', 'hair-dye'], ['dissolvant', 'acetone'],
        ['emballage bac jaune', 'margarine-tub'], ['megot', 'cigarette'], ['coquille d\u2019oeuf', 'eggshell'], ['aerosol vide', 'empty-spray-can'],
        ['cartouche d\u2019encre', 'toner'], ['un vieux miroir', 'mirror'], ['mouchoir', 'tissue'], ['paille', 'paper-straw'], ['vetements', 'clothes']],
    nl: [['krant', 'newspaper'], ['kranten', 'newspaper'], ['pizzadoos', 'pizza-box'], ['pizza doos', 'pizza-box'], ['eierdoos', 'egg-carton'],
        ['melkpak', 'milk-carton'], ['drankkarton', 'drink-carton'], ['wijnfles', 'wine-bottle'], ['wijnflse', 'wine-bottle'], ['jampot', 'jam-jar'],
        ['yoghurtbekertje', 'yogurt-pot'], ['shampoofles', 'shampoo-bottle'], ['plastic tas', 'carrier-bag'], ['chipszak', 'chip-bag'],
        ['piepschuim', 'styrofoam'], ['isomo', 'styrofoam'], ['bierblikje', 'beer-can'], ['aluminiumfolie', 'alu-foil'], ['bananenschil', 'banana-peel'],
        ['koffiedik', 'coffee-grounds'], ['theezakje', 'tea-bag'], ['luiers', 'diaper'], ['kassabon', 'receipt'], ['t-shirt', 'tshirt'],
        ['schoenen', 'shoes'], ['batterijen', 'battery'], ['broodrooster', 'toaster'], ['koptelefoon', 'headphones'], ['matras', 'mattress'],
        ['koelkast', 'fridge'], ['gloeilamp', 'light-bulb'], ['frituurvet', 'cooking-oil'], ['medicijnen', 'medicine'], ['bleekmiddel', 'bleach'],
        ['verf', 'paint'], ['verfblik', 'paint'], ['aansteker', 'lighter'], ['injectiespuit', 'syringe'], ['gsm', 'phone'], ['vape', 'vape'],
        ['knoopcel', 'button-cell'], ['powerbank', 'power-bank'], ['gaspatroon', 'camping-gas'], ['haarverf', 'hair-dye'], ['statiegeldfles', 'pet-bottle'],
        ['statiegeld fles', 'pet-bottle'], ['peuk', 'cigarette'], ['eierschalen', 'eggshell'], ['lege spuitbus', 'empty-spray-can'],
        ['inktcartridge', 'toner'], ['een oude spiegel', 'mirror'], ['pmd verpakking', 'margarine-tub'], ['rietje', 'paper-straw'], ['kleding', 'clothes']]
};

const MORE_DANGER = {
    es: ['pila', 'pilas', 'batería', 'pintura', 'bote de pintura', 'disolvente', 'aguarrás', 'lejía', 'botella de lejía', 'medicamentos', 'medicinas',
        'pastillas', 'lámpara', 'bombilla', 'bombillo', 'fluorescente', 'bombona de gas', 'bombona', 'cartucho de gas', 'spray', 'aerosol',
        'aceite de motor', 'aceite', 'veneno', 'ácido', 'gasolina', 'mechero', 'encendedor', 'jeringa', 'mercurio', 'móvil', 'celular', 'vapeador',
        'limpiavidrios', 'tarro de pintura', 'pegante', 'frasco de medicamento', 'batería de moto', 'briquet', 'límpido', 'varsol'],
    fr: ['pile', 'piles', 'batterie', 'peinture', 'pot de peinture', 'solvant', 'white spirit', 'javel', 'eau de javel', 'médicaments', 'comprimés',
        'lampe', 'ampoule', 'néon', 'bouteille de gaz', 'cartouche de gaz', 'aérosol', 'bombe aérosol', 'huile de moteur', 'huile', 'poison',
        'acide', 'essence', 'briquet', 'seringue', 'aiguille', 'mercure', 'téléphone', 'vapoteuse',
        'nettoyant', 'accu', 'bombe insecticide', 'flacon de médicament', 'batterie de moto', 'bouteille de solvant'],
    nl: ['batterij', 'batterijen', 'accu', 'verf', 'verfblik', 'oplosmiddel', 'terpentine', 'bleekmiddel', 'bleek', 'medicijnen', 'pillen', 'lamp',
        'gloeilamp', 'tl-buis', 'gasfles', 'gaspatroon', 'spuitbus', 'motorolie', 'olie', 'gif', 'zuur', 'benzine', 'aansteker', 'spuit',
        'naald', 'kwik', 'telefoon', 'vape', 'powerbank',
        'allesreiniger', 'medicijnflesje', 'stepaccu', 'bleekwater', 'fles terpentine', 'asbestcement']
};

describe.each(MORE)('search in %s', lang => {
    test('has a name for every item and every note', () => {
        const { items, notes, fillers } = namesFile(lang);
        expect(Object.keys(items).sort()).toEqual(ITEMS.map(i => i.id).sort());
        expect(Object.keys(notes).sort()).toEqual(Object.keys(ITEM_NOTES).sort());
        expect(fillers.length).toBeGreaterThan(5);
        expect(ITEMS.flatMap(item => namesOf(lang, item)).filter(name => !name || name !== name.trim())).toEqual([]);
    });

    test('no name means two different answers, and every name finds its item or one with the same answer', () => {
        const answer = i => `${i.category} ${i.contaminated} ${Boolean(i.dirty)} ${i.deposit}`;
        const seen = new Map();
        const clashes = [];
        const wrong = [];
        for (const item of ITEMS) {
            for (const name of namesOf(lang, item)) {
                const key = normalizeSearchText(name);
                if (seen.has(key) && seen.get(key) !== item.id) clashes.push(`${key} ${seen.get(key)} ${item.id}`);
                seen.set(key, item.id);
                const hit = first(name, lang);
                if (!hit || (hit.id !== item.id && answer(hit) !== answer(item))) wrong.push(`${name} -> ${hit && hit.id}, not ${item.id}`);
            }
        }
        expect(clashes).toEqual([]);
        expect(wrong).toEqual([]);
    });

    test('at least 92% of 50 typed queries have the right first hit', () => {
        const cases = MORE_QUERIES[lang];
        const wrong = cases.filter(([q, id]) => (first(q, lang) || {}).id !== id).map(([q]) => `${q} -> ${(first(q, lang) || {}).id}`);
        expect(cases.length).toBeGreaterThanOrEqual(50);
        expect(wrong.length / cases.length <= 0.08 ? [] : wrong).toEqual([]);
    });

    test('danger words never answer with a household bin', () => {
        const wrong = MORE_DANGER[lang].map(q => [q, first(q, lang)])
            .filter(([, hit]) => !hit || !DANGEROUS.includes(hit.category))
            .map(([q, hit]) => `${q} -> ${hit && hit.id}`);
        expect(wrong).toEqual([]);
    });

    test('misspelt danger names are never corrected into a safe answer', () => {
        const literal = (typed, name) => normalizeSearchText(typed).split(' ')
            .every(word => normalizeSearchText(name).split(' ').some(w => w.startsWith(word) || word === `${w}s`));
        const wrong = [];
        for (const item of ITEMS.filter(i => DANGEROUS.includes(i.category))) {
            for (const name of namesOf(lang, item)) {
                for (const i of new Set([1, Math.floor(name.length / 2), name.length - 1])) {
                    for (const typo of [name.slice(0, i) + name.slice(i + 1), name.slice(0, i - 1) + name[i] + name[i - 1] + name.slice(i + 1)]) {
                        const hit = first(typo, lang);
                        if (hit && !DANGEROUS.includes(hit.category) && !literal(typo, hit.matched)) wrong.push(`${typo} (${item.id}) -> ${hit.id} ${hit.matched}`);
                    }
                }
            }
        }
        expect(wrong).toEqual([]);
    }, 120000);

    test('shows names, notes and parts in the language, and still finds English words', () => {
        const spray = searchItems('empty spray can', { lang })[0];
        expect(spray.name).toBe(namesOf(lang, byId('empty-spray-can'))[0]);
        expect(spray.note).toBe(namesFile(lang).notes.empty);
        const jar = first(namesOf(lang, byId('jar-with-lid'))[0], lang);
        expect(jar.parts.map(p => p.name)).toEqual(['glass-jar', 'jar-lid'].map(id => namesOf(lang, byId(id))[0]));
    });

    test('answers nothing rather than guessing, and quickly', () => {
        for (const q of ['', 'a', 'xqzvbn', 'zzzz']) expect(searchItems(q, { lang })).toEqual([]);
        const queries = ['bouteille en plastique', 'joghurtbehcer', 'pi', 'botella de plastico', 'xqzvbnmklp', 'verf'];
        const start = performance.now();
        queries.forEach(q => searchItems(q, { lang }));
        expect((performance.now() - start) / queries.length).toBeLessThan(50);
    });
});
