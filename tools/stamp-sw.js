#!/usr/bin/env node
/*
 * Names the offline cache of the new app after its content: writes a hash of every file
 * listed in next/sw.js into that file. Run it after changing one of them:
 *     node tools/stamp-sw.js          write
 *     node tools/stamp-sw.js --check  only say whether it is up to date
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const NEXT = path.join(__dirname, '../next');
const LINE = /const VERSION = 'shell-[0-9a-f]*';/;

const sha = data => crypto.createHash('sha256').update(data).digest('hex');

// './' is the page itself.
const onDisk = file => fs.readFileSync(path.join(NEXT, file === './' ? 'index.html' : file));

/** The offline list of a worker's source. */
const filesOf = source => [...vm.runInNewContext(`${source}\n;FILES`,
    { self: { location: 'http://localhost/next/sw.js', addEventListener() {} }, URL })];

/** The source with the version its files give. The worker computes the same sum. */
function stamp(source, read = onDisk) {
    if (!LINE.test(source)) throw new Error('next/sw.js has no VERSION line');
    const sums = filesOf(source).map(file => `${file} ${sha(read(file))}\n`).join('');
    return source.replace(LINE, `const VERSION = 'shell-${sha(sums).slice(0, 12)}';`);
}

if (require.main === module) {
    const file = path.join(NEXT, 'sw.js');
    const source = fs.readFileSync(file, 'utf8');
    const stamped = stamp(source);
    const version = stamped.match(LINE)[0].split("'")[1];
    if (process.argv.includes('--check')) {
        console.log(stamped === source ? `Up to date: ${version}` : 'next/sw.js is out of date: run node tools/stamp-sw.js');
        process.exitCode = stamped === source ? 0 : 1;
    } else {
        fs.writeFileSync(file, stamped);
        console.log(version);
    }
}

module.exports = { stamp, filesOf, onDisk };
