#!/usr/bin/env node
/**
 * Turns a country research file into a country pack.
 *
 *   node tools/convert-country.js research/SG.json [more.json] [--out next/data/countries]
 *
 * Without --out nothing is written, it only reports. The result is a draft: a second person
 * opens every source before it is published (the wording chosen here is the generic one).
 *
 * Research file:
 *   code, languages, checked, varies_by_municipality, level (optional, can only lower ours)
 *   bins     [{ id, name_local, name_local_seen_in_source, color, color_source, kind }]
 *   routes   { category: { bin, evidence: "official" | "secondary" | "unverified", source, quote, note } }
 *   kinds    { "drink-bottle": { bin, evidence, source, quote } }, optional: plastic drink bottles collected apart
 *            { "aerosol": ... } likewise, only where even an empty spray can is hazardous waste
 *   deposit  { exists, bin, applies_to, evidence, source, quote }
 *
 * What happens to a route:
 *   official or secondary, with source and quote   kept
 *   official or secondary, source or quote missing the whole country is refused
 *   unverified, or without a bin                   left out, the app then says "ask locally"
 * Level: A when nothing varies by town and every source is official, B otherwise,
 * C (batteries, electronics and hazardous waste only) when too few materials are left for B.
 */
const fs = require('fs');
const path = require('path');
const { CATEGORIES, DANGEROUS, SOILABLE, PALETTE } = require('../next/core/packs.js');
const { validatePack, readPhrases, CORE } = require('./validate-packs.js');

const DEPOSIT_CATEGORIES = ['glass', 'plastic', 'metal', 'carton'];
const isText = value => typeof value === 'string' && value.trim() !== '';

// Researchers note the colour by name or with our own hex value.
const COLOURS = { '#FFFFFF': 'white', gray: 'grey', ...Object.fromEntries(Object.entries(PALETTE).map(([name, [hex]]) => [hex, name])) };
function colourName(value) {
    const name = String(value).trim();
    if (Object.keys(PALETTE).includes(name.toLowerCase())) return name.toLowerCase();
    return COLOURS[name.toUpperCase()] || COLOURS[name.toLowerCase()] || null;
}

/** Generic wording for a bin, from what goes into it. */
function wording(categories, kind) {
    const all = (...list) => categories.length > 0 && categories.every(category => list.includes(category));
    const any = (...list) => categories.some(category => list.includes(category));

    if (all(...DANGEROUS)) {
        const steps = ['step.neverHousehold'];
        let concept = 'bin.takeBack';
        if (all('battery')) { concept = 'bin.battery'; steps.push('step.batteryPoint'); }
        else if (all('electronics')) { concept = 'bin.electronics'; steps.push('step.electronicsPoint'); }
        else if (all('hazardous')) { concept = 'bin.hazardous'; steps.push('step.takeBack'); }
        else steps.push('step.takeBack');
        if (any('battery')) steps.push('step.tapeTerminals');
        if (any('electronics')) steps.push('step.wipeData');
        if (any('hazardous')) steps.push('step.keepClosed');
        return { concept, steps };
    }
    if (any('residual')) return { concept: 'bin.residual', steps: ['step.wrapSharp'] };
    if (all('organic')) return { concept: 'bin.organic', steps: ['step.noPlasticBags'] };
    if (all('textile')) return { concept: 'bin.textile', steps: ['step.donateClean'] };

    const steps = [];
    if (any('glass', 'plastic', 'metal', 'carton', 'wrapper')) steps.push('step.empty');
    if (any('paper', 'cardboard')) steps.push('step.flatten');
    if (!steps.length) return null;
    // The first set that holds everything in the bin.
    const [concept] = [
        ['bin.paper', 'paper'],
        ['bin.cardboard', 'cardboard'],
        [kind === 'drop' ? 'bin.glassContainer' : 'bin.glass', 'glass'],
        ['bin.metal', 'metal'],
        ['bin.carton', 'carton'],
        ['bin.wrapper', 'wrapper'],
        ['bin.paperCardboard', 'paper', 'cardboard', 'carton'],
        ['bin.plastic', 'plastic', 'wrapper'],
        ['bin.plasticMetal', 'plastic', 'metal', 'wrapper'],
        ['bin.packaging', 'plastic', 'metal', 'wrapper', 'carton'],
        ['bin.containers', 'glass', 'plastic', 'metal', 'wrapper', 'carton'],
        ['bin.recycling', ...CATEGORIES]
    ].find(([, ...list]) => all(...list));
    return { concept, steps };
}

