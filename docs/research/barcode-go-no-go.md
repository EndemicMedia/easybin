# Barcode as a free fast path: no-go

Measured on 2027-01-01. Nothing was built.

**Rule set before the work:** ship only if at least 95% of the given answers are right and at least 40% of codes get one.

**Result:** 204 test codes from six countries. 108 got an answer (**52.9%**, passes). 100 of those 108 were right
(**92.6%**, fails; 95% interval 86% to 96%).

It is a narrow no. The first 120 codes alone passed (59 of 61 right, 96.7%), the next 84 did not (41 of 47, 87.2%).
Three of the eight wrong answers can be argued about; if all three are given to the barcode, it is 103 of 108 (95.4%).
A rule that is met only when every doubt is settled in our favour is not met.

## Result per country

| Country | Codes | Got an answer | Right |
|---|---|---|---|
| Germany | 35 | 24 (69%) | 22 |
| France | 34 | 26 (76%) | 26 |
| Italy | 35 | 23 (66%) | 21 |
| England | 32 | 11 (34%) | 10 |
| United States | 33 | 9 (27%) | 9 |
| Spain | 35 | 15 (43%) | 12 |
| **All** | **204** | **108 (52.9%)** | **100 (92.6%)** |

- England and the United States are below 40% on their own. In England our rules name no bin for plastic film, so a bag or
  wrapper gets no answer. In the United States film and hard plastic go to different bins, and often the data does not say which it is.
- France is easy: everything except glass goes into the yellow bin.
- Of 204 codes, 2 were not in the database and 28 had no packaging data.
- The old prototype (`off-packaging.js`), which guesses more, named the right main bin for 133 of 161 answers (83%).
- One lookup took 0.47 s (median), 0.71 s for the slowest 5%. The separate product search was often overloaded (HTTP 503).
- German deposit, checked apart because the sample held almost no drinks: 30 popular drinks (20 were planned), 23 answers, all 23 right.
  These do not count in the figures above. With them it would be 123 of 131, 93.9%.

## The eight wrong answers

| Code | Product | Said | Should be | Why |
|---|---|---|---|---|
| 8076800195057 | Barilla spaghetti, Spain | yellow bin | blue bin | The database calls the cardboard box a "brick"; our mapper took it for a drink carton |
| 8480000125866 | Dark chocolate, Spain | yellow bin | box: blue bin | Only the foil is listed, not the box |
| 8480000180186 | Tuna, pack of cans, Spain | yellow bin | sleeve: blue bin | Only the can is listed, not the cardboard around it |
| 5025125000006 | Sliced bread, England | paper bin, film: ask locally | plastic film: ask locally | The film is listed as "paper and plastic window" |
| 20001049 | Honey, Italy | glass, and a plastic jar | glass | The same jar is listed twice with two materials |
| 8715035110106 | Soy sauce, Italy | glass, and a wrapper | glass | *Arguable:* the listed film may be the seal around the cap |
| 3229820019307 | Oat flakes, Germany | packaging | paper | *Arguable:* looks like paper on the photo, listed as HDPE plastic |
| 5411188125808 | Alpro mango, Germany | paper sleeve and plastic pot | plastic pot | *Arguable:* the recycling label shows no sleeve, the data lists one |

Most of these are gaps or mistakes in the data, which people fill in by hand. Stricter mapping can only help by answering less often.

## How it was measured

- **Codes:** drawn at random from the 500 most scanned products of each country in Open Food Facts, before any packaging
  data was read. Popular products have better data than the average shelf, so the real share of answers is likely lower.
- **Split:** 60 other codes (10 per country) were used to write the mapper. It was then frozen
  (SHA-256 `a8e2c410…c62995cc`) and never changed again.
- **Truth:** the packaging was read from the product photos and recycling labels and written down before the mapper ran on those codes.
  The bin is the one in our own country file (`next/data/countries/`).
- **Right** means: the part that carries the barcode is named with its right bin, and no other named part is missing in
  reality or sent to a wrong bin. Caps, lids, labels and seals do not count. "Ask locally" alone counts as no answer.
- **Second batch:** 61 answers are too few to tell 95% from 89%. So before drawing more, it was written down that the mapper
  stays frozen and both batches decide together. 90 more codes were planned; 6 had already been used, which left 84.
- At most 14 product lookups a minute, with a general User-Agent. No AI request.

**Limits:** one reader (an AI model) judged the photos, and no person has checked them. Some photos show an older pack.
One salt tube (3183280012875, Germany) was counted as right although cardboard tubes with a lining may belong in packaging.
No code was read with a camera, and no reader software was tested. Only food was measured.

## What would be needed for another try

1. Three changes that this test suggests: a cardboard "brick" is a box; no answer when the free text names a box that the
   list lacks; no answer when one shape is listed with two materials.
2. About 200 **new** codes. The codes here can no longer be used for scoring, because they have been seen.
3. Perhaps only countries where it can work. France passed, but with 26 answers that is not proof.
4. The owner's decision about a new outside service: the product number would go to Open Food Facts.

## Files

- `barcode/codes.csv`: every scored code with the parts seen, the answer and the verdict.
- `barcode/mapper.js`: the frozen mapper, for a later try. The app does not load it.

Product data: [Open Food Facts](https://world.openfoodfacts.org), Open Database License (ODbL) 1.0. `codes.csv` is derived from it and stays under ODbL.
