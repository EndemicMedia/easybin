/** Reads the model's answer. Needs packs.js loaded first (for CATEGORIES and KINDS). */
(function () {
    const node = typeof module !== 'undefined' && module.exports;

    function readJSON(text) {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start === -1 || end <= start) throw new Error('No JSON object in the answer');
        // Models sometimes add a code fence or a sentence around the object.
        return JSON.parse(text.slice(start, end + 1));
    }

    // The model can forget `kind`, so the name is read too. All languages at once, because a brand or a
    // label can be in another one than the app. Lower case without accents; no lookbehind, older Safari
    // would not read the whole file.
    const HARMLESS = /ocean spray|(vacuum|pipe) cleaner|(staubsauger|pfeifen|pijpen|gezichts)reiniger|limpiador (facial|de pipas)|nettoyant (pour le )?(visage|corps|mains)|dentifrico blanqueador|ansi[gk]tsrengj?[oø]ring|ansi[gk]tsrens\w*|piprensare|yuz temizleyici|pipo temizleyici|czyszczenia (twarzy|fajki)|(чищення|очищення) (обличчя|шкіри|трубки)/g;
    const CLEANER = new RegExp([
        'cleaners?\\b|cleaning (agent|product|fluid|liquid|solution|spray|chemical)|\\bbleach\\b|disinfectant|descaler|degreaser|limescale|drain (opener|unblocker)|spray bottle',
        'reiniger|(reinigungs|putz|bleich|desinfektions)mittel|(chlor|javel)bleiche|entkalker|rohrfrei|scheuermilch|sprue?hflasche',
        'candeggina|varechina|detergente (per |da )?(il )?(wc|bagno|vetri|pavimenti|forno|superfici)|disinfettante|disgorgante|sturalavandini|disincrostante|anticalcare|sgrassatore|pulitore|spruzzino',
        'agua sanitaria|alvejante|desinfetante|desengordurante|desentupidor (quimico|liquido|de (ralo|cano|pia))|soda caustica|limpador|limpa[- ](vidro|forno|piso)|(produto|frasco) de limpeza|borrifador|removedor de calcario',
        'lejia|\\bhipoclorito|de limpido\\b|botella de cloro|limpiador(es)?\\b|limpia[- ]?(cristales|vidrios|hornos?|suelos?|pisos?|banos?|inodoros?)|desinfectante|blanqueador(es)?\\b|desatascador|destapa(dor|canos|canerias)|desengrasante|quitagrasas|antical\\b|desincrustante|sosa caustica|productos? de limpieza|(botella|frasco|envase) (con )?(pulverizador|atomizador)|pulverizador',
        '\\bnettoyants?\\b|desinfectant|deboucheur|degraissant|detartrant|anti-?calcaire|lave-?vitres?|decapant four|soude caustique|produits? (menagers?|d.entretien|de nettoyage)|(flacon|bouteille) (pulverisateur|vaporisateur|spray)',
        'schoonmaak(middel|product|spray)|schuurmiddel|bleek(middel|water)|chloorbleek|ontsmettingsmiddel|desinfectie(middel|spray)|ontstopper|ontvetter|ontkalker|(sproei|spuit|spray)(fles|flacon)|javelwater',
        '\\bjavel\\b',
        // Swedish, Norwegian, Danish (ø stays), Polish (ł stays), Turkish (ı stays), Ukrainian (й and ї lose their marks).
        'rengj?[oø]ring|fonsterputs|ugnsrent|blekmedel|ble[kg]emiddel|klorin\\b|propplosare|desinfe[ck][st]|avkalk|afkalk|avl[oø]psapner|afl[oø]bsrens|avloppsrens|ovnsrens|toil?ett?a?rens',
        'wybielacz|odkamieniacz|udrazniacz|odtłuszczacz|dezynfek|spryskiwacz|płyn do (wc|toalet|szyb|podłog|czyszczenia)|(srodek|mleczko|proszek|pianka|spray) (do czyszczenia|czyszczac)',
        'temizleyici|temizlik (maddesi|urunu|spreyi)|camas[ıi]r suyu|dezenfektan|kirec (cozucu|onleyici)|(lavabo|gider) ac[ıi]c[ıi]|yag coz',
        'чистяч|засіб (для (чищення|миття (вікон|скла|підлоги)|унітаз|вікон|скла|підлоги|ванн|плит|прочищення)|від накипу)|миючии засіб|відбілювач|дезинф|дезінф|антинакип|знежирювач|пульверизатор|розпилювач'
    ].join('|'));
    const AEROSOL = /spray|aeros+ol|sprue?h|bomboletta|dry shampoo|trockenshampoo|shampoo (a )?sec+o|haarlack|\blacca\b|\blaque\b|champu (en )?seco|laca (para|de|del) (el )?(pelo|cabello)|bombe (de |a )?(peinture|mousse|laque|chantilly|deodorant|insecticide)|spuit(bus|verf)|droogshampoo|haarlak|sprej|harlack|torrschampo|t[oø]rr?s[jh]h?ampoo?|aerozol|lakier do włosow|suchy szampon|sprey|kuru sampuan|спре[ию]|аерозол|лак для волосся|сухии шампунь|балончик/;
    // In metal these only come as spray cans.
    const METAL_AEROSOL = /\bdeo|desodorante|air freshener|(shaving|hair) (foam|gel|mousse)|rasier(schaum|gel)|schiuma da barba|espuma de (barbear|afeitar)|ambientador|\bbombe\b|desodorisant|mousse (a raser|coiffante)|gel a raser|luchtverfrisser|scheer(schuim|gel)|luftfraschare|luftfrisker|raklodder|rakskum|barberskum|odswiezacz powietrza|pianka do golenia|oda parfumu|t[ıi]ras (kopugu|jeli)|дезодорант|освіжувач повітря|піна для гоління/;
    // A box or a cloth for it is not the thing itself.
    const MAY_CONTAIN = ['glass', 'plastic', 'wrapper', 'metal', 'carton', 'residual'];

    function kindOf(raw, category, name, kinds) {
        const given = typeof raw.kind === 'string' ? raw.kind.trim().toLowerCase() : '';
        if (given === 'cleaner' || given === 'aerosol') return given;
        if (MAY_CONTAIN.indexOf(category) !== -1) {
            const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(HARMLESS, '');
            if (CLEANER.test(plain)) return 'cleaner';
            if (AEROSOL.test(plain) || (category === 'metal' && METAL_AEROSOL.test(plain))) return 'aerosol';
        }
        return kinds.indexOf(given) === -1 ? '' : given;
    }

    function readItem(raw, index, { CATEGORIES: categories, DANGEROUS, KINDS }) {
        if (!raw || typeof raw !== 'object' || typeof raw.category !== 'string') {
            throw new Error(`Invalid item ${index}: missing category`);
        }
        const given = raw.category.trim().toLowerCase();
        // A category we have no rule for must not be guessed into a bin.
        const category = categories.indexOf(given) === -1 ? 'unknown' : given;
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        // A battery without a name is still a battery: it must not disappear from the answer.
        if (!name && category !== 'unknown' && DANGEROUS.indexOf(category) === -1) throw new Error(`Invalid item ${index}: missing name`);
        // The one thing some countries treat unlike the rest of its category; "pizza" is the same word everywhere.
        const pizzaBox = category === 'cardboard' && /pizza/i.test(name);
        const confidence = Number(raw.confidence);
        return {
            name,
            why: typeof raw.why === 'string' ? raw.why.trim() : '',
            category,
            kind: kindOf(raw, category, name, KINDS),
            confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
            contaminated: raw.contaminated === true,
            deposit: raw.deposit === true,
            ...(pizzaBox ? { itemId: 'pizza-box' } : {})
        };
    }

    function parseScan(text) {
        if (typeof text !== 'string' || !text.trim()) throw new Error('Empty answer');
        const data = readJSON(text);
        if (!data || !Array.isArray(data.items)) throw new Error('Missing items array');
        const packs = node ? require('./packs.js') : window.EasyBin.packs;
        const items = [];
        let problem = null;
        // One broken item must not cost the answer for the others.
        data.items.forEach((item, i) => {
            try {
                items.push(readItem(item, i, packs));
            } catch (error) {
                problem = problem || error;
            }
        });
        if (problem && !items.length) throw problem;
        return { items };
    }

    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, { parseScan });
    if (node) module.exports = { parseScan };
})();
