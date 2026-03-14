require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;

app.use(cors());
app.use(express.json());

// Serve all static frontend files from the same directory
app.use(express.static(path.join(__dirname)));

// Multer: store uploads in memory (no disk writes)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 } // 20MB max
});

// ─── POST /api/verify ─────────────────────────────────────────────────────────
// Accepts a file, sends to Claude claude-opus-4-5 for forensic analysis,
// returns a JSON result with score(0-100), verdict, desc, and 8 layer findings.
app.post('/api/verify', upload.single('media'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded.' });
        }

        // Resolve correct MIME type
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        let mediaType = req.file.mimetype;
        if (!allowedTypes.includes(mediaType)) {
            // Fallback to jpeg for unsupported types (e.g., video/mp4 — Claude can't analyze video directly)
            return res.status(400).json({ error: `File type '${mediaType}' is not supported for analysis. Please upload a JPG, PNG, GIF, or WEBP image.` });
        }

        const base64Image = req.file.buffer.toString('base64');

        // Initialize Anthropic client
        if (!API_KEY || API_KEY === 'your_anthropic_api_key_here') {
            return res.status(500).json({ error: 'Anthropic API key not configured. Please add it to the .env file.' });
        }

        const client = new Anthropic({ apiKey: API_KEY });

        console.log(`[VeritasAI] Analyzing: ${req.file.originalname} (${(req.file.size / 1024).toFixed(1)} KB)`);

        const message = await client.messages.create({
            model: 'claude-opus-4-5',
            max_tokens: 1024,
            messages: [
                {
                    role: 'user',
                    content: [
                        {
                            type: 'image',
                            source: {
                                type: 'base64',
                                media_type: mediaType,
                                data: base64Image
                            }
                        },
                        {
                            type: 'text',
                            text: `You are an expert forensic AI analyst specializing in deepfake detection and image manipulation.
Carefully analyze this image using 8 forensic layers.

Return ONLY a valid JSON object (no markdown, no explanation, just raw JSON) in this exact format:
{
  "score": <integer between 0 and 100. 0 = definitely authentic. 100 = definitely AI-generated or manipulated>,
  "verdict": "<exactly one of: Authentic | Suspicious | Likely Fake | AI Generated>",
  "desc": "<2 sentences: first states the verdict with key evidence, second gives a recommendation>",
  "layers": [
    "<Layer 1 — Pixel Artifact: specific finding>",
    "<Layer 2 — Facial Boundary: specific finding>",
    "<Layer 3 — Lighting Coherence: specific finding>",
    "<Layer 4 — Compression Signature: specific finding>",
    "<Layer 5 — AI Generation Pattern: specific finding>",
    "<Layer 6 — Deepfake Neural Fingerprint: specific finding>",
    "<Layer 7 — Shadow & Reflection: specific finding>",
    "<Layer 8 — Metadata Integrity: specific finding>"
  ]
}

Score thresholds: 0-30 = Authentic, 31-60 = Suspicious, 61-85 = Likely Fake, 86-100 = AI Generated.
Be specific, forensic, and precise in each layer finding.`
                        }
                    ]
                }
            ]
        });

        // Parse JSON from Claude's response
        const rawText = message.content[0].text.trim();
        let result;
        try {
            result = JSON.parse(rawText);
        } catch (parseErr) {
            // Try to extract JSON from the response if it has surrounding text
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                result = JSON.parse(jsonMatch[0]);
            } else {
                throw new Error('Could not parse AI response as JSON');
            }
        }

        // Validate and clamp score
        result.score = Math.max(0, Math.min(100, parseInt(result.score) || 0));

        console.log(`[VeritasAI] Score: ${result.score} | Verdict: ${result.verdict}`);
        res.json(result);

    } catch (err) {
        console.error('[VeritasAI] Error:', err.message);
        res.status(500).json({ error: err.message || 'Internal server error during analysis.' });
    }
});

// Catch-all: serve index.html for any other route
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════╗');
    console.log('║       VeritasAI Backend Ready        ║');
    console.log(`║   Open: http://localhost:${PORT}         ║`);
    console.log('╚══════════════════════════════════════╝');
    console.log('');
    if (!API_KEY || API_KEY === 'your_anthropic_api_key_here') {
        console.warn('⚠️  WARNING: ANTHROPIC_API_KEY is not set in .env');
    }
});
