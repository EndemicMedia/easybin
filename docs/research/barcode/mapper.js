/** Open Food Facts packaging data -> the parts a person has in the hand, each with the categories it could be.
 *  Silent rather than wrong: any large part without a usable material means no answer. */
const MATERIAL = [
  [/pap-8\d|8\d-c-pap|c-pap|tetra|brik|composite|multilayer|elopak|combibloc/, 'composite'],
  [/glass|verre|vetro|vidrio|(^|[:-])glas|7[0-2]-gl/, 'glass'],
  [/alumin|steel|metal|tinplate|tin-plated|acier|acero|acciaio|(4[01]-(fe|alu))/, 'metal'],
  [/corrugated|cardboard|paperboard|carton|karton|cartone|pappe|pap-2[01]|2[01]-pap/, 'cardboard'],
  [/paper|papier|(^|:)carta|papel|pap-22|22-pap/, 'paper'],
  [/plasti|kunststoff|(^|[:-])(r?pet|hdpe|ldpe|lldpe|pvc|pe-hd|pe-ld|pp|ps|pe)([:-]|$)|polyprop|polyeth|polystyr/, 'plastic']
];
const MINOR = /(^|[:-])(cap|lid|seal|label|straw|cork|fastener|spoon|fork|cutlery|tie|clip|ring|handle|stopper|sheet|string|tag|etiquet\w*|opercul\w*|couvercle|bouchon|deckel|etikett|tappo|tapa|tapon|overwrap|separator|absorber|insert)([:-]|$)/;
const SOFT = /bag|pouch|sachet|wrapper|packet|envelope|film|net|flow|doypack|beutel|tute|busta|bolsa|envoltorio|folie/;
const RIGID = /bottle|can($|[:-])|jar|box|tray|pot|tub|cup|jug|flask|container|canister|case|punnet|basket|dish|bowl|bucket|tin($|[:-])/;
const BRICK = /brick|tetra|brik|gable/;
const SLEEVE = /sleeve/;
const DRINK = /en:(waters|sodas|beers|juices-and-nectars|fruit-juices|energy-drinks|soft-drinks|carbonated-drinks|iced-teas|sweetened-beverages|unsweetened-beverages|artificially-sweetened-beverages|plant-based-beverages|milks|dairy-drinks)(,|$)/;
const NOT_READY = /preparations|instant|powder|to-be-diluted|syrups|dehydrated|dried|tea-bags|coffees|lemon-juice|condiments|creams/;
const SPRAY = /spray|aerosol|whipped|chantilly|schlagsahne|spruh|sprüh/;
const key = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const materialOf = t => (MATERIAL.find(([p]) => p.test(t)) || [])[1] || null;

function fromProduct(product) {
  const cats = (product.categories_tags || []).filter(c => !/foods-and-beverages|beverages-and-beverages/.test(c)).join(',');
  const words = key([cats, product.product_name, product.packaging].join(' '));
  if (SPRAY.test(words)) return null;
  const ready = DRINK.test(cats) && !NOT_READY.test(cats);
  const large = (product.packagings || []).map(p => {
    const shape = key(p.shape).replace(/^..:unknown$/, ''), text = key(p.material), material = materialOf(text);
    return { shape, material, units: p.number_of_units || 0, soft: SOFT.test(shape), brick: BRICK.test(shape) || /tetra|brik|elopak|combibloc/.test(text),
      known: SOFT.test(shape) || RIGID.test(shape) || SLEEVE.test(shape) || BRICK.test(shape), outer: /^(cardboard|paper)$/.test(material || '') && /box|sleeve|envelope|case/.test(shape) };
  }).filter(p => (p.known || p.material) && !MINOR.test(p.shape) && !(SLEEVE.test(p.shape) && !/cardboard|paper/.test(p.material || '')));
  const vague = p => !p.brick && (!p.material || p.material === 'composite');
  const box = large.some(p => p.outer);
  const parts = [];
  for (const p of large) {
    let could;
    if (p.brick) could = ['carton'];
    else if (vague(p)) {
      // the box around it, or the same bag listed twice, answers for it
      if (box || (/^..:film$/.test(p.shape) && large.some(o => !vague(o) && o.units < 2 && !/tray/.test(o.shape)))
        || (p.soft && !p.material && large.some(o => o !== p && o.soft && !vague(o)))) continue;
      return null;
    } else if (!p.known) {
      // what is it? perhaps only a lid or a label
      if (p.material === 'paper' || large.some(o => o.known || o.material !== p.material)) return null;
      could = p.material === 'plastic' && !ready ? ['plastic', 'wrapper'] : [p.material];
    } else if (p.soft && p.material === 'plastic') could = ['wrapper'];
    else if (p.soft && p.material === 'metal') could = ['metal', 'wrapper'];
    else if (p.soft && p.material === 'glass') return null;
    else could = [p.material];
    parts.push({ could, units: p.units, outer: p.outer });
  }
  if (!parts.length) return null;
  if (parts.every(p => p.units > 1)) return null;               // what holds them together is not listed
  // the same material twice is one answer; the outer pack comes first
  const seen = new Set(); parts.sort((a, b) => b.outer - a.outer);
  const alcohol = /wines|spirits|liqueurs/.test(cats);
  const out = parts.filter(p => !seen.has(p.could.join()) && seen.add(p.could.join())).map(({ could }) => {
    let deposit = [false];
    if (['glass', 'plastic', 'metal'].includes(could[0]) && /beverage|drink|water|beer|juice|milks/.test(cats))
      deposit = could[0] !== 'glass' ? (ready ? [true] : NOT_READY.test(cats) || alcohol ? [false] : [true, false])
        : alcohol ? [false] : /en:(waters|sodas|beers)(,|$)/.test(cats) ? [true] : [true, false];
    return { could, deposit };
  });
  return out;
}
/** Bins for a country, or null when the answer would depend on something the data does not say. */
function answer(product, country, packs) {
  const parts = fromProduct(product); if (!parts) return null;
  const result = [];
  for (const { could, deposit } of parts) {
    const bins = could.flatMap(category => deposit.map(d => packs.binFor({ category, deposit: d }, country)));
    if (new Set(bins.map(b => b.id)).size > 1) return null;
    result.push({ category: could[0], bin: bins[0].id, ask: Boolean(bins[0].ask) });
  }
  return result[0].ask ? null : result;
}
module.exports = { fromProduct, answer };
