# Second check of the dangerous routes, 2027-01-01

Each page was fetched again and the quote searched in its text. "Nationwide" means: the page speaks of households in
the whole country (England for `gb-eng`). Not yet checked by a second reviewer. The `.json` files next to this one are
the first research and were not rewritten.

| Route | Page | Quote found | Result |
|---|---|---|---|
| at battery, hazardous | oesterreich.gv.at | yes, yes | kept |
| at electronics | elektro-ade.at (producers' body) | yes | kept |
| au battery | was recyclingnearyou.com.au (HTTP 503) | not re-openable | source changed to bcycle.com.au |
| au electronics, hazardous | recyclingnearyou.com.au (HTTP 503) | **not re-checked** | kept unchanged, open |
| be battery | bebat.be | yes | kept, quote now names batteries |
| be electronics | recupel.be (link text in the menu) | yes | kept |
| br battery | gov.br/ibama | yes | kept |
| br electronics | planalto.gov.br, Decreto 10.240/2020 | yes | source added (had none) |
| br hazardous | was CONAMA 275 (a colour code, no duty of households) | yes, says something else | source changed to Lei 12.305 art. 33 (take-back of products whose packaging is hazardous waste) |
| co battery, hazardous | minambiente.gov.co | yes | kept, quote now the answer, not the question |
| co electronics | same | yes | kept |
| de battery, electronics, hazardous | UBA poster | yes (text without layout) | kept |
| es battery, electronics | reducereutilizarecicla.org (Ecoembes) | yes | kept |
| es hazardous | BOE, Ley 7/2022 art. 22.1 | yes | **new** |
| fr battery, electronics | ADEME | yes | kept |
| fr hazardous | ecologie.gouv.fr | yes | **new** |
| gb-eng battery, electronics | gov.uk | yes | kept |
| gb-eng hazardous | gov.uk/hazardous-waste-disposal (page says England and Wales) | yes | **new** |
| it battery | was cdcnpa.it (only says where points are) | yes | source changed to D.Lgs. 152/2006 art. 205 |
| it electronics, hazardous | D.Lgs. 152/2006 art. 205 (normattiva) | yes | source added (had none) |
| nl battery, electronics, hazardous | milieucentraal.nl | yes | kept |
| no battery, electronics, hazardous | sortere.no | yes | kept |
| pt battery, electronics | pontoverde.pt | yes | kept |
| pt hazardous | DL 102-D/2020 art. 31 (copy on madeira.gov.pt, version of 2024-03-26) | yes | **new** |
| se battery, electronics, hazardous | sopor.nu | yes | kept |
| sg battery | nea.gov.sg | yes | kept |
| sg electronics | nea.gov.sg | yes | kept, quote changed: the bins take only ICT devices, batteries and bulbs |
| us battery, electronics, hazardous | epa.gov | yes | kept |
| be, sg hazardous | none | | stay "ask locally" |

## Searched without success

- **Belgium, household hazardous waste.** Search: "Belgique déchets dangereux ménagers collecte officiel belgium.be
  petits déchets dangereux particuliers recyparc" and "environment.brussels déchets chimiques ménagers … Vlaanderen KGA
  … OVAM". Found regional and municipal pages and a non-official guide (ecoconso.be); no national one. Fost Plus says
  what does not belong in PMD, not where it goes.
- **Singapore, household hazardous waste.** Searches on nea.gov.sg and gov.sg for paint, pesticides and household
  chemicals. Found rules for businesses (toxic industrial waste) and company or blog pages; no advice to households.
- **Brazil, drink cartons, textiles, wrappers.** Search on gov.br and cempre.org.br: city pages only.
- **United States, wrappers.** EPA says plastic bags and film "cannot go in your household recycling bin" and names
  store drop-offs. That does not prove "trash" for snack wrappers, so the gap stays.

## Other sources that could not be opened

recyclingnearyou.com.au (503; web.archive.org is blocked here), dcceew.gov.au, productsafety.gov.au, apambiente.pt,
ncsl.org (403).

## Weaker than the rest

- us deposit: a Connecticut page ("one of 10 states"). us carton: Carton Council (industry).
- it wrapper (Corepla), carton (Comieco), cardboard and residual (Comieco): consortia, marked "secondary".
- Seen while checking, outside this work: the quotes of de plastic and wrapper do not match the poster's text exactly
  (a bullet stands between "vor allem aus" and "Kunststoff").

## CO2 figures in `src/js/impact.js`

There is an official source for factors per **weight**: US EPA WARM, e.g.
[Containers, Packaging and Non-Durable Goods, v16, December 2023](https://www.epa.gov/system/files/documents/2023-12/warm_containers_packaging_and_non-durable_goods_materials_v16_dec.pdf)
(the file opens; its tables were not evaluated). It is for the United States and counts per short ton. It gives no
figure per "typical household item": the item weights behind `CO2_KG` would need their own source. As they stand, the
numbers in `impact.js` are not sourced.
