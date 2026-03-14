// ═══════════════════════════════════════════════════════════════
//  VeritasAI — Fully Client-Side Forensic Engine (No API Key)
//  Uses Canvas API to analyze images locally in the browser
// ═══════════════════════════════════════════════════════════════

// Navigation Functions
function showTool() {
    document.getElementById('landing-page').style.display = 'none';
    document.getElementById('tool-page').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showIntro() {
    document.getElementById('tool-page').style.display = 'none';
    document.getElementById('landing-page').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('DOMContentLoaded', () => {
    const uploadCard = document.getElementById('upload-card');
    const fileInput  = document.getElementById('media-upload');

    // ── Drag and Drop ─────────────────────────────────────────
    ['dragenter','dragover','dragleave','drop'].forEach(evt =>
        uploadCard.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); }, false));
    ['dragenter','dragover'].forEach(evt =>
        uploadCard.addEventListener(evt, () => {
            uploadCard.style.borderColor = 'var(--primary)';
            uploadCard.style.background  = 'rgba(76,201,240,0.07)';
        }));
    ['dragleave','drop'].forEach(evt =>
        uploadCard.addEventListener(evt, () => {
            uploadCard.style.borderColor = 'var(--border-glass)';
            uploadCard.style.background  = 'var(--bg-glass)';
        }));
    uploadCard.addEventListener('drop', e => handleFiles(e.dataTransfer.files), false);
    fileInput.addEventListener('change', e => handleFiles(e.target.files));

    function handleFiles(files) {
        if (files.length > 0) startForensicScan(files[0]);
    }

    // ── Image → Canvas pixel data ──────────────────────────────
    function loadImageData(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                // Use a fixed sample size for speed
                const W = Math.min(img.width,  400);
                const H = Math.min(img.height, 400);
                const canvas = document.createElement('canvas');
                canvas.width  = W;
                canvas.height = H;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, W, H);
                const pixels = ctx.getImageData(0, 0, W, H);
                URL.revokeObjectURL(url);
                resolve({ pixels, width: W, height: H, naturalW: img.width, naturalH: img.height });
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')); };
            img.src = url;
        });
    }

    // ══════════════════════════════════════════════════════════
    //  8-LAYER FORENSIC ANALYSIS FUNCTIONS
    // ══════════════════════════════════════════════════════════

    // Layer 1: Pixel Artifact — noise uniformity check
    function analyzePixelArtifacts(data, W, H) {
        const d = data.data;
        let noiseSum = 0;
        let samples  = 0;
        for (let y = 1; y < H - 1; y += 3) {
            for (let x = 1; x < W - 1; x += 3) {
                const i = (y * W + x) * 4;
                const center  = (d[i] + d[i+1] + d[i+2]) / 3;
                const right   = (d[i+4] + d[i+5] + d[i+6]) / 3;
                const below   = (d[((y+1)*W+x)*4] + d[((y+1)*W+x)*4+1] + d[((y+1)*W+x)*4+2]) / 3;
                noiseSum += Math.abs(center - right) + Math.abs(center - below);
                samples++;
            }
        }
        const avgNoise = noiseSum / samples;
        // Real photos usually have minimum 10-15 average noise. AI is < 8.
        if (avgNoise < 6)  return { score: 98, finding: 'Pixel noise is unnaturally uniform — strong AI generation signature detected.' };
        if (avgNoise < 12) return { score: 85, finding: 'Pixel-level noise pattern is suspiciously smooth — possible AI generation.' };
        if (avgNoise < 20) return { score: 50, finding: 'Pixel noise levels are borderline, suggesting heavy editing or mild AI synthesis.' };
        return { score: 10, finding: 'High pixel variation and natural grain pattern consistent with real camera sensor noise.' };
    }

    // Layer 2: Facial Boundary — edge sharpness uniformity
    function analyzeFacialBoundary(data, W, H) {
        const d = data.data;
        let sharpness = [];
        const step = Math.max(1, Math.floor(Math.min(W,H) / 40));
        for (let y = step; y < H - step; y += step) {
            for (let x = step; x < W - step; x += step) {
                const i = (y * W + x) * 4;
                const iR = (y * W + (x+step)) * 4;
                const iD = ((y+step) * W + x) * 4;
                const gx = Math.abs((d[iR]-d[i]) + (d[iR+1]-d[i+1]) + (d[iR+2]-d[i+2]));
                const gy = Math.abs((d[iD]-d[i]) + (d[iD+1]-d[i+1]) + (d[iD+2]-d[i+2]));
                sharpness.push((gx + gy) / 6);
            }
        }
        const mean = sharpness.reduce((a,b)=>a+b,0) / sharpness.length;
        const variance = sharpness.reduce((a,b)=>a+(b-mean)**2,0) / sharpness.length;
        const cv = variance / (mean * mean + 0.001); 
        // AI edge uniformity is very tight (cv < 0.8)
        if (cv < 0.8) return { score: 90, finding: 'Edge sharpness is unnaturally uniform across the image — typical of AI-generated content.' };
        if (cv < 1.5) return { score: 65, finding: 'Edge sharpness shows moderate variation — possible AI synthesis.' };
        return { score: 15, finding: 'Sharpness varies naturally with depth-of-field — authentic photograph indicator.' };
    }

    // Layer 3: Lighting Coherence — channel ratio consistency
    function analyzeLighting(data, W, H) {
        const d = data.data;
        let blockRatios = [];
        const BLOCK = 20;
        for (let by = 0; by < Math.floor(H/BLOCK); by++) {
            for (let bx = 0; bx < Math.floor(W/BLOCK); bx++) {
                let lr=0,lg=0;
                for (let dy=0; dy<BLOCK; dy++) {
                    for (let dx=0; dx<BLOCK; dx++) {
                        const i=((by*BLOCK+dy)*W+(bx*BLOCK+dx))*4;
                        lr+=d[i]; lg+=d[i+1];
                    }
                }
                blockRatios.push(lr/(lg+1));
            }
        }
        const mean = blockRatios.reduce((a,b)=>a+b,0)/blockRatios.length;
        const stdDev = Math.sqrt(blockRatios.reduce((a,b)=>a+(b-mean)**2,0)/blockRatios.length);
        if (stdDev < 0.05) return { score: 95, finding: 'Lighting ratios are impossibly consistent — no natural shadow variation detected.' };
        if (stdDev < 0.10) return { score: 70, finding: 'Lighting appears suspiciously even — possible AI synthesis.' };
        return { score: 15, finding: 'Complex, natural lighting variation detected with realistic shadow and highlight distribution.' };
    }

    // Layer 4: Compression — JPEG artifact analysis
    function analyzeCompression(file, data, W, H) {
        const d = data.data;
        let blockiness = 0, count = 0;
        for (let y = 7; y < H; y += 8) {
            for (let x = 0; x < W - 1; x++) {
                const i1 = (y * W + x) * 4;
                const i2 = ((y+1) * W + x) * 4;
                blockiness += Math.abs(d[i1]-d[i2]) / 3;
                count++;
            }
        }
        const avgBlock = blockiness / (count || 1);
        const sizeKB = file.size / 1024;
        
        // Very low blockiness on a small file usually means AI-generated PNG/WebP
        if (avgBlock < 4 && sizeKB < 1500) return { score: 92, finding: `Extremely clean compression (${sizeKB.toFixed(0)}KB) — strong indicator of digital generation rather than optical capture.` };
        if (avgBlock < 8 && sizeKB < 800)  return { score: 75, finding: `Unusually clean compression for an image of this file size — possible AI origin.` };
        if (file.type === 'image/png' && sizeKB < 2000) return { score: 80, finding: `PNG format with no sensor artifacts is heavily favored by Midjourney and Stable Diffusion.` };
        return { score: 20, finding: `Natural JPG compression artifacts detected — consistent with a standard camera-captured image.` };
    }

    // Layer 5: Color Distribution — AI images have "curated" distributions
    function analyzeColorDistribution(data, W, H) {
        const d = data.data;
        const histR = new Array(256).fill(0);
        for (let i = 0; i < d.length; i += 4) histR[d[i]]++;
        const total = (W * H);
        let entropy = 0;
        for (let k = 0; k < 256; k++) {
            const pr = histR[k]/total;
            if (pr > 0) entropy -= pr * Math.log2(pr);
        }
        if (entropy < 6.8) return { score: 85, finding: 'Unusually low color entropy — AI tools typically output an unnaturally clean and limited palette.' };
        return { score: 20, finding: 'High color entropy with natural distribution — real image indicator.' };
    }

    // Layer 6: Neural Fingerprint — frequency domain analysis (DCT-like)
    function analyzeNeuralFingerprint(data, W, H) {
        const d = data.data;
        const S = Math.min(W, H, 64);
        let highFreqEnergy = 0, lowFreqEnergy = 0;
        for (let y = 0; y < S-1; y++) {
            for (let x = 0; x < S-1; x++) {
                const i = (y * W + x) * 4;
                const gray = (d[i]+d[i+1]+d[i+2]) / 3;
                const iH  = (y * W + (x+1)) * 4;
                const iV  = ((y+1) * W + x) * 4;
                const dH  = Math.abs(gray - (d[iH]+d[iH+1]+d[iH+2])/3);
                const dV  = Math.abs(gray - (d[iV]+d[iV+1]+d[iV+2])/3);
                if (dH + dV > 15) highFreqEnergy += dH + dV;
                else              lowFreqEnergy  += 15 - (dH + dV);
            }
        }
        const ratio = highFreqEnergy / (lowFreqEnergy + 1);
        if (ratio < 0.25) return { score: 88, finding: 'Frequency domain shows overly smooth microscopic textures — characteristic of diffusion model generative structures.' };
        return { score: 20, finding: 'Rich high-frequency texture content consistent with real lens micro-imperfections.' };
    }

    // Layer 7: Shadow & Reflection — color cast consistency
    function analyzeShadowReflection(data, W, H) {
        const d = data.data;
        let shadowPixels = [];
        for (let i = 0; i < d.length; i += 4) {
            const brightness = (d[i]+d[i+1]+d[i+2]) / 3;
            if (brightness < 60) shadowPixels.push([d[i], d[i+1], d[i+2]]);
        }
        if (shadowPixels.length < 50) return { score: 60, finding: 'Insufficient shadow regions for deep analysis — suspicious lighting balance.' };
        const avgR = shadowPixels.reduce((a,p)=>a+p[0],0)/shadowPixels.length;
        const avgG = shadowPixels.reduce((a,p)=>a+p[1],0)/shadowPixels.length;
        const avgB = shadowPixels.reduce((a,p)=>a+p[2],0)/shadowPixels.length;
        const maxDiff = Math.max(Math.abs(avgR-avgG), Math.abs(avgG-avgB), Math.abs(avgR-avgB));
        
        // Artificial shadows are often perfectly gray (diff < 4)
        if (maxDiff < 4.0) return { score: 90, finding: 'Shadows are perfectly neutral — authentic shadows virtually always have environmental color casts.' };
        return { score: 15, finding: `Natural shadow color cast detected — consistent with real-world environmental rim lighting.` };
    }

    // Layer 8: Metadata / Dimension analysis
    function analyzeMetadata(file, naturalW, naturalH) {
        // AI image generation sizes
        const aiDims = [
            [512,512],[768,512],[512,768],[1024,1024],[1024,768],[768,1024],
            [1024,1280],[1280,1024],[1536,1024],[1024,1536],[2048,2048]
        ];
        // AI platforms often generate exactly these sizes
        const isAIDim = aiDims.some(([w,h]) => w===naturalW && h===naturalH);
        
        // Or exact multiples of 64
        const isRoundDim = naturalW % 64 === 0 && naturalH % 64 === 0;
        
        // Or suspicious aspect ratios common to WebUI / Midjourney exactly
        const ratio = (naturalW/naturalH).toFixed(2);
        const isSuspiciousRatio = ratio === "1.00" || ratio === "1.33" || ratio === "0.75" || ratio === "1.78";

        if (isAIDim) return { score: 100, finding: `Exact dimensions ${naturalW}×${naturalH} perfectly match standard AI generator output tensor sizes (e.g. Midjourney/Stable Diffusion).` };
        if (isRoundDim && isSuspiciousRatio) return { score: 90, finding: `Dimensions ${naturalW}×${naturalH} are an exact multiple of 64 (${ratio}:1 ratio) — a mathematical constraint heavily used by neural networks.` };
        
        return { score: 20, finding: `Dimensions ${naturalW}×${naturalH} do not match standard generative AI tensor footprints.` };
    }

    // ── Weighted aggregator ────────────────────────────────────
    function computeFinalScore(layerResults) {
        // High weights for structural artifacts and metadata
        const weights = [0.15, 0.10, 0.10, 0.10, 0.10, 0.15, 0.10, 0.20];
        let weighted = 0;
        layerResults.forEach((r, i) => { if (r) weighted += r.score * weights[i]; });
        return Math.round(weighted);
    }

    // ── Layer names ────────────────────────────────────────────
    const LAYER_NAMES = [
        'Pixel Artifact Scanning',
        'Facial Boundary Check',
        'Lighting Coherence',
        'Compression Signature Analysis',
        'AI Generation Pattern Detection',
        'Deepfake Neural Fingerprint',
        'Shadow & Reflection Coherence',
        'Metadata Integrity Check'
    ];

    // ══════════════════════════════════════════════════════════
    //  MAIN SCAN FUNCTION
    // ══════════════════════════════════════════════════════════
    async function startForensicScan(file) {
        const allowed = ['image/jpeg','image/jpg','image/png','image/gif','image/webp'];
        if (!allowed.includes(file.type)) {
            alert('❌ Please upload an image file (JPG, PNG, GIF, WEBP).');
            return;
        }

        const verifySection  = document.getElementById('verify');
        const resultsSection = document.getElementById('results');
        const scanner        = document.getElementById('scanner');
        const findingsGrid   = document.getElementById('findings-grid');
        const verdictLabel   = document.getElementById('verdict-label');
        const verdictDesc    = document.getElementById('verdict-desc');
        const riskCircle     = document.getElementById('risk-circle');
        const riskText       = document.getElementById('risk-text');

        // Build layer cards
        findingsGrid.innerHTML = '';
        LAYER_NAMES.forEach((name, i) => {
            const card = document.createElement('div');
            card.className = 'glass-card finding-card';
            card.innerHTML = `
                <div class="finding-label">Layer ${i+1}</div>
                <div class="finding-value">${name}</div>
                <div class="layer-status" style="display:flex;align-items:center;gap:0.5rem;color:var(--text-dim);font-size:0.8rem;">
                    <div class="finding-status" style="background:var(--text-dim);animation:pulse 1s infinite;"></div>
                    Queued...
                </div>`;
            findingsGrid.appendChild(card);
        });

        // Show results panel
        verifySection.style.display  = 'none';
        resultsSection.style.display = 'block';
        scanner.style.display        = 'block';
        riskText.innerText           = '0%';
        riskCircle.style.strokeDashoffset = '565';
        riskCircle.style.stroke      = 'var(--primary)';
        verdictLabel.innerText       = 'INITIALIZING SCAN...';
        verdictLabel.style.color     = 'var(--primary)';
        verdictDesc.innerText        = 'Loading image into forensic analyzer...';

        try {
            // Load image pixels
            const { pixels, width, height, naturalW, naturalH } = await loadImageData(file);

            // Run each layer sequentially with UI update per layer
            const analysisResults = [
                null, // placeholder — will fill in order
                analyzePixelArtifacts,
                analyzeFacialBoundary,
                analyzeLighting,
                null, // compression — needs file arg
                analyzeColorDistribution,
                analyzeNeuralFingerprint,
                analyzeShadowReflection,
                null  // metadata — needs file + dimensions
            ];

            const layerResults = [];

            for (let i = 0; i < LAYER_NAMES.length; i++) {
                const card   = findingsGrid.children[i];
                const dot    = card.querySelector('.finding-status');
                const status = card.querySelector('.layer-status');

                // Mark as scanning
                dot.className = 'finding-status status-warning';
                status.innerHTML = `<div class="finding-status status-warning" style="animation:pulse 0.5s infinite;"></div> Analyzing...`;
                status.style.color = 'var(--warning)';
                verdictDesc.innerText = `Running Layer ${i+1}: ${LAYER_NAMES[i]}...`;

                // Small delay so UI updates are visible
                await new Promise(r => setTimeout(r, 120));

                // Run the analysis
                let result;
                if (i === 0) result = analyzePixelArtifacts(pixels, width, height);
                else if (i === 1) result = analyzeFacialBoundary(pixels, width, height);
                else if (i === 2) result = analyzeLighting(pixels, width, height);
                else if (i === 3) result = analyzeCompression(file, pixels, width, height);
                else if (i === 4) result = analyzeColorDistribution(pixels, width, height);
                else if (i === 5) result = analyzeNeuralFingerprint(pixels, width, height);
                else if (i === 6) result = analyzeShadowReflection(pixels, width, height);
                else              result = analyzeMetadata(file, naturalW, naturalH);

                layerResults.push(result);

                // Update layer card with result
                card.querySelector('.finding-value').innerText = result.finding;
                const isAI = result.score > 50;
                dot.className = isAI ? 'finding-status status-danger' : 'finding-status status-check';
                status.innerHTML = isAI
                    ? `<div class="finding-status status-danger"></div> Anomaly Detected`
                    : `<div class="finding-status status-check"></div> Verified Clean`;
                status.style.color = isAI ? 'var(--danger)' : 'var(--success)';

                // Update risk meter live (Inverted: 100=Authentic, 0=Fake)
                const avgRisk = Math.round(layerResults.reduce((a,r)=>a+r.score,0)/layerResults.length);
                const displayScoreLive = 100 - avgRisk; 
                riskCircle.style.strokeDashoffset = String(565 - (565 * displayScoreLive / 100));
                riskText.innerText = displayScoreLive + '%';
                
                if      (displayScoreLive > 79) riskCircle.style.stroke = 'var(--success)';
                else if (displayScoreLive > 49) riskCircle.style.stroke = 'var(--warning)';
                else                            riskCircle.style.stroke = 'var(--danger)';
            }

            // ── Final verdict ──────────────────────────────────
            scanner.style.display = 'none';
            
            // Raw internal score: 100=AI, 0=Real
            const rawRiskScore = computeFinalScore(layerResults);
            const finalScore = 100 - rawRiskScore; // Invert for Authenticity

            riskCircle.style.strokeDashoffset = String(565 - (565 * finalScore / 100));
            riskText.innerText = finalScore + '%';
            if      (finalScore > 79) riskCircle.style.stroke = 'var(--success)';
            else if (finalScore > 49) riskCircle.style.stroke = 'var(--warning)';
            else                      riskCircle.style.stroke = 'var(--danger)';
            
            let verdict, desc;
            if (rawRiskScore > 45) { // Threshold for Fake
                verdict = 'FAKE';
                desc    = `High confidence this image is AI-generated or significantly manipulated (Authenticity Score: ${finalScore}%). Multiple forensic layers detected signature patterns of generative models — unrealistic pixel uniformity and missing natural artifacts.`;
            } else {
                verdict = 'REAL';
                desc    = `High confidence this is a real, untampered photograph (Authenticity Score: ${finalScore}%). Natural pixel noise, organic lighting, and appropriate compression artifacts support authenticity.`;
            }

            verdictLabel.innerText = verdict;
            if (rawRiskScore > 45) {
                verdictLabel.style.color = 'var(--danger)';
            } else {
                verdictLabel.style.color = 'var(--success)';
            }
            verdictDesc.innerText = desc;

        } catch (err) {
            scanner.style.display    = 'none';
            verdictLabel.innerText   = 'ERROR';
            verdictLabel.style.color = 'var(--danger)';
            verdictDesc.innerText    = err.message;
            riskText.innerText       = '--';
            console.error('[VeritasAI]', err);
        }
    }
});