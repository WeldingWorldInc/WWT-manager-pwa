// manager/renderer.js

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    initializeFirestore, memoryLocalCache, collection, doc, addDoc, 
    updateDoc, onSnapshot, query, Timestamp, orderBy, serverTimestamp, setDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Load CSS dynamically
window.electronAPI.getStyleCss().then(css => {
    const styleElement = document.createElement('style');
    styleElement.innerHTML = css;
    document.head.appendChild(styleElement);
}).catch(err => console.error('Failed to load CSS', err));

// --- Global Variables & Constants ---
const TASK_COLLECTION = 'manufacturingTasks';
const LAYOUT_DOC_PATH = 'dashboardSettings/mainLayout';
const productionStages = ["Folding", "Welding 'MIG'", "Welding 'TIG'", "Painting/Checking"];
const stageColors = ['#BDE0FE', '#FFDDC1', '#C1FFD7', '#F3C1FF'];
let allProducts = [];
let customTaskOrder = [];
let sortableInstance = null;
let db;
let auth;
let currentUserId = null;
let unsubscribeFromProducts = null;
let unsubscribeFromLayout = null;
let completedCurrentPage = 1;
const TASKS_PER_PAGE = 12;
let timerInterval = null;
let alreadyPrinted = new Set();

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
        .product-card {
            position: relative;
            overflow: hidden;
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
        #downloadQrBtn {
            background-color: #3b82f6;
            color: white;
            padding: 10px 15px;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            margin-top: 15px;
            font-size: 14px;
        }
        #downloadQrBtn:hover {
            background-color: #2563eb;
        }
        @keyframes pulse-red {
            0% { opacity: 1; }
            50% { opacity: 0.5; }
            100% { opacity: 1; }
        }

        /* Category Colors */
        .product-card.category-bracket { background-color: #E6E6FA; } /* Light Purple (Lavender) */
        .product-card.category-leaning-post { background-color: #FFFACD; } /* Light Yellow (LemonChiffon) */
        .product-card.category-tanks { background-color: #ADD8E6; } /* Light Blue */

        /* --- Styles for Completed Tasks --- */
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

        /* --- NEW: Style for the Fire Icon --- */
        .priority-icon {
            margin-right: 8px;
            font-size: 1.2em; /* Make icon slightly larger */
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


function showAlert(message, title = 'Alert', type = 'info') {
    if (window.electronAPI && window.electronAPI.showAlert) {
        window.electronAPI.showAlert({ message, title, type });
    } else {
        alert(`[${title}]: ${message}`);
    }
}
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
    } else {
        currentUserId = null;
        if (authUserIdSpan) authUserIdSpan.textContent = "UserID: Not Signed In";
        if (unsubscribeFromProducts) unsubscribeFromProducts();
        if (unsubscribeFromLayout) unsubscribeFromLayout();
        allProducts = []; 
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
        let firestoreProducts = [];
        snapshot.docChanges().forEach((change) => {
            const productData = change.doc.data();
            const product = {
                id: change.doc.id,
                ...productData,
                history: (productData.history || []).map(hEntry => ({ ...hEntry, timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null }))
            };

            if (change.type === 'added' && product.source === 'auto-shopify' && !alreadyPrinted.has(product.id)) {
                console.log(`New auto-task detected: ${product.boatName}. Triggering silent print.`);
                silentlyPrintQrCode(product);
                alreadyPrinted.add(product.id);
            }
        });

        snapshot.forEach((docSnapshot) => {
            const productData = docSnapshot.data();
            firestoreProducts.push({
                id: docSnapshot.id,
                ...productData,
                history: (productData.history || []).map(hEntry => ({ ...hEntry, timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null }))
            });
        });

        allProducts = firestoreProducts;
        renderAll();
    }, (error) => console.error("Error fetching products from Firestore: ", error));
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
            timeElement.textContent = formatElapsedTime(elapsedTime);
        }
    });
}

function renderAll() {
    renderDashboardStats();
    applyFilters();
    applyCompletedFilters();
    updateAllTimers();
}

function renderDashboardStats() {
    const statsElement = document.getElementById('dashboardStats');
    if (!statsElement) return;
    const totalActive = allProducts.filter(p => p.systemStatus === 'active').length;
    const totalArchived = allProducts.filter(p => p.systemStatus === 'archived').length;
    statsElement.innerHTML = `
        <div class="stat-card"><h4>Total Active</h4><p>${totalActive}</p></div>
        <div class="stat-card"><h4>Total Completed</h4><p>${totalArchived}</p></div>`;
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

    const pageInfo = document.getElementById('completedPageInfo');
    const prevBtn = document.getElementById('prevCompletedPage');
    const nextBtn = document.getElementById('nextCompletedPage');
    const paginationControls = document.getElementById('completedPagination');

    if (totalPages > 1) {
        paginationControls.style.display = 'flex';
        pageInfo.textContent = `Page ${completedCurrentPage} of ${totalPages}`;
        prevBtn.disabled = completedCurrentPage === 1;
        nextBtn.disabled = completedCurrentPage >= totalPages;
    } else {
        paginationControls.style.display = 'none';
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

    if (gridId === 'allProductsView') {
        if (sortableInstance) sortableInstance.destroy();
        sortableInstance = new Sortable(gridElement, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            dragClass: 'sortable-drag',
            onEnd: function (evt) {
                const newOrder = Array.from(gridElement.children).map(card => card.dataset.id).filter(id => {
                    const product = allProducts.find(p => p.id === id);
                    return product && !product.isHighPriority;
                });
                updateTaskOrderInFirestore(newOrder);
            },
        });
    }
}

