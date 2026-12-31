const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { countryAt } = require('../../next/core/geo.js');

const PLACES = {
    us: { 'New York': [40.7128, -74.006], 'Los Angeles': [34.05, -118.24], 'San Diego': [32.7157, -117.1611], Detroit: [42.3314, -83.0458],
        Seattle: [47.6062, -122.3321], Miami: [25.7617, -80.1918], 'El Paso': [31.7619, -106.485], Chicago: [41.8781, -87.6298],
        Anchorage: [61.2181, -149.9003], Juneau: [58.3019, -134.4197], Fairbanks: [64.84, -147.72], Honolulu: [21.3069, -157.8583], Hilo: [19.72, -155.085] },
    de: { Berlin: [52.52, 13.405], Hamburg: [53.55, 9.993], Munich: [48.1351, 11.582], Aachen: [50.7753, 6.0839], Freiburg: [47.999, 7.842],
        Passau: [48.57, 13.45], Flensburg: [54.78, 9.44], 'Saarbrücken': [49.24, 6.99], Dresden: [51.05, 13.74] },
    it: { Rome: [41.9028, 12.4964], Milan: [45.4642, 9.19], Bolzano: [46.4983, 11.3548], Trieste: [45.6495, 13.7768], Venice: [45.4408, 12.3155],
        Naples: [40.8518, 14.2681], Palermo: [38.1157, 13.3615], Cagliari: [39.2238, 9.1217], Como: [45.808, 9.085], Aosta: [45.737, 7.32] },
    br: { 'São Paulo': [-23.55, -46.63], Rio: [-22.9068, -43.1729], 'Foz do Iguaçu': [-25.5163, -54.5854], Manaus: [-3.119, -60.02],
        Recife: [-8.05, -34.88], 'Florianópolis': [-27.595, -48.548], 'Vitória': [-20.32, -40.34], 'Porto Alegre': [-30.03, -51.23], Belem: [-1.456, -48.49] }
};
const ELSEWHERE = {
    Toronto: [43.6532, -79.3832], Vancouver: [49.2827, -123.1207], Montreal: [45.5, -73.57], Windsor: [42.3149, -83.0364], Tijuana: [32.5149, -117.0382],
    Juarez: [31.69, -106.42], 'Mexico City': [19.43, -99.13], Vienna: [48.2082, 16.3738], Salzburg: [47.8095, 13.055], Innsbruck: [47.27, 11.39],
    Zurich: [47.3769, 8.5417], Basel: [47.56, 7.59], Lugano: [46.0037, 8.9511], Paris: [48.8566, 2.3522], Strasbourg: [48.5734, 7.7521], Nice: [43.71, 7.26],
    Maastricht: [50.85, 5.69], 'Liège': [50.63, 5.57], Luxembourg: [49.61, 6.13], Copenhagen: [55.68, 12.57], Prague: [50.08, 14.44], Szczecin: [53.43, 14.55],
    Ljubljana: [46.0569, 14.5058], Koper: [45.548, 13.73], 'San Marino': [43.936, 12.447], Valletta: [35.9, 14.51],
    'Buenos Aires': [-34.6037, -58.3816], Montevideo: [-34.9011, -56.1645], 'Asunción': [-25.28, -57.63], 'Ciudad del Este': [-25.51, -54.61],
    'Puerto Iguazú': [-25.597, -54.578], 'open sea': [0, 0]
};

describe('countryAt', () => {
    for (const [code, places] of Object.entries(PLACES)) {
        test.each(Object.entries(places))(`%s is ${code}`, (_, [lat, lon]) => expect(countryAt(lat, lon)).toBe(code));
    }

    test.each(Object.entries(ELSEWHERE))('%s is none of them', (_, [lat, lon]) => expect(countryAt(lat, lon)).toBeNull());

    test('rejects anything that is not a position', () => {
        expect(countryAt(NaN, 0)).toBeNull();
        expect(countryAt(undefined, undefined)).toBeNull();
        expect(countryAt('52.5', '13.4')).toBeNull();
        expect(countryAt(91, 0)).toBeNull();
        expect(countryAt(0, 181)).toBeNull();
    });
});

test('the core loads as plain scripts in a browser', async () => {
    const window = {};
    const context = vm.createContext({
        window, AbortSignal, setTimeout, URL, document: { currentScript: { src: 'https://example.org/next/core/packs.js' } },
        fetch: async url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(__dirname, '../..', url.pathname), 'utf8')) })
    });
    for (const name of ['packs', 'prompt', 'parse', 'scan', 'geo']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, `../../next/core/${name}.js`), 'utf8'), context);
    }
    const core = window.EasyBin;
    await Promise.all([core.packs.load('it'), core.packs.load('br')]);
    expect(core.countryAt(52.52, 13.405)).toBe('de');
    const fetchImpl = async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: '{"items":[{"name":"a","category":"glass"}]}' }] }) });
    const { items } = await core.scan('data:image/png;base64,AA', { region: 'it', fetchImpl });
    expect(items[0].bin.id).toBe('it-glass');
    expect(core.binsFor('br').length).toBeGreaterThan(5);
});
