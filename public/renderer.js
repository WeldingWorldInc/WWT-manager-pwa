// manager/renderer.js (Unified for PWA and Electron)

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    initializeFirestore, memoryLocalCache, collection, doc, addDoc,
    updateDoc, onSnapshot, query, Timestamp, orderBy, serverTimestamp, setDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Load CSS dynamically ONLY if in Electron. For PWA, CSS must be linked in index.html.
if (window.electronAPI && window.electronAPI.getStyleCss) {
    window.electronAPI.getStyleCss().then(css => {
        const styleElement = document.createElement('style');
        styleElement.innerHTML = css;
        document.head.appendChild(styleElement);
    }).catch(err => console.error('Failed to load CSS via Electron', err));
}


// --- Global Variables & Constants ---
const TASK_COLLECTION = 'manufacturingTasks';
const TEMPLATE_COLLECTION = 'productTemplates';
const LAYOUT_DOC_PATH = 'dashboardSettings/mainLayout';
const standardProductionStages = ["Folding", "Welding 'MIG'", "Welding 'TIG'", "Painting/Checking"];
const miscProductionStages = ["Water Jet", "Bending", "Sanding"];
const miscWeldingProductionStages = ["Water Jet Cutter", "Constructing", "Welding Touch-up", "Finishing"];
const stageColors = ['#BDE0FE', '#FFDDC1', '#C1FFD7', '#F3C1FF'];
let allProducts = [];
let productTemplates = [];
let customTaskOrder = [];
let sortableInstance = null;
let db;
let auth;
let currentUserId = null;
let unsubscribeFromProducts = null;
let unsubscribeFromTemplates = null;
let unsubscribeFromLayout = null;
let completedCurrentPage = 1;
const TASKS_PER_PAGE = 12;
let timerInterval = null;
let heartbeatCheckerInterval = null;
let alreadyPrinted = new Set();
let tasksPerStageChart = null;
let tasksPerWorkerChart = null;
let tasksByCategoryChart = null;
let completionTrendChart = null;
let durationVsPausesScatter = null;
let avgCompletionTimeChart = null;
let avgTimeInStageChart = null;
let lastPauseCheckMinute = -1;


// --- Firebase Configuration ---
const firebaseConfig = {
    apiKey: "AIzaSyAcCrY0xezlHpj2pMDbMnvwK_SPQWrXEas",
    authDomain: "worker-manager-communication.firebaseapp.com",
    projectId: "worker-manager-communication",
    storageBucket: "worker-manager-communication.firebasestorage.app",
    messagingSenderId: "817176426099",
    appId: "1:817176426099:web:691126f186edf2a2459c06",
    measurementId: "G-KZ1VPQ85BC"
};

// --- FIREBASE INITIALIZATION ---
const firebaseApp = initializeApp(firebaseConfig);
try {
    db = initializeFirestore(firebaseApp, { localCache: memoryLocalCache() });
} catch (error) { console.error("Error enabling Firestore persistence: ", error); }
auth = getAuth(firebaseApp);


function injectAppStyles() {
    const styleId = 'app-styles';
    if (document.getElementById(styleId)) return;

    const css = `
        .product-title-container {
            flex-grow: 1;
        }

        .stage-progression-section { display: flex; flex-direction: column; gap: 12px; margin: 15px 0; }
        .progress-stepper { display: flex; width: 100%; height: 40px; background-color: var(--secondary-bg-color, #e0e0e0); border-radius: 8px; border: 1px solid var(--border-color, #ccc); overflow: hidden; }
        .progress-stepper .step { flex: 1; display: flex; justify-content: center; align-items: center; color: var(--primary-text-color, #333); font-size: 0.75rem; font-weight: 600; border-right: 1px solid var(--border-color, #ccc); transition: background-color 0.4s ease; }
        .progress-stepper .step:last-child { border-right: none; }
        .progress-stepper .step.is-complete { color: #202020; }
        .product-qr-code-wrapper { align-self: center; background-color: white; padding: 5px; border-radius: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); cursor: pointer; }
        .product-qr-code-wrapper img { display: block; width: 90px; height: 90px; }
        .timer-display .time { transition: color 0.3s ease; }
        .timer-display.timer-active .time {
            color: #22c55e; /* Green */
            font-weight: bold;
        }
        .timer-display.timer-paused .time {
            color: #ef4444; /* Red */
            font-weight: bold;
            animation: pulse-red 1.5s infinite ease-in-out;
        }
        .modal {
            display: none;
            position: fixed;
            z-index: 1001;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            overflow: auto;
            background-color: rgba(0,0,0,0.6);
            align-items: center;
            justify-content: center;
        }
        .modal-content {
            background-color: #fefefe;
            margin: auto;
            padding: 20px;
            border: 1px solid #888;
            width: 80%;
            max-width: 400px;
            border-radius: 8px;
            text-align: center;
            position: relative;
        }
        .modal-content .close-button {
            color: #aaa;
            position: absolute;
            top: 10px;
            right: 20px;
            font-size: 28px;
            font-weight: bold;
        }
        .modal-content .close-button:hover,
        .modal-content .close-button:focus {
            color: black;
            text-decoration: none;
            cursor: pointer;
        }
        #largeQrCodeContainer {
            padding: 25px;
            display: flex;
            justify-content: center;
        }
        #largeQrCodeContainer img {
             width: 256px !important;
             height: 256px !important;
        }
        #downloadQrBtn, #printQrModalBtn {
            background-color: #3b82f6;
            color: white;
            padding: 10px 15px;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            margin: 5px;
            font-size: 14px;
        }
        #downloadQrBtn:hover, #printQrModalBtn:hover {
            background-color: #2563eb;
        }
        @keyframes pulse-red {
            0% { opacity: 1; }
            50% { opacity: 0.5; }
            100% { opacity: 1; }
        }

        .product-card.category-bracket { background-color: #E6E6FA; }
        .product-card.category-leaning-post { background-color: #FFFACD; }
        .product-card.category-tanks { background-color: #ADD8E6; }

        .dark-mode .product-card.category-bracket { background-color: #4a4a6b; color: white; }
        .dark-mode .product-card.category-leaning-post { background-color: #6b6a4a; color: white; }
        .dark-mode .product-card.category-tanks { background-color: #4a6b6b; color: white; }

        .dark-mode .editable-title, .dark-mode .editable-qr-id {
            color: white;
        }


        .product-card.task-completed {
            border: 6px solid #16a34a;
        }

        .product-card.task-completed::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: rgba(34, 197, 94, 0.25);
            border-radius: 4px;
            pointer-events: none;
        }

        .priority-icon {
            margin-right: 8px;
            font-size: 1.2em;
        }

        .editable-title, .editable-qr-id {
            font-family: inherit;
            font-size: 1em; /* Adjusted for QR ID */
            font-weight: normal; /* Adjusted for QR ID */
            color: var(--primary-text-color, #333);
            background-color: transparent;
            border: 1px solid transparent;
            border-radius: 4px;
            padding: 4px 6px;
            width: 100%;
            box-sizing: border-box;
            transition: border-color 0.2s;
            resize: none;
            overflow: hidden;
            line-height: 1.3;
        }

        .editable-title {
           font-size: 1.25em;
           font-weight: bold;
        }

        .editable-title:focus, .editable-qr-id:focus {
            outline: none;
            border: 1px solid var(--primary-color, #3b82f6);
            background-color: var(--main-bg-color, #fff);
        }

        .dark-mode .editable-title:focus, .dark-mode .editable-qr-id:focus {
            color: #111;
        }

        .qr-id-container {
            display: flex;
            align-items: center;
            gap: 5px;
        }
        .qr-id-container strong {
            white-space: nowrap;
        }
        .advanced-stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
            gap: 20px;
            margin-bottom: 20px;
        }
        .stat-list-card {
            background-color: var(--surface-color);
            padding: 15px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .stat-list-card h4 {
            margin-top: 0;
            margin-bottom: 10px;
            border-bottom: 1px solid var(--border-color);
            padding-bottom: 10px;
        }
        .stat-list-card ul {
            list-style-type: none;
            padding: 0;
            margin: 0;
        }
        .stat-list-card li {
            display: flex;
            justify-content: space-between;
            padding: 5px 0;
        }
        .stat-list-card li:not(:last-child) {
            border-bottom: 1px solid var(--border-color);
        }
        .delete-product-btn {
            color: #ef4444;
            border-color: #ef4444;
        }
        .delete-product-btn:hover {
            background-color: #ef4444;
            color: white;
        }
        .pagination-controls {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            margin-top: 20px;
        }
        .welding-title {
            font-family: Copperplate, Papyrus, fantasy;
            font-size: 1.5em;
            font-weight: bold;
            margin-bottom: 5px;
            color: #007FFF;
        }
        .world-pagination {
            display: flex;
            align-items: flex-start;
            justify-content: center;
            font-family: Copperplate, Papyrus, fantasy;
        }
        .page-letter-container {
            display: flex;
            flex-direction: column;
            align-items: center;
            cursor: pointer;
            transition: transform 0.2s;
        }
        .page-letter-container:hover {
            transform: scale(1.1);
        }
        .page-letter {
            font-size: 2em;
            font-weight: bold;
            padding: 0 2px;
            color: #007FFF;
        }
        .page-number {
            font-size: 0.8em;
            font-weight: normal;
            color: var(--primary-text-color, #333);
        }
        .dark-mode .page-number {
            color: white;
        }
        .active-page .page-letter {
            text-decoration: underline;
        }
        .active-page .page-number {
            font-weight: bold;
        }
        .shipping-container, .tickets-container {
            margin: 15px 0;
        }
        .shipping-container label, .tickets-container label {
            margin-right: 15px;
            font-weight: bold;
        }

        /* --- MODIFIED: Drag and Drop Animation Styles --- */
        .sortable-ghost {
            opacity: 0.4;
            background-color: #c8ebfb;
            border: 2px dashed #3b82f6;
        }
        .sortable-drag-original {
            opacity: 0.5; /* Fade out the original item */
        }
        .sortable-fallback {
            opacity: 1 !important;
            cursor: grabbing;
            z-index: 9999;
            transform: scale(1.05); /* Give it a "lifted" effect */
            box-shadow: 0 10px 20px rgba(0,0,0,0.2);
        }
    `;
    const styleElement = document.createElement('style');
    styleElement.id = styleId;
    styleElement.innerHTML = css;
    document.head.appendChild(styleElement);
}

