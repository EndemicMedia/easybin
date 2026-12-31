/**
 * Frozen copy of the rules the app used before the country packs. Not loaded by the app:
 * next-packs.test.js checks that us, de, it and br still give these answers.
 *
 * Which bin an item goes into, per region. The model only says what a thing is;
 * these fixed rules decide the bin. National guidance, towns can differ.
 */
(function () {
    const CATEGORIES = Object.freeze(['paper', 'cardboard', 'glass', 'plastic', 'wrapper', 'metal', 'carton', 'organic',
        'battery', 'electronics', 'hazardous', 'textile', 'residual', 'unknown']);
    const REGIONS = Object.freeze(['us', 'de', 'it', 'br']);

    const t = (en, de, it, pt) => Object.freeze({ en, de, it, pt });

    // Colour and text colour pairs, all at least 4.5:1.
    const BLUE = ['#1456A0', '#FFFFFF'];
    const GREEN = ['#1B6E2C', '#FFFFFF'];
    const YELLOW = ['#FFD100', '#111111'];
    const RED = ['#B71C1C', '#FFFFFF'];
    const BROWN = ['#6D4324', '#FFFFFF'];
    const GREY = ['#4A4F55', '#FFFFFF'];
    const BLACK = ['#222222', '#FFFFFF'];
    const ORANGE = ['#F28C00', '#111111'];
    const PURPLE = ['#5B3F8C', '#FFFFFF'];
    const TEAL = ['#00695C', '#FFFFFF'];
    const WHITE = ['#E6E6E6', '#111111'];

    const bin = (id, kind, [color, textColor], name, steps, note = null) =>
        ({ id, name, color, textColor, kind, steps, note });

    // Shared wording
    const EMPTY = t('Empty it completely. No need to wash it.', 'Vollständig entleeren. Ausspülen ist nicht nötig.',
        'Svuotalo completamente. Non serve lavarlo.', 'Esvazie completamente. Não precisa lavar.');
    const RINSE = t('Empty and rinse it.', 'Entleeren und kurz ausspülen.', 'Svuotalo e sciacqualo.', 'Esvazie e enxágue.');
    const FLATTEN = t('Keep it dry and flatten it.', 'Trocken halten und flach zusammenlegen.',
        'Tienilo asciutto e appiattiscilo.', 'Mantenha seco e desmonte.');
    const NEVER_HOUSEHOLD = t('Never put it in a household bin.', 'Niemals in den Hausmüll werfen.',
        'Non gettarlo mai nei rifiuti di casa.', 'Nunca jogue no lixo comum.');
    const TAPE_TERMINALS = t('Tape over the contacts of lithium batteries.', 'Pole von Lithiumbatterien abkleben.',
        'Copri con nastro i contatti delle batterie al litio.', 'Cubra com fita os contatos das baterias de lítio.');
    const WIPE_DATA = t('Delete personal data and take out loose batteries.', 'Persönliche Daten löschen und lose Batterien entnehmen.',
        'Cancella i dati personali e togli le batterie estraibili.', 'Apague seus dados e retire as pilhas removíveis.');
    const KEEP_CLOSED = t('Keep it closed, in its original packaging. Never pour it down the drain.',
        'Verschlossen und möglichst in der Originalverpackung abgeben. Nicht in den Abfluss gießen.',
        'Consegnalo chiuso, nella confezione originale. Non versarlo nello scarico.',
        'Entregue fechado, na embalagem original. Não despeje no ralo.');
    const NO_PLASTIC_BAGS = t('No plastic bags, not even compostable-looking ones, and no packaging.',
        'Keine Plastiktüten (auch keine Bioplastiktüten) und keine Verpackungen.',
        'Niente sacchetti di plastica né imballaggi: solo sacchetti compostabili certificati.',
        'Sem sacolas plásticas nem embalagens.');
    const WRAP_BROKEN = t('Wrap anything sharp or broken before you throw it away.', 'Scharfes oder Zerbrochenes einwickeln.',
        'Avvolgi gli oggetti taglienti o rotti.', 'Embrulhe objetos cortantes ou quebrados.');
    const TOWN = t('Rules differ between towns. Check your local guide.', 'Regeln unterscheiden sich je nach Kommune. Bitte den örtlichen Abfallkalender prüfen.',
        'Le regole cambiano da comune a comune. Controlla la guida locale.', 'As regras variam entre municípios. Consulte a orientação local.');

    const BINS = {
        // Source (US): https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables
        //   https://www.epa.gov/hw/household-hazardous-waste-hhw
        //   https://www.epa.gov/recycle/used-household-batteries
        //   https://www.epa.gov/recycle/electronics-donation-and-recycling
        // Not verified there: cartons (EPA says nothing), bin colours (no national standard).
        us: {
            recycling: bin('us-recycling', 'bin', BLUE, t('Recycling bin', 'Wertstofftonne (Recycling)', 'Bidone del riciclo', 'Lixeira de recicláveis'),
                [RINSE, t('Put it in loose, not in a plastic bag.', 'Lose einwerfen, nicht im Plastikbeutel.', 'Mettilo sfuso, non in un sacchetto di plastica.', 'Coloque solto, sem sacola plástica.')], TOWN),
            compost: bin('us-compost', 'bin', GREEN, t('Compost bin', 'Kompost / Biotonne', 'Compost / organico', 'Lixeira de compostagem'),
                [t('Compost it. Without a compost service, it goes in the trash.', 'Kompostieren. Ohne Kompostabfuhr in den Restmüll.', 'Compostalo. Se non c’è il servizio, va nella spazzatura.', 'Composte. Sem coleta de orgânicos, vai no lixo comum.'), NO_PLASTIC_BAGS], TOWN),
            trash: bin('us-trash', 'bin', BLACK, t('Trash', 'Restmüll', 'Indifferenziato', 'Lixo comum'), [WRAP_BROKEN], TOWN),
            battery: bin('us-battery', 'drop', ORANGE, t('Battery drop-off', 'Batterie-Sammelstelle', 'Punto raccolta pile', 'Ponto de coleta de pilhas'),
                [NEVER_HOUSEHOLD, t('Take it to a store drop-off or a hazardous waste event.', 'Im Geschäft oder bei einer Schadstoffsammlung abgeben.', 'Portalo in un punto di raccolta in negozio o alla raccolta dei rifiuti pericolosi.', 'Leve a um ponto de coleta em loja ou a um mutirão de resíduos perigosos.'), TAPE_TERMINALS]),
            electronics: bin('us-electronics', 'drop', PURPLE, t('Electronics drop-off', 'Elektroschrott-Sammelstelle', 'Centro raccolta RAEE', 'Ponto de coleta de eletrônicos'),
                [NEVER_HOUSEHOLD, t('Take it to an e-waste site or a retailer take-back program.', 'Zum Wertstoffhof oder zur Rücknahme im Handel bringen.', 'Portalo a un centro di raccolta o al ritiro in negozio.', 'Leve a um ponto de coleta ou devolva à loja.'), WIPE_DATA]),
            hazardous: bin('us-hazardous', 'drop', RED, t('Hazardous waste site', 'Schadstoffsammlung', 'Raccolta rifiuti pericolosi', 'Coleta de resíduos perigosos'),
                [NEVER_HOUSEHOLD, t('Take it to a household hazardous waste site or event.', 'Bei der Schadstoffsammelstelle oder am Schadstoffmobil abgeben.', 'Portalo al centro di raccolta per rifiuti pericolosi.', 'Leve a um ponto de coleta de resíduos perigosos.'), KEEP_CLOSED], TOWN),
            textile: bin('us-textile', 'drop', TEAL, t('Clothing donation', 'Altkleidersammlung', 'Raccolta abiti usati', 'Doação de roupas'),
                [t('Donate it clean and dry, or use a store take-back.', 'Sauber und trocken spenden oder im Laden abgeben.', 'Donalo pulito e asciutto o consegnalo in negozio.', 'Doe limpo e seco ou entregue numa loja que recolhe.')], TOWN)
        },
        // Source (DE): Umweltbundesamt poster "Wir trennen unseren Abfall"
        //   https://www.umweltbundesamt.de/system/files/document/2026-03-23_UBA-Poster%20M%C3%BClltrennung.pdf
        //   Textiles: https://www.bundesumweltministerium.de/faq/wo-sollen-buergerinnen-und-buerger-ab-2025-ihre-alttextilien-entsorgen-kann-zum-beispiel-zerschlissene-oder-stark-verschmutzte-kleidung-in-den-restmuell
        // Not verified there: deposit return wording (Verpackungsgesetz § 31), bin colours other than blue and yellow.
        de: {
            paper: bin('de-paper', 'bin', BLUE, t('Paper bin (blue)', 'Altpapier (blaue Tonne)', 'Carta (bidone blu)', 'Papel (lixeira azul)'),
                [FLATTEN, t('Receipts and wallpaper go in residual waste instead.', 'Kassenzettel und Tapeten gehören in den Restmüll.', 'Scontrini e carta da parati vanno nel residuo.', 'Cupons fiscais e papel de parede vão no rejeito.')]),
            packaging: bin('de-packaging', 'bin', YELLOW, t('Yellow bin / bag (packaging)', 'Gelbe Tonne / Gelber Sack', 'Bidone o sacco giallo (imballaggi)', 'Lixeira ou saco amarelo (embalagens)'),
                [EMPTY, t('Separate lids and different materials. Do not nest them.', 'Deckel abtrennen und Materialien nicht ineinander stopfen.', 'Separa coperchi e materiali diversi senza infilarli uno nell’altro.', 'Separe tampas e materiais; não encaixe um no outro.')],
                t('Some towns use a Wertstofftonne that also takes other plastic and metal items.', 'Manche Kommunen haben eine Wertstofftonne, die auch andere Gegenstände aus Kunststoff und Metall nimmt.', 'Alcuni comuni hanno un bidone che accetta anche altri oggetti di plastica e metallo.', 'Alguns municípios têm uma lixeira que aceita também outros objetos de plástico e metal.')),
            glass: bin('de-glass', 'drop', GREEN, t('Glass container', 'Altglascontainer', 'Campana del vetro', 'Contêiner de vidro'),
                [t('Sort by colour: white, brown, green. Blue goes with green.', 'Nach Farben trennen: weiß, braun, grün. Blau zum Grünglas.', 'Separa per colore: bianco, marrone, verde. Il blu va con il verde.', 'Separe por cor: branco, marrom, verde. Azul vai com o verde.'), EMPTY]),
            deposit: bin('de-deposit', 'drop', TEAL, t('Deposit return (Pfand)', 'Pfandrückgabe', 'Reso con cauzione (Pfand)', 'Devolução com depósito (Pfand)'),
                [t('Take it back to a shop or reverse vending machine.', 'Im Laden oder am Pfandautomaten zurückgeben.', 'Riportalo in negozio o al distributore di resi.', 'Devolva na loja ou na máquina de retorno.'),
                    t('Do not crush it: the deposit mark must stay readable.', 'Nicht zerdrücken: Das Pfandzeichen muss lesbar bleiben.', 'Non schiacciarlo: il simbolo della cauzione deve restare leggibile.', 'Não amasse: o símbolo do depósito precisa ficar legível.')]),
            organic: bin('de-organic', 'bin', BROWN, t('Organic bin', 'Biotonne', 'Umido (organico)', 'Lixeira de orgânicos'), [NO_PLASTIC_BAGS], TOWN),
            residual: bin('de-residual', 'bin', GREY, t('Residual waste', 'Restmüll', 'Indifferenziato', 'Rejeito'), [WRAP_BROKEN], TOWN),
            battery: bin('de-battery', 'drop', ORANGE, t('Battery collection box', 'Batterie-Sammelbox', 'Contenitore per pile', 'Caixa de coleta de pilhas'),
                [NEVER_HOUSEHOLD, t('Drop it in the box at any shop that sells batteries.', 'In die Sammelbox im Handel werfen, wo Batterien verkauft werden.', 'Mettila nel contenitore di un negozio che vende pile.', 'Deposite na caixa de uma loja que vende pilhas.'), TAPE_TERMINALS]),
            electronics: bin('de-electronics', 'drop', PURPLE, t('E-waste collection', 'Elektroaltgeräte-Sammelstelle', 'Raccolta RAEE', 'Coleta de eletrônicos'),
                [NEVER_HOUSEHOLD, t('Take it to a recycling centre or return it to a large retailer.', 'Zum Wertstoffhof bringen oder im Handel zurückgeben.', 'Portalo all’isola ecologica o a un grande rivenditore.', 'Leve a um ecoponto ou devolva a um grande varejista.'), WIPE_DATA]),
            hazardous: bin('de-hazardous', 'drop', RED, t('Hazardous waste collection', 'Schadstoffsammlung', 'Raccolta rifiuti pericolosi', 'Coleta de resíduos perigosos'),
                [NEVER_HOUSEHOLD, t('Take it to the recycling centre or the mobile collection van.', 'Zum Wertstoffhof oder Schadstoffmobil bringen.', 'Portalo all’isola ecologica o al furgone di raccolta.', 'Leve ao ecoponto ou ao veículo de coleta.'), KEEP_CLOSED], TOWN),
            textile: bin('de-textile', 'drop', WHITE, t('Used clothes container', 'Altkleidercontainer', 'Contenitore abiti usati', 'Contêiner de roupas usadas'),
                [t('Bag it clean and dry. Heavily soiled textiles go in residual waste.', 'Sauber und trocken im Beutel einwerfen. Stark Verschmutztes in den Restmüll.', 'Mettili puliti e asciutti in un sacchetto. Quelli molto sporchi vanno nel residuo.', 'Coloque limpos e secos num saco. Muito sujos vão no rejeito.')], TOWN)
        },
        // Source (IT): Comieco (CONAI paper consortium)
        //   https://www.comieco.org/carta-e-cartone/la-raccolta-differenziata/dove-lo-butto/quando-cartone-non-si-puo-riciclare/
        //   Batteries: https://www.cdcnpa.it/  Electronics: https://www.cdcraee.it/
        //   Colours follow UNI 11686:2017 (https://www.certifico.com/id/4691).
        // Not verified: the standard's colour table (paywalled), glass, plastic, metal, textile wording.
        it: {
            paper: bin('it-paper', 'bin', BLUE, t('Paper and cardboard', 'Papier und Karton', 'Carta e cartone', 'Papel e papelão'),
                [FLATTEN, t('Remove tape, plastic and staples.', 'Klebeband, Plastik und Klammern entfernen.', 'Togli nastro, plastica e graffette.', 'Retire fita, plástico e grampos.')], TOWN),
            packaging: bin('it-packaging', 'bin', YELLOW, t('Plastic and metal', 'Kunststoff und Metall', 'Plastica e metalli', 'Plástico e metal'),
                [EMPTY, t('Packaging only; crush bottles.', 'Nur Verpackungen; Flaschen zusammendrücken.', 'Solo imballaggi; schiaccia le bottiglie.', 'Apenas embalagens; amasse as garrafas.')],
                t('Some towns collect metal together with glass.', 'Manche Gemeinden sammeln Metall zusammen mit Glas.', 'In alcuni comuni i metalli si raccolgono con il vetro.', 'Alguns municípios coletam metal junto com o vidro.')),
            glass: bin('it-glass', 'bin', GREEN, t('Glass', 'Glas', 'Vetro', 'Vidro'),
                [EMPTY, t('Bottles and jars only. Put them in without a bag.', 'Nur Flaschen und Gläser, ohne Beutel.', 'Solo bottiglie e vasetti, senza sacchetto.', 'Apenas garrafas e potes, sem saco.')], TOWN),
            organic: bin('it-organic', 'bin', BROWN, t('Organic waste', 'Bioabfall', 'Umido (organico)', 'Orgânicos'), [NO_PLASTIC_BAGS], TOWN),
            residual: bin('it-residual', 'bin', GREY, t('Residual waste', 'Restmüll', 'Indifferenziato (secco residuo)', 'Rejeito'), [WRAP_BROKEN], TOWN),
            battery: bin('it-battery', 'drop', ORANGE, t('Battery container', 'Batterie-Sammelbehälter', 'Contenitore per pile', 'Coletor de pilhas'),
                [NEVER_HOUSEHOLD, t('Use the container in a shop or take it to the collection centre.', 'Behälter im Geschäft nutzen oder zum Wertstoffhof bringen.', 'Usa il contenitore in negozio o portala al centro di raccolta.', 'Use o coletor na loja ou leve ao ecoponto.'), TAPE_TERMINALS]),
            electronics: bin('it-electronics', 'drop', PURPLE, t('E-waste (RAEE)', 'Elektroschrott (RAEE)', 'RAEE (centro di raccolta)', 'Eletrônicos (RAEE)'),
                [NEVER_HOUSEHOLD, t('Take it to the collection centre or return it to a retailer.', 'Zum Wertstoffhof bringen oder im Handel zurückgeben.', 'Portalo al centro di raccolta o riconsegnalo al negozio.', 'Leve ao ecoponto ou devolva à loja.'), WIPE_DATA]),
            hazardous: bin('it-hazardous', 'drop', RED, t('Collection centre (hazardous)', 'Schadstoffannahme', 'Centro di raccolta (pericolosi)', 'Ecoponto (perigosos)'),
                [NEVER_HOUSEHOLD, t('Take it to the municipal collection centre. Medicines go to pharmacy bins.', 'Zum Wertstoffhof bringen. Medikamente in die Sammelbox der Apotheke.', 'Portalo al centro di raccolta. I farmaci vanno nei contenitori delle farmacie.', 'Leve ao ecoponto. Remédios vão nos coletores das farmácias.'), KEEP_CLOSED], TOWN),
            textile: bin('it-textile', 'drop', WHITE, t('Used clothes container', 'Altkleidercontainer', 'Contenitore abiti usati', 'Contêiner de roupas usadas'),
                [t('Bag it clean and dry.', 'Sauber und trocken im Beutel einwerfen.', 'Mettili puliti e asciutti in un sacchetto.', 'Coloque limpos e secos num saco.')], TOWN)
        },
        // Source (BR): colour code of Resolução CONAMA 275/2001 https://www.legisweb.com.br/legislacao/?id=97507
        //   Batteries: https://www.gov.br/ibama/pt-br/assuntos/emissoes-e-residuos/residuos/pilhas-e-baterias
        //   Electronics: Decreto 10.240/2020.
        // Not verified: cartons, textiles, rinsing and hazardous drop-off wording (no national guidance found).
        br: {
            paper: bin('br-paper', 'bin', BLUE, t('Blue bin (paper)', 'Blaue Tonne (Papier)', 'Bidone blu (carta)', 'Lixeira azul (papel)'), [FLATTEN], TOWN),
            plastic: bin('br-plastic', 'bin', RED, t('Red bin (plastic)', 'Rote Tonne (Kunststoff)', 'Bidone rosso (plastica)', 'Lixeira vermelha (plástico)'), [RINSE], TOWN),
            glass: bin('br-glass', 'bin', GREEN, t('Green bin (glass)', 'Grüne Tonne (Glas)', 'Bidone verde (vetro)', 'Lixeira verde (vidro)'), [RINSE, WRAP_BROKEN], TOWN),
            metal: bin('br-metal', 'bin', YELLOW, t('Yellow bin (metal)', 'Gelbe Tonne (Metall)', 'Bidone giallo (metallo)', 'Lixeira amarela (metal)'), [RINSE], TOWN),
            organic: bin('br-organic', 'bin', BROWN, t('Brown bin (organic)', 'Braune Tonne (Bio)', 'Bidone marrone (organico)', 'Lixeira marrom (orgânicos)'), [NO_PLASTIC_BAGS], TOWN),
            residual: bin('br-residual', 'bin', GREY, t('Grey bin (non-recyclable)', 'Graue Tonne (Restmüll)', 'Bidone grigio (indifferenziato)', 'Lixeira cinza (rejeito)'), [WRAP_BROKEN], TOWN),
            battery: bin('br-battery', 'drop', ORANGE, t('Battery drop-off point', 'Batterie-Sammelstelle', 'Punto raccolta pile', 'Ponto de coleta de pilhas'),
                [NEVER_HOUSEHOLD, t('Return it to a shop or a collection point for batteries.', 'Im Geschäft oder an einer Batterie-Sammelstelle abgeben.', 'Riconsegnala in negozio o a un punto di raccolta.', 'Devolva na loja ou em um ponto de coleta de pilhas.'), TAPE_TERMINALS]),
            electronics: bin('br-electronics', 'drop', PURPLE, t('E-waste drop-off point', 'Elektroschrott-Sammelstelle', 'Punto raccolta elettronica', 'Ponto de entrega de eletrônicos'),
                [NEVER_HOUSEHOLD, t('Take it to an electronics collection point.', 'An einer Sammelstelle für Elektrogeräte abgeben.', 'Portalo a un punto di raccolta per apparecchi elettronici.', 'Leve a um ponto de entrega voluntária de eletrônicos.'), WIPE_DATA]),
            hazardous: bin('br-hazardous', 'drop', ORANGE, t('Hazardous waste point (orange)', 'Schadstoffsammlung (orange)', 'Raccolta pericolosi (arancione)', 'Coleta de perigosos (laranja)'),
                [NEVER_HOUSEHOLD, KEEP_CLOSED], TOWN),
            textile: bin('br-textile', 'drop', WHITE, t('Clothing donation', 'Kleiderspende', 'Donazione di abiti', 'Doação de roupas'),
                [t('Donate it clean and dry.', 'Sauber und trocken spenden.', 'Donalo pulito e asciutto.', 'Doe limpo e seco.')], TOWN)
        }
    };

    const ROUTES = {
        us: { paper: 'recycling', cardboard: 'recycling', glass: 'recycling', plastic: 'recycling', wrapper: 'trash', metal: 'recycling', carton: 'recycling', organic: 'compost', residual: 'trash' },
        de: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'packaging', wrapper: 'packaging', metal: 'packaging', carton: 'packaging', organic: 'organic', residual: 'residual' },
        it: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'packaging', wrapper: 'packaging', metal: 'packaging', carton: 'paper', organic: 'organic', residual: 'residual' },
        br: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'plastic', wrapper: 'residual', metal: 'metal', carton: 'paper', organic: 'organic', residual: 'residual' }
    };
    for (const region of REGIONS) {
        for (const own of ['battery', 'electronics', 'hazardous', 'textile']) ROUTES[region][own] = own;
    }

    const UNKNOWN = t('Not sure', 'Nicht sicher', 'Non sono sicuro', 'Não tenho certeza');
    const UNKNOWN_STEP = t('Hold one item closer, in good light, and try again.', 'Einen Gegenstand näher und bei gutem Licht zeigen und erneut versuchen.',
        'Avvicina un solo oggetto, con buona luce, e riprova.', 'Aproxime um item, com boa luz, e tente de novo.');

    // Item-specific advice that depends on more than the bin.
    const EXTRA = {
        usBag: t('Plastic bags and film go to a store drop-off, not this bin.', 'Plastiktüten und Folien zur Sammelstelle im Laden, nicht in diese Tonne.',
            'Sacchetti e pellicole vanno ai punti di raccolta nei negozi, non qui.', 'Sacolas e filmes vão para a coleta em lojas, não nesta lixeira.'),
        usDeposit: t('Some states refund a deposit: check the label.', 'In manchen Bundesstaaten gibt es Pfand: Etikett prüfen.',
            'In alcuni stati c’è una cauzione: controlla l’etichetta.', 'Alguns estados devolvem um depósito: veja o rótulo.'),
        usCarton: t('Not every program takes cartons. Check yours.', 'Nicht jede Sammlung nimmt Getränkekartons.',
            'Non tutti i programmi accettano i cartoni per bevande.', 'Nem todo programa aceita caixas longa vida.'),
        itCarton: t('Some towns collect drink cartons with plastic and metal.', 'Manche Gemeinden sammeln Getränkekartons mit Kunststoff und Metall.',
            'In alcuni comuni i cartoni per bevande vanno con plastica e metalli.', 'Alguns municípios coletam caixas longa vida com plástico e metal.'),
        soiledPaper: t('Soiled or soaked paper and cardboard cannot be recycled. Clean, dry parts can go with paper.',
            'Verschmutztes oder durchnässtes Papier kann nicht recycelt werden. Saubere, trockene Teile ins Altpapier.',
            'Carta e cartone sporchi o bagnati non si riciclano. Le parti pulite e asciutte vanno nella carta.',
            'Papel e papelão sujos ou encharcados não são reciclados. Partes limpas e secas vão no papel.'),
        soiledContainer: t('With leftovers in it, it cannot be recycled. If you can empty it, sort it by material instead.',
            'Mit Resten darin ist es nicht recycelbar. Wenn du es entleeren kannst, sortiere es nach Material.',
            'Con resti all’interno non si ricicla. Se puoi svuotarlo, separalo in base al materiale.',
            'Com restos dentro, não é reciclável. Se puder esvaziar, separe pelo material.'),
        soiledTextile: t('Heavily soiled textiles go with the leftover waste.', 'Stark verschmutzte Textilien in den Restmüll.',
            'I tessuti molto sporchi vanno nell’indifferenziato.', 'Tecidos muito sujos vão no rejeito.')
    };

    const DEPOSIT_CATEGORIES = ['glass', 'plastic', 'metal'];
    const SOILABLE = ['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile'];
    // Wrappers are left out: crumbs in a snack bag do not change where it goes.

    const has = (list, value) => list.indexOf(value) !== -1;
    const copy = b => ({ ...b, steps: b.steps.slice() });
    const regionOf = region => (has(REGIONS, region) ? region : 'us');

    /** The bin for a parsed item. Unknown regions fall back to 'us'. */
    function binFor(item, region) {
        const r = regionOf(region);
        const category = item && has(CATEGORIES, item.category) ? item.category : 'unknown';
        if (category === 'unknown') {
            return bin(`${r}-unknown`, 'bin', PURPLE, UNKNOWN, [UNKNOWN_STEP]);
        }
        // Deposit containers go back to the shop, whatever is left in them.
        if (r === 'de' && item.deposit === true && has(DEPOSIT_CATEGORIES, category)) return copy(BINS.de.deposit);

        // Only a person's word moves an item here: the model's `contaminated` is a question to ask (see dirtCheck).
        if (item.dirty === true && has(SOILABLE, category)) {
            const result = copy(BINS[r][ROUTES[r].residual]);
            const extra = category === 'textile' ? EXTRA.soiledTextile
                : category === 'paper' || category === 'cardboard' ? EXTRA.soiledPaper : EXTRA.soiledContainer;
            result.steps.unshift(extra);
            return result;
        }

        const result = copy(BINS[r][ROUTES[r][category]]);
        if (r === 'us') {
            if (category === 'plastic') result.steps.push(EXTRA.usBag);
            if (item.deposit === true && has(DEPOSIT_CATEGORIES, category)) result.steps.push(EXTRA.usDeposit);
            if (category === 'carton') result.steps.push(EXTRA.usCarton);
        }
        if (r === 'it' && category === 'carton') result.steps.push(EXTRA.itCarton);
        return result;
    }

    const CLEAN = {
        container: t('Is it empty, with no leftovers in it?', 'Ist es leer, ohne Reste darin?', 'È vuoto, senza resti?', 'Está vazio, sem restos?'),
        fibre: t('Is it clean and dry?', 'Ist es sauber und trocken?', 'È pulito e asciutto?', 'Está limpo e seco?')
    };
    const ONLY_CLEAN = {
        container: t('Only if it is empty. Otherwise:', 'Nur wenn es leer ist. Sonst:', 'Solo se è vuoto. Altrimenti:', 'Só se estiver vazio. Senão:'),
        fibre: t('Only if it is clean and dry. Otherwise:', 'Nur sauber und trocken. Sonst:', 'Solo se pulito e asciutto. Altrimenti:', 'Só limpo e seco. Senão:')
    };

    /**
     * When the model saw dirt that would change the bin: the question for the user, and the same
     * as advice for a screen that does not ask. Null when there is nothing to ask.
     */
    function dirtCheck(item, region) {
        const r = regionOf(region);
        if (item?.contaminated !== true || typeof item.dirty === 'boolean' || !has(SOILABLE, item.category)) return null;
        if (binFor(item, r).id === 'de-deposit') return null;
        const kind = ['paper', 'cardboard', 'textile'].includes(item.category) ? 'fibre' : 'container';
        const { name } = BINS[r][ROUTES[r].residual];
        const advice = {};
        for (const language of Object.keys(name)) advice[language] = `${ONLY_CLEAN[kind][language]} ${name[language]}.`;
        return { question: CLEAN[kind], advice };
    }

    /** Every physical bin and drop-off point of a region, household bins first. */
    function binsFor(region) {
        return Object.values(BINS[regionOf(region)]).map(copy).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'bin' ? -1 : 1));
    }

    const api = { CATEGORIES, REGIONS, binFor, binsFor, dirtCheck };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
