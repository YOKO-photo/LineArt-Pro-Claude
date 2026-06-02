// ===== グローバル変数 =====
let currentImage = null;
let currentImageData = null;
let currentSVG = null;
let currentMode = 'bw';
let currentView = 'original';
let currentZoom = 100;
let isProcessing = false;

// ===== 初期化 =====
document.addEventListener('DOMContentLoaded', function() {
    initEventListeners();
});

function initEventListeners() {
    // ファイルアップロード
    const uploadArea = document.getElementById('uploadArea');
    const fileInput = document.getElementById('fileInput');

    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });

    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });

    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file && isValidImageFile(file)) {
            loadImage(file);
        }
    });

    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file && isValidImageFile(file)) {
            loadImage(file);
        }
    });

    // カラーモード
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentMode = e.target.dataset.mode;
            if (currentImage) {
                traceImage();
            }
        });
    });

    // スライダー
    ['threshold', 'smooth', 'tolerance', 'blur'].forEach(id => {
        document.getElementById(id).addEventListener('input', (e) => {
            const labelId = id + 'Value';
            document.getElementById(labelId).textContent = e.target.value;
            if (currentImage) {
                debounceTrace();
            }
        });
    });

    // ビューモード
    document.querySelectorAll('.view-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentView = e.target.dataset.view;
            updateView();
        });
    });

    // ズーム
    document.querySelectorAll('.zoom-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.zoom-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentZoom = parseInt(e.target.dataset.zoom);
            applyZoom();
        });
    });
}

// ===== ファイル検証 =====
function isValidImageFile(file) {
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    return validTypes.includes(file.type);
}

// ===== 画像読み込み =====
function loadImage(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
        currentImage = e.target.result;
        document.getElementById('originalImage').src = currentImage;
        document.getElementById('splitOriginal').src = currentImage;
        document.getElementById('overlayImage').src = currentImage;
        
        updateStatus('processing', 'トレース準備中...');
        document.getElementById('placeholderView').style.display = 'none';
        updateView();
        traceImage();
    };
    reader.readAsDataURL(file);
}

// ===== トレース実行 =====
let traceTimeout;
function debounceTrace() {
    clearTimeout(traceTimeout);
    traceTimeout = setTimeout(traceImage, 500);
}

function traceImage() {
    if (!currentImage || isProcessing) return;

    isProcessing = true;
    updateStatus('processing', 'トレース実行中...');
    document.getElementById('loading').classList.add('active');

    // Canvas APIで画像を処理
    const img = new Image();
    img.onload = function() {
        try {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            canvas.width = img.width;
            canvas.height = img.height;

            // 画像を描画
            ctx.drawImage(img, 0, 0);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            
            // 処理実行
            processImage(imageData, canvas);
        } catch (error) {
            console.error('トレース処理エラー:', error);
            updateStatus('ready', 'エラーが発生しました');
            document.getElementById('loading').classList.remove('active');
            isProcessing = false;
        }
    };
    img.onerror = function() {
        console.error('画像の読み込みエラー');
        updateStatus('ready', '画像読み込みエラー');
        document.getElementById('loading').classList.remove('active');
        isProcessing = false;
    };
    img.src = currentImage;
}

function processImage(imageData, originalCanvas) {
    const threshold = parseInt(document.getElementById('threshold').value);
    const smooth = parseInt(document.getElementById('smooth').value);
    const tolerance = parseFloat(document.getElementById('tolerance').value);
    const blur = parseInt(document.getElementById('blur').value);

    // Canvas処理
    const canvas = document.createElement('canvas');
    canvas.width = originalCanvas.width;
    canvas.height = originalCanvas.height;
    const ctx = canvas.getContext('2d');

    let processedData = imageData;

    // ブラー処理
    if (blur > 0) {
        ctx.putImageData(imageData, 0, 0);
        applyBlur(ctx, canvas, blur);
        processedData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }

    // モード別処理
    if (currentMode === 'bw' || currentMode === 'gray') {
        processedData = toGrayscale(processedData);
        if (currentMode === 'bw') {
            processedData = threshold_(processedData, threshold);
        }
    } else if (currentMode === 'edge') {
        processedData = sobelEdgeDetection(processedData);
    }

    // SVG生成
    const svgString = generateSVG(processedData, canvas.width, canvas.height, smooth, tolerance);
    currentSVG = svgString;

    // 表示
    document.getElementById('svgContainer').innerHTML = svgString;
    document.getElementById('splitResult').innerHTML = svgString;
    document.getElementById('overlaySVG').innerHTML = svgString;

    applyZoom();
    isProcessing = false;
    document.getElementById('loading').classList.remove('active');
    updateStatus('ready', 'トレース完了');
    document.getElementById('downloadBtn').disabled = false;
    updatePreviewTitle();
}

