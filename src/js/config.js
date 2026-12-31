/**
 * EasyBin Application Configuration
 * Centralised configuration for the AI vision analysis prompt and other
 * tuneable settings.  Loaded before app.js via a deferred <script> tag.
 */

const appConfig = {

    /**
     * Where scans are sent. No key is needed: Relay identifies the app by its
     * origin. To enforce a per-user daily limit, deploy proxy/ and put its
     * URL here (see proxy/README.md).
     */
    SCAN_ENDPOINT: 'https://llm.endemicmedia.com/v1/messages',
    SCAN_MODEL: 'deepseek-v4.1-flash',

    /** Scans per day in one browser. */
    FREE_SCANS_PER_DAY: 50,

    /**
     * Whop checkout link for the subscription, and where buyers manage it. The
     * Upgrade button appears once UPGRADE_URL is set; it needs the proxy.
     */
    UPGRADE_URL: '',
    PORTAL_URL: '',

    /**
     * AI vision prompt sent with every scan.
     * Update here to iterate on classification quality without touching
     * the core scan logic in app.js.
     */
    AI_VISION_PROMPT: `Analyze the item(s) in the image for waste sorting purposes based on common recycling rules (consider US, Canadian, British, Australian, German, Italian, and Brazilian variations if possible, but prioritize general rules). Identify the primary item(s). For each item identified, provide:
1.  \`itemName\`: A concise name for the item (e.g., "Plastic Bottle", "Aluminum Can").
2.  \`primaryBin\`: The most likely disposal bin type ('recyclable', 'organic', 'general-waste', 'hazardous').
3.  \`primaryConfidence\`: Confidence score (0.0 to 1.0) for the primaryBin.
4.  \`secondaryBin\`: Next likely bin type.
5.  \`secondaryConfidence\`: Confidence score (0.0 to 1.0) for secondaryBin.
6.  \`material\`: Specific material if identifiable (e.g., 'PET', 'Aluminum', 'Paper', 'Glass', 'Plastic').
7.  \`reasoning\`: Brief explanation for the primaryBin choice.
8.  \`isContaminated\`: Boolean (true/false) indicating likely contamination (e.g., food residue).
9.  \`position\`: Approximate position in image (e.g., 'center', 'top-left').

**IMPORTANT:** Return the response ONLY as a valid JSON object containing a list called "items".
*   If you successfully identify one or more items, list them in the "items" array.
*   **If you cannot confidently identify any item suitable for sorting, return a single item object in the list like this:**
    \`\`\`json
    {
      "items": [
        {
          "itemName": "Identification Failed",
          "primaryBin": "error",
          "primaryConfidence": 0.0,
          "secondaryBin": null,
          "secondaryConfidence": 0.0,
          "material": null,
          "reasoning": "Could not recognize a distinct item clearly enough for sorting. Please try again with a clearer image or different angle.",
          "isContaminated": false,
          "position": "unknown"
        }
      ]
    }
    \`\`\`
*   Do not include any text before or after the JSON object.

Example for a successful identification:
{
  "items": [
    {
      "itemName": "Aluminum Can",
      "primaryBin": "recyclable",
      "primaryConfidence": 0.98,
      "secondaryBin": "general-waste",
      "secondaryConfidence": 0.02,
      "material": "Aluminum",
      "reasoning": "Clean aluminum can, typically recyclable.",
      "isContaminated": false,
      "position": "center"
    }
  ]
}`,

    /** Maximum number of scan history entries to retain in storage. */
    MAX_HISTORY_ITEMS: 30,

    /** IndexedDB database name and schema for image storage. */
    IDB_DB_NAME: 'easybin-history',
    IDB_VERSION: 1,
    IDB_STORE_IMAGES: 'images',
};

if (typeof window !== 'undefined') {
    window.AppConfig = appConfig;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = appConfig;
}