// --- HELPER FUNCTIONS ---
function getLastWorkerName(product) {
    if (!product || !product.history || product.history.length === 0) return 'N/A';
    const lastWorkerEvent = [...product.history].reverse().find(h => h.worker && h.worker.toLowerCase() !== 'manager');
    return lastWorkerEvent ? lastWorkerEvent.worker : 'N/A';
}

function formatElapsedTime(milliseconds) {
    if (milliseconds < 0) milliseconds = 0;
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
    const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
}

function calculateElapsedTime(history, status) {
    if (!history) return 0;
    let totalMilliseconds = 0;
    let lastStartTime = null;

    for (const event of history) {
        if (!event.timestamp || typeof event.timestamp.getTime !== 'function') continue;

        const action = event.action.toLowerCase();
        if ((action.includes('started') || action.includes('resumed') || action.includes('reactivated')) && !lastStartTime) {
            lastStartTime = event.timestamp.getTime();
        } else if ((action.includes('paused') || action.includes('finished') || action.includes('completed')) && lastStartTime) {
            totalMilliseconds += event.timestamp.getTime() - lastStartTime;
            lastStartTime = null;
        }
    }

    if (lastStartTime && status === 'started') {
        totalMilliseconds += Date.now() - lastStartTime;
    }

    return totalMilliseconds;
}

// Wrapper for alerts that works in Electron and the browser
function showAlert(message, title = 'Alert', type = 'info') {
    if (window.electronAPI && window.electronAPI.showAlert) {
        window.electronAPI.showAlert({ message, title, type });
    } else {
        alert(`[${title}]: ${message}`);
    }
}

// Wrapper for confirms that works in Electron and the browser
async function showConfirm(message, title = 'Confirm') {
    if (window.electronAPI && window.electronAPI.showConfirmDialog) {
        return await window.electronAPI.showConfirmDialog({ message, title });
    } else {
        return confirm(message);
    }
}

// --- Firebase Authentication ---
onAuthStateChanged(auth, (user) => {
    const authUserIdSpan = document.getElementById('authUserId');
    if (user) {
        currentUserId = user.uid;
        if (authUserIdSpan) authUserIdSpan.textContent = `UserID: ${currentUserId.substring(0, 8)}...`;
        loadDataFromFirestore();
        loadTemplatesFromFirestore();
    } else {
        currentUserId = null;
        if (authUserIdSpan) authUserIdSpan.textContent = "UserID: Not Signed In";
        if (unsubscribeFromProducts) unsubscribeFromProducts();
        if (unsubscribeFromLayout) unsubscribeFromLayout();
        if (unsubscribeFromTemplates) unsubscribeFromTemplates();
        allProducts = [];
        productTemplates = [];
        renderAll();
        signInAnonymously(auth).catch(error => console.error("Anonymous sign-in failed:", error));
    }
});

// --- Firestore Data Handling ---
function loadDataFromFirestore() {
    if (!currentUserId) return;
    if (unsubscribeFromLayout) unsubscribeFromLayout();
    const layoutDocRef = doc(db, LAYOUT_DOC_PATH);
    unsubscribeFromLayout = onSnapshot(layoutDocRef, (docSnap) => {
        if (docSnap.exists() && docSnap.data().taskOrder) {
            customTaskOrder = docSnap.data().taskOrder;
        } else {
            customTaskOrder = [];
        }
        renderAll();
    });

    if (unsubscribeFromProducts) unsubscribeFromProducts();
    const productsCollectionRef = collection(db, TASK_COLLECTION);
    const q = query(productsCollectionRef);

    unsubscribeFromProducts = onSnapshot(q, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
            const productData = change.doc.data();
            const product = {
                id: change.doc.id,
                ...productData,
                history: (productData.history || []).map(hEntry => ({ ...hEntry, timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null }))
            };

            if (change.type === 'added' && product.source === 'auto-shopify' && !alreadyPrinted.has(product.id)) {
                console.log(`New auto-task detected: ${product.boatName}.`);
                // ONLY attempt to print if running in the Electron desktop app
                if (window.electronAPI) {
                    console.log('Running in Electron, triggering print.');
                    handleAutoPrint(product);
                }
                alreadyPrinted.add(product.id);
            }
        });

        const firestoreProducts = snapshot.docs.map(docSnapshot => {
            const productData = docSnapshot.data();
            return {
                id: docSnapshot.id,
                ...productData,
                history: (productData.history || []).map(hEntry => ({ ...hEntry, timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null }))
            };
        });

        allProducts = firestoreProducts;
        renderAll();
    }, (error) => console.error("Error fetching products from Firestore: ", error));
}

function loadTemplatesFromFirestore() {
    if (!currentUserId) return;
    if (unsubscribeFromTemplates) unsubscribeFromTemplates();

    const templatesCollectionRef = collection(db, TEMPLATE_COLLECTION);
    const q = query(templatesCollectionRef);

    unsubscribeFromTemplates = onSnapshot(q, (snapshot) => {
        productTemplates = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        populateTemplateDropdown();
    }, (error) => console.error("Error fetching templates:", error));
}

async function saveTemplateToFirestore(templateData) {
    const templateRef = doc(db, TEMPLATE_COLLECTION, templateData.companyName);
    try {
        await setDoc(templateRef, templateData, { merge: true });
        showAlert("Template saved successfully!", "Success");
    } catch (error) {
        console.error("Error saving template:", error);
        showAlert("Failed to save template.", "Error", "error");
    }
}

async function deleteTemplateFromFirestore(templateId) {
    const templateRef = doc(db, TEMPLATE_COLLECTION, templateId);
    try {
        await deleteDoc(templateRef);
        showAlert("Template deleted successfully!", "Success");
    } catch (error) {
        console.error("Error deleting template:", error);
        showAlert("Failed to delete template.", "Error", "error");
    }
}


async function updateTaskOrderInFirestore(newOrder) {
    const layoutDocRef = doc(db, LAYOUT_DOC_PATH);
    try {
        await setDoc(layoutDocRef, { taskOrder: newOrder }, { merge: true });
    } catch (error) {
        console.error("Error saving task order:", error);
    }
}

async function updateProductInFirestore(productId, updates) {
    const productRef = doc(db, TASK_COLLECTION, productId);
    const firestoreUpdates = { ...updates, lastUpdatedAt: serverTimestamp() };
    try {
        await updateDoc(productRef, firestoreUpdates);
    } catch (error) { console.error("Error updating product in Firestore: ", error); }
}

