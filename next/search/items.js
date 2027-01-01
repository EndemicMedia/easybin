/**
 * Common household items for typed search. Only says what a thing is; next/core/packs.js picks the bin.
 *
 * One item per line: id|category[!?$]|en|de|it|pt|note|parts
 *   !      dirty: the name itself says so
 *   ?      often dirty: the app asks
 *   $      deposit container
 *   names  separated by ";", the first one is shown, the rest are synonyms
 *   note   optional key of NOTES
 *   parts  optional item ids, separated by ",", for things to take apart
 */
(function () {
    const t = (en, de, it, pt) => Object.freeze({ en, de, it, pt });

    const NOTES = Object.freeze({
        empty: t('Only if it is completely empty. If anything is left, take it to hazardous waste. Some places want empty chemical containers there too: check the label.',
            'Nur wenn ganz leer. Mit Resten zur Schadstoffsammlung. Manchmal gehören auch leere Chemikalienbehälter dorthin: Etikett prüfen.',
            'Solo se è completamente vuoto. Se resta qualcosa, portalo tra i rifiuti pericolosi. In alcuni posti anche i contenitori vuoti di prodotti chimici vanno lì: controlla l’etichetta.',
            'Só se estiver totalmente vazio. Se sobrar algo, leve aos resíduos perigosos. Em alguns lugares, embalagens vazias de produtos químicos também vão para lá: veja o rótulo.'),
        bulky: t('Too big for a bin: use bulky waste collection or a recycling centre.',
            'Zu groß für die Tonne: Sperrmüll oder Wertstoffhof.',
            'Troppo grande per il bidone: ritiro ingombranti o isola ecologica.',
            'Grande demais para a lixeira: coleta de volumosos ou ecoponto.'),
        scrap: t('A recycling centre may take it as scrap metal.', 'Der Wertstoffhof nimmt es oft als Altmetall.',
            'L’isola ecologica può accettarlo come metallo.', 'Um ecoponto pode aceitar como sucata.'),
        deposit: t('If it shows a deposit mark, return it to a shop.', 'Mit Pfandzeichen im Laden zurückgeben.',
            'Se ha il simbolo della cauzione, riportalo in negozio.', 'Se tiver símbolo de depósito, devolva na loja.'),
        sharp: t('Put it in a hard closed container first.', 'Vorher in ein festes, verschlossenes Gefäß geben.',
            'Mettilo prima in un contenitore rigido e chiuso.', 'Coloque antes num recipiente rígido e fechado.'),
        bigBattery: t('Not for the small battery box: take it to a shop that sells this kind or to a recycling centre. If it is swollen or damaged, do not charge it: put it in a fireproof container away from anything that burns and ask your waste service.',
            'Nicht in die kleine Sammelbox: beim Händler für solche Akkus oder am Wertstoffhof abgeben. Aufgebläht oder beschädigt: nicht laden, in ein feuerfestes Gefäß legen, fern von Brennbarem, und bei der Abfallberatung nachfragen.',
            'Non nel piccolo contenitore per pile: portala a un negozio che vende questo tipo o all’isola ecologica. Se è gonfia o rovinata non ricaricarla: mettila in un contenitore ignifugo, lontano da ciò che brucia, e chiedi al servizio rifiuti.',
            'Não na caixinha de pilhas: leve a uma loja que venda esse tipo ou a um ecoponto. Se estiver estufada ou danificada, não carregue: coloque num recipiente à prova de fogo, longe de materiais inflamáveis, e consulte o serviço de resíduos.'),
        appliance: t('Too big to carry? Ask the shop to take the old one when a new one is delivered, or ask your town about collection.',
            'Zu groß zum Tragen? Der Handel nimmt das alte Gerät oft bei Lieferung eines neuen mit, oder frag deine Gemeinde nach einer Abholung.',
            'Troppo grande da portare? Chiedi al negozio di ritirarlo alla consegna del nuovo, oppure chiedi il ritiro al comune.',
            'Grande demais para levar? Pergunte à loja se retira o antigo ao entregar o novo, ou peça a coleta ao município.'),
        mercury: t('Contains mercury: do not break it.', 'Enthält Quecksilber: nicht zerbrechen.', 'Contiene mercurio: non romperlo.', 'Contém mercúrio: não quebre.'),
        askFirst: t('Not every collection point takes this. Ask before you go; some things the seller or supplier takes back.',
            'Nicht jede Sammelstelle nimmt das an. Vorher fragen; manches nimmt der Händler oder Lieferant zurück.',
            'Non tutti i centri lo accettano. Chiedi prima; alcune cose le ritira il venditore o il fornitore.',
            'Nem todo ponto de coleta aceita. Pergunte antes; algumas coisas o vendedor ou fornecedor recebe de volta.'),
        oil: t('Let it cool and fill it into a bottle that closes. Never pour it down the drain.',
            'Abkühlen lassen und in eine verschließbare Flasche füllen. Nie in den Abfluss gießen.',
            'Lascialo raffreddare e mettilo in una bottiglia chiusa. Mai nello scarico.',
            'Deixe esfriar e coloque numa garrafa fechada. Nunca jogue no ralo.'),
        builtIn: t('It has a lithium battery inside: never put it in any bin.', 'Darin steckt ein Lithium-Akku: nie in eine Tonne werfen.',
            'Contiene una batteria al litio: mai in nessun bidone.', 'Tem uma bateria de lítio dentro: nunca jogue em nenhuma lixeira.'),
        pharmacy: t('Do not flush them unless the package says so. Some pharmacies or collection points take back old medicines; rules differ between countries.',
            'Nicht in die Toilette, außer die Packung sagt es. Manche Apotheken oder Sammelstellen nehmen Altmedikamente zurück; die Regeln sind je nach Land verschieden.',
            'Non buttarli nel WC, a meno che la confezione non lo indichi. Alcune farmacie o centri di raccolta ritirano i farmaci scaduti; le regole cambiano da paese a paese.',
            'Não jogue no vaso sanitário, a não ser que a embalagem indique. Algumas farmácias ou pontos de coleta recebem remédios vencidos; as regras variam de país para país.'),
        reuse: t('If it still works or fits, give it away.', 'Was noch gut ist, lieber weitergeben.',
            'Se è ancora buono, regalalo.', 'Se ainda estiver bom, doe.')
    });

    const TABLE = `
newspaper|paper|newspaper;newspapers|Zeitung;Zeitungen;Tageszeitung|giornale;quotidiano;giornali|jornal;jornais
magazine|paper|magazine;magazines|Zeitschrift;Magazin;Illustrierte|rivista;riviste|revista;revistas
catalogue|paper|catalogue;catalog|Katalog|catalogo|catálogo
flyer|paper|flyer;leaflet;junk mail;advertising|Werbeprospekt;Flyer;Werbung;Prospekt|volantino;pubblicità|panfleto;folheto;propaganda
brochure|paper|brochure;booklet|Broschüre;Heft|opuscolo;brochure|brochura;livreto
envelope|paper|envelope;envelopes|Briefumschlag;Umschlag;Kuvert|busta;busta da lettera|envelope de carta;envelope
window-envelope|paper|window envelope|Fensterumschlag|busta con finestra|envelope com janela
letter|paper|letter;letters;mail|Brief;Briefe;Post|lettera;posta|carta recebida;correspondência
office-paper|paper|office paper;printer paper;sheet of paper;paper|Druckerpapier;Büropapier;Papier;Blatt Papier|foglio;carta da ufficio;carta;fogli|papel;folha de papel;papel de impressora
notebook|paper|notebook;exercise book;notepad|Notizbuch;Schulheft;Block|quaderno;bloc notes|caderno;bloco de notas
paperback|paper|paperback book;book;books|Taschenbuch;Buch;Bücher|libro;libri;tascabile|livro;livros
phone-book|paper|phone book;directory|Telefonbuch|elenco telefonico|lista telefônica
paper-calendar|paper|paper calendar;calendar|Wandkalender;Kalender|calendario|calendário
poster|paper|poster|Poster;Plakat|poster;manifesto|pôster;cartaz
paper-bag|paper|paper bag;brown paper bag|Papiertüte;Papiertasche|sacchetto di carta;busta di carta|saco de papel;sacola de papel
gift-wrap|paper|wrapping paper;gift wrap|Geschenkpapier|carta da regalo|papel de presente
packing-paper|paper|packing paper;kraft paper|Packpapier;Füllpapier|carta da pacchi|papel kraft;papel de embalagem
shredded-paper|paper|shredded paper|geschreddertes Papier;Papierschnipsel|carta tritata;carta sminuzzata|papel picado;papel triturado
sticky-note|paper|sticky notes;post-it|Klebezettel;Haftnotiz;Post-it|foglietti adesivi;post-it|bilhete adesivo;post-it
drawing|paper|drawing;children's drawing|Zeichnung;Kinderzeichnung|disegno|desenho
greeting-card|paper|greeting card;birthday card;postcard|Grußkarte;Postkarte;Geburtstagskarte|biglietto d'auguri;cartolina|cartão de aniversário;cartão postal
paper-tube|cardboard|toilet roll tube;cardboard tube;toilet paper roll|Klopapierrolle;Papprolle;Toilettenpapierrolle|rotolo di carta igienica;tubo di cartone|rolo de papel higiênico;tubo de papelão
kitchen-roll-tube|cardboard|kitchen roll tube|Küchenrolle Papprolle;Küchenrollenkern|tubo della carta da cucina|rolo de papel toalha
cardboard-box|cardboard|cardboard box;box;cardboard|Karton;Pappkarton;Pappe;Schachtel|scatola di cartone;cartone;scatolone;scatola|caixa de papelão;papelão;caixa
parcel|cardboard|parcel box;shipping box;delivery box;amazon box|Versandkarton;Paketkarton;Paket|pacco;scatola di spedizione|caixa de encomenda;caixa de entrega
moving-box|cardboard|moving box|Umzugskarton|scatolone da trasloco|caixa de mudança
shoe-box|cardboard|shoe box|Schuhkarton|scatola delle scarpe|caixa de sapato
cereal-box|cardboard|cereal box|Müslischachtel;Cornflakesschachtel|scatola dei cereali|caixa de cereal
pasta-box|cardboard|pasta box|Nudelschachtel;Nudelkarton|scatola della pasta|caixa de macarrão
frozen-box|cardboard|frozen food box|Tiefkühlschachtel;Tiefkühlverpackung Karton|scatola dei surgelati|caixa de congelados
tea-box|cardboard|tea box|Teeschachtel|scatola del tè|caixa de chá
tissue-box|cardboard|tissue box|Taschentuchbox|scatola dei fazzoletti|caixa de lenços
toothpaste-box|cardboard|toothpaste box|Zahnpastaschachtel|scatola del dentifricio|caixa de pasta de dente
medicine-box|cardboard|empty medicine box;medicine box carton|leere Medikamentenschachtel;Arzneischachtel|scatola vuota di medicinali|caixa vazia de remédio
egg-carton|cardboard|egg carton;egg box|Eierkarton;Eierschachtel|cartone delle uova;portauova di cartone|caixa de ovos;cartela de ovos
cup-carrier|cardboard|cup carrier;bottle carrier cardboard|Becherträger;Sixpack Träger|portabicchieri di cartone|porta-copos de papelão
corrugated|cardboard|corrugated cardboard|Wellpappe|cartone ondulato|papelão ondulado
pizza-box|cardboard?|pizza box;pizza carton|Pizzakarton;Pizzaschachtel|cartone della pizza;scatola della pizza|caixa de pizza
greasy-pizza-box|cardboard!|greasy pizza box;dirty pizza box|fettiger Pizzakarton;schmutziger Pizzakarton|cartone della pizza unto;cartone pizza unto;cartone della pizza sporco|caixa de pizza engordurada;caixa de pizza suja
pizza-box-clean|cardboard|clean pizza box|sauberer Pizzakarton|cartone della pizza pulito|caixa de pizza limpa
dirty-cardboard|cardboard!|dirty cardboard;wet cardboard;greasy cardboard|verschmutzte Pappe;nasser Karton|cartone sporco;cartone bagnato|papelão sujo;papelão molhado
dirty-paper|paper!|dirty paper;greasy paper;wet paper|verschmutztes Papier;fettiges Papier;nasses Papier|carta sporca;carta unta;carta bagnata|papel sujo;papel engordurado;papel molhado
milk-carton|carton|milk carton|Milchkarton;Milchtüte;Milchpackung|cartone del latte;brick del latte|caixa de leite;embalagem de leite longa vida
juice-carton|carton|juice carton;juice box|Saftkarton;Safttüte;Saftpackung|cartone del succo;brick del succo|caixa de suco
drink-carton|carton|drink carton;tetra pak;beverage carton|Getränkekarton;Tetrapak;Tetra Pak|tetrapak;tetra pak;cartone per bevande;brick|caixa longa vida;tetra pak;embalagem cartonada
cream-carton|carton|cream carton|Sahnekarton;Sahnetüte|cartone della panna;brick di panna|caixa de creme de leite
soup-carton|carton|soup carton;broth carton|Suppenkarton;Brühekarton|cartone del brodo;brick di zuppa|caixa de caldo;caixa de sopa
tomato-carton|carton|tomato carton;passata carton|Tomatenkarton;Passierte Tomaten Packung|brick di pomodoro;cartone della passata|caixa de molho de tomate
plant-milk-carton|carton|oat milk carton;soy milk carton|Haferdrink Packung;Sojamilch Karton|cartone del latte di avena;cartone del latte di soia|caixa de leite de aveia;caixa de leite de soja
wine-carton|carton|wine carton|Weinkarton Tetra|vino in brick;cartone del vino|vinho em caixa
wine-bottle|glass|wine bottle|Weinflasche|bottiglia di vino|garrafa de vinho
champagne-bottle|glass|champagne bottle;sparkling wine bottle;prosecco bottle|Sektflasche;Champagnerflasche|bottiglia di spumante;bottiglia di prosecco|garrafa de espumante;garrafa de champanhe
spirit-bottle|glass|spirit bottle;liquor bottle;vodka bottle;whisky bottle|Schnapsflasche;Spirituosenflasche;Wodkaflasche|bottiglia di liquore;bottiglia di grappa;bottiglia di vodka|garrafa de cachaça;garrafa de bebida;garrafa de vodka
beer-bottle|glass$|beer bottle|Bierflasche;Pfandflasche Glas|bottiglia di birra|garrafa de cerveja|deposit
glass-water-bottle|glass$|glass water bottle|Glas Wasserflasche;Mineralwasserflasche Glas|bottiglia di vetro dell'acqua|garrafa de água de vidro|deposit
glass-soda-bottle|glass$|glass soda bottle;glass lemonade bottle|Glas Limoflasche;Limonadenflasche Glas|bottiglia di vetro di bibita|garrafa de refrigerante de vidro|deposit
glass-juice-bottle|glass|glass juice bottle|Saftflasche Glas;Saftflasche|bottiglia di succo di vetro|garrafa de suco de vidro|deposit
glass-bottle|glass|glass bottle|Glasflasche;Flasche aus Glas|bottiglia di vetro|garrafa de vidro|deposit
oil-bottle-glass|glass|olive oil bottle;glass oil bottle|Olivenölflasche;Ölflasche Glas|bottiglia dell'olio;bottiglia di olio d'oliva|garrafa de azeite;vidro de azeite
vinegar-bottle|glass|vinegar bottle|Essigflasche|bottiglia dell'aceto|garrafa de vinagre
glass-jar|glass|glass jar;jar|Einmachglas;Schraubglas;Glas mit Schraubverschluss;Konservenglas|vasetto di vetro;barattolo di vetro;vasetto|pote de vidro;frasco de vidro
jar-with-lid|glass|jar with lid;jam jar with lid|Glas mit Deckel;Marmeladenglas mit Deckel|vasetto con coperchio|pote de vidro com tampa||glass-jar,jar-lid
jam-jar|glass|jam jar;honey jar|Marmeladenglas;Honigglas;Konfitürenglas|barattolo della marmellata;vasetto del miele|pote de geleia;pote de mel
pickle-jar|glass|pickle jar|Gurkenglas|barattolo dei cetriolini|vidro de conserva;pote de picles
sauce-jar|glass|sauce jar;passata jar|Saucenglas;Pestoglas|vasetto del sugo;barattolo del pesto|pote de molho
baby-food-jar|glass|baby food jar|Babygläschen;Breiglas|vasetto degli omogeneizzati|potinho de papinha
perfume-bottle|glass|empty perfume bottle;perfume bottle|leerer Parfümflakon;Parfümflakon;Parfümflasche|flacone di profumo vuoto;boccetta di profumo|frasco de perfume vazio;frasco de perfume;vidro de perfume|empty
cosmetic-jar|glass|cosmetic jar;cream jar|Cremetiegel Glas;Cremedose Glas|vasetto della crema|pote de creme de vidro
drinking-glass|residual|drinking glass;water glass;tumbler|Trinkglas;Wasserglas|bicchiere di vetro;bicchiere|copo de vidro;copo
wine-glass|residual|wine glass|Weinglas;Sektglas|calice;bicchiere da vino|taça de vinho;taça
broken-glass|residual|broken glass;glass shards|zerbrochenes Glas;Glasscherben;Scherben|vetro rotto;cocci di vetro|vidro quebrado;cacos de vidro
window-glass|residual|window glass;window pane|Fensterglas;Fensterscheibe|vetro della finestra;lastra di vetro|vidro de janela|bulky
mirror|residual|mirror|Spiegel|specchio|espelho
oven-dish|residual|oven dish;pyrex;heat resistant glass|Auflaufform;Jenaer Glas|pirofila;pyrex|travessa de vidro;pirex
ceramic-plate|residual|ceramic plate;plate;crockery|Teller;Porzellanteller;Geschirr|piatto di ceramica;piatto;stoviglie|prato de cerâmica;prato;louça
mug|residual|mug;ceramic cup;teacup|Tasse;Kaffeetasse;Becher aus Keramik|tazza;tazzina|caneca;xícara
porcelain|residual|porcelain;ceramics;pottery|Porzellan;Keramik|porcellana;ceramica|porcelana;cerâmica
flower-pot-clay|residual|clay flower pot;terracotta pot|Tontopf;Blumentopf aus Ton|vaso di terracotta;vaso di coccio|vaso de barro
flower-pot-plastic|plastic|plastic flower pot;plant pot|Plastikblumentopf;Pflanztopf|vaso di plastica per piante;portavaso|vaso de planta de plástico
vase|residual|vase|Vase|vaso di vetro;vaso da fiori|vaso de flores
plastic-bottle|plastic|plastic bottle;bottle|Plastikflasche;Kunststoffflasche;Flasche|bottiglia di plastica;bottiglia|garrafa de plástico;garrafa|deposit
pet-bottle|plastic$|PET bottle;drink bottle;water bottle;disposable water bottle|PET-Flasche;Wasserflasche;Einwegflasche;Getränkeflasche;Pfandflasche|bottiglia PET;bottiglia d'acqua;bottiglietta|garrafa PET;garrafa de água
soda-bottle|plastic$|soda bottle;soft drink bottle;cola bottle|Colaflasche;Limoflasche;Limonadenflasche|bottiglia di bibita;bottiglia di coca|garrafa de refrigerante
juice-bottle|plastic$|juice bottle;plastic juice bottle|Saftflasche Plastik|bottiglia di succo di plastica|garrafa de suco
energy-bottle|plastic$|sports drink bottle;energy drink bottle|Sportgetränk Flasche;Isodrink Flasche|bottiglia di bevanda sportiva|garrafa de isotônico
milk-bottle|plastic|plastic milk bottle;milk bottle|Milchflasche|bottiglia del latte|garrafa de leite|deposit
shampoo-bottle|plastic|shampoo bottle;conditioner bottle|Shampooflasche;Spülungsflasche|flacone dello shampoo;bottiglia di shampoo|frasco de xampu;frasco de shampoo
shower-gel|plastic|shower gel bottle;body wash bottle|Duschgelflasche|flacone del bagnoschiuma;bagnoschiuma|frasco de sabonete líquido
soap-dispenser|plastic|soap dispenser bottle;hand soap bottle|Seifenspender;Flüssigseifenflasche|dispenser del sapone|frasco de sabonete para as mãos
lotion-bottle|plastic|lotion bottle;sunscreen bottle|Lotionflasche;Sonnencremeflasche|flacone di crema;flacone della crema solare|frasco de loção;frasco de protetor solar
detergent-bottle|plastic|detergent bottle;laundry detergent bottle|Waschmittelflasche|flacone del detersivo;detersivo flacone|frasco de sabão líquido;frasco de detergente para roupa
softener-bottle|plastic|fabric softener bottle|Weichspülerflasche|flacone dell'ammorbidente|frasco de amaciante
dish-soap-bottle|plastic|dish soap bottle;washing up liquid bottle|Spülmittelflasche|flacone del detersivo per piatti|frasco de detergente de louça
empty-cleaner-bottle|plastic|empty cleaning product bottle;empty spray bottle|leere Putzmittelflasche;leere Sprühflasche|flacone vuoto di detergente;spruzzino vuoto|frasco vazio de limpeza;borrifador vazio|empty
empty-bleach-bottle|plastic|empty bleach bottle|leere Bleichmittelflasche|flacone di candeggina vuoto|frasco vazio de água sanitária|empty
ketchup-bottle|plastic|ketchup bottle;sauce bottle;mayonnaise bottle|Ketchupflasche;Saucenflasche;Mayonnaiseflasche|flacone del ketchup;bottiglia della maionese|frasco de ketchup;frasco de maionese
oil-bottle-plastic|plastic|empty cooking oil bottle;plastic oil bottle|leere Speiseölflasche;Ölflasche Plastik|bottiglia vuota di olio di semi|garrafa vazia de óleo de cozinha
yogurt-pot|plastic|yogurt pot;yoghurt cup|Joghurtbecher|vasetto dello yogurt|pote de iogurte
yogurt-with-lid|plastic|yogurt pot with foil lid|Joghurtbecher mit Aludeckel|vasetto dello yogurt con coperchio|pote de iogurte com tampa||yogurt-pot,foil-lid
margarine-tub|plastic|margarine tub;butter tub;plastic tub|Margarinebecher;Plastikdose;Kunststoffbecher|vaschetta della margarina;vaschetta di plastica|pote de margarina;pote de plástico
icecream-tub|plastic|ice cream tub|Eisbecher Plastik;Eisdose|vaschetta del gelato|pote de sorvete
food-tray|plastic|plastic tray;meat tray;punnet|Plastikschale;Fleischschale;Obstschale|vaschetta per alimenti;vassoio di plastica|bandeja de plástico
takeaway-box|plastic|takeaway container;plastic food container|Mitnahmebox;Take-away Behälter|contenitore da asporto|marmita descartável;embalagem de delivery
dirty-container|plastic!|dirty plastic container;greasy food tray|verschmutzte Plastikschale|vaschetta di plastica sporca|embalagem de plástico suja
plastic-cup|plastic|plastic cup;disposable cup|Plastikbecher;Einwegbecher|bicchiere di plastica|copo de plástico;copo descartável
bottle-cap|plastic|bottle cap;plastic lid;plastic cap|Plastikdeckel;Flaschendeckel;Verschlusskappe|tappo di plastica;coperchio di plastica|tampinha de plástico;tampa de plástico
carrier-bag|plastic|plastic bag;carrier bag;shopping bag|Plastiktüte;Tragetasche;Plastikbeutel|sacchetto di plastica;busta di plastica|sacola plástica;saco plástico
net-bag|plastic|mesh bag;onion net;fruit net|Netzbeutel;Obstnetz;Zwiebelnetz|retina della frutta;rete delle patate|rede de frutas;saco de rede
blister-plastic|plastic|plastic blister packaging;clamshell|Blisterverpackung;Sichtverpackung|blister di plastica|embalagem blister
toothpaste-tube|plastic|toothpaste tube|Zahnpastatube|tubetto del dentifricio|tubo de pasta de dente
cream-tube|plastic|cream tube;cosmetic tube|Cremetube;Tube|tubetto della crema;tubetto|bisnaga;tubo de creme
egg-box-plastic|plastic|plastic egg box|Eierverpackung Plastik|portauova di plastica|caixa de ovos de plástico
chip-bag|wrapper|crisp bag;chip bag;bag of chips|Chipstüte;Chipsbeutel|busta delle patatine;sacchetto di patatine|pacote de salgadinho;saco de batata frita
sweet-wrapper|wrapper|sweet wrapper;candy wrapper|Bonbonpapier;Süßigkeitenverpackung|carta delle caramelle;incarto delle caramelle|papel de bala
chocolate-wrapper|wrapper|chocolate wrapper;chocolate bar wrapper|Schokoladenverpackung;Schokoriegelverpackung|incarto del cioccolato|embalagem de chocolate
biscuit-wrapper|wrapper|biscuit wrapper;cookie packet|Keksverpackung;Kekstüte|confezione dei biscotti|pacote de biscoito;pacote de bolacha
pasta-bag|wrapper|pasta bag;rice bag|Nudeltüte;Reistüte|busta della pasta;sacchetto del riso|pacote de macarrão;pacote de arroz
coffee-bag|wrapper|coffee bag;coffee packet|Kaffeetüte;Kaffeeverpackung|sacchetto del caffè;confezione del caffè|pacote de café
sachet|wrapper|sachet;sauce packet;pouch|Portionsbeutel;Tütchen;Standbodenbeutel|bustina;bustina monodose|sachê
cling-film|wrapper|cling film;plastic wrap;food film|Frischhaltefolie|pellicola trasparente;pellicola|filme plástico;plástico filme
plastic-film|wrapper|plastic film;shrink wrap;packaging film|Plastikfolie;Schrumpffolie;Folie|pellicola da imballaggio;film di plastica|filme de embalagem
bubble-wrap|wrapper|bubble wrap;air cushions|Luftpolsterfolie;Noppenfolie;Luftkissen|pluriball;millebolle|plástico bolha
frozen-bag|wrapper|frozen food bag|Tiefkühlbeutel;Gemüsebeutel|busta dei surgelati|saco de congelados
bread-bag|wrapper|bread bag|Brotbeutel Plastik;Brottüte Plastik|sacchetto del pane di plastica|saco de pão de plástico
cheese-wrapper|wrapper|cheese wrapper;cold cuts packaging|Käseverpackung;Wurstverpackung|confezione del formaggio;confezione dei salumi|embalagem de queijo;embalagem de frios
styrofoam|wrapper|styrofoam;polystyrene;foam packaging|Styropor;Verpackungschips|polistirolo|isopor
foam-tray|wrapper|foam tray;polystyrene tray|Styroporschale|vaschetta di polistirolo|bandeja de isopor
pill-blister|wrapper|empty pill blister;empty blister strip|leerer Tablettenblister|blister vuoto delle pastiglie;blister vuoto|cartela vazia de comprimidos
food-can|metal|tin can;food can;can;tin|Konservendose;Blechdose;Dose|barattolo di latta;scatoletta;latta;barattolo|lata de conserva;lata;lata de alimento
tomato-can|metal|tomato tin;tomato can|Tomatendose|barattolo dei pelati|lata de tomate
tuna-can|metal|tuna can;fish tin|Thunfischdose;Fischdose|scatoletta di tonno;latta del tonno|lata de atum;lata de sardinha
pet-food-can|metal|pet food can|Tierfutterdose;Katzenfutterdose|scatoletta del cibo per gatti|lata de ração
drink-can|metal$|drink can;aluminium can;aluminum can|Getränkedose;Aludose;Pfanddose;Dosenpfand|lattina;lattina di alluminio|lata de bebida;lata de alumínio
beer-can|metal$|beer can|Bierdose|lattina di birra|lata de cerveja
soda-can|metal$|soda can;cola can;pop can|Coladose;Limodose|lattina di bibita;lattina di coca|lata de refrigerante
energy-can|metal$|energy drink can|Energydrink Dose|lattina di energy drink|lata de energético
alu-foil|metal|aluminium foil;aluminum foil;tin foil|Alufolie;Aluminiumfolie|carta stagnola;foglio di alluminio|papel alumínio
foil-tray|metal|foil tray;aluminium tray|Aluschale|vaschetta di alluminio|bandeja de alumínio;marmitex
foil-lid|metal|foil lid;yogurt lid|Aludeckel;Joghurtdeckel|coperchio di alluminio;linguetta dello yogurt|tampa de alumínio
jar-lid|metal|jar lid;metal lid;screw cap|Schraubdeckel;Metalldeckel|coperchio di metallo;coperchio del barattolo|tampa de metal;tampa de pote
crown-cap|metal|bottle top;crown cap;beer cap|Kronkorken|tappo a corona;tappo di metallo|tampa de garrafa de cerveja;tampinha de metal
alu-capsule|metal|aluminium coffee capsule;nespresso capsule|Alu Kaffeekapsel;Nespresso Kapsel|capsula di alluminio del caffè;capsula nespresso|cápsula de café de alumínio
alu-tube|metal|aluminium tube;tomato paste tube|Alutube;Tomatenmarktube|tubetto di alluminio;tubetto del concentrato|bisnaga de alumínio
biscuit-tin|metal|biscuit tin;metal box|Keksdose;Metalldose|scatola di latta;latta dei biscotti|lata de biscoitos
empty-spray-can|metal|empty spray can;empty aerosol can;empty deodorant can|leere Spraydose;leere Deodose|bomboletta spray vuota;deodorante spray vuoto|spray vazio;lata de aerossol vazia|empty
empty-cream-can|metal|empty whipped cream can|leere Sprühsahne Dose|bomboletta di panna spray vuota|lata de chantilly vazia|empty
frying-pan|residual|frying pan;pan|Bratpfanne;Pfanne|padella|frigideira|scrap
cooking-pot|residual|cooking pot;saucepan|Kochtopf;Topf|pentola;casseruola|panela|scrap
cutlery|residual|cutlery;knife;fork;spoon|Besteck;Messer;Gabel;Löffel|posate;coltello;forchetta;cucchiaio|talheres;faca;garfo;colher|scrap
hanger|residual|coat hanger;wire hanger|Kleiderbügel|gruccia;appendiabiti|cabide|scrap
keys|residual|old keys;key|Schlüssel|chiavi vecchie;chiave|chave velha;chaves|scrap
nails|residual|nails and screws;nails;screws|Nägel;Schrauben|chiodi;viti|pregos;parafusos|scrap
tools|residual|hand tool;hammer;screwdriver|Werkzeug;Hammer;Schraubendreher|attrezzo;martello;cacciavite|ferramenta;martelo;chave de fenda|scrap
food-leftovers|organic|food leftovers;food waste;leftovers|Essensreste;Speisereste;Lebensmittelreste|avanzi di cibo;scarti alimentari;avanzi|restos de comida;sobras
fruit-peel|organic|fruit peel;peels;fruit scraps|Obstschalen;Obstreste|bucce di frutta;bucce;scarti di frutta|cascas de fruta;cascas
banana-peel|organic|banana peel;banana skin|Bananenschale|buccia di banana|casca de banana
orange-peel|organic|orange peel;citrus peel;lemon peel|Orangenschale;Zitronenschale|buccia d'arancia;scorza di limone|casca de laranja;casca de limão
apple-core|organic|apple core|Apfelgehäuse;Apfelbutzen|torsolo di mela|miolo de maçã
veg-scraps|organic|vegetable scraps;potato peel|Gemüsereste;Kartoffelschalen|scarti di verdura;bucce di patate|restos de legumes;casca de batata
eggshell|organic|egg shells;eggshell|Eierschalen;Eierschale|gusci d'uovo|cascas de ovo;casca de ovo
coffee-grounds|organic|coffee grounds|Kaffeesatz|fondi di caffè|borra de café;pó de café usado
coffee-filter|organic|coffee filter;paper coffee filter|Kaffeefilter;Filtertüte|filtro del caffè|filtro de café;coador de papel
tea-bag|organic|tea bag|Teebeutel|bustina di tè;bustina del tè|saquinho de chá
bread|organic|stale bread;bread|altes Brot;Brot|pane vecchio;pane|pão velho;pão
meat-scraps|organic|meat scraps;meat|Fleischreste;Fleisch|scarti di carne;carne|restos de carne;carne
fish-scraps|organic|fish scraps;fish bones|Fischreste;Gräten|scarti di pesce;lische|restos de peixe;espinhas
bones|organic|bones;chicken bones|Knochen;Hühnerknochen|ossa;ossi di pollo|ossos;ossos de frango
nutshells|organic|nut shells|Nussschalen|gusci di noce|cascas de nozes
fruit-pit|organic|fruit stone;pit;avocado stone|Obstkern;Avocadokern|nocciolo;nocciolo di avocado|caroço;caroço de abacate
cheese-rind|organic|cheese|Käse;Käsereste|formaggio|queijo
spoiled-food|organic|spoiled food;moldy food|verdorbene Lebensmittel;verschimmeltes Essen|cibo scaduto;cibo ammuffito|comida estragada;comida mofada
flowers|organic|cut flowers;wilted flowers;bouquet|Schnittblumen;verwelkte Blumen;Blumenstrauß|fiori recisi;fiori appassiti|flores murchas;buquê
houseplant|organic|house plant;plant|Zimmerpflanze;Pflanze|pianta da appartamento;pianta|planta de casa;planta
leaves|organic|leaves;garden waste|Laub;Blätter;Gartenabfälle|foglie;sfalci;rifiuti del giardino|folhas secas;resíduos de jardim
grass|organic|grass cuttings;lawn clippings|Rasenschnitt|erba tagliata|grama cortada;aparas de grama
branches|organic|small branches;twigs|Äste;Zweige|rami;ramaglie|galhos;gravetos
christmas-tree|organic|christmas tree|Weihnachtsbaum;Tannenbaum|albero di natale vero|árvore de natal natural|bulky
paper-towel|residual|used paper towel;paper towel;kitchen roll|Küchenpapier;benutztes Küchentuch|carta da cucina usata;scottex|papel toalha usado
tissue|residual|used tissue;tissue;handkerchief|Taschentuch;gebrauchtes Taschentuch|fazzoletto usato;fazzoletto di carta|lenço de papel;lenço usado
napkin|residual|used napkin;napkin|Serviette;benutzte Serviette|tovagliolo usato;tovagliolo|guardanapo usado;guardanapo
toilet-paper|residual|toilet paper|Toilettenpapier;Klopapier|carta igienica|papel higiênico
wet-wipe|residual|wet wipe;baby wipe|Feuchttuch;Feuchttücher|salvietta umidificata;salviette|lenço umedecido
diaper|residual|diaper;nappy|Windel;Windeln|pannolino;pannolini|fralda;fraldas
sanitary|residual|sanitary pad;tampon|Damenbinde;Tampon|assorbente;tampone assorbente|absorvente
condom|residual|condom|Kondom|preservativo|camisinha
cotton-swab|residual|cotton bud;cotton swab;cotton pad|Wattestäbchen;Wattepad|cotton fioc;dischetto di cotone|cotonete;algodão
dental-floss|residual|dental floss|Zahnseide|filo interdentale|fio dental
toothbrush|residual|toothbrush;manual toothbrush|Zahnbürste|spazzolino;spazzolino da denti|escova de dentes
razor|residual|disposable razor;razor|Einwegrasierer;Rasierer|rasoio usa e getta;lametta|barbeador descartável;aparelho de barbear|sharp
razor-blade|residual|razor blades|Rasierklingen|lamette da barba|lâminas de barbear|sharp
hair|residual|hair;pet hair|Haare;Tierhaare|capelli;peli di animale|cabelo;pelos
face-mask|residual|face mask;disposable mask|Mundschutz;Einwegmaske;FFP2 Maske|mascherina|máscara descartável
gloves-disposable|residual|disposable gloves;rubber gloves|Einweghandschuhe;Gummihandschuhe|guanti monouso;guanti di gomma|luvas descartáveis;luvas de borracha
plaster|residual|plaster;band-aid;bandage|Pflaster;Verband|cerotto;benda|curativo;band-aid;atadura
receipt|residual|receipt;till receipt|Kassenbon;Kassenzettel;Quittung|scontrino;ricevuta|cupom fiscal;recibo;nota fiscal
wallpaper|residual|wallpaper|Tapete;Tapeten|carta da parati|papel de parede
baking-paper|residual|baking paper;parchment paper|Backpapier|carta da forno|papel manteiga
photo|residual|photo;photograph|Foto;Fotografie|fotografia;foto stampata|fotografia impressa;foto
laminated-paper|residual|laminated paper|laminiertes Papier|carta plastificata|papel plastificado
paper-plate|residual|used paper plate;paper plate|Pappteller|piatto di carta usato|prato de papel usado
paper-cup|residual|paper cup;coffee to go cup;takeaway coffee cup|Pappbecher;Kaffeebecher to go;Coffee-to-go Becher|bicchiere di carta;bicchiere del caffè d'asporto|copo de papel;copo de café descartável
paper-straw|residual|drinking straw;straw|Trinkhalm;Strohhalm|cannuccia|canudo
coffee-pod-plastic|residual|coffee pod;coffee capsule|Kaffeekapsel;Kaffeepad|capsula del caffè;cialda del caffè|cápsula de café;sachê de café
chewing-gum|residual|chewing gum|Kaugummi|gomma da masticare|chiclete
cigarette|residual|cigarette butt;cigarette|Zigarettenkippe;Zigarettenstummel;Kippe|mozzicone di sigaretta;mozzicone;sigaretta|bituca de cigarro;cigarro
ash|residual|cold ash;fireplace ash|Asche;kalte Asche|cenere|cinzas
vacuum-bag|residual|vacuum cleaner bag;dust|Staubsaugerbeutel;Staub;Kehricht|sacchetto dell'aspirapolvere;polvere|saco de aspirador;poeira
cat-litter|residual|cat litter|Katzenstreu|lettiera del gatto;sabbia del gatto|areia de gato
pet-waste|residual|dog poo;pet waste|Hundekot;Hundekotbeutel|feci del cane;escrementi di animali|fezes de cachorro
sponge|residual|kitchen sponge;sponge|Spülschwamm;Schwamm|spugna|esponja
dish-brush|residual|dish brush;brush|Spülbürste;Bürste|spazzola|escova de louça
broom|residual|broom;mop|Besen;Wischmopp|scopa;mocio|vassoura;esfregão|bulky
candle|residual|candle;candle wax;tealight|Kerze;Kerzenwachs;Teelicht|candela;cera;lumino|vela;cera de vela
wine-cork|residual|wine cork;cork|Korken;Weinkorken|tappo di sughero;sughero|rolha;rolha de cortiça
wine-with-cork|glass|wine bottle with cork|Weinflasche mit Korken|bottiglia di vino con tappo|garrafa de vinho com rolha||wine-bottle,wine-cork
adhesive-tape|residual|adhesive tape;sticky tape|Klebeband;Tesafilm|nastro adesivo;scotch|fita adesiva;durex
sticker|residual|sticker;label|Aufkleber;Etikett|adesivo;etichetta|etiqueta;figurinha
pen|residual|ballpoint pen;pen;felt-tip pen|Kugelschreiber;Stift;Filzstift|penna;pennarello|caneta;canetinha
pencil|residual|pencil;crayon;eraser|Bleistift;Buntstift;Radiergummi|matita;pastello;gomma per cancellare|lápis;borracha escolar
folder|residual|plastic folder;ring binder|Aktenordner;Klarsichthülle|raccoglitore;busta trasparente per documenti|pasta de plástico;fichário
cd|residual|CD;DVD;disc|CD;DVD;Blu-ray|CD;DVD;disco|CD;DVD;disco
video-tape|residual|video cassette;VHS tape;audio cassette|Videokassette;Kassette|videocassetta;musicassetta|fita VHS;fita cassete
eyeglasses|residual|eyeglasses;glasses;spectacles|Brille|occhiali|óculos|reuse
toy|residual|plastic toy;toy|Spielzeug;Plastikspielzeug|giocattolo;giocattolo di plastica|brinquedo;brinquedo de plástico|reuse
ball|residual|ball;football|Ball;Fußball|pallone;palla|bola
stuffed-toy|residual|stuffed animal;soft toy;teddy bear|Kuscheltier;Stofftier;Teddybär|peluche;orsacchiotto|bicho de pelúcia;urso de pelúcia|reuse
lego|residual|building blocks;lego|Lego;Bausteine|mattoncini;lego|blocos de montar;lego|reuse
umbrella|residual|umbrella|Regenschirm|ombrello|guarda-chuva
suitcase|residual|suitcase|Koffer|valigia|mala de viagem|bulky
bucket|residual|plastic bucket;bucket|Eimer;Putzeimer|secchio|balde
storage-box|residual|storage box;plastic crate|Aufbewahrungsbox;Plastikkiste|scatola di plastica;cassetta di plastica|caixa organizadora
lunch-box|residual|lunch box;reusable container;tupperware|Brotdose;Frischhaltedose;Tupperdose|portapranzo;contenitore riutilizzabile;tupperware|marmita;tupperware
garden-hose|residual|garden hose;hose|Gartenschlauch;Schlauch|tubo da giardino;canna dell'acqua|mangueira de jardim
rubber-band|residual|rubber band;hair tie|Gummiband;Haargummi|elastico|elástico
rubber|residual|rubber item;rubber boots|Gummiartikel;Gummistiefel|oggetto di gomma;stivali di gomma|objeto de borracha;galocha
leather|residual|leather scraps;leather item|Lederreste;Lederartikel|pelle;oggetto in cuoio|couro;retalho de couro
wood|residual|wood;wooden item|Holz;Holzgegenstand|legno;oggetto di legno|madeira;objeto de madeira|bulky
chopsticks|residual|chopsticks;wooden cutlery|Essstäbchen;Holzbesteck|bacchette;posate di legno|hashi;talher de madeira
chair|residual|chair;table;furniture|Stuhl;Tisch;Möbel|sedia;tavolo;mobile|cadeira;mesa;móvel|bulky
mattress|residual|mattress|Matratze|materasso|colchão|bulky
carpet|residual|carpet;rug|Teppich|tappeto;moquette|tapete;carpete|bulky
pillow|residual|pillow;cushion|Kissen;Kopfkissen|cuscino|travesseiro;almofada
duvet|residual|duvet;comforter|Bettdecke;Daunendecke|piumone;trapunta|edredom|bulky
tshirt|textile|t-shirt;shirt|T-Shirt;Hemd;Shirt|maglietta;camicia;t-shirt|camiseta;camisa|reuse
trousers|textile|trousers;pants;jeans|Hose;Jeans|pantaloni;jeans|calça;calça jeans|reuse
sweater|textile|sweater;jumper;hoodie|Pullover;Kapuzenpulli|maglione;felpa|suéter;moletom|reuse
jacket|textile|jacket;coat|Jacke;Mantel|giacca;cappotto|casaco;jaqueta|reuse
dress|textile|dress;skirt|Kleid;Rock|vestito;gonna|vestido;saia|reuse
socks|textile|socks|Socken;Strümpfe|calzini;calze|meias|reuse
underwear|textile|underwear;bra|Unterwäsche;BH|biancheria intima;reggiseno|roupa íntima;sutiã
clothes|textile|old clothes;clothes;clothing|Altkleider;Kleidung;Klamotten|vestiti usati;vestiti;abiti|roupas velhas;roupas;roupa|reuse
dirty-clothes|textile!|heavily soiled clothes;dirty rag;cleaning rag|stark verschmutzte Kleidung;Putzlappen;Lumpen|vestiti molto sporchi;straccio sporco;straccio|roupa muito suja;pano de chão;pano sujo
shoes|textile|shoes;sneakers;boots|Schuhe;Turnschuhe;Stiefel|scarpe;scarpe da ginnastica;stivali|sapatos;tênis;botas|reuse
bedsheet|textile|bed sheet;bed linen|Bettwäsche;Bettlaken|lenzuolo;lenzuola|lençol;roupa de cama
towel|textile|towel;bath towel|Handtuch;Badetuch|asciugamano|toalha
curtain|textile|curtain|Vorhang;Gardine|tenda|cortina
tablecloth|textile|tablecloth|Tischdecke|tovaglia|toalha de mesa
blanket|textile|blanket|Wolldecke;Decke|coperta|cobertor
backpack|textile|backpack;fabric bag;handbag|Rucksack;Handtasche;Stoffbeutel|zaino;borsa|mochila;bolsa|reuse
hat|textile|hat;cap;scarf|Mütze;Hut;Schal|cappello;sciarpa|chapéu;boné;cachecol|reuse
belt|textile|belt;tie|Gürtel;Krawatte|cintura;cravatta|cinto;gravata|reuse
battery|battery|battery;batteries;dry cell|Batterie;Batterien|pila;pile;batteria|pilha;pilhas;bateria
aa-battery|battery|AA battery;AAA battery;alkaline battery|AA Batterie;AAA Batterie;Alkaline Batterie|pila stilo;pila ministilo;pila alcalina|pilha AA;pilha AAA;pilha alcalina;pilha palito
button-cell|battery|button cell;coin battery;watch battery|Knopfzelle;Uhrenbatterie|pila a bottone;pila dell'orologio|bateria de relógio;pilha botão
nine-volt|battery|9 volt battery;block battery|9 Volt Block;Blockbatterie|pila 9 volt;pila rettangolare|bateria 9 volts
rechargeable|battery|rechargeable battery;NiMH battery|Akku;Akkus;wiederaufladbare Batterie|pila ricaricabile;batteria ricaricabile|pilha recarregável;bateria recarregável
lithium-battery|battery|lithium battery;lithium ion battery;swollen battery;damaged battery|Lithiumbatterie;Lithium Ionen Akku;Lithium Akku;aufgeblähter Akku;defekter Akku|batteria al litio;pila al litio;batteria gonfia;batteria danneggiata|bateria de lítio;bateria estufada;bateria danificada|bigBattery
phone-battery|battery|phone battery|Handyakku|batteria del cellulare|bateria de celular|bigBattery
laptop-battery|battery|laptop battery|Laptopakku;Notebookakku|batteria del portatile|bateria de notebook|bigBattery
tool-battery|battery|power tool battery;drill battery|Werkzeugakku;Akkuschrauber Akku|batteria del trapano|bateria de furadeira|bigBattery
ebike-battery|battery|e-bike battery;scooter battery|E-Bike Akku;Pedelec Akku|batteria della bici elettrica|bateria de bicicleta elétrica|bigBattery
car-battery|battery|car battery;lead acid battery;motorbike battery|Autobatterie;Bleiakku;Motorradbatterie|batteria dell'auto;batteria al piombo|bateria de carro;bateria automotiva|bigBattery
power-bank|battery|power bank;portable charger|Powerbank;Zusatzakku|power bank;caricatore portatile|carregador portátil;power bank|bigBattery
phone|electronics|mobile phone;smartphone;cell phone;phone|Handy;Smartphone;Mobiltelefon|cellulare;telefonino;smartphone|celular;telemóvel;smartphone
landline|electronics|landline phone;cordless phone|Festnetztelefon;Schnurlostelefon|telefono fisso;cordless|telefone fixo;telefone sem fio
tablet|electronics|tablet;e-reader|Tablet;E-Book-Reader|tablet;lettore di ebook|tablet;leitor digital
laptop|electronics|laptop;notebook computer|Laptop;Notebook|computer portatile;portatile;laptop|notebook;laptop;computador portátil
computer|electronics|computer;desktop PC|Computer;PC;Rechner|computer;PC fisso|computador;PC
monitor|electronics|monitor;computer screen|Monitor;Bildschirm|monitor;schermo|monitor;tela de computador
television|electronics|television;TV|Fernseher;Fernsehgerät|televisore;televisione;TV|televisão;televisor;TV|appliance
keyboard|electronics|keyboard;computer mouse;mouse|Tastatur;Computermaus;Maus|tastiera;mouse|teclado;mouse
printer|electronics|printer;scanner|Drucker;Scanner|stampante;scanner|impressora;scanner
router|electronics|router;modem|Router;Modem|router;modem|roteador;modem
cable|electronics|cable;charging cable;USB cable;extension cord|Kabel;Ladekabel;USB Kabel;Verlängerungskabel|cavo;cavetto di ricarica;prolunga|cabo;fio;cabo USB;extensão elétrica
charger|electronics|charger;phone charger;power adapter|Ladegerät;Netzteil|caricabatterie;alimentatore|carregador;fonte de energia
headphones|electronics|headphones;earphones;earbuds;airpods|Kopfhörer;Ohrhörer;AirPods|cuffie;auricolari;airpods|fones de ouvido;fone de ouvido;airpods
speaker|electronics|loudspeaker;bluetooth speaker|Lautsprecher;Bluetooth Box|altoparlante;cassa bluetooth|caixa de som;alto-falante
radio|electronics|radio|Radio|radio|rádio
camera|electronics|camera;digital camera|Kamera;Digitalkamera|fotocamera;macchina fotografica|câmera;máquina fotográfica
game-console|electronics|games console;game controller|Spielkonsole;Controller|console;joystick|videogame;controle de videogame
remote|electronics|remote control|Fernbedienung|telecomando|controle remoto
usb-stick|electronics|USB stick;memory card;hard drive|USB Stick;Speicherkarte;Festplatte|chiavetta USB;scheda di memoria;disco rigido|pen drive;cartão de memória;HD
circuit-board|electronics|circuit board|Platine;Leiterplatte|scheda elettronica|placa de circuito
watch|electronics|smartwatch;digital watch;electric watch|Smartwatch;Digitaluhr;Armbanduhr|orologio;smartwatch|relógio;smartwatch
clock|electronics|alarm clock;clock|Wecker;Uhr;Wanduhr|sveglia;orologio da parete|despertador;relógio de parede
calculator|electronics|calculator|Taschenrechner|calcolatrice|calculadora
toaster|electronics|toaster|Toaster|tostapane|torradeira
kettle|electronics|electric kettle;kettle|Wasserkocher|bollitore elettrico;bollitore|chaleira elétrica
coffee-machine|electronics|coffee machine|Kaffeemaschine|macchina del caffè|cafeteira elétrica;máquina de café
microwave|electronics|microwave oven;microwave|Mikrowelle|forno a microonde;microonde|micro-ondas;forno de micro-ondas|appliance
blender|electronics|blender;mixer;food processor|Mixer;Pürierstab;Küchenmaschine|frullatore;mixer;robot da cucina|liquidificador;batedeira
hair-dryer|electronics|hair dryer;hair straightener|Föhn;Fön;Haartrockner;Glätteisen|asciugacapelli;phon;piastra per capelli|secador de cabelo;chapinha
iron|electronics|clothes iron;electric iron|Bügeleisen|ferro da stiro|ferro de passar
vacuum-cleaner|electronics|vacuum cleaner|Staubsauger|aspirapolvere|aspirador de pó|appliance
washing-machine|electronics|washing machine;dishwasher;dryer|Waschmaschine;Spülmaschine;Trockner|lavatrice;lavastoviglie;asciugatrice|máquina de lavar;lava-louças;secadora|appliance
fridge|electronics|fridge;refrigerator;freezer|Kühlschrank;Gefrierschrank;Gefriertruhe|frigorifero;frigo;congelatore|geladeira;frigorífico;congelador|appliance
air-conditioner|electronics|air conditioner;electric heater;fan|Klimagerät;Heizlüfter;Ventilator|condizionatore;stufetta elettrica;ventilatore|ar condicionado;aquecedor elétrico;ventilador|appliance
stove|electronics|electric stove;oven;hotplate|Elektroherd;Backofen;Herdplatte|forno elettrico;piano cottura|fogão elétrico;forno elétrico|appliance
electric-toothbrush|electronics|electric toothbrush;electric shaver|elektrische Zahnbürste;Elektrorasierer|spazzolino elettrico;rasoio elettrico|escova de dentes elétrica;barbeador elétrico
power-tool|electronics|power tool;electric drill|Bohrmaschine;Akkuschrauber;Elektrowerkzeug|trapano;utensile elettrico|furadeira;parafusadeira
lawn-mower|electronics|electric lawn mower|elektrischer Rasenmäher|tosaerba elettrico;tagliaerba|cortador de grama elétrico|appliance
electric-toy|electronics|electronic toy;battery toy;toy with batteries|elektrisches Spielzeug;batteriebetriebenes Spielzeug|giocattolo elettronico;giocattolo a pile|brinquedo eletrônico;brinquedo a pilha||battery
scale|electronics|electronic scale;bathroom scale|Digitalwaage;Personenwaage|bilancia elettronica;bilancia|balança eletrônica;balança
thermometer|electronics|digital thermometer|digitales Thermometer;Fieberthermometer digital|termometro digitale|termômetro digital
smoke-detector|electronics|smoke detector;smoke alarm|Rauchmelder|rilevatore di fumo|detector de fumaça|askFirst
vape|electronics|e-cigarette;vape;disposable vape|E-Zigarette;Vape;Einweg-Vape|sigaretta elettronica;svapo|cigarro eletrônico;vape|builtIn
musical-card|electronics|musical greeting card;light up card|Musikgrußkarte|biglietto musicale|cartão musical
led-bulb|electronics|LED bulb;LED lamp|LED Lampe;LED Birne|lampadina LED;lampada LED|lâmpada LED
energy-bulb|electronics|energy saving bulb;compact fluorescent bulb|Energiesparlampe;Sparlampe|lampadina a risparmio energetico;lampada a basso consumo|lâmpada econômica;lâmpada fluorescente compacta|mercury
light-bulb|electronics|light bulb;bulb;lamp bulb|Glühbirne;Leuchtmittel;Birne;Lampenbirne|lampadina|lâmpada
lamp|electronics|lamp;desk lamp;torch;flashlight|Lampe;Schreibtischlampe;Taschenlampe|lampada;abat-jour;torcia|luminária;abajur;lanterna
fairy-lights|electronics|fairy lights;christmas lights;LED strip|Lichterkette;LED Streifen|lucine di natale;catena di luci;striscia LED|pisca-pisca;fita de LED
incandescent-bulb|residual|incandescent bulb;filament bulb|klassische Glühlampe;Glühfadenlampe|lampadina a incandescenza|lâmpada incandescente
halogen-bulb|residual|halogen bulb|Halogenlampe;Halogenbirne|lampadina alogena|lâmpada halógena
fluorescent-tube|hazardous|fluorescent tube;neon tube;fluorescent lamp|Leuchtstoffröhre;Neonröhre|tubo al neon;neon;tubo fluorescente|lâmpada fluorescente tubular;lâmpada fluorescente;lâmpada de tubo|mercury
paint|hazardous|paint;paint can;tin of paint;leftover paint;wall paint|Farbe;Farbeimer;Farbdose;Wandfarbe;Farbreste|vernice;pittura;barattolo di vernice;latta di vernice;tinta murale|tinta;lata de tinta;balde de tinta;sobra de tinta
varnish|hazardous|varnish;lacquer;wood stain|Lack;Lasur;Holzschutzmittel|smalto;lacca per legno;impregnante|verniz;esmalte sintético
spray-paint|hazardous|spray paint;paint spray can|Sprühfarbe;Lackspray|vernice spray;bomboletta di vernice|tinta spray;lata de tinta spray
glue|hazardous|glue;adhesive;super glue|Klebstoff;Kleber;Sekundenkleber|colla;attaccatutto;adesivo sigillante|cola;supercola;adesivo instantâneo
silicone|hazardous|silicone cartridge;sealant tube|Silikonkartusche;Bauschaum;Dichtmasse|cartuccia di silicone;schiuma poliuretanica|tubo de silicone;espuma expansiva
solvent|hazardous|solvent;solvents;solvent bottle|Lösungsmittel;Lösemittel|solvente;solventi|solvente;solventes
thinner|hazardous|paint thinner;thinner|Verdünner;Farbverdünner;Nitroverdünnung|diluente;diluente nitro|thinner;diluente de tinta
white-spirit|hazardous|white spirit;mineral spirits;white spirit bottle|Terpentinersatz;Testbenzin|acquaragia;acqua ragia|aguarrás
turpentine|hazardous|turpentine|Terpentin|trementina;essenza di trementina|terebintina
brush-cleaner|hazardous|brush cleaner;paint stripper|Pinselreiniger;Abbeizer|pulisci pennelli;sverniciatore|removedor de tinta
acetone|hazardous|acetone;nail polish remover|Aceton;Nagellackentferner|acetone;solvente per unghie;levasmalto|acetona;removedor de esmalte
nail-polish|hazardous|nail polish;nail varnish|Nagellack|smalto per unghie|esmalte de unha
petrol|hazardous|petrol;gasoline;diesel;fuel|Benzin;Diesel;Kraftstoff|benzina;gasolio;carburante|gasolina;óleo diesel;combustível
lighter-fluid|hazardous|lighter fluid;firelighter liquid|Feuerzeugbenzin;Grillanzünder flüssig|benzina per accendini;liquido accendifuoco|fluido de isqueiro;acendedor líquido
alcohol-fuel|hazardous|methylated spirit;denatured alcohol;rubbing alcohol|Brennspiritus;Spiritus|alcool denaturato|álcool combustível;álcool isopropílico
motor-oil|hazardous|motor oil;engine oil;oil can;lubricant|Motoröl;Altöl;Schmieröl;Ölkanister|olio motore;olio esausto;lubrificante|óleo de motor;óleo lubrificante;óleo queimado
brake-fluid|hazardous|brake fluid|Bremsflüssigkeit|liquido dei freni|fluido de freio
antifreeze|hazardous|antifreeze;coolant|Frostschutzmittel;Kühlflüssigkeit|antigelo;liquido del radiatore|anticongelante;líquido de arrefecimento
oil-filter|hazardous|oil filter|Ölfilter|filtro dell'olio|filtro de óleo
oily-rag|hazardous|oily rag;solvent soaked rag|ölverschmierter Lappen;öliger Lappen|straccio unto d'olio motore;straccio con solvente|estopa suja de óleo
cooking-oil|hazardous|cooking oil;used cooking oil;frying oil;oil|Speiseöl;Frittierfett;Bratfett;altes Öl|olio da cucina;olio di frittura;olio|óleo de cozinha;óleo usado;óleo de fritura;óleo|oil
bleach|hazardous|bleach;bleach bottle|Bleichmittel;Chlorbleiche;Chlorreiniger|candeggina;varechina;flacone di candeggina|água sanitária;alvejante;cloro
drain-cleaner|hazardous|drain cleaner;drain unblocker|Rohrreiniger;Abflussreiniger|sturalavandini;disgorgante|desentupidor químico;soda cáustica
oven-cleaner|hazardous|oven cleaner|Backofenreiniger|pulitore per forno|limpa forno
cleaner|hazardous|cleaning chemicals;cleaner;household cleaner|Reinigungsmittel;Putzmittel;Reiniger|detergente chimico;prodotti per la pulizia|produto de limpeza;produtos químicos de limpeza
toilet-cleaner|hazardous|toilet cleaner|WC Reiniger|disincrostante per WC;detergente WC|limpador de vaso sanitário
disinfectant|hazardous|disinfectant|Desinfektionsmittel|disinfettante|desinfetante
descaler|hazardous|descaler;acid|Entkalker;Säure|anticalcare;acido|removedor de calcário;ácido
pool-chlorine|hazardous|pool chemicals;pool chlorine|Poolchemie;Poolchlor;Chlor|cloro per piscina|cloro de piscina
chemicals|hazardous|chemicals;unknown chemical;poison|Chemikalien;Gift|sostanze chimiche;prodotto chimico;veleno|químicos;produto químico;veneno
pesticide|hazardous|pesticide;insecticide;bug spray|Pflanzenschutzmittel;Insektizid;Insektenspray|pesticida;insetticida|pesticida;inseticida
weed-killer|hazardous|weed killer;herbicide|Unkrautvernichter;Herbizid|diserbante;erbicida|herbicida;mata-mato
rat-poison|hazardous|rat poison;ant poison|Rattengift;Ameisengift|veleno per topi;topicida|raticida;veneno de rato
fertiliser|hazardous|chemical fertiliser;fertilizer|Kunstdünger;Dünger|concime chimico;fertilizzante|adubo químico;fertilizante
photo-chemicals|hazardous|photo chemicals|Fotochemikalien|prodotti chimici fotografici|químicos fotográficos
medicine|hazardous|medicine;medicines;expired medication;drugs;medicine bottle|Medikamente;Arznei;Medizin;abgelaufene Medikamente|farmaci;medicinali;medicine scadute|remédios;medicamentos;remédio vencido|pharmacy
pills|hazardous|pills;tablets;capsules|Tabletten;Pillen|pastiglie;compresse;pillole|comprimidos;pílulas|pharmacy
cough-syrup|hazardous|cough syrup;liquid medicine|Hustensaft;flüssige Medizin|sciroppo|xarope|pharmacy
ointment|hazardous|medical ointment;eye drops|Salbe;Augentropfen|pomata;collirio|pomada;colírio|pharmacy
syringe|hazardous|syringe;needle;lancet|Spritze;Nadel;Kanüle;Lanzette|siringa;ago|seringa;agulha|sharp
mercury-thermometer|hazardous|mercury thermometer;mercury|Quecksilberthermometer;Quecksilber|termometro a mercurio;mercurio|termômetro de mercúrio;mercúrio|mercury
toner|hazardous|toner cartridge;ink cartridge;printer cartridge;printer ink;printer toner|Tonerkartusche;Druckerpatrone;Tintenpatrone;Druckertinte|cartuccia della stampante;toner;inchiostro per stampante;inchiostro stampante|cartucho de tinta;toner;tinta de impressora
asbestos|hazardous|asbestos;fibre cement|Asbest;Eternit|amianto;eternit|amianto|askFirst
spray-can|hazardous|spray can;aerosol;aerosol can;spray|Spraydose;Sprühdose;Spray|bomboletta spray;bomboletta;spray|spray;lata de aerossol;aerossol
deodorant-spray|hazardous|deodorant spray;deodorant can|Deospray;Deodorant|deodorante spray|desodorante spray;desodorante aerossol
hair-dye|hazardous|hair dye;hair colour;hair color|Haarfarbe;Haarfärbemittel|tinta per capelli;tintura per capelli|tintura de cabelo;tinta de cabelo
hair-spray|hazardous|hair spray|Haarspray|lacca per capelli;lacca|laquê;spray de cabelo
gas-cylinder|hazardous|gas cylinder;gas bottle;propane bottle;butane bottle;gas canister|Gasflasche;Gaskartusche;Propanflasche;Gasbehälter|bombola del gas;bombola di gas;bombola GPL|botijão de gás;cilindro de gás;bujão de gás|askFirst
camping-gas|hazardous|camping gas cartridge;gas cartridge|Campinggas Kartusche|cartuccia di gas da campeggio;bomboletta di gas|cartucho de gás de camping;refil de gás|askFirst
co2-cylinder|hazardous|CO2 cylinder;soda maker cylinder|CO2 Zylinder;Sodastream Zylinder|cilindro di CO2;bombola del gasatore|cilindro de CO2|askFirst
nitrous|hazardous|cream charger;laughing gas cylinder;nitrous oxide|Sahnekapsel;Lachgasflasche|bomboletta di protossido di azoto|cápsula de óxido nitroso|askFirst
helium|hazardous|helium canister;balloon gas|Heliumflasche;Ballongas|bombola di elio|cilindro de hélio|askFirst
fire-extinguisher|hazardous|fire extinguisher|Feuerlöscher|estintore|extintor de incêndio|askFirst
lighter|hazardous|lighter;gas lighter|Feuerzeug|accendino|isqueiro
fireworks|hazardous|fireworks;firecrackers;flare|Feuerwerk;Böller;Silvesterraketen|fuochi d'artificio;petardi;botti|fogos de artifício;rojão|askFirst
matches|residual|used matches|abgebrannte Streichhölzer|fiammiferi usati|fósforos queimados
hole-punch|residual|stapler;hole punch|Tacker;Locher;Hefter|cucitrice;spillatrice|grampeador|scrap
paper-clips|metal|metal staples;paper clips|Büroklammern;Heftklammern|graffette;punti metallici|clipes;grampos
vacuum-pack|wrapper|vacuum packaging|Vakuumverpackung|confezione sottovuoto|embalagem a vácuo
meal-pouch|wrapper|baby food pouch;squeeze pouch|Quetschie;Quetschbeutel|busta di frutta frullata|sachê de papinha
popcorn-bag|residual|popcorn bag|Popcorntüte|sacchetto dei popcorn|saco de pipoca
butter-paper|wrapper|butter wrapper|Butterpapier|carta del burro|papel de manteiga da embalagem
liquid-soap-refill|plastic|refill pouch|Nachfüllbeutel|busta di ricarica|refil de plástico
crate|plastic|bottle crate|Getränkekiste;Bierkasten|cassa delle bottiglie|engradado
fruit-crate|cardboard|fruit box cardboard|Obstkarton;Obststeige Pappe|cassetta di cartone della frutta|caixa de frutas de papelão
wooden-crate|residual|wooden crate|Holzkiste;Obstkiste Holz|cassetta di legno|caixote de madeira|bulky
mop-head|residual|mop head|Wischbezug|panno del mocio|refil de esfregão
lint-roller|residual|lint roller|Fusselroller|rullo levapelucchi|rolo tira pelos
contact-lens|residual|contact lenses|Kontaktlinsen|lenti a contatto|lentes de contato
nail-file|residual|nail file;nail clipper|Nagelfeile;Nagelknipser|limetta;tagliaunghie|lixa de unha;cortador de unha
comb|residual|comb;hair brush|Kamm;Haarbürste|pettine;spazzola per capelli|pente;escova de cabelo
lipstick|residual|lipstick;mascara;makeup|Lippenstift;Wimperntusche;Schminke|rossetto;mascara;trucco|batom;rímel;maquiagem
balloon|residual|balloon|Luftballon|palloncino|balão;bexiga
party-popper|residual|confetti;streamers|Konfetti;Luftschlangen|coriandoli;stelle filanti|confete;serpentina
christmas-bauble|residual|christmas bauble;tinsel|Christbaumkugel;Lametta|pallina di natale;festoni|bola de natal;enfeite de natal
skis|residual|skis;bicycle;sports equipment|Ski;Fahrrad;Sportgerät|sci;bicicletta;attrezzo sportivo|esqui;bicicleta;equipamento esportivo|bulky
tyre|hazardous|car tyre;tire|Autoreifen;Reifen|pneumatico;gomma dell'auto|pneu|askFirst
paint-brush|residual|used paint brush;paint roller|Pinsel;Farbroller|pennello;rullo da pittura|pincel;rolo de pintura
glue-stick|residual|glue stick|Klebestift|colla stick|cola bastão
`;

    const ITEMS = Object.freeze(TABLE.trim().split('\n').map(line => {
        const [id, kind, en, de, it, pt, note, parts] = line.split('|');
        const names = text => Object.freeze(text.split(';'));
        return Object.freeze({
            id,
            category: kind.replace(/[!?$]/g, ''),
            contaminated: /[!?]/.test(kind), // what the model would report
            dirty: kind.includes('!'),
            deposit: kind.includes('$'),
            names: Object.freeze({ en: names(en), de: names(de), it: names(it), pt: names(pt) }),
            note: note || null,
            parts: Object.freeze(parts ? parts.split(',') : [])
        });
    }));

    const api = { ITEMS, ITEM_NOTES: NOTES };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
