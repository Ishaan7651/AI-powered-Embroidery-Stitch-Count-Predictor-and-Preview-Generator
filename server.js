const express = require('express');
const multer = require('multer');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Gemini API Key
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
  console.error("Missing GEMINI_API_KEY in environment variables.");
  process.exit(1);
}
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

// Models
const TEXT_MODEL = 'gemini-2.5-pro';
const IMAGE_MODELS = ['gemini-3-pro-image-preview', 'gemini-3.1-flash-image-preview', 'gemini-2.5-flash-image'];

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Multer for file uploads (store in memory)
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, fieldSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PNG, JPEG, WebP, and GIF are allowed.'));
    }
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 1: Generate Stitch Preview Image
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/preview', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    const params = JSON.parse(req.body.params || '{}');
    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype;

    const previewPrompt = `Generate a realistic machine embroidery stitch preview of this design on ${params.fabricType || 'various'} fabric. ${params.numColors || 3} thread colors. Satin stitch for elements < ${params.tatamiThreshold || 7}mm, tatami fill for wider. Size: ${params.width || 2.5}x${params.height || 2.5} inches. ${params.hasBackground ? '' : 'No background stitching.'} Show thread texture and stitch direction clearly. ${params.freeText || ''}`;

    console.log(`[Preview] Trying image models: ${IMAGE_MODELS.join(', ')}`);

    let result = null;
    let lastError = null;
    for (const modelName of IMAGE_MODELS) {
      try {
        console.log(`[Preview] Trying model: ${modelName}`);
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE']
          }
        });
        result = await model.generateContent([
          { inlineData: { mimeType, data: imageBase64 } },
          { text: previewPrompt }
        ]);
        console.log(`[Preview] Success with model: ${modelName}`);
        break;
      } catch (err) {
        lastError = err;
        console.warn(`[Preview] Model ${modelName} failed (status: ${err.status || 'none'}): ${err.message?.substring(0, 120)}`);
        // Always try the next model
        continue;
      }
    }

    if (!result) throw lastError || new Error('All image models failed');

    const response = await result.response;
    let previewImageData = null;
    let previewText = '';

    if (response.candidates && response.candidates[0]) {
      const parts = response.candidates[0].content.parts;
      for (const part of parts) {
        if (part.inlineData) {
          previewImageData = {
            mimeType: part.inlineData.mimeType,
            data: part.inlineData.data
          };
        }
        if (part.text) {
          previewText += part.text;
        }
      }
    }

    if (previewImageData) {
      console.log('[Preview] Image generated successfully');
      res.json({ success: true, previewImage: previewImageData, description: previewText });
    } else {
      console.log('[Preview] No image returned, text only:', previewText.substring(0, 200));
      res.json({ success: false, error: 'Image generation returned text only.', description: previewText });
    }

  } catch (error) {
    console.error('Preview generation error:', error.message);
    const userMsg = error.status === 429
      ? 'API quota exceeded. Please wait a minute and try again.'
      : (error.message || 'Failed to generate preview');
    res.status(500).json({ error: userMsg });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 2: Predict Stitch Count (using BOTH original + preview images)
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/predict', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    const params = JSON.parse(req.body.params || '{}');
    const previewImageBase64 = req.body.previewImage || null;
    const previewMimeType = req.body.previewMimeType || 'image/png';
    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype;

    console.log(`[Predict] Using model: ${TEXT_MODEL}`);

    const prompt = buildStitchPredictionPrompt(params);
    const contentParts = [
      { text: 'ORIGINAL DESIGN IMAGE:' },
      { inlineData: { mimeType, data: imageBase64 } },
    ];

    if (previewImageBase64) {
      contentParts.push(
        { text: 'STITCH PREVIEW IMAGE (this shows how the design will actually be stitched — use this to verify stitch types, coverage areas, and element dimensions):' },
        { inlineData: { mimeType: previewMimeType, data: previewImageBase64 } }
      );
    }

    contentParts.push({ text: prompt });

    const model = genAI.getGenerativeModel({ model: TEXT_MODEL });
    const result = await model.generateContent(contentParts);
    const text = (await result.response).text();
    const parsed = parseStitchResponse(text);
    console.log(`[Predict] Total stitches: ${parsed.totalStitches}, Confidence: ${parsed.confidence}`);
    res.json({ success: true, prediction: parsed, rawAnalysis: text });

  } catch (error) {
    console.error('Prediction error:', error.message);
    const userMsg = error.status === 429
      ? 'API quota exceeded. Please wait a minute and try again.'
      : (error.message || 'Failed to analyze image');
    res.status(500).json({ error: userMsg });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// HELPER: Build the stitch prediction prompt
// ═══════════════════════════════════════════════════════════════════════════════
function buildStitchPredictionPrompt(params) {
  const numColors = params.numColors || 3;
  const fabricType = params.fabricType || 'various';
  const hasBackground = params.hasBackground || false;
  const width = params.width || 2.5;
  const height = params.height || 0;
  const unit = params.unit || 'INCHES';
  const tatamiThreshold = params.tatamiThreshold || 7;
  const satinSpacing = params.satinSpacing || 0.37;
  const tatamiSpacing = params.tatamiSpacing || 0.37;
  const stitchLength = params.stitchLength || 3.50;
  const satinUnderlayLength = params.satinUnderlayLength || 1.50;
  const tatamiUnderlay1Length = params.tatamiUnderlay1Length || 1.50;
  const tatamiUnderlay2Length = params.tatamiUnderlay2Length || 4.00;
  const tatamiUnderlay2Spacing = params.tatamiUnderlay2Spacing || 4.00;
  const production = params.production || 'bulk';
  const freeText = params.freeText || '';

  return `You are a world-class embroidery digitizing expert with 20+ years of experience. Your task is to analyze this design and predict the EXACT stitch count as accurately as possible.

I have provided you with TWO images:
1. The ORIGINAL DESIGN — this is the source artwork
2. The STITCH PREVIEW — this shows how the design will actually be embroidered with visible stitch types and directions

Use BOTH images together. The stitch preview shows you exactly which areas use satin vs tatami stitches, and their coverage. Use this to make your calculations more precise.

${freeText ? `## ADDITIONAL INSTRUCTIONS FROM USER:\n${freeText}\n` : ''}
## DESIGN SPECIFICATIONS:
- Number of Colors: ${numColors}
- Fabric Type: ${fabricType}
- Background Stitching: ${hasBackground ? 'Yes' : 'No'}
- Design Size: ${width} x ${height} ${unit} ${height === 0 ? '(height proportional to width based on image aspect ratio)' : ''}
- Production Type: ${production}

## STITCH PARAMETERS:
- **Tatami Threshold**: Use tatami stitch if elements are thicker than ${tatamiThreshold}mm
- **Satin Stitch Spacing**: ${satinSpacing}mm
- **Tatami Stitch Spacing**: ${tatamiSpacing}mm
- **Stitch Length**: ${stitchLength}mm

## UNDERLAY SETTINGS:
- **Satin Stitch Underlay**: Center run, stitch length ${satinUnderlayLength}mm
- **Tatami 1st Underlay**: Edge run, stitch length ${tatamiUnderlay1Length}mm
- **Tatami 2nd Underlay**: Tatami fill, stitch length ${tatamiUnderlay2Length}mm, spacing ${tatamiUnderlay2Spacing}mm

## YOUR ANALYSIS MUST INCLUDE:

1. **Image Analysis**: Describe what you see in both the original design AND the stitch preview — shapes, text, elements, their approximate dimensions relative to the total design size.

2. **Element Breakdown**: For EACH distinct element in the design:
   - What it is (letter, shape, fill area, outline, etc.)
   - Approximate dimensions in mm (based on the design size: ${width} ${unit} = ${(width * 25.4).toFixed(1)}mm)
   - Whether it uses SATIN or TATAMI stitch (confirm from the preview image)
   - Estimated area in mm² for fill elements OR length×width in mm for satin elements
   - Calculated stitch count for that element (show your math)

3. **Stitch Count Calculation Method**:
   For SATIN stitches:
   - Count = (element_length_mm / ${satinSpacing}mm) × 2
   - Add underlay: element_length_mm / ${satinUnderlayLength}mm (center run)

   For TATAMI stitches:
   - Coverage stitches = area_mm² / (${tatamiSpacing}mm × ${stitchLength}mm)
   - 1st underlay (edge run) = perimeter_mm / ${tatamiUnderlay1Length}mm
   - 2nd underlay (tatami) = area_mm² / (${tatamiUnderlay2Spacing}mm × ${tatamiUnderlay2Length}mm)

   Add 5-8% for jump stitches, trims, and travel stitches between elements.

4. **Final Output** (MUST be in this exact format at the end):

   ---RESULTS---
   TOTAL_STITCHES: [number]
   SATIN_STITCHES: [number]
   TATAMI_STITCHES: [number]
   UNDERLAY_STITCHES: [number]
   JUMP_TRIM_STITCHES: [number]
   COLOR_CHANGES: [number]
   ESTIMATED_TIME_MINUTES: [number based on 800 stitches/min for production]
   DESIGN_WIDTH_MM: [calculated width in mm]
   DESIGN_HEIGHT_MM: [calculated height in mm]
   CONFIDENCE: [LOW/MEDIUM/HIGH]
   ---END---

Be as precise as possible. Think step by step. Show all your calculations. This is for production digitizing so accuracy is critical.`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// HELPER: Parse the structured stitch response
// ═══════════════════════════════════════════════════════════════════════════════
function parseStitchResponse(text) {
  const result = {
    totalStitches: 0,
    satinStitches: 0,
    tatamiStitches: 0,
    underlayStitches: 0,
    jumpTrimStitches: 0,
    colorChanges: 0,
    estimatedTimeMinutes: 0,
    designWidthMm: 0,
    designHeightMm: 0,
    confidence: 'MEDIUM',
    analysis: text
  };

  try {
    // Find the LAST ---RESULTS--- block (Pass 2 may quote Pass 1's results, we want the corrected final one)
    const allMatches = [...text.matchAll(/---RESULTS---([\s\S]*?)---END---/g)];
    const resultsMatch = allMatches.length > 0 ? allMatches[allMatches.length - 1] : null;
    if (resultsMatch) {
      const resultsBlock = resultsMatch[1];

      const extractValue = (key) => {
        const match = resultsBlock.match(new RegExp(`${key}:\\s*([\\d,.]+|LOW|MEDIUM|HIGH)`));
        return match ? match[1].replace(/,/g, '') : null;
      };

      result.totalStitches = parseInt(extractValue('TOTAL_STITCHES')) || 0;
      result.satinStitches = parseInt(extractValue('SATIN_STITCHES')) || 0;
      result.tatamiStitches = parseInt(extractValue('TATAMI_STITCHES')) || 0;
      result.underlayStitches = parseInt(extractValue('UNDERLAY_STITCHES')) || 0;
      result.jumpTrimStitches = parseInt(extractValue('JUMP_TRIM_STITCHES')) || 0;
      result.colorChanges = parseInt(extractValue('COLOR_CHANGES')) || 0;
      result.estimatedTimeMinutes = parseFloat(extractValue('ESTIMATED_TIME_MINUTES')) || 0;
      result.designWidthMm = parseFloat(extractValue('DESIGN_WIDTH_MM')) || 0;
      result.designHeightMm = parseFloat(extractValue('DESIGN_HEIGHT_MM')) || 0;
      result.confidence = extractValue('CONFIDENCE') || 'MEDIUM';
    }
  } catch (e) {
    console.error('Parse error:', e);
  }

  return result;
}

// Start server
app.listen(PORT, () => {
  console.log(`🧵 Stitch Counter running at http://localhost:${PORT}`);
});
