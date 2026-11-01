(function () {
    const validBins = ['recyclable', 'organic', 'general-waste', 'hazardous', 'error'];

    function isValidBinType(binType) {
        return validBins.includes(binType);
    }

    function validateItem(item, index) {
        if (!item || typeof item !== 'object' || !item.primaryBin) {
            throw new Error(`Missing primaryBin at item ${index}`);
        }
        if (!isValidBinType(item.primaryBin)) {
            throw new Error(`Invalid primaryBin "${item.primaryBin}" at item ${index}`);
        }
        if (item.primaryBin !== 'error') {
            if (!Number.isFinite(item.primaryConfidence)) {
                throw new Error(`Invalid or missing primaryConfidence at item ${index}`);
            }
            if (item.primaryConfidence < 0 || item.primaryConfidence > 1) {
                throw new Error(`Invalid primaryConfidence at item ${index}: must be between 0 and 1`);
            }
            if (typeof item.itemName !== 'string' || !item.itemName.trim()) {
                throw new Error(`Invalid or missing itemName at item ${index}`);
            }
        }
        if (item.secondaryConfidence !== undefined && item.secondaryConfidence !== null &&
            (!Number.isFinite(item.secondaryConfidence) || item.secondaryConfidence < 0 || item.secondaryConfidence > 1)) {
            throw new Error(`Invalid secondaryConfidence at item ${index}: must be between 0 and 1 or null`);
        }
    }

    function parseAIResponse(response) {
        if (response && typeof response === 'object' && Array.isArray(response.items)) {
            response.items.forEach(validateItem);
            return response;
        }
        const content = typeof response === 'string'
            ? response
            : response?.content ?? response?.text ?? response?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
            throw new Error('Invalid response: missing text content');
        }
        const markdown = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
        let parsed;
        try {
            parsed = JSON.parse(markdown ? markdown[1] : content.trim());
        } catch (error) {
            throw new Error(`Failed to parse AI response: ${error.message}`);
        }
        if (!parsed || !Array.isArray(parsed.items)) {
            throw new Error('Invalid response structure: missing items array');
        }
        parsed.items.forEach(validateItem);
        return parsed;
    }

    const parser = { parseAIResponse, validateItem, isValidBinType };
    if (typeof window !== 'undefined') window.AIResponseParser = parser;
    if (typeof module !== 'undefined' && module.exports) module.exports = parser;
})();