async function createNewTaskInFirestore(taskData) {
    try {
        const tasksCollectionRef = collection(db, TASK_COLLECTION);
        const docRef = await addDoc(tasksCollectionRef, taskData);
        return docRef;
    } catch (e) {
        console.error("Error adding document: ", e);
        return null;
    }
}

async function deleteProductFromFirestore(productId) {
    const productRef = doc(db, TASK_COLLECTION, productId);
    try {
        await deleteDoc(productRef);
        showAlert("Task deleted successfully!", "Success");
    } catch (error) {
        console.error("Error deleting product from Firestore: ", error);
        showAlert("Failed to delete task.", "Error", "error");
    }
}

// --- UI Rendering Functions ---
function updateAllTimers() {
    const timerElements = document.querySelectorAll('.timer-display');
    timerElements.forEach(timerEl => {
        const productId = timerEl.dataset.productId;
        const product = allProducts.find(p => p.id === productId);
        if (product) {
            const timeElement = timerEl.querySelector('.time');
            timerEl.classList.remove('timer-active', 'timer-paused');

            if (product.taskStatus === 'started') {
                timerEl.classList.add('timer-active');
            } else if (product.taskStatus === 'paused') {
                timerEl.classList.add('timer-paused');
            }

            const elapsedTime = calculateElapsedTime(product.history, product.taskStatus);
            if (timeElement) {
                timeElement.textContent = formatElapsedTime(elapsedTime);
            }
        }
    });
}

async function checkAutoPause() {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();

    if (minutes === lastPauseCheckMinute) {
        return;
    }

    const isPauseTime1 = hours === 12 && minutes === 30; // 12:30 PM
    const isPauseTime2 = hours === 16 && minutes === 20; // 4:20 PM

    if (isPauseTime1 || isPauseTime2) {
        lastPauseCheckMinute = minutes;

        console.log(`Auto-pause triggered at ${hours}:${minutes}`);
        const activeTasks = allProducts.filter(p => p.systemStatus === 'active' && p.taskStatus === 'started');

        if (activeTasks.length > 0) {
            showAlert(`Auto-pausing all active tasks for break time.`, "Break Time");
        }

        for (const task of activeTasks) {
            const newHistoryEntry = {
                timestamp: Timestamp.now(),
                action: `Task auto-paused for break.`,
                worker: "System"
            };
            await updateProductInFirestore(task.id, {
                taskStatus: 'paused',
                history: [...(task.history || []), newHistoryEntry]
            });
        }
    } else {
        lastPauseCheckMinute = -1;
    }
}

function checkWorkerHeartbeats() {
    // This function is defined but not implemented in the provided code.
    // Assuming it's for future use or defined elsewhere.
}

function renderAll() {
    renderDashboardStats();
    applyFilters();
    applyCompletedFilters();
    updateAllTimers();
}

function renderDashboardStats() {
    const statsElement = document.getElementById('dashboardStats');
    const advancedStatsElement = document.getElementById('advancedStats');
    if (!statsElement || !advancedStatsElement) return;

    // Basic Stats
    const totalActive = allProducts.filter(p => p.systemStatus === 'active').length;
    const totalArchived = allProducts.filter(p => p.systemStatus === 'archived').length;
    statsElement.innerHTML = `
        <div class="stat-card"><h4>Total Active</h4><p>${totalActive}</p></div>
        <div class="stat-card"><h4>Total Completed</h4><p>${totalArchived}</p></div>`;

    // Advanced Stats Calculations
    const activeTasks = allProducts.filter(p => p.systemStatus === 'active');
    const completedTasks = allProducts.filter(p => p.systemStatus === 'archived');
    
    const tasksPerWorker = activeTasks.reduce((acc, task) => {
        const worker = task.currentWorker || 'Unassigned';
        acc[worker] = (acc[worker] || 0) + 1;
        return acc;
    }, {});

    const tasksPerStage = activeTasks.reduce((acc, task) => {
        const stage = task.stages ? task.stages[task.currentStageIndex] || 'N/A' : 'N/A';
        acc[stage] = (acc[stage] || 0) + 1;
        return acc;
    }, {});

    const completionTimesPerWorker = {};
    completedTasks.forEach(task => {
        const worker = getLastWorkerName(task);
        if (worker === 'N/A') return;
        const creationEvent = task.history.find(h => h.action.toLowerCase().includes('created'));
        const completionEvent = task.history.find(h => h.action.toLowerCase().includes('completed'));
        if (creationEvent && completionEvent) {
            const duration = completionEvent.timestamp.getTime() - creationEvent.timestamp.getTime();
            if (!completionTimesPerWorker[worker]) {
                completionTimesPerWorker[worker] = { totalTime: 0, count: 0 };
            }
            completionTimesPerWorker[worker].totalTime += duration;
            completionTimesPerWorker[worker].count++;
        }
    });
    const avgCompletionTimePerWorker = Object.entries(completionTimesPerWorker).map(([worker, data]) => {
        return { worker, avgTime: data.totalTime / data.count };
    });

    const timePerStage = {};
    [...standardProductionStages, ...miscProductionStages, ...miscWeldingProductionStages].forEach(stage => timePerStage[stage] = { totalTime: 0, count: 0 });
    completedTasks.forEach(task => {
        let lastStageStartTime = null;
        let lastStageName = null;
        task.history.forEach(event => {
            if (event.action.toLowerCase().includes('started stage')) {
                if (lastStageName && lastStageStartTime && timePerStage[lastStageName]) {
                    const duration = event.timestamp.getTime() - lastStageStartTime;
                    timePerStage[lastStageName].totalTime += duration;
                    timePerStage[lastStageName].count++;
                }
                lastStageName = event.stage;
                lastStageStartTime = event.timestamp.getTime();
            }
        });
    });
    const avgTimePerStage = Object.entries(timePerStage).map(([stage, data]) => {
        return { stage, avgTime: data.count > 0 ? (data.totalTime / data.count) : 0 };
    });

    const lastSeen = {};
    allProducts.forEach(task => {
        if(task.history && task.history.length > 0){
            const lastEvent = task.history[task.history.length - 1];
            if(lastEvent.worker && lastEvent.worker !== 'Manager'){
                if(!lastSeen[lastEvent.worker] || lastSeen[lastEvent.worker] < lastEvent.timestamp){
                    lastSeen[lastEvent.worker] = lastEvent.timestamp;
                }
            }
        }
    });

    const tasksByCategory = allProducts.reduce((acc, task) => {
        const category = task.category || 'Uncategorized';
        acc[category] = (acc[category] || 0) + 1;
        return acc;
    }, {});

    const completionTrend = completedTasks.reduce((acc, task) => {
        const date = task.lastUpdatedAt.toDate().toLocaleDateString();
        acc[date] = (acc[date] || 0) + 1;
        return acc;
    }, {});

    const durationVsPauses = completedTasks.map(task => {
        const duration = calculateElapsedTime(task.history, 'archived') / (1000 * 60); // in minutes
        const pauses = task.history.filter(h => h.action.toLowerCase().includes('paused')).length;
        return { x: pauses, y: duration };
    });

    advancedStatsElement.innerHTML = `
        <div class="stat-list-card">
            <h4>Worker Last Seen Active</h4>
            <ul>${Object.entries(lastSeen).sort((a,b) => b[1] - a[1]).map(([worker, time]) => `<li><span>${worker}</span><span>${time.toLocaleTimeString()}</span></li>`).join('') || '<li>No worker activity</li>'}</ul>
        </div>
    `;

    renderChart('tasksPerStageChart', 'bar', tasksPerStageChart, Object.keys(tasksPerStage), Object.values(tasksPerStage), 'Tasks Per Stage', (instance) => tasksPerStageChart = instance);
    renderChart('tasksPerWorkerChart', 'bar', tasksPerWorkerChart, Object.keys(tasksPerWorker), Object.values(tasksPerWorker), 'Active Tasks Per Worker', (instance) => tasksPerWorkerChart = instance);
    renderChart('tasksByCategoryChart', 'pie', tasksByCategoryChart, Object.keys(tasksByCategory), Object.values(tasksByCategory), 'Tasks by Category', (instance) => tasksByCategoryChart = instance);
    renderChart('completionTrendChart', 'line', completionTrendChart, Object.keys(completionTrend), Object.values(completionTrend), 'Task Completion Trend', (instance) => completionTrendChart = instance);
    renderChart('durationVsPausesScatter', 'scatter', durationVsPausesScatter, null, durationVsPauses, 'Completion Time (min) vs. Pauses', (instance) => durationVsPausesScatter = instance);
    renderChart('avgCompletionTimeChart', 'bar', avgCompletionTimeChart, avgCompletionTimePerWorker.map(i => i.worker), avgCompletionTimePerWorker.map(i => i.avgTime / (1000 * 60)), 'Avg. Completion Time (minutes)', (instance) => avgCompletionTimeChart = instance);
    renderChart('avgTimeInStageChart', 'bar', avgTimeInStageChart, avgTimePerStage.map(i => i.stage), avgTimePerStage.map(i => i.avgTime / (1000 * 60)), 'Avg. Time in Stage (minutes)', (instance) => avgTimeInStageChart = instance);
}