/** Time zones of a country from the system's time zone files, when it has them. */
function timeZonesOf(code) {
    try {
        return fs.readFileSync('/usr/share/zoneinfo/zone.tab', 'utf8').split('\n').map(line => line.split('\t'))
            .filter(([country]) => country === code.slice(0, 2).toUpperCase()).map(([, , zone]) => zone.trim());
    } catch (_) {
        return [];
    }
}

/**
 * @returns {{ pack: object|null, errors: string[], warnings: string[] }} pack is null when the country is refused
 */
function convertCountry(research, { phrases, today, timeZones } = {}) {
    const errors = [];
    const warnings = [];
    const refuse = () => ({ pack: null, errors, warnings });
    if (!research || !isText(research.code) || !Array.isArray(research.bins) || !research.routes || typeof research.routes !== 'object') {
        errors.push('needs code, bins and routes');
        return refuse();
    }
    const id = research.code.toLowerCase();

    const sources = [];
    const sourceId = url => {
        let source = sources.find(entry => entry.url === url);
        if (!source) {
            let publisher = url;
            try { publisher = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { /* the validator reports it */ }
            source = { id: `s${sources.length + 1}`, url, publisher, supports: [] };
            sources.push(source);
        }
        return source.id;
    };

    // Which claims can stand
    const usable = (claim, name) => {
        if (!claim || typeof claim !== 'object') { errors.push(`${name}: not an object`); return false; }
        if (claim.evidence === 'unverified') { warnings.push(`${name}: unverified, left out`); return false; }
        if (!['official', 'secondary'].includes(claim.evidence)) { errors.push(`${name}: evidence must be official, secondary or unverified`); return false; }
        if (!isText(claim.source)) errors.push(`${name}: no source`);
        if (!isText(claim.quote)) errors.push(`${name}: no quote`);
        return isText(claim.source) && isText(claim.quote);
    };
    let kept = {};
    for (const [category, route] of Object.entries(research.routes)) {
        if (!CATEGORIES.includes(category) || category === 'unknown') errors.push(`routes: unknown category "${category}"`);
        else if (route && !route.bin) warnings.push(`${category}: no bin given, left out`);
        else if (usable(route, category)) kept[category] = route;
    }
    const keptKinds = {};
    for (const [kind, route] of Object.entries(research.kinds || {})) {
        if (route && !route.bin) warnings.push(`${kind}: no bin given, left out`);
        else if (usable(route, kind)) keptKinds[kind] = route;
    }
    if (errors.length) return refuse();

    // Level
    const missing = CORE.filter(category => !kept[category]);
    let level = missing.length ? 'C' : research.varies_by_municipality === false ? 'A' : 'B';
    if (missing.length) warnings.push(`level C because sources are missing for ${missing.join(', ')}; find them to reach B`);
    if (['A', 'B', 'C'].includes(research.level) && research.level > level) level = research.level;

    let deposit = null;
    if (level !== 'C' && research.deposit && research.deposit.exists === true && usable(research.deposit, 'deposit')) deposit = research.deposit;
    if (errors.length) return refuse();
    const kinds = level === 'C' ? {} : Object.fromEntries(Object.entries(keptKinds).map(([kind, { bin }]) => [kind, bin]));
    if (level === 'A' && [...Object.values(kept), ...Object.values(keptKinds), ...(deposit ? [deposit] : [])].some(claim => claim.evidence !== 'official')) {
        level = 'B';
        warnings.push('level B, not A: some sources are not official');
    }
    if (level === 'C') {
        kept = Object.fromEntries(Object.entries(kept).filter(([category]) => DANGEROUS.includes(category)));
        if (!Object.keys(kept).length) {
            errors.push(`too few sourced routes: ${missing.join(', ')} missing, and nothing for batteries, electronics or hazardous waste`);
            return refuse();
        }
    }

    const routes = {};
    const evidence = {};
    const prove = (claim, name) => {
        const source = sourceId(claim.source.trim());
        sources.find(entry => entry.id === source).supports.push(name);
        evidence[name] = { source, kind: claim.evidence, quote: claim.quote.trim() };
    };
    for (const category of CATEGORIES) {
        if (!kept[category]) continue;
        routes[category] = kept[category].bin;
        if (kept[category].fallback) warnings.push(`${category}: the fallback "${kept[category].fallback}" is not in the pack, check the wording`);
        prove(kept[category], category);
    }
    for (const kind of Object.keys(kinds)) prove(keptKinds[kind], kind);

    // Bins
    const languages = Array.isArray(research.languages) ? research.languages : [];
    const bins = [];
    for (const bin of research.bins) {
        const isDeposit = deposit && deposit.bin === bin.id;
        const categories = Object.keys(routes).filter(category => routes[category] === bin.id);
        const isKind = Object.values(kinds).includes(bin.id);
        if (isKind && !categories.length) warnings.push(`bin ${bin.id}: only for ${Object.keys(kinds).join(', ')}, check the wording`);
        const words = categories.length ? wording(categories, bin.kind) : isKind ? wording(['plastic'], bin.kind) : isDeposit ? { concept: 'bin.deposit', steps: ['step.returnToShop', 'step.doNotCrush'] } : null;
        if (!words) {
            warnings.push(categories.length ? `bin ${bin.id}: no wording for ${categories.join(', ')}` : `bin ${bin.id}: nothing leads to it, left out`);
            continue;
        }
        let color = null;
        if (bin.color) {
            color = isText(bin.color_source) ? colourName(bin.color) : null;
            if (!color) warnings.push(`bin ${bin.id}: colour ${bin.color} ${isText(bin.color_source) ? 'is not in the palette' : 'has no source'}, left out`);
        }
        const result = { id: bin.id, kind: bin.kind, color };
        if (color) {
            result.colorSource = sourceId(bin.color_source.trim());
            const { supports } = sources.find(source => source.id === result.colorSource);
            if (!supports.includes('color')) supports.push('color');
        }
        Object.assign(result, { concept: words.concept, steps: words.steps, note: null });
        if (bin.name_local_seen_in_source === true && isText(bin.name_local) && languages.length) result.printed = { [languages[0]]: bin.name_local.trim() };
        else warnings.push(`bin ${bin.id}: local name "${bin.name_local}" was not seen in a source, left out`);
        bins.push(result);
    }

    const pack = {
        id, version: 1, level, checked: research.checked, localLanguages: languages,
        timeZones: timeZones || timeZonesOf(research.code), sources, bins, routes
    };
    if (level !== 'C') pack.soiled = Object.fromEntries(SOILABLE.filter(category => routes[category]).map(category => [category, routes.residual]));
    if (Object.keys(kinds).length) pack.kinds = kinds;
    if (deposit) {
        const categories = (deposit.applies_to || []).filter(category => DEPOSIT_CATEGORIES.includes(category) && routes[category]);
        if (categories.length) {
            pack.deposit = deposit.bin ? { categories, bin: deposit.bin } : { categories, step: 'step.depositCheck' };
            prove(deposit, 'deposit');
        } else {
            warnings.push('deposit: does not say what it applies to, left out');
        }
    }
    if (level !== 'C' && research.varies_by_municipality !== false) pack.varies = Object.keys(routes).filter(category => !DANGEROUS.includes(category));
    pack.evidence = evidence;

    const checked = validatePack(pack, { phrases: phrases || readPhrases(), ...(today ? { today } : {}) });
    errors.push(...checked.errors);
    warnings.push(...checked.warnings);
    return errors.length ? refuse() : { pack, errors, warnings };
}

function main(args) {
    const outAt = args.indexOf('--out');
    const out = outAt === -1 ? null : args[outAt + 1];
    const files = args.filter((arg, i) => outAt === -1 || (i !== outAt && i !== outAt + 1));
    if (!files.length || (outAt !== -1 && !out)) {
        console.error('Usage: node tools/convert-country.js research.json [more.json] [--out folder]');
        return 2;
    }
    let refused = 0;
    for (const file of files) {
        const research = JSON.parse(fs.readFileSync(file, 'utf8'));
        const { pack, errors, warnings } = convertCountry(research);
        console.log(pack ? `level ${pack.level}  ${pack.id}` : `REFUSED  ${path.basename(file)}`);
        for (const error of errors) console.log(`       error: ${error}`);
        for (const warning of warnings) console.log(`       note:  ${warning}`);
        for (const [category, route] of Object.entries(research.routes || {})) {
            if (route && isText(route.note)) console.log(`       check: ${category}: ${route.note}`);
        }
        if (!pack) refused++;
        else if (out) {
            const target = path.join(out, `${pack.id}.json`);
            // A pack may have been corrected by hand since.
            if (fs.existsSync(target)) { console.log(`       error: ${target} exists, not overwritten`); refused++; }
            else fs.writeFileSync(target, `${JSON.stringify(pack, null, 2)}\n`);
        }
    }
    return refused ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { convertCountry };
