# Safety notes of the typed search: what supports them

The notes in `next/search/items.js`. Read on 2027-01-01. Each quote was found, word for word, in the page as fetched
that day. A source backs a note only for the countries named; the app shows the same note in every country, so the
texts were reworded where countries differ. Nobody who wrote this has approved it: it needs a second reader.

## `empty` (perfume bottle, empty cleaner or bleach bottle, empty spray or cream can)

Reworded. "Empty containers go to recycling" is not true everywhere, so the note now also says that some places want
empty chemical containers at hazardous waste.

| Holds for | Source | Quote |
|---|---|---|
| Germany | [Umweltbundesamt, FAQ Verpackungen](https://www.umweltbundesamt.de/themen/abfall-ressourcen/produktverantwortung-in-der-abfallwirtschaft/verpackungen/fragen-antworten-verpackungen-verpackungsabfaelle) | "Sofern Verpackungen nicht restentleert sind" … "d.h. grundsätzlich im Restmüll, bei schadstoffhaltigen Füllgütern im Sondermüll." |
| Netherlands: empty ones may go with packaging | [Milieu Centraal, klein chemisch afval](https://www.milieucentraal.nl/minder-afval/afval-scheiden/klein-chemisch-afval-kca/) | "Lege plastic verpakkingen van klein chemisch afval (bijvoorbeeld lege flessen van terpentine, wasbenzine en kwastreiniger) mogen in de zak met plastic verpakkingen. Ze moeten wel goed leeg zijn" |
| France: empty ones may **not** | [ecologie.gouv.fr, déchets chimiques](https://www.ecologie.gouv.fr/je-veux-savoir-faire-mes-dechets-chimiques) | "Qu’ils soient vides, souillés ou avec un reste de contenu, vos déchets chimiques doivent être déposés en déchèterie ou dans un point de collecte" |
| Belgium: not in PMD with a hazard pictogram | [Fost Plus, PMD](https://www.betersorteren.be/sorteren/zo-sorteer-je-correct-pmd) | "Verpakkingen met minstens één van deze pictogrammen" (listed under "Wat mag niet bij PMD?") |
| United States | [US EPA, household hazardous waste](https://www.epa.gov/hw/household-hazardous-waste-hhw) | "even empty containers of HHW can pose hazards because of the residual chemicals that might remain" |

Not checked: the other countries.

## `bigBattery` (car, e-bike, laptop, phone and tool batteries, power bank, swollen battery)

Reworded. "Keep it outside" is only supported for a battery that had fire or smoke damage, so it is gone.

| Holds for | Source | Quote |
|---|---|---|
| Australia | [B-cycle, FAQ](https://bcycle.com.au/resources/faqs/) | "Please do not bring these batteries to a B-cycle Drop off point, or throw them in your household rubbish or recycling bins." and "Instead, place the battery in a fire-resistant container, such as a non-airtight glass container. Contact your local council or transfer station" |
| Australian Capital Territory | [ACT Emergency Services Agency](https://esa.act.gov.au/be-emergency-ready/lithium-ion-batteries) | "Never charge a damaged battery." |
| Western Australia (why "outside" was dropped) | [DFES](https://dfes.wa.gov.au/hazard-information/fire-in-the-home/lithium-ion-batteries) | "Keep fire or smoke-damaged batteries outside in a well-ventilated area" |
| Austria (take it to a seller: vehicle batteries) | [oesterreich.gv.at, Problemstoffe](https://www.oesterreich.gv.at/de/themen/bauen_und_wohnen/abfall/problemstoffe) | "Jeder, der derartige Batterien verkauft" (… must take them back free of charge) |

The damaged-battery advice rests on Australian sources only. No European or American official page with the same
advice was read.

## `builtIn` (vape)

Kept. United States: [US EPA](https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables): "Do NOT put them in the
trash or municipal recycling bins." (said of lithium-ion batteries and the products that contain them).

## `mercury` (fluorescent tube, energy saving bulb, mercury thermometer)

Kept.

- United States: [US EPA, broken bulbs](https://www.epa.gov/cfl/cleaning-broken-cfl): "contain a small amount of mercury
  sealed within the glass tubing. When a bulb breaks in your home, some of this mercury may be released as mercury vapor."
- Germany: [Umweltbundesamt, kaputte Lampen](https://www.umweltbundesamt.de/service/uba-fragen/wohin-kaputten-lampen):
  "Gasentladungslampen enthalten Quecksilber."

## `oil` (cooking oil)

Kept. United States: [Clemson Extension](https://hgic.clemson.edu/kitchen-fats-oils-and-grease-pour-it-cap-it-cool-it-trash-it/):
"Never pour cooking oils or grease down the drain!" and "Instead, can or bottle your kitchen grease, allow it to cool,
and then seal and dispose of at a local recycling center or in your household trash."

## `sharp` (razor, razor blades, syringe)

Text kept; **removed from cutlery and from incandescent and halogen bulbs**, for which no source was found. Their bin
step "Wrap anything sharp or broken" still shows where a country has it. Cutlery now carries the `scrap` note.

- Austria, syringes and needles: [oesterreich.gv.at](https://www.oesterreich.gv.at/de/themen/bauen_und_wohnen/abfall/problemstoffe):
  "Spritzen und Nadeln müssen in stichfesten, fest verschlossenen Behältern abgegeben werden."
- Calgary, razors: [City of Calgary](https://www.calgary.ca/waste/what-goes-where/shaving-razor-blades.html): "Package
  unusable or broken razors safely by putting the pieces into a puncture-resistant, non-breakable, sealed container"

## `pharmacy` (medicine, pills, syrup, ointment)

Reworded. "Many pharmacies take back old medicines" and "never flush" are not true everywhere.

| Holds for | Source | Quote |
|---|---|---|
| Germany | [arzneimittelentsorgung.de (DECHEMA)](https://arzneimittelentsorgung.de/) | "Arzneimittel niemals über Toilette oder Spüle entsorgen." and "Ein Teil der Apotheken bietet die Rücknahme von Medikamenten auf freiwilliger Basis an." |
| United States: a few must be flushed | [FDA](https://www.fda.gov/drugs/safe-disposal-medicines/disposal-unused-medicines-what-you-should-know) | "If your medicine is on the FDA flush list, your next best option is to immediately flush these potentially dangerous medicines down the toilet." |

## `askFirst` (gas cylinders, extinguisher, asbestos, fireworks, tyre, smoke detector …)

Reworded: "often the seller takes it back" became "some things the seller or supplier takes back".

- Devon: [gas bottles](https://www.devon.gov.uk/wasteandrecycling/recycling-centres/gas-bottles): "Cylinders remain the
  property of the gas company and should be returned to a local dealer of the company owning the cylinder."
- Nottinghamshire: [fire extinguishers](https://www.nottinghamshire.gov.uk/waste-and-recycling/recycling-and-disposing-of-waste/recycling-centre-a-to-z/fire-extinguishers):
  "Fire extinguishers larger than 2kg" (… are not accepted from households)

No source was read for asbestos, fireworks, tyres or smoke detectors in particular.
