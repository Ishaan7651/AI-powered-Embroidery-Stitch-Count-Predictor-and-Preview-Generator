/* ═══════════════════════════════════════════════════════════════════════════
   STITCH COUNTER AI — Client-side Application Logic
   New Flow: Preview → Confirm → Predict
   ═══════════════════════════════════════════════════════════════════════════ */

(() => {
    'use strict';

    // ─── State ────────────────────────────────────────────────────────────────────
    let uploadedFile = null;
    let previewImageData = null; // { mimeType, data } from the generated preview

    // ─── DOM Elements ─────────────────────────────────────────────────────────────
    const dropzone = document.getElementById('dropzone');
    const imageInput = document.getElementById('imageInput');
    const dropzoneContent = document.getElementById('dropzoneContent');
    const previewContainer = document.getElementById('previewContainer');
    const previewImage = document.getElementById('previewImage');
    const removeImageBtn = document.getElementById('removeImage');
    const advancedToggle = document.getElementById('advancedToggle');
    const advancedParams = document.getElementById('advancedParams');
    const generatePreviewBtn = document.getElementById('generatePreviewBtn');

    // Step containers
    const step1Content = document.getElementById('step1Content');
    const step2Content = document.getElementById('step2Content');
    const step3Content = document.getElementById('step3Content');

    // Step indicators
    const step1Indicator = document.getElementById('step1Indicator');
    const step2Indicator = document.getElementById('step2Indicator');
    const step3Indicator = document.getElementById('step3Indicator');

    // Step 2 elements
    const originalImageDisplay = document.getElementById('originalImageDisplay');
    const stitchPreviewImage = document.getElementById('stitchPreviewImage');
    const confirmYesBtn = document.getElementById('confirmYesBtn');
    const confirmRetryBtn = document.getElementById('confirmRetryBtn');
    const confirmBackBtn = document.getElementById('confirmBackBtn');

    // Step 3 elements
    const predictLoading = document.getElementById('predictLoading');
    const resultsWrapper = document.getElementById('resultsWrapper');
    const analysisToggle = document.getElementById('analysisToggle');
    const analysisBody = document.getElementById('analysisBody');
    const startOverBtn = document.getElementById('startOverBtn');

    // ─── Image Upload Handling ────────────────────────────────────────────────────
    dropzone.addEventListener('click', (e) => {
        if (e.target === removeImageBtn || removeImageBtn.contains(e.target)) return;
        imageInput.click();
    });

    imageInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
    });

    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => { dropzone.classList.remove('dragover'); });
    dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });

    function handleFile(file) {
        const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
        if (!allowedTypes.includes(file.type)) {
            showToast('Invalid file type. Please upload PNG, JPEG, WebP, or GIF.', 'error');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            showToast('File too large. Maximum size is 10MB.', 'error');
            return;
        }

        uploadedFile = file;
        const reader = new FileReader();
        reader.onload = (e) => {
            previewImage.src = e.target.result;
            dropzoneContent.style.display = 'none';
            previewContainer.style.display = 'flex';
            generatePreviewBtn.disabled = false;
        };
        reader.readAsDataURL(file);
    }

    removeImageBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        resetUpload();
    });

    function resetUpload() {
        uploadedFile = null;
        previewImageData = null;
        imageInput.value = '';
        previewImage.src = '';
        previewContainer.style.display = 'none';
        dropzoneContent.style.display = 'block';
        generatePreviewBtn.disabled = true;
    }

    // ─── Advanced Settings Toggle ─────────────────────────────────────────────────
    advancedToggle.addEventListener('click', () => {
        const isOpen = advancedParams.style.display !== 'none';
        advancedParams.style.display = isOpen ? 'none' : 'block';
        advancedToggle.classList.toggle('open', !isOpen);
    });

    // ─── Analysis Toggle ──────────────────────────────────────────────────────────
    analysisToggle.addEventListener('click', () => {
        analysisBody.classList.toggle('collapsed');
        analysisToggle.querySelector('.chevron').classList.toggle('collapsed');
    });

    // ─── Gather Parameters ────────────────────────────────────────────────────────
    function gatherParams() {
        return {
            numColors: parseInt(document.getElementById('numColors').value) || 3,
            fabricType: document.getElementById('fabricType').value,
            hasBackground: document.getElementById('hasBackground').value === 'true',
            width: parseFloat(document.getElementById('designWidth').value) || 2.5,
            height: parseFloat(document.getElementById('designHeight').value) || 0,
            unit: 'INCHES',
            production: document.getElementById('production').value,
            tatamiThreshold: parseFloat(document.getElementById('tatamiThreshold').value) || 7,
            satinSpacing: parseFloat(document.getElementById('satinSpacing').value) || 0.37,
            tatamiSpacing: parseFloat(document.getElementById('tatamiSpacing').value) || 0.37,
            stitchLength: parseFloat(document.getElementById('stitchLength').value) || 3.50,
            satinUnderlayLength: parseFloat(document.getElementById('satinUnderlayLength').value) || 1.50,
            tatamiUnderlay1Length: parseFloat(document.getElementById('tatamiUnderlay1Length').value) || 1.50,
            tatamiUnderlay2Length: parseFloat(document.getElementById('tatamiUnderlay2Length').value) || 4.00,
            tatamiUnderlay2Spacing: parseFloat(document.getElementById('tatamiUnderlay2Spacing').value) || 4.00,
            freeText: document.getElementById('freeTextParams').value.trim()
        };
    }

    // ─── Step Navigation ──────────────────────────────────────────────────────────
    function goToStep(step) {
        // Hide all
        step1Content.style.display = 'none';
        step2Content.style.display = 'none';
        step3Content.style.display = 'none';

        // Reset indicators
        step1Indicator.className = 'step';
        step2Indicator.className = 'step';
        step3Indicator.className = 'step';

        if (step >= 1) step1Indicator.classList.add(step === 1 ? 'active' : 'completed');
        if (step >= 2) step2Indicator.classList.add(step === 2 ? 'active' : 'completed');
        if (step >= 3) step3Indicator.classList.add(step === 3 ? 'active' : 'completed');

        // Show target
        if (step === 1) step1Content.style.display = 'block';
        if (step === 2) step2Content.style.display = 'block';
        if (step === 3) step3Content.style.display = 'block';

        // Scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // ─── STEP 1 → STEP 2: Generate Preview ───────────────────────────────────────
    generatePreviewBtn.addEventListener('click', async () => {
        if (!uploadedFile) return;

        const btnText = generatePreviewBtn.querySelector('.btn-text');
        const btnLoading = generatePreviewBtn.querySelector('.btn-loading');
        const btnIcon = generatePreviewBtn.querySelector('.btn-icon');

        btnText.style.display = 'none';
        btnIcon.style.display = 'none';
        btnLoading.style.display = 'flex';
        generatePreviewBtn.disabled = true;

        try {
            const formData = new FormData();
            formData.append('image', uploadedFile);
            formData.append('params', JSON.stringify(gatherParams()));

            const response = await fetch('/api/preview', { method: 'POST', body: formData });
            const data = await response.json();

            if (data.success && data.previewImage) {
                previewImageData = data.previewImage;

                // Set images for step 2
                originalImageDisplay.src = previewImage.src; // Use the already loaded data URL
                stitchPreviewImage.src = `data:${data.previewImage.mimeType};base64,${data.previewImage.data}`;

                if (data.description) {
                    document.getElementById('previewDescription').textContent = data.description;
                    document.getElementById('previewDescriptionCard').style.display = 'block';
                }

                goToStep(2);
                showToast('Stitch preview generated!', 'success');
            } else {
                showToast(data.error || 'Preview generation failed. Please try again.', 'error');
            }
        } catch (error) {
            console.error('Preview error:', error);
            showToast('Failed to generate preview. Please try again.', 'error');
        } finally {
            btnText.style.display = 'inline';
            btnIcon.style.display = 'flex';
            btnLoading.style.display = 'none';
            generatePreviewBtn.disabled = false;
        }
    });

    // ─── STEP 2: Confirmation Buttons ─────────────────────────────────────────────
    confirmYesBtn.addEventListener('click', async () => {
        goToStep(3);
        predictLoading.style.display = 'flex';
        resultsWrapper.style.display = 'none';

        try {
            const formData = new FormData();
            formData.append('image', uploadedFile);
            formData.append('params', JSON.stringify(gatherParams()));

            // Send the preview image data for the prediction to use
            if (previewImageData) {
                formData.append('previewImage', previewImageData.data);
                formData.append('previewMimeType', previewImageData.mimeType);
            }

            console.log('[Predict] Sending request, preview attached:', !!previewImageData);
            const response = await fetch('/api/predict', { method: 'POST', body: formData });

            let data;
            try {
                data = await response.json();
            } catch (parseErr) {
                const text = await response.text();
                console.error('[Predict] Non-JSON response:', text);
                throw new Error('Server returned an invalid response');
            }

            console.log('[Predict] Response:', data.success, data.error);
            predictLoading.style.display = 'none';

            if (data.success) {
                displayResults(data.prediction);
                showToast('Stitch count prediction complete!', 'success');
            } else {
                showToast(data.error || 'Prediction failed.', 'error');
                goToStep(2);
            }
        } catch (error) {
            console.error('Predict error:', error);
            predictLoading.style.display = 'none';
            showToast('Failed to predict: ' + error.message, 'error');
            goToStep(2);
        }
    });

    confirmRetryBtn.addEventListener('click', () => {
        goToStep(1);
        // Trigger preview generation again
        setTimeout(() => generatePreviewBtn.click(), 100);
    });

    confirmBackBtn.addEventListener('click', () => {
        goToStep(1);
    });

    // ─── Start Over ───────────────────────────────────────────────────────────────
    startOverBtn.addEventListener('click', () => {
        resetUpload();
        previewImageData = null;
        resultsWrapper.style.display = 'none';
        goToStep(1);
    });

    // ─── Display Results ──────────────────────────────────────────────────────────
    function displayResults(prediction) {
        resultsWrapper.style.display = 'block';

        // Set the preview image in results
        if (previewImageData) {
            document.getElementById('finalPreviewImage').src =
                `data:${previewImageData.mimeType};base64,${previewImageData.data}`;
        }

        // Animate number counts
        animateValue('totalStitches', prediction.totalStitches);
        animateValue('satinStitches', prediction.satinStitches);
        animateValue('tatamiStitches', prediction.tatamiStitches);
        animateValue('underlayStitches', prediction.underlayStitches);
        animateValue('jumpStitches', prediction.jumpTrimStitches);

        const timeEl = document.getElementById('estimatedTime');
        timeEl.textContent = prediction.estimatedTimeMinutes.toFixed(1);
        timeEl.classList.add('count-up');

        // Confidence badge
        const badge = document.getElementById('confidenceBadge');
        badge.textContent = prediction.confidence;
        badge.className = 'confidence-badge ' + prediction.confidence.toLowerCase();

        // Design info
        document.getElementById('designDimensions').textContent =
            `📐 ${prediction.designWidthMm.toFixed(1)} × ${prediction.designHeightMm.toFixed(1)} mm`;
        document.getElementById('colorChanges').textContent =
            `🎨 ${prediction.colorChanges} color changes`;

        // Analysis text
        const analysisText = document.getElementById('analysisText');
        analysisText.textContent = prediction.analysis
            .replace(/---RESULTS---[\s\S]*?---END---/, '')
            .trim();

        setTimeout(() => resultsWrapper.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
    }

    // ─── Animate Number Value ─────────────────────────────────────────────────────
    function animateValue(elementId, end) {
        const el = document.getElementById(elementId);
        const duration = 1200;
        const startTime = performance.now();
        el.classList.add('count-up');

        function update(currentTime) {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            el.textContent = Math.round(end * eased).toLocaleString();
            if (progress < 1) requestAnimationFrame(update);
        }
        requestAnimationFrame(update);
    }

    // ─── Toast Notifications ──────────────────────────────────────────────────────
    function showToast(message, type = 'error') {
        document.querySelectorAll('.toast').forEach(t => t.remove());
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => { if (toast.parentNode) toast.remove(); }, 4000);
    }

})();