function createProductCard(product) {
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
    
    const lastUpdateTime = product.lastUpdatedAt?.toDate ? product.lastUpdatedAt.toDate().toLocaleString() : "N/A";
    
    // --- FINAL FIX: Conditionally create the priority icon HTML ---
    const priorityIconHtml = (product.isHighPriority && product.systemStatus === 'active')
        ? '<span class="priority-icon">🔥</span>'
        : '';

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
            
            return `<div class="history-entry"><span class="timestamp">${entry.timestamp ? entry.timestamp.toLocaleString() : 'Just now'}</span><span class="action">${actionText}</span></div>`;
        });
        
        historyLogHtml = `<div class="product-history-log"><h5>History Log</h5><div class="history-log-container">${processedHistory.reverse().join('')}</div></div>`;
    }

    const archiveButtonHtml = product.systemStatus === 'active' ? `<button class="archive-product-btn">Mark as Completed</button>` : `<button class="reactivate-product-btn">Reactivate Task</button>`;
    const priorityButtonHtml = product.systemStatus === 'active' ? `<button class="toggle-priority-btn">${product.isHighPriority ? 'Set Normal Priority' : 'Set High Priority'}</button>` : '';
        
    const workerDisplayHtml = `<p><strong>Current Worker:</strong> ${product.currentWorker || 'N/A'}</p>`;

    return `<div class="${cardClass}" id="product-${product.id}" data-id="${product.id}">
                <div class="product-header">
                    <h3>${priorityIconHtml}${product.boatName || 'Unknown Product'}</h3>
                    <div>${priorityButtonHtml} ${archiveButtonHtml}</div>
                </div>
                <p><strong>QR ID:</strong> ${product.qrId || 'Not set'}</p>
                ${workerDisplayHtml} 
                <p><small>Last Updated: ${lastUpdateTime}</small></p>
                ${stageProgressionHtml}
                ${timerHtml}
                ${notesHtml}
                ${historyLogHtml}
            </div>`;
}