function renderChart(canvasId, type, chartInstance, labels, data, title, setInstance) {
    const isDarkMode = document.body.classList.contains('dark-mode');
    const textColor = isDarkMode ? 'white' : 'black';
    const gridColor = isDarkMode ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';

    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;
    
    const chartData = type === 'scatter' ? {
        datasets: [{
            label: title,
            data: data,
            backgroundColor: 'rgba(54, 162, 235, 0.6)'
        }]
    } : {
        labels: labels,
        datasets: [{
            label: '# of Tasks',
            data: data,
            backgroundColor: [
                'rgba(255, 99, 132, 0.6)', 'rgba(54, 162, 235, 0.6)', 'rgba(255, 206, 86, 0.6)',
                'rgba(75, 192, 192, 0.6)', 'rgba(153, 102, 255, 0.6)', 'rgba(255, 159, 64, 0.6)'
            ],
            borderColor: [
                'rgba(255, 99, 132, 1)', 'rgba(54, 162, 235, 1)', 'rgba(255, 206, 86, 1)',
                'rgba(75, 192, 192, 1)', 'rgba(153, 102, 255, 1)', 'rgba(255, 159, 64, 1)'
            ],
            borderWidth: 1
        }]
    };

    const options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                position: type === 'pie' ? 'top' : 'none',
                labels: { color: textColor }
            },
            title: {
                display: true,
                text: title,
                color: textColor
            }
        },
        scales: (type === 'bar' || type === 'line' || type === 'scatter') ? {
            y: {
                beginAtZero: true,
                ticks: { color: textColor },
                grid: { color: gridColor }
            },
            x: {
                ticks: { color: textColor },
                grid: { color: gridColor }
            }
        } : {}
    };

    if (chartInstance) {
        chartInstance.data = chartData;
        chartInstance.options = options;
        chartInstance.update();
    } else {
        const newChartInstance = new Chart(ctx, { type, data: chartData, options });
        setInstance(newChartInstance);
    }
}


