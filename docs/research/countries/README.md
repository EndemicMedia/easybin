# Country sorting rules (research, not used by the app)

Collected 2026-12-31. Routes marked `unverified` are guesses and must not be shown.
A quote appearing on a page does not prove it fully supports the route.
Hex colours are approximations.

## CH, DK, FI, IE, KR: read on 2027-01-01

These five files hold what the packs in `next/data/countries` use. Every page was opened that day and each quote was
searched in its text (line breaks ignored, also inside Danish PDF lines). Checked by a second reviewer
the same day, see below.
`official` is a public authority; `secondary` is a national recycling body (Swiss Recycle, Rinki, kierratys.info).

- **wasteguide.or.kr** (South Korea) fills its page by script. To read the text without a browser, ask for
  `typeItemHtml.do` instead of `typeItem.do` with the same `searchCnd`.
- **Denmark:** the waste order BEK 810 of 2026-09-22, annex 6, binds every town; VEJ 9793 of 2022 gives the detailed lists.
  The colours are those the order sets for the label on the bin, not for the bin itself. Textile is left without one
  (purple-red, too close to the purple of plastic).
- **Empty spray cans** are hazardous waste in Switzerland, Denmark and Ireland (`kinds.aerosol` in the packs). Only the
  Swiss page says "even empty ones"; the Danish and Irish pages name all spray cans and make no exception. In South
  Korea they go with cans once the gas is out, except pesticide, lacquer and polish; in Finland with metal.
- **Switzerland:** the bag for plastic is regional and paid. French and Italian names are the headings of the same pages
  in those languages; bins without one have only the German name.
- **Could not be opened:** mst.dk (connection refused), tukes.fi and ym.fi (403), citizensinformation.ie and
  weeeireland.ie (403), annex 1 of the Korean guideline on law.go.kr (only its title and dates: in force 2027-01-01).
  No route rests on them.

### Second review, 2027-01-01

Every cited page was opened again and read, not only searched for the quote. All routes are supported. Changed:

- **Ireland:** soiled paper and cardboard go in the brown bin, not general waste (food-waste and pizza-boxes pages).
- **South Korea:** bones, eggshells, nutshells, fruit stones, tea bags and coffee grounds are general waste: the food
  waste page lists them as "not food waste". The metal bin now says which spray cans are hazardous waste.
- **Finland:** coffee bags and pill blisters go in mixed waste. **Switzerland:** pill blisters go in the refuse.
  **Denmark:** wine glasses go with glass, like other drinking glasses.

Supported only in part, and kept:

- **Switzerland, plastic, cartons, wrappers:** the paid bag exists "in many regions", not everywhere; the steps say so.
- **Denmark, wrappers:** the source is about bags with a metal layer; the note sends the others to plastic.
- **South Korea, hazardous waste:** where there is no box the ministry allows sealed waste in the paid bag. The app
  does not say that and sends people to the local office.
- **Switzerland, aluminium coffee capsules** have a container of their own, which the pack does not have.
- **Finland, eggshells and bones:** kierratys.info keeps them out of organic waste, but tells readers to follow local
  rules first. Not in the pack.

**Norway** (not changed here): sortere.no, the source of its metal route, says "Spraybokser i metall leveres som farlig
avfall. De eneste unntakene er spraybokser som har inneholdt mat". Its pack still sends an empty one to metal.
**France:** the ADEME page allows only "aérosols vides non dangereux" in the yellow bin.