function attachEventListenersToCard(productCardElement, productId) {
    const product = allProducts.find(p => p.id === productId);
    if (!product) return;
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
    productCardElement.querySelector('.toggle-priority-btn')?.addEventListener('click', async () => {
        const newPriority = !product.isHighPriority;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Priority changed to ${newPriority ? 'High' : 'Normal'}.`, worker: "Manager" };
        await updateProductInFirestore(productId, { isHighPriority: newPriority, history: [...(product.history || []), newHistoryEntry] });
    });
    productCardElement.querySelector('.product-qr-code-wrapper')?.addEventListener('click', (e) => {
        const qrId = e.currentTarget.dataset.qrId;
        const modal = document.getElementById('qrCodeModal');
        const container = document.getElementById('largeQrCodeContainer');
        const downloadBtn = document.getElementById('downloadQrBtn');
        if (modal && container && downloadBtn) {
            container.innerHTML = '';
            const qr = qrcode(4, 'L');
            qr.addData(qrId);
            qr.make();
            const imgTag = qr.createImgTag(10, 10);
            container.innerHTML = imgTag;
            
            const qrDataUrl = container.querySelector('img').src;
            downloadBtn.onclick = () => {
                const a = document.createElement('a');
                a.href = qrDataUrl;
                a.download = `${qrId}.png`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            };
            
            modal.style.display = 'flex';
        }
    });
}

function injectQrModal() {
    if (document.getElementById('qrCodeModal')) return;
    const modalHtml = `
        <div id="qrCodeModal" class="modal">
            <div class="modal-content">
                <span class="close-button">&times;</span>
                <h4>Task QR Code</h4>
                <div id="largeQrCodeContainer"></div>
                <button id="downloadQrBtn">Download QR</button>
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

function silentlyPrintQrCode(product) {
    if (!product || !product.qrId) return;

    const qr = qrcode(4, 'L');
    qr.addData(product.qrId);
    qr.make();
    const qrCodeDataUrl = qr.createDataURL(10, 10);

    const printOptions = {
        silent: true 
    };

    const printContent = `
        <html>
            <body style="text-align: center; margin-top: 20px; font-family: sans-serif;">
                <img src="${qrCodeDataUrl}" style="width: 250px; height: 250px;">
                <p style="font-size: 18px; font-weight: bold;">${product.qrId}</p>
                <p style="font-size: 16px;">${product.boatName}</p>
            </body>
        </html>
    `;

    if (window.electronAPI && window.electronAPI.printLabel) {
        window.electronAPI.printLabel(printContent, printOptions);
    } else {
        console.error("Silent print function (window.electronAPI.printLabel) not found. Make sure it's set up in your Electron main process and preload script.");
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
        "Product ID (QR ID)",
        "Product Name",
        "Product Category",
        "Product Registration Date",
        "Date Completed",
        "System Status",
        "Priority Status",
        "Total Lifespan (Days)",
        "Total Active Work Time (HH:MM:SS)",
        "Total Idle Time (HH:MM:SS)",
        "Manager Notes"
    ];

    const rows = allProducts.map(product => {
        const creationDate = product.history.length > 0 ? product.history[0].timestamp : null;
        const completionEvent = product.history.find(h => h.action.includes("Task has been marked as Completed"));
        const completionDate = completionEvent ? completionEvent.timestamp : null;

        let lifespanDays = 'N/A';
        let totalIdleTimeMs = 0;
        if (creationDate && completionDate) {
            const lifespanMs = completionDate.getTime() - creationDate.getTime();
            lifespanDays = (lifespanMs / (1000 * 60 * 60 * 24)).toFixed(2);
            const activeTimeMs = calculateElapsedTime(product.history, 'archived');
            totalIdleTimeMs = lifespanMs - activeTimeMs;
        }
        
        const activeTimeStr = formatElapsedTime(calculateElapsedTime(product.history, product.systemStatus));
        const idleTimeStr = formatElapsedTime(totalIdleTimeMs);

        const notes = `"${(product.notes || '').replace(/"/g, '""')}"`;

        return [
            product.qrId || 'N/A',
            product.boatName || 'N/A',
            product.category || 'N/A',
            creationDate ? creationDate.toLocaleString() : 'N/A',
            completionDate ? completionDate.toLocaleString() : 'N/A',
            product.systemStatus || 'N/A',
            product.isHighPriority ? 'High' : 'Normal',
            lifespanDays,
            activeTimeStr,
            idleTimeStr,
            notes
        ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", "task_export.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}


function setupApp() {
    injectAppStyles();
    injectQrModal(); 

    document.getElementById('darkModeToggle').addEventListener('click', () => {
        const isDarkMode = document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', isDarkMode);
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
    
    document.getElementById('prevCompletedPage').addEventListener('click', () => {
        if (completedCurrentPage > 1) {
            completedCurrentPage--;
            applyCompletedFilters();
        }
    });
    document.getElementById('nextCompletedPage').addEventListener('click', () => {
        completedCurrentPage++;
        applyCompletedFilters();
    });
    
    const modal = document.getElementById("taskModal");
    const createTaskBtn = document.getElementById("createNewTaskBtn");
    const closeBtn = modal.querySelector(".modal-content .close-button");
    const taskForm = document.getElementById("taskForm");
    const qrPreview = document.getElementById("qrPreview");
    const qrCodeContainer = document.getElementById("qrCodeContainer");
    const qrIdText = document.getElementById("qrIdText");
    const printQrBtn = document.getElementById("printQrBtn");

    createTaskBtn.onclick = function() {
        taskForm.reset();
        taskForm.style.display = "block";
        qrPreview.style.display = "none";
        document.getElementById("modalTitle").textContent = "Create New Task";
        modal.style.display = "block";
    };
    closeBtn.onclick = function() { modal.style.display = "none"; };
    window.onclick = function(event) { if (event.target == modal) { modal.style.display = "none"; } };

    taskForm.addEventListener('submit', async (event) => {
        event.preventDefault(); 
        const boatName = event.target.boatName.value;
        const category = event.target.category.value;
        const notes = event.target.notes.value;
        const qrId = `WWT-${Date.now()}`;
        
        const newTask = { 
            boatName, 
            category, 
            notes, 
            qrId, 
            systemStatus: "active", 
            isHighPriority: false, 
            lastUpdatedAt: serverTimestamp(), 
            history: [{ action: "Task Created by Manager", timestamp: Timestamp.now(), worker: "Manager" }],
            stages: productionStages,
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
        }
    });
    
    printQrBtn.addEventListener('click', () => {
        const qrCodeImage = qrCodeContainer.querySelector('img');
        const qrId = qrIdText.textContent;

        if (!qrCodeImage || !qrId) {
            showAlert("QR Code data not found. Please create a task first.", "Error");
            return;
        }

        const qrCodeDataUrl = qrCodeImage.src;

        const iframe = document.createElement('iframe');
        iframe.style.position = 'absolute';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const printDocument = iframe.contentWindow.document;
        printDocument.open();
        printDocument.write(`
            <html>
                <head>
                    <title>Print QR Code</title>
                    <style>
                        body { text-align: center; margin-top: 50px; }
                        img { width: 250px; height: 250px; }
                        p { font-family: sans-serif; font-size: 16px; }
                    </style>
                </head>
                <body>
                    <img src="${qrCodeDataUrl}">
                    <p>${qrId}</p>
                </body>
            </html>
        `);
        printDocument.close();

        iframe.contentWindow.focus();
        iframe.contentWindow.print();

        setTimeout(() => {
            document.body.removeChild(iframe);
        }, 1000);
    });
    
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(updateAllTimers, 1000);
    
    if(localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
    openTab('Dashboard');
}

document.addEventListener('DOMContentLoaded', setupApp);
