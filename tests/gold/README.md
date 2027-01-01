# Gold-standard waste photo set

55 real photos in `images/`, described by `manifest.json`. Each file is a JPEG, max 768 px on the long side, quality 80, EXIF stripped.

**Target not met:** the set has 5 photos for each of 11 categories. `carton` and `hazardous` have **0** photos, so the set is not yet a full 60.

## Counts per category

| category   | count | sources |
|------------|------:|---------|
| paper      | 5 | TrashNet (MIT) |
| cardboard  | 5 | TrashNet (MIT) |
| glass      | 5 | TrashNet (MIT) |
| plastic    | 5 | TrashNet (MIT) |
| metal      | 5 | TrashNet (MIT) |
| residual   | 5 | TrashNet "trash" class (MIT) |
| battery    | 5 | viola77data/recycling-dataset (Apache-2.0) |
| electronics| 5 | GIZ e-waste dataset with YOLO labels (CC BY 4.0) |
| organic    | 5 | Garbage_Classification_YOLO, "biological" class (MIT, HF copy) |
| textile    | 5 | Garbage_Classification_YOLO, "clothes" class (MIT, HF copy) |
| unknown    | 5 | faiqaaijaz2212/hands_images (MIT per HF; see caveat) |
| carton     | 0 | not found |
| hazardous  | 0 | not found |

## Sources and attribution

- **TrashNet**, by Gary Thung and Mindy Yang, MIT licence. Taken from the Hugging Face copy https://huggingface.co/datasets/garythung/trashnet (`dataset-resized.zip`). Upstream: https://github.com/garythung/trashnet. The images are the authors' own photos.
- **viola77data/recycling-dataset**, Apache-2.0. https://huggingface.co/datasets/viola77data/recycling-dataset. Batteries from the `batteries/` folder.
- **GIZ Data Lab, e-waste dataset with YOLO labels**, CC BY 4.0. https://huggingface.co/datasets/GIZ/e-waste-dataset-yolo-labels. Photos from scrapyards in Ghana, collected October 2025. Used for electronics. Labels checked: the photos show single classes in the e-waste classes used.
- **khoaliamle/Garbage_Classification_YOLO**, MIT (as stated on the HF card). https://huggingface.co/datasets/khoaliamle/Garbage_Classification_YOLO. Used for `organic` (biological folder) and `textile` (clothes folder). The card says only "Sall-ee Project"; the upstream source and its licence are not verified.
- **faiqaaijaz2212/hands_images**, MIT (as stated on the HF card). https://huggingface.co/datasets/faiqaaijaz2212/hands_images. Used for `unknown` (hand only).

## Caveats

- **Hands (`unknown-01` to `unknown-05`):** the licence is what the uploader states. The original photos may be stock or generated, and the origin is not verified. Replace them if a verified source is available.
- **Garbage_Classification_YOLO (`organic`, `textile`):** the licence is the uploader's MIT statement. The upstream dataset was not checked. Its `organic` photos are stock food pictures, not bin or waste-stream scenes.
- **Deposit flags** (`deposit: true`) are a best guess for beverage bottles and cans (German Pfand). Please confirm them.
- **`contaminated`** is `false` throughout. No photo was checked for food soiling.
- **Carton and hazardous** have no photos: Wikimedia Commons and Openverse returned HTTP 429 throughout. The TACO litter dataset (Hugging Face copy `RandyHuynh5815/TACO-Waste-Recognition`) has carton and aerosol classes, but its copy declares no licence and the upstream site was unreachable, so none were included.

## Doubtful labels (reviewed visually)

- `plastic-02`: clear flat fragments; could be acrylic rather than plastic packaging.
- `glass-03`: a stemmed drinking glass, not a bottle.
- `electronics-05`: a compressor unit; hard to read at this size.
- `electronics-02`: many computer units on shelves, so not a single object.
- `organic-02`: a halved white-and-brown root or fruit; the species is unclear.
- `residual-01`, `residual-02`: multilayer snack wrappers. Counted as residual, not plastic.
- `unknown-*`: hand only, but stock-style photos. Viewed for content only, not checked for origin.

## Method

Downloads were made one batch at a time, slowly, with a generic user agent. TrashNet's resized archive was fetched once. Commons and Openverse returned HTTP 429 for the whole session, so no Commons photos are in the set. Each image was viewed after resizing; `manifest.json` lists the file, category, flags, description, source page, licence and author for every image.

## Notes

- The `organic`, `textile` and `unknown` photos are not committed: their licence
  is only stated by the uploader. Their source pages are in `manifest.json`.
- There are no drink-carton or hazardous-waste photos yet.
- `results.json` is the last run of `npm run eval` (2027-01-01) on the 40 photos
  that are in the repository: right bin us 40/40, de 39/40, it 40/40, br 40/40,
  median 3.8 s. The prompt was tuned against this set and some labels were
  corrected, so expect less on new photos. `heldout/` has photos it was not
  tuned on: 42/44 in the same four countries.
- `cardboard-02` shows clear film on cardboard, so its label accepts both.
- Two later runs (also 2027-01-01, 33 of the 40 photos, to save requests): right category 31 and 32, right bin 30 to 33
  and 32 to 33 depending on the country. `glass-02` misses in both where bottles have a deposit; its label is a guess.
