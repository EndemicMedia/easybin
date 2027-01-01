# Held-out photos

**Never tune on this set.** It measures how the prompt does on photos it was not written for. Do not change the prompt,
the word list in `next/core/parse.js` or a label because of a result here. If a photo has been used for tuning, move it to `tests/gold`.

44 labels in `manifest.json`, 26 photos in `images/`. `npm run eval` scores them apart from the gold set and skips photos that are missing.

## Licence of the photos in this folder

The 26 photos `off-*` and `opf-*` are from Open Food Facts and Open Products Facts, by their contributors, under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Change made: resized to 768 px on the long side and saved again as JPEG, without EXIF.
**These files stay under CC BY-SA 3.0**, whatever licence the rest of the repository has. `manifest.json` names the product page,
the original photo, the licence and the change for each one. Brands and labels in the photos belong to their owners.

## Photos that are not here

The 18 `taco-*` entries are from TACO (http://tacodataset.org). The TACO paper says CC BY 4.0, but the copy we used names no licence,
so only the label, id and source are kept (`"committed": false`).

## Fields

`category`, `deposit`, `accept` (other right answers) as in the gold set. `kind`: what the model should add (`drink-bottle`, `cleaner`, `aerosol`).
`view`: how the photo was taken.

## Last run

`results.json`, 2027-01-01, all 44 photos, one request each: right bin 42/44 in us, de, it and br; kind 8/8;
no dangerous item in a household bin without a question; median 4.2 s.
The same prompt called the toilet cleaner "plastic" in 4 of 4 tries; `kind` is what kept it out of the household bin.

Two later runs with the final prompt (2027-01-01, only the 26 photos that are here): right category 24 and 25, right bin 25 or 26 of 26
in each of 21 countries, no dangerous item in a household bin without a question. `opf-batt-2` was called a fuse both times.