// ===== 画像処理関数 =====
function toGrayscale(imageData) {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
        const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
    }
    return imageData;
}

function threshold_(imageData, threshold) {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
        const value = data[i] > threshold ? 255 : 0;
        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;
    }
    return imageData;
}

function applyBlur(ctx, canvas, radius) {
    // 簡易ガウスブラー
    for (let i = 0; i < radius; i++) {
        ctx.filter = `blur(${i + 1}px)`;
        ctx.drawImage(canvas, 0, 0);
    }
}

function sobelEdgeDetection(imageData) {
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;
    const edgeData = new ImageData(width, height);
    const edgePixels = edgeData.data;

    const sobelX = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]];
    const sobelY = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]];

    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            let gx = 0, gy = 0;

            for (let cy = -1; cy <= 1; cy++) {
                for (let cx = -1; cx <= 1; cx++) {
                    const idx = ((y + cy) * width + (x + cx)) * 4;
                    const pixel = data[idx];
                    gx += pixel * sobelX[cy + 1][cx + 1];
                    gy += pixel * sobelY[cy + 1][cx + 1];
                }
            }

            const magnitude = Math.sqrt(gx * gx + gy * gy);
            const value = magnitude > 50 ? 0 : 255;
            const idx = (y * width + x) * 4;
            edgePixels[idx] = value;
            edgePixels[idx + 1] = value;
            edgePixels[idx + 2] = value;
            edgePixels[idx + 3] = 255;
        }
    }

    return edgeData;
}

// ===== SVG生成 =====
function generateSVG(imageData, width, height, smooth, tolerance) {
    const data = imageData.data;
    const visited = new Array(width * height).fill(false);
    const paths = [];

    // エッジピクセルを検出
    for (let i = 0; i < data.length; i += 4) {
        const idx = i / 4;
        if (data[i] < 128 && !visited[idx]) {
            const path = traceContour(data, width, height, idx, visited);
            if (path.length > 4) {
                paths.push(path);
            }
        }
    }

    // SVG生成
    let svgContent = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <rect width="${width}" height="${height}" fill="white"/>`;

    paths.forEach(path => {
        const simplified = simplifyPath(path, tolerance);
        const pathData = pathToSVGString(simplified);
        svgContent += `<path d="${pathData}" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    });

    svgContent += '</svg>';
    return svgContent;
}

function traceContour(data, width, height, startIdx, visited) {
    const path = [];
    const startX = startIdx % width;
    const startY = Math.floor(startIdx / width);
    let x = startX, y = startY;
    let direction = 0;

    const directions = [
        { dx: 1, dy: 0 },   // right
        { dx: 1, dy: 1 },   // down-right
        { dx: 0, dy: 1 },   // down
        { dx: -1, dy: 1 },  // down-left
        { dx: -1, dy: 0 },  // left
        { dx: -1, dy: -1 }, // up-left
        { dx: 0, dy: -1 },  // up
        { dx: 1, dy: -1 }   // up-right
    ];

    for (let i = 0; i < 500; i++) {
        path.push({ x, y });
        visited[y * width + x] = true;

        let found = false;
        for (let d = 0; d < 8; d++) {
            const nextDir = (direction + d) % 8;
            const { dx, dy } = directions[nextDir];
            const nx = x + dx;
            const ny = y + dy;

            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
                const nextIdx = ny * width + nx;
                if (data[nextIdx * 4] < 128) {
                    x = nx;
                    y = ny;
                    direction = nextDir;
                    found = true;
                    break;
                }
            }
        }

        if (!found || (x === startX && y === startY && path.length > 10)) break;
    }

    return path;
}

function simplifyPath(path, tolerance) {
    if (path.length < 3) return path;

    function distance(p1, p2) {
        return Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);
    }

    const simplified = [path[0]];
    let lastPoint = path[0];

    for (let i = 1; i < path.length - 1; i++) {
        const d = distance(lastPoint, path[i]);
        if (d > tolerance) {
            simplified.push(path[i]);
            lastPoint = path[i];
        }
    }

    simplified.push(path[path.length - 1]);
    return simplified;
}

function pathToSVGString(path) {
    if (path.length === 0) return '';
    let d = `M ${path[0].x} ${path[0].y}`;
    for (let i = 1; i < path.length; i++) {
        d += ` L ${path[i].x} ${path[i].y}`;
    }
    d += ' Z';
    return d;
}

// ===== ビュー更新 =====
function updateView() {
    document.querySelectorAll('[id$="View"]').forEach(view => {
        view.classList.add('hidden');
    });

    switch(currentView) {
        case 'original':
            document.getElementById('originalView').classList.remove('hidden');
            break;
        case 'result':
            document.getElementById('resultView').classList.remove('hidden');
            break;
        case 'split':
            document.getElementById('splitView').classList.remove('hidden');
            break;
        case 'overlay':
            document.getElementById('overlayView').classList.remove('hidden');
            break;
    }

    applyZoom();
}

// ===== ズーム適用 =====
function applyZoom() {
    const scale = currentZoom / 100;
    const wrappers = document.querySelectorAll('.canvas-wrapper');
    wrappers.forEach(wrapper => {
        wrapper.style.zoom = scale;
    });
}

// ===== オーバーレイ不透明度 =====
function updateOverlayOpacity(value) {
    document.getElementById('overlayOpacity').textContent = value + '%';
    const svgDiv = document.getElementById('overlaySVG');
    if (svgDiv) {
        const svg = svgDiv.querySelector('svg');
        if (svg) {
            svg.style.opacity = value / 100;
        }
    }
}

// ===== SVGダウンロード =====
function downloadSVG() {
    if (!currentSVG) return;

    const element = document.createElement('a');
    element.setAttribute('href', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(currentSVG));
    element.setAttribute('download', 'trace.svg');
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);

    updateStatus('ready', 'SVGダウンロード完了');
}

// ===== リセット =====
function resetApp() {
    currentImage = null;
    currentSVG = null;
    document.getElementById('fileInput').value = '';
    document.getElementById('svgContainer').innerHTML = '';
    document.getElementById('splitResult').innerHTML = '';
    document.getElementById('overlaySVG').innerHTML = '';
    document.getElementById('originalImage').src = '';
    document.getElementById('splitOriginal').src = '';
    document.getElementById('overlayImage').src = '';
    
    document.getElementById('placeholderView').style.display = 'flex';
    document.querySelectorAll('[id$="View"]').forEach(view => {
        view.classList.add('hidden');
    });
    
    document.getElementById('downloadBtn').disabled = true;
    document.getElementById('previewTitle').textContent = '画像をアップロードしてください';
    updateStatus('ready', '準備完了');
}

// ===== ステータス更新 =====
function updateStatus(type, message) {
    const indicator = document.getElementById('statusIndicator');
    const text = document.getElementById('statusText');
    
    indicator.classList.remove('ready', 'processing');
    if (type === 'ready') {
        indicator.classList.add('ready');
    } else if (type === 'processing') {
        indicator.classList.add('processing');
    }
    
    text.textContent = message;
}

// ===== プレビュータイトル更新 =====
function updatePreviewTitle() {
    if (!currentImage) return;

    let title = '✏️ 元画像';
    switch(currentView) {
        case 'original':
            title = '✏️ 元画像';
            break;
        case 'result':
            title = '🎯 SVG結果';
            break;
        case 'split':
            title = '⚖️ 左右比較';
            break;
        case 'overlay':
            title = '🔀 オーバーレイ';
            break;
    }
    document.getElementById('previewTitle').textContent = title;
}