function applyFilters() {
    const searchInput = document.getElementById('searchInput');
    const categoryFilterSelect = document.getElementById('categoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";

    let filtered = allProducts.filter(p => p.systemStatus === 'active');
    if (categoryFilter) { filtered = filtered.filter(p => p.category === categoryFilter); }
    if (searchTerm) {
        filtered = filtered.filter(p => (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) || (p.qrId && p.qrId.toLowerCase().includes(searchTerm)));
    }

    const highPriorityTasks = filtered.filter(p => p.isHighPriority).sort((a, b) => (b.lastUpdatedAt?.toMillis() || 0) - (a.lastUpdatedAt?.toMillis() || 0));
    const normalPriorityTasks = filtered.filter(p => !p.isHighPriority);

    const productMap = new Map(normalPriorityTasks.map(p => [p.id, p]));
    const customSortedNormalTasks = [];
    customTaskOrder.forEach(taskId => {
        if (productMap.has(taskId)) {
            customSortedNormalTasks.push(productMap.get(taskId));
            productMap.delete(taskId);
        }
    });

    const remainingNormalTasks = [...productMap.values()].sort((a, b) => ((b.lastUpdatedAt?.toMillis() || 0) - (a.lastUpdatedAt?.toMillis() || 0)));
    const finalProductList = [...highPriorityTasks, ...customSortedNormalTasks, ...remainingNormalTasks];

    renderProductGrid(finalProductList, 'allProductsView');
}

function applyCompletedFilters() {
    const searchInput = document.getElementById('completedSearchInput');
    const categoryFilterSelect = document.getElementById('completedCategoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";
    let filtered = allProducts.filter(p => p.systemStatus === 'archived');
    if (categoryFilter) { filtered = filtered.filter(p => p.category === categoryFilter); }
    if (searchTerm) {
        filtered = filtered.filter(p => (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) || (p.qrId && p.qrId.toLowerCase().includes(searchTerm)));
    }

    filtered.sort((a, b) => ((b.lastUpdatedAt?.toMillis() || 0) - (a.lastUpdatedAt?.toMillis() || 0)));
    const totalPages = Math.ceil(filtered.length / TASKS_PER_PAGE);
    if (completedCurrentPage > totalPages && totalPages > 0) completedCurrentPage = totalPages;
    else if (completedCurrentPage < 1) completedCurrentPage = 1;

    const startIndex = (completedCurrentPage - 1) * TASKS_PER_PAGE;
    const endIndex = startIndex + TASKS_PER_PAGE;
    const paginatedTasks = filtered.slice(startIndex, endIndex);
    renderProductGrid(paginatedTasks, 'completedProductGrid');

    const paginationControls = document.getElementById('completedPagination');
    paginationControls.innerHTML = '';

    if (totalPages > 1) {
        const weldingTitle = document.createElement('div');
        weldingTitle.className = 'welding-title';
        weldingTitle.textContent = 'Welding';
        paginationControls.appendChild(weldingTitle);

        const worldContainer = document.createElement('div');
        worldContainer.className = 'world-pagination';
        
        const letters = "WORLD";
        for(let i = 0; i < totalPages; i++) {
            const pageNumber = i + 1;
            const letter = letters[i % letters.length];
            
            const letterContainer = document.createElement('div');
            letterContainer.className = 'page-letter-container';
            
            const letterSpan = document.createElement('span');
            letterSpan.className = 'page-letter';
            letterSpan.textContent = letter;
            letterContainer.appendChild(letterSpan);

            const numberSpan = document.createElement('div');
            numberSpan.className = 'page-number';
            numberSpan.textContent = pageNumber;
            letterContainer.appendChild(numberSpan);

            if (pageNumber === completedCurrentPage) {
                letterContainer.classList.add('active-page');
            }

            letterContainer.addEventListener('click', () => {
                completedCurrentPage = pageNumber;
                applyCompletedFilters();
            });
            worldContainer.appendChild(letterContainer);
        }
        paginationControls.appendChild(worldContainer);
    }
}

function renderProductGrid(productsToRender, gridId) {
    const gridElement = document.getElementById(gridId);
    if (!gridElement) return;

    gridElement.innerHTML = productsToRender.length === 0 ? `<p style="text-align:center; color: var(--secondary-color);">No products to display.</p>` : productsToRender.map(p => createProductCard(p)).join('');

    productsToRender.forEach(product => {
        const cardElement = document.getElementById(`product-${product.id}`);
        if (cardElement) attachEventListenersToCard(cardElement, product.id);
    });

    // The following block, which initializes the drag-and-drop feature, has been disabled per your request.
    /*
    if (gridId === 'allProductsView') {
        if (sortableInstance) sortableInstance.destroy();
        sortableInstance = new Sortable(gridElement, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            dragClass: 'sortable-drag-original', 
            fallbackClass: "sortable-fallback",
            forceFallback: true,
            onEnd: function (evt) {
                const newOrder = Array.from(gridElement.children).map(card => card.dataset.id).filter(id => {
                    const product = allProducts.find(p => p.id === id);
                    return product && !product.isHighPriority;
                });
                updateTaskOrderInFirestore(newOrder);
            },
        });
    }
    */
}

function createProductCard(product) {
    // --- MODIFIED: START - Find Proof Image URL ---
    // 1. Find the Proof Image URL from the history array to display above QR
    let proofImgUrl = null;
    if (product.history && Array.isArray(product.history)) {
        // Look for the most recent entry that has a proofImage
        const proofEntry = product.history.find(entry => entry.proofImage);
        if (proofEntry) {
            proofImgUrl = proofEntry.proofImage;
        }
    }
    // --- MODIFIED: END ---

    let cardClass = "product-card";

    const categoryLower = product.category ? product.category.toLowerCase() : '';
    const nameLower = product.boatName ? product.boatName.toLowerCase() : '';

    if (categoryLower === 'tanks' || nameLower.includes('tank')) {
        cardClass += " category-tanks";
    } else if (categoryLower === 'bracket' || nameLower.includes('bracket')) {
        cardClass += " category-bracket";
    } else if (categoryLower === 'leaning post' || nameLower.includes('leaning post')) {
        cardClass += " category-leaning-post";
    }

    if (product.isTaskFinished) {
        cardClass += " task-completed";
    }

    if (product.systemStatus === 'archived') {
        cardClass += " product-archived";
    }

    if (product.isHighPriority && product.systemStatus === 'active') {
        cardClass += " high-priority";
    }

    const lastUpdateTime = product.lastUpdatedAt?.toDate ? product.lastUpdatedAt.toDate().toLocaleString() : "N/A";

    const priorityIconHtml = (product.isHighPriority && product.systemStatus === 'active')
        ? '<span class="priority-icon">🔥</span>'
        : '';

    const titleHtml = `
        <div class="product-title-container">
            ${priorityIconHtml}
            <textarea
                class="editable-title"
                rows="1"
                data-product-id="${product.id}"
            >${product.boatName || 'Unknown Product'}</textarea>
        </div>
    `;

    // --- MODIFIED: START - Insert Thumbnail ABOVE QR ID ---
    const proofThumbnailHtml = proofImgUrl ? `
        <div style="margin: 10px 0; text-align: center;">
            <div style="font-size: 12px; color: #22c55e; font-weight: bold; margin-bottom: 4px;">Proof of Completion:</div>
            <a href="${proofImgUrl}" target="_blank">
                <img src="${proofImgUrl}" alt="Proof" 
                     style="max-width: 100px; max-height: 100px; border-radius: 8px; border: 2px solid #22c55e; cursor: pointer;">
            </a>
        </div>
    ` : '';
    // --- MODIFIED: END ---

    const qrIdHtml = `
        ${proofThumbnailHtml}
        <div class="qr-id-container">
            <strong>QR ID:</strong>
            <textarea
                class="editable-qr-id"
                rows="1"
                data-product-id="${product.id}"
            >${product.qrId || ''}</textarea>
        </div>
    `;

    let stageProgressionHtml = '';
    if (product.stages && Array.isArray(product.stages)) {
        const stages = product.stages;
        const currentIndex = product.currentStageIndex !== undefined ? product.currentStageIndex : 0;
        const stagesDisplayHtml = `
            <div class="progress-stepper">
                ${stages.map((stage, index) => {
                    const isComplete = index < currentIndex;
                    const style = isComplete ? `style="background-color: ${stageColors[index % stageColors.length]};"` : '';
                    return `<div class="step ${isComplete ? 'is-complete' : ''}" ${style}>${stage}</div>`;
                }).join('')}
            </div>
        `;
        const qr = qrcode(4, 'L');
        qr.addData(product.qrId);
        qr.make();
        const qrCodeDataUrl = qr.createDataURL(4, 4);
        const qrCodeImageHtml = `<img src="${qrCodeDataUrl}" alt="QR Code for ${product.qrId}">`;
        stageProgressionHtml = `
            <div class="stage-progression-section">
                ${stagesDisplayHtml}
                <div class="product-qr-code-wrapper" data-qr-id="${product.qrId}">
                    ${qrCodeImageHtml}
                </div>
            </div>
        `;
    }

    let timerClass = '';
    if (product.taskStatus === 'started') {
        timerClass = 'timer-active';
    } else if (product.taskStatus === 'paused') {
        timerClass = 'timer-paused';
    }
    const timerHtml = `<div class="timer-display ${timerClass}" data-product-id="${product.id}"><span class="icon">🕒</span><span class="label">Active Time:</span><span class="time">00:00:00</span></div>`;

    const shippingHtml = `
        <div class="shipping-container">
            <label>Shipping:</label>
            <input type="radio" id="shipping-yes-${product.id}" name="shipping-${product.id}" value="yes" ${product.shipping === 'yes' ? 'checked' : ''}>
            <label for="shipping-yes-${product.id}">Yes</label>
            <input type="radio" id="shipping-no-${product.id}" name="shipping-${product.id}" value="no" ${product.shipping === 'no' ? 'checked' : ''}>
            <label for="shipping-no-${product.id}">No</label>
        </div>
    `;
    
    const ticketsHtml = `
        <div class="tickets-container">
            <label>Tickets:</label>
            <input type="checkbox" id="ticket-yes-${product.id}" name="tickets-yes-${product.id}" value="yes" ${product.tickets?.yes ? 'checked' : ''}>
            <label for="ticket-yes-${product.id}">Yes</label>
            <input type="checkbox" id="ticket-no-${product.id}" name="tickets-no-${product.id}" value="no" ${product.tickets?.no ? 'checked' : ''}>
            <label for="ticket-no-${product.id}">No</label>
        </div>
    `;

    const notesHtml = `<div class="product-notes"><h5>Notes:</h5><textarea id="notes-input-${product.id}">${product.notes || ''}</textarea><button class="save-notes-btn">Save Notes</button></div>`;

    let historyLogHtml = '';
    if (product.history && product.history.length > 0) {
        const processedHistory = product.history.map((entry, i, arr) => {
            let actionText = `${entry.action} <span class="worker-name-label">(by ${entry.worker || 'System'})</span>`;
            if (entry.action.toLowerCase().includes('completed by')) {
                let stageBoundaryIndex = -1;
                for (let j = i - 1; j >= 0; j--) {
                    const prevAction = arr[j].action.toLowerCase();
                    if (prevAction.includes('completed by') || prevAction.includes('task created by') || prevAction.includes('task reactivated by')) {
                        stageBoundaryIndex = j;
                        break;
                    }
                }
                const stageStartIndex = stageBoundaryIndex + 1;
                const stageHistorySlice = arr.slice(stageStartIndex, i + 1);
                const stageDuration = calculateElapsedTime(stageHistorySlice, 'paused');
                actionText += ` (Duration: ${formatElapsedTime(stageDuration)})`;
            }

            // --- MODIFIED: START - Display Thumbnail in History Log ---
            let proofImageHtml = '';
            if (entry.proofImage) {
                // Changed from text link to small thumbnail image
                proofImageHtml = `
                <div style="margin-top: 5px;">
                    <a href="${entry.proofImage}" target="_blank">
                        <img src="${entry.proofImage}" 
                             style="width: 40px; height: 40px; object-fit: cover; border-radius: 4px; border: 1px solid #ccc;" 
                             alt="Proof Thumbnail">
                    </a>
                </div>`;
            }
            // --- MODIFIED: END ---

            return `<div class="history-entry">
                        <span class="timestamp">${entry.timestamp ? entry.timestamp.toLocaleString() : 'Just now'}</span>
                        <span class="action">${actionText}</span>
                        ${proofImageHtml}
                    </div>`;
        });
        historyLogHtml = `<div class="product-history-log"><h5>History Log</h5><div class="history-log-container">${processedHistory.reverse().join('')}</div></div>`;
    }

    const isHighPriority = product.isHighPriority || false;
    const priorityButtonHtml = product.systemStatus === 'active'
        ? `<button class="icon-button toggle-priority-btn" title="${isHighPriority ? 'Set Normal Priority' : 'Set High Priority'}"><i class="fas fa-fire"></i></button>`
        : '';

    let archiveButtonHtml = '';
    if (product.systemStatus === 'active') {
        archiveButtonHtml = `<button class="icon-button archive-product-btn" title="Mark as Completed"><i class="fas fa-check"></i></button>`;
    } else {
        archiveButtonHtml = `
            <button class="icon-button reactivate-product-btn" title="Reactivate Task"><i class="fas fa-undo"></i></button>
            <button class="icon-button delete-product-btn" title="Delete Task Permanently"><i class="fas fa-trash"></i></button>
        `;
    }

    const workerDisplayHtml = `<p><strong>Current Worker:</strong> ${product.currentWorker || 'N/A'}</p>`;
    
    const lastAction = product.history && product.history.length > 0 ? product.history[product.history.length - 1] : null;
    const timeSinceLastAction = lastAction ? formatElapsedTime(Date.now() - (lastAction.timestamp?.getTime() || Date.now())) : 'N/A';


    return `<div class="${cardClass}" id="product-${product.id}" data-id="${product.id}">
                <div class="card-actions">${priorityButtonHtml} ${archiveButtonHtml}</div>
                <div class="product-header">${titleHtml}</div>
                ${qrIdHtml}
                ${workerDisplayHtml}
                <p><small>Last Updated: ${lastUpdateTime}</small></p>
                <p><small>Time Since Last Action: ${timeSinceLastAction}</small></p>
                ${stageProgressionHtml}
                ${timerHtml}
                ${shippingHtml}
                ${ticketsHtml} 
                ${notesHtml}
                ${historyLogHtml}
            </div>`;
}

function attachEventListenersToCard(productCardElement, productId) {
    const product = allProducts.find(p => p.id === productId);
    if (!product) return;

    // --- Editable Title Handler ---
    const titleTextarea = productCardElement.querySelector('.editable-title');
    if (titleTextarea) {
        const originalName = product.boatName;
        const autoResize = () => {
            titleTextarea.style.height = 'auto';
            titleTextarea.style.height = titleTextarea.scrollHeight + 'px';
        };
        autoResize();
        titleTextarea.addEventListener('input', autoResize);

        const saveTitleChange = async () => {
            const newName = titleTextarea.value.trim();
            if (newName && newName !== originalName) {
                try {
                    const newHistoryEntry = { timestamp: Timestamp.now(), action: `Name changed from "${originalName}" to "${newName}".`, worker: "Manager" };
                    await updateProductInFirestore(productId, {
                        boatName: newName,
                        history: [...(product.history || []), newHistoryEntry]
                    });
                    titleTextarea.style.borderColor = '#4CAF50';
                } catch (error) {
                    console.error("Error updating title:", error);
                    titleTextarea.value = originalName;
                    titleTextarea.style.borderColor = '#F44336';
                    autoResize();
                }
                setTimeout(() => { titleTextarea.style.borderColor = '' }, 2000);
            } else {
                titleTextarea.value = originalName;
                autoResize();
            }
        };

        titleTextarea.addEventListener('blur', saveTitleChange);
        titleTextarea.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                titleTextarea.value = originalName;
                autoResize();
                titleTextarea.blur();
            }
        });
    }

    // --- Editable QR ID Handler ---
    const qrIdTextarea = productCardElement.querySelector('.editable-qr-id');
    if (qrIdTextarea) {
        const originalQrId = product.qrId;
        const autoResize = () => {
            qrIdTextarea.style.height = 'auto';
            qrIdTextarea.style.height = qrIdTextarea.scrollHeight + 'px';
        };
        autoResize();
        qrIdTextarea.addEventListener('input', autoResize);

        const saveQrIdChange = async () => {
            const newQrId = qrIdTextarea.value.trim();

            if (!newQrId || newQrId === originalQrId) {
                qrIdTextarea.value = originalQrId;
                autoResize();
                return;
            }

            const isDuplicate = allProducts.some(p => p.qrId === newQrId && p.id !== productId);
            if (isDuplicate) {
                showAlert(`QR ID "${newQrId}" is already in use. Please choose a unique ID.`, "Duplicate QR ID", "error");
                qrIdTextarea.value = originalQrId;
                autoResize();
                return;
            }

            try {
                const newHistoryEntry = { timestamp: Timestamp.now(), action: `QR ID changed from "${originalQrId}" to "${newQrId}".`, worker: "Manager" };
                await updateProductInFirestore(productId, {
                    qrId: newQrId,
                    history: [...(product.history || []), newHistoryEntry]
                });
                qrIdTextarea.style.borderColor = '#4CAF50';
            } catch (error) {
                console.error("Error updating QR ID:", error);
                showAlert("Failed to update QR ID.", "Error", "error");
                qrIdTextarea.value = originalQrId;
                qrIdTextarea.style.borderColor = '#F44336';
                autoResize();
            }
            setTimeout(() => { qrIdTextarea.style.borderColor = '' }, 2000);
        };

        qrIdTextarea.addEventListener('blur', saveQrIdChange);
        qrIdTextarea.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                qrIdTextarea.blur();
            }
            if (e.key === 'Escape') {
                qrIdTextarea.value = originalQrId;
                autoResize();
                qrIdTextarea.blur();
            }
        });
    }

    // --- Shipping Radio Button Handler ---
    const shippingRadios = productCardElement.querySelectorAll(`input[name="shipping-${productId}"]`);
    shippingRadios.forEach(radio => {
        radio.addEventListener('change', async (e) => {
            const newShippingStatus = e.target.value;
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Shipping status changed to "${newShippingStatus}".`, worker: "Manager" };
            await updateProductInFirestore(productId, { shipping: newShippingStatus, history: [...(product.history || []), newHistoryEntry] });
        });
    });

    // --- Tickets Checkbox Handler ---
    const ticketYesCheckbox = productCardElement.querySelector(`#ticket-yes-${productId}`);
    const ticketNoCheckbox = productCardElement.querySelector(`#ticket-no-${productId}`);
    
    const handleTicketChange = async () => {
        const isYesChecked = ticketYesCheckbox.checked;
        const isNoChecked = ticketNoCheckbox.checked;

        const newTicketsState = { yes: isYesChecked, no: isNoChecked };

        const checkedOptions = [];
        if (isYesChecked) checkedOptions.push('Yes');
        if (isNoChecked) checkedOptions.push('No');
        const selectionText = checkedOptions.length > 0 ? checkedOptions.join(', ') : 'None';
        const historyMessage = `Tickets updated: ${selectionText}`;

        const newHistoryEntry = { timestamp: Timestamp.now(), action: historyMessage, worker: "Manager" };
        
        await updateProductInFirestore(productId, {
            tickets: newTicketsState,
            history: [...(product.history || []), newHistoryEntry]
        });
    };

    if (ticketYesCheckbox) ticketYesCheckbox.addEventListener('change', handleTicketChange);
    if (ticketNoCheckbox) ticketNoCheckbox.addEventListener('change', handleTicketChange);


    productCardElement.querySelector('.save-notes-btn')?.addEventListener('click', async () => {
        const newNotes = productCardElement.querySelector(`#notes-input-${productId}`).value;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Notes updated.`, worker: "Manager" };
        await updateProductInFirestore(productId, { notes: newNotes, history: [...(product.history || []), newHistoryEntry] });
        showAlert("Notes saved successfully!", "Success");
    });

    productCardElement.querySelector('.archive-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to archive "${product.boatName || product.id}"?`);
        if (confirmed) {
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Task has been marked as Completed by Manager`, worker: "Manager" };
            await updateProductInFirestore(productId, {
                systemStatus: 'archived',
                isTaskFinished: true,
                history: [...(product.history || []), newHistoryEntry]
            });
        }
    });

    productCardElement.querySelector('.reactivate-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to reactivate "${product.boatName || product.id}"?`);
        if (confirmed) {
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Task Reactivated by Manager`, worker: "Manager" };
            await updateProductInFirestore(productId, { systemStatus: 'active', history: [...(product.history || []), newHistoryEntry] });
        }
    });

    productCardElement.querySelector('.delete-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to PERMANENTLY DELETE "${product.boatName || product.id}"? This action cannot be undone.`);
        if (confirmed) {
            await deleteProductFromFirestore(productId);
        }
    });

    productCardElement.querySelector('.toggle-priority-btn')?.addEventListener('click', async () => {
        const newPriority = !product.isHighPriority;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Priority changed to ${newPriority ? 'High' : 'Normal'}.`, worker: "Manager" };
        await updateProductInFirestore(productId, { isHighPriority: newPriority, history: [...(product.history || []), newHistoryEntry] });
    });

    productCardElement.querySelector('.product-qr-code-wrapper')?.addEventListener('click', (e) => {
        const qrId = e.currentTarget.dataset.qrId;
        const product = allProducts.find(p => p.qrId === qrId);
        showPrintModal(product);
    });
}

function showPrintModal(product) {
    if (!product || !product.qrId) return;

    const modal = document.getElementById('qrCodeModal');
    const container = document.getElementById('largeQrCodeContainer');
    const downloadBtn = document.getElementById('downloadQrBtn');
    const printBtn = document.getElementById('printQrModalBtn');

    if (modal && container && downloadBtn && printBtn) {
        container.innerHTML = '';
        const qr = qrcode(4, 'L');
        qr.addData(product.qrId);
        qr.make();
        const imgTag = qr.createImgTag(10, 10);
        container.innerHTML = imgTag;

        const qrDataUrl = container.querySelector('img').src;

        downloadBtn.onclick = () => {
            const a = document.createElement('a');
            a.href = qrDataUrl;
            a.download = `${product.qrId}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        };

        printBtn.onclick = () => {
            handleAutoPrint(product, false); // Not silent when manually triggered
        };

        modal.style.display = 'flex';
    }
}


function injectQrModal() {
    if (document.getElementById('qrCodeModal')) return;
    const modalHtml = `
        <div id="qrCodeModal" class="modal">
            <div class="modal-content">
                <span class="close-button">&times;</span>
                <h4>Task QR Code</h4>
                <div id="largeQrCodeContainer"></div>
                <div style="display: flex; gap: 10px; justify-content: center; margin-top: 15px;">
                    <button id="printQrModalBtn">Print QR Code</button>
                    <button id="downloadQrBtn">Download QR</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const modal = document.getElementById('qrCodeModal');
    const closeBtn = modal.querySelector('.close-button');

    closeBtn.onclick = () => modal.style.display = 'none';
    window.onclick = (event) => {
        if (event.target == modal) {
            modal.style.display = 'none';
        }
    };
}

async function handleAutoPrint(product, isSilent = true) {
    if (!product || !product.qrId) return;

    // This function now handles both Electron and Web printing.
    // In Electron, it will be silent. In the browser, it will ask for confirmation.
    if (window.electronAPI && window.electronAPI.printLabel) {
        // Electron Environment: Use silent printing
        const qr = qrcode(4, 'L');
        qr.addData(product.qrId);
        qr.make();
        const qrCodeDataUrl = qr.createDataURL(10, 10);

        const printContent = `
            <html>
                <body style="text-align: center; margin-top: 20px; font-family: sans-serif;">
                    <img src="${qrCodeDataUrl}" style="width: 250px; height: 250px;">
                    <p style="font-size: 18px; font-weight: bold;">${product.qrId}</p>
                    <p style="font-size: 16px;">${product.boatName}</p>
                </body>
            </html>
        `;
        window.electronAPI.printLabel(printContent, { silent: isSilent });

    } else {
        // Web (PWA) Environment: Fallback to confirmation dialog
        const confirmed = await showConfirm(`A new task "${product.boatName}" was added. Print the label now?`);
        if (confirmed) {
            const printWindow = window.open('', '_blank');
            if (printWindow) {
                const qr = qrcode(4, 'L');
                qr.addData(product.qrId);
                qr.make();
                const qrCodeDataUrl = qr.createDataURL(10, 10);
                printWindow.document.write(`
                    <html>
                        <head><title>Print QR Code - ${product.qrId}</title></head>
                        <body style="text-align: center; margin: 20px;">
                            <img src="${qrCodeDataUrl}" style="width: 300px; height: 300px;">
                            <div style="font-size: 24px; font-weight: bold;">${product.qrId}</div>
                            <div>${product.boatName}</div>
                        </body>
                    </html>
                `);
                printWindow.document.close();
                printWindow.onload = function() {
                    printWindow.print();
                    printWindow.close();
                };
            } else {
                showAlert("Popup blocked. Please allow popups for printing.", "Print Error", "error");
            }
        }
    }
}


function openTab(targetTabName) {
    if (targetTabName === 'Completed') completedCurrentPage = 1;
    document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove('active'));
    document.querySelectorAll(".tab-button").forEach(tb => tb.classList.remove('active'));
    const activeTabContent = document.getElementById(targetTabName);
    if (activeTabContent) activeTabContent.classList.add('active');
    const activeButton = document.querySelector(`.tab-button[data-tab-target="${targetTabName}"]`);
    if (activeButton) activeButton.classList.add('active');
    if (targetTabName === 'Dashboard') applyFilters();
    else if (targetTabName === 'Completed') applyCompletedFilters();
}

function exportToCsv() {
    const headers = [
        "WorkerName", "ProductID", "ProductName", "ProductCategory", "PriorityStatus",
        "Start (Date & Time )", "End (Date & Time )", "IdleTime", "Manager Notes"
    ];

    const rows = allProducts.map(product => {
        const findEvent = (actionSubstring) => product.history.find(h => h.action.toLowerCase().includes(actionSubstring.toLowerCase()));

        const workerName = getLastWorkerName(product);
        const productId = product.qrId || 'N/A';
        const productName = product.boatName || 'N/A';
        const productCategory = product.category || 'N/A';
        const priorityStatus = product.isHighPriority ? 'High' : 'Normal';

        const creationEvent = findEvent('created');
        const startDate = creationEvent ? creationEvent.timestamp?.toLocaleString() : 'N/A';

        const completionEvent = findEvent('completed');
        const endDate = completionEvent ? completionEvent.timestamp?.toLocaleString() : 'N/A';

        let idleTimeStr = 'N/A';
        if (creationEvent && completionEvent && creationEvent.timestamp && completionEvent.timestamp) {
            const lifespanMs = completionEvent.timestamp.getTime() - creationEvent.timestamp.getTime();
            const activeTimeMs = calculateElapsedTime(product.history, 'archived');
            const totalIdleTimeMs = lifespanMs > activeTimeMs ? lifespanMs - activeTimeMs : 0;
            idleTimeStr = formatElapsedTime(totalIdleTimeMs);
        }

        const managerNotes = product.notes || '';

        return [
            workerName, productId, productName, productCategory, priorityStatus,
            startDate, endDate, idleTimeStr, managerNotes
        ];
    });

    const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(field => `"${String(field || '').replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", "logistics_export.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

function populateTemplateDropdown() {
    const select = document.getElementById('productTemplateSelect');
    if (!select) return;

    const firstOption = select.options[0];
    select.innerHTML = '';
    select.appendChild(firstOption);

    productTemplates.sort((a, b) => a.id.localeCompare(b.id)).forEach(template => {
        const option = document.createElement('option');
        option.value = template.id;
        option.textContent = template.id;
        select.appendChild(option);
    });
}


function setupApp() {
    injectAppStyles();
    injectQrModal();

    const miscOption = new Option("Miscellaneous pieces", "Miscellaneous pieces");
    const miscWeldingOption = new Option("Miscellaneous Pieces/ Welding", "Miscellaneous Pieces/ Welding");
    const taskModalCategory = document.getElementById('category');
    const dashboardCategoryFilter = document.getElementById('categoryFilter');
    const completedCategoryFilter = document.getElementById('completedCategoryFilter');

    if (taskModalCategory) {
        taskModalCategory.add(miscOption.cloneNode(true));
        taskModalCategory.add(miscWeldingOption.cloneNode(true));
    }
    if (dashboardCategoryFilter) {
        dashboardCategoryFilter.add(miscOption.cloneNode(true));
        dashboardCategoryFilter.add(miscWeldingOption.cloneNode(true));
    }
    if (completedCategoryFilter) {
        completedCategoryFilter.add(miscOption.cloneNode(true));
        completedCategoryFilter.add(miscWeldingOption.cloneNode(true));
    }
    
    document.getElementById('darkModeToggle').addEventListener('click', () => {
        const isDarkMode = document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', isDarkMode);
        renderAll();
    });
    document.querySelectorAll('.tab-button').forEach(button => {
        button.addEventListener('click', () => openTab(button.dataset.tabTarget));
    });
    document.getElementById('applyFiltersButton').addEventListener('click', applyFilters);
    document.getElementById('searchInput').addEventListener('input', applyFilters);
    document.getElementById('categoryFilter').addEventListener('change', applyFilters);
    document.getElementById('applyCompletedFiltersButton').addEventListener('click', applyCompletedFilters);
    document.getElementById('completedSearchInput').addEventListener('input', applyCompletedFilters);
    document.getElementById('completedCategoryFilter').addEventListener('change', applyCompletedFilters);

    document.getElementById('exportCsvButton').addEventListener('click', exportToCsv);

    const modal = document.getElementById("taskModal");
    const createTaskBtn = document.getElementById("createNewTaskBtn");
    const closeBtn = modal.querySelector(".modal-content .close-button");
    const taskForm = document.getElementById("taskForm");
    const qrPreview = document.getElementById("qrPreview");
    const qrCodeContainer = document.getElementById("qrCodeContainer");
    const qrIdText = document.getElementById("qrIdText");

    createTaskBtn.onclick = function() {
        taskForm.reset();
        taskForm.style.display = "block";
        qrPreview.style.display = "none";
        document.getElementById("modalTitle").textContent = "Create New Task";
        modal.style.display = "block";
        const printButton = document.getElementById('printQrBtn');
        if (printButton) {
            printButton.style.display = 'inline-block';
        }
    };
    closeBtn.onclick = function() { modal.style.display = "none"; };
    window.onclick = function(event) { if (event.target == modal) { modal.style.display = "none"; } };

    taskForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const boatName = event.target.boatName.value;
        const category = event.target.category.value;
        const notes = event.target.notes.value;
        const qrId = `WWT-${Date.now()}`;

        let stagesForTask;
        if (category === 'Miscellaneous pieces') {
            stagesForTask = miscProductionStages;
        } else if (category === 'Miscellaneous Pieces/ Welding') {
            stagesForTask = miscWeldingProductionStages;
        } else {
            stagesForTask = standardProductionStages;
        }

        const newTask = {
            boatName, category, notes, qrId, systemStatus: "active", isHighPriority: false,
            lastUpdatedAt: serverTimestamp(),
            history: [{ action: "Task Created by Manager", timestamp: Timestamp.now(), worker: "Manager" }],
            stages: stagesForTask,
            currentStageIndex: 0,
            isTaskFinished: false,
            taskStatus: 'pending',
            currentWorker: 'None'
        };

        const newDocRef = await createNewTaskInFirestore(newTask);
        if (newDocRef) {
            const newOrder = [newDocRef.id, ...customTaskOrder];
            await updateTaskOrderInFirestore(newOrder);

            document.getElementById("modalTitle").textContent = "Task Created Successfully!";
            taskForm.style.display = "none";
            qrPreview.style.display = "block";
            qrCodeContainer.innerHTML = "";
            const qr = qrcode(4, 'L');
            qr.addData(qrId);
            qr.make();
            qrCodeContainer.innerHTML = qr.createImgTag(5);
            qrIdText.textContent = qrId;

            const printButton = document.getElementById('printQrBtn');
            if (printButton) {
                printButton.style.display = 'none';
            }
        }
    });

    const companyModal = document.getElementById("companyTaskModal");
    const createCompanyTaskBtn = document.getElementById("createCompanyTaskBtn");
    const companyCloseBtn = companyModal.querySelector(".modal-content .close-button");
    const companyTaskForm = document.getElementById("companyTaskForm");
    const productTemplateSelect = document.getElementById('productTemplateSelect');
    const saveTemplateBtn = document.getElementById('saveTemplateBtn');
    const deleteTemplateBtn = document.getElementById('deleteTemplateBtn');


    createCompanyTaskBtn.onclick = function() {
        companyTaskForm.reset();
        productTemplateSelect.value = '';
        deleteTemplateBtn.style.display = 'none';
        companyModal.style.display = "block";
    };
    companyCloseBtn.onclick = function() { companyModal.style.display = "none"; };
    window.addEventListener('click', (event) => {
        if (event.target == companyModal) {
            companyModal.style.display = "none";
        }
    });

    productTemplateSelect.addEventListener('change', () => {
        const selectedTemplateId = productTemplateSelect.value;
        const template = productTemplates.find(t => t.id === selectedTemplateId);
        if (template) {
            document.getElementById('companyName').value = template.companyName || '';
            document.getElementById('productName').value = template.productName || '';
            document.getElementById('purchaseOrder').value = template.purchaseOrder || '';
            document.getElementById('gallonFixed').value = template.gallonFixed || '';
            deleteTemplateBtn.style.display = 'inline-block';
        } else {
            companyTaskForm.reset();
            productTemplateSelect.value = '';
            deleteTemplateBtn.style.display = 'none';
        }
    });

    saveTemplateBtn.addEventListener('click', async () => {
        const companyName = document.getElementById('companyName').value;
        if (!companyName) {
            showAlert("Company Name is required to save a template.", "Missing Information", "warning");
            return;
        }

        const templateData = {
            companyName: companyName,
            productName: document.getElementById('productName').value,
            purchaseOrder: document.getElementById('purchaseOrder').value,
            gallonFixed: document.getElementById('gallonFixed').value
        };

        await saveTemplateToFirestore(templateData);
    });

    deleteTemplateBtn.addEventListener('click', async () => {
        const selectedTemplateId = productTemplateSelect.value;
        if (!selectedTemplateId) {
            showAlert("No template selected to delete.", "Error", "error");
            return;
        }
        const confirmed = await showConfirm(`Are you sure you want to delete the template for "${selectedTemplateId}"?`);
        if (confirmed) {
            await deleteTemplateFromFirestore(selectedTemplateId);
            companyTaskForm.reset();
            productTemplateSelect.value = '';
            deleteTemplateBtn.style.display = 'none';
        }
    });


    companyTaskForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const companyName = event.target.companyName.value;
        const productName = event.target.productName.value;
        const quantity = parseInt(event.target.quantity.value, 10);
        const purchaseOrder = event.target.purchaseOrder.value;
        const gallonFixed = event.target.gallonFixed.value;

        for (let i = 1; i <= quantity; i++) {
            const boatName = `${companyName} - ${productName} [PO: ${purchaseOrder}] [Gallons: ${gallonFixed}] (${i} of ${quantity})`;
            const qrId = `WWT-${Date.now()}-${i}`;
            const newTask = {
                boatName,
                category: "Tanks",
                notes: `PO: ${purchaseOrder}`,
                qrId,
                systemStatus: "active",
                isHighPriority: false,
                lastUpdatedAt: serverTimestamp(),
                history: [{ action: "Task Created by Manager", timestamp: Timestamp.now(), worker: "Manager" }],
                stages: standardProductionStages,
                currentStageIndex: 0,
                isTaskFinished: false,
                taskStatus: 'pending',
                currentWorker: 'None'
            };
            await createNewTaskInFirestore(newTask);
        }
        companyModal.style.display = "none";
        showAlert(`${quantity} tasks created successfully!`, "Success");
    });

    const reportModal = document.getElementById("reportModal");
    const generateReportBtn = document.getElementById("generateReportBtn");
    const reportCloseBtn = reportModal.querySelector(".modal-content .close-button");
    const reportForm = document.getElementById("reportForm");
    const printReportBtn = document.getElementById("printReportBtn");

    generateReportBtn.onclick = function() {
        reportForm.reset();
        document.getElementById('reportContent').innerHTML = '';
        printReportBtn.style.display = 'none';
        reportModal.style.display = 'block';
    };
    reportCloseBtn.onclick = function() { reportModal.style.display = "none"; };
    window.addEventListener('click', (event) => {
        if (event.target == reportModal) {
            reportModal.style.display = "none";
        }
    });

    reportForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const startDate = new Date(event.target.startDate.value);
        const endDate = new Date(event.target.endDate.value);
        endDate.setHours(23, 59, 59, 999);

        const filteredTasks = allProducts.filter(p => {
            const completedEvent = p.history.find(h => h.action.toLowerCase().includes('completed'));
            if (!completedEvent) return false;
            const completedDate = completedEvent.timestamp;
            return completedDate >= startDate && completedDate <= endDate;
        });

        const reportContent = document.getElementById('reportContent');
        reportContent.innerHTML = `<h3>Report from ${startDate.toLocaleDateString()} to ${endDate.toLocaleDateString()}</h3>`;

        const tasksCompleted = filteredTasks.length;
        reportContent.innerHTML += `<p><strong>Total Tasks Completed:</strong> ${tasksCompleted}</p>`;

        printReportBtn.style.display = 'block';
    });

    printReportBtn.addEventListener('click', () => {
        const reportContent = document.getElementById('reportContent').innerHTML;
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <html>
                <head><title>Report</title></head>
                <body>${reportContent}</body>
            </html>
        `);
        printWindow.document.close();
        printWindow.print();
    });

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        updateAllTimers();
        checkAutoPause();
    }, 1000);
    
    if (heartbeatCheckerInterval) clearInterval(heartbeatCheckerInterval);
    heartbeatCheckerInterval = setInterval(checkWorkerHeartbeats, 15000);

    if(localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
    openTab('Dashboard');
}

document.addEventListener('DOMContentLoaded', setupApp);