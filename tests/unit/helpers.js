const parser = require('../../src/js/ai-response-parser');

function createMockAIResponse(item) {
    return JSON.stringify({ items: [item] });
}

module.exports = { ...parser, createMockAIResponse };
