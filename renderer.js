// renderer.js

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

// --- HELPER FUNCTIONS ---
function getProductionStatus(product) {
    if (!product || !product.history || product.history.length === 0) return 'pending';
    const lastRelevantAction = [...product.history].reverse().find(h => {
        const action = h.action.toLowerCase();
        return action.includes('started') || action.includes('resumed') || action.includes('paused') || action.includes('finished') || action.includes('reactivated');
    });
    if (!lastRelevantAction) return 'pending';
    const status = lastRelevantAction.action.toLowerCase();
    if (status.includes('finished')) return 'finished';
    if (status.includes('paused')) return 'paused';
    return 'in-progress';
}

function formatElapsedTime(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
    const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
}

function calculateElapsedTime(history) {
    if (!history) return 0;
    let totalMilliseconds = 0;
    let lastStartTime = null;
    for (const event of history) {
        const action = event.action.toLowerCase();
        if (event.timestamp && typeof event.timestamp.getTime === 'function') {
            if ((action.includes('started') || action.includes('resumed') || action.includes('reactivated')) && !lastStartTime) {
                lastStartTime = event.timestamp.getTime();
            } else if ((action.includes('paused') || action.includes('finished')) && lastStartTime) {
                totalMilliseconds += event.timestamp.getTime() - lastStartTime;
                lastStartTime = null;
            }
        }
    }
    if (lastStartTime) {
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

    unsubscribeFromProducts = onSnapshot(q, (querySnapshot) => {
        const firestoreProducts = [];
        querySnapshot.forEach((docSnapshot) => {
            const productData = docSnapshot.data();
            const processedHistory = (productData.history || []).map(hEntry => ({...hEntry, timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null }));
            firestoreProducts.push({ id: docSnapshot.id, ...productData, history: processedHistory, isHighPriority: productData.isHighPriority || false, notes: productData.notes || '', systemStatus: productData.systemStatus || 'active', category: productData.category || 'Unknown', lastUpdatedAt: productData.lastUpdatedAt?.toDate ? productData.lastUpdatedAt.toDate() : null });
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
        showAlert("Could not save the new layout.", "Layout Error", "error");
    }
}

async function updateProductInFirestore(productId, updates) {
    const productRef = doc(db, TASK_COLLECTION, productId);
    const firestoreUpdates = { ...updates, lastUpdatedAt: Timestamp.now() };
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
function renderAll() {
    renderDashboardStats();
    applyFilters();
    applyCompletedFilters();
    updateAllTimers();
}

function renderDashboardStats() {
    const statsElement = document.getElementById('dashboardStats');
    if (!statsElement) return;
    const totalActive = allProducts.filter(p => {
        if (p.systemStatus !== 'active') return false;
        const status = getProductionStatus(p);
        return status === 'in-progress' || status === 'paused';
    }).length;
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
        filtered = filtered.filter(p =>
            (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) ||
            (p.qrId && p.qrId.toLowerCase().includes(searchTerm))
        );
    }
    
    const highPriorityTasks = filtered
        .filter(p => p.isHighPriority)
        .sort((a, b) => (b.lastUpdatedAt?.getTime() || 0) - (a.lastUpdatedAt?.getTime() || 0));

    const normalPriorityTasks = filtered.filter(p => !p.isHighPriority);
    
    const productMap = new Map(normalPriorityTasks.map(p => [p.id, p]));
    const customSortedNormalTasks = [];
    
    customTaskOrder.forEach(taskId => {
        if (productMap.has(taskId)) {
            customSortedNormalTasks.push(productMap.get(taskId));
            productMap.delete(taskId);
        }
    });
    
    const remainingNormalTasks = [...productMap.values()].sort((a, b) => ((b.lastUpdatedAt?.getTime() || 0) - (a.lastUpdatedAt?.getTime() || 0)));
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
        filtered = filtered.filter(p =>
            (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) ||
            (p.qrId && p.qrId.toLowerCase().includes(searchTerm))
        );
    }
    
    filtered.sort((a, b) => ((b.lastUpdatedAt?.getTime() || 0) - (a.lastUpdatedAt?.getTime() || 0)));

    const totalPages = Math.ceil(filtered.length / TASKS_PER_PAGE);
    if (completedCurrentPage > totalPages && totalPages > 0) {
        completedCurrentPage = totalPages;
    } else if (completedCurrentPage < 1) {
        completedCurrentPage = 1;
    }
    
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

    gridElement.innerHTML = productsToRender.length === 0 
        ? `<p style="text-align:center; color: var(--secondary-color);">No products to display.</p>`
        : productsToRender.map(p => createProductCard(p)).join('');
    
    productsToRender.forEach(product => {
        const cardElement = document.getElementById(`product-${product.id}`);
        if (cardElement) {
            attachEventListenersToCard(cardElement, product.id);
        }
    });

    if (gridId === 'allProductsView') {
        if (sortableInstance) {
            sortableInstance.destroy();
        }
        sortableInstance = new Sortable(gridElement, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            dragClass: 'sortable-drag',
            onEnd: function (evt) {
                const newOrder = Array.from(gridElement.children)
                    .map(card => card.dataset.id)
                    .filter(id => {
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
    if (product.category === 'Tanks') cardClass += " category-tanks";
    if (product.isHighPriority && product.systemStatus === 'active') cardClass += " high-priority";
    if (product.systemStatus === 'archived') { cardClass += " product-archived"; } 
    
    let statusBadgeHtml = '';
    if (product.systemStatus === 'active') {
        const productionStatus = getProductionStatus(product);
        switch (productionStatus) {
            case 'in-progress': statusBadgeHtml = '<span class="status-badge badge-in-progress">In Progress</span>'; break;
            case 'paused': statusBadgeHtml = '<span class="status-badge badge-paused">Paused</span>'; break;
            case 'finished': statusBadgeHtml = '<span class="status-badge badge-finished">Finished</span>'; break;
        }
    }

    const lastAction = product.history?.length ? product.history[product.history.length - 1].action : "No Status";
    const lastUpdateTime = product.lastUpdatedAt ? product.lastUpdatedAt.toLocaleString() : "N/A";
    
    const timerHtml = `
        <div class="timer-display" data-product-id="${product.id}">
            <span class="icon">🕒</span>
            <span class="label">Active Time:</span>
            <span class="time">00:00:00</span>
        </div>`;

    const notesHtml = `<div class="product-notes"><h5>Notes:</h5><textarea id="notes-input-${product.id}">${product.notes || ''}</textarea><button class="save-notes-btn">Save Notes</button></div>`;
    let historyLogHtml = '';
    if (product.history && product.history.length > 0) {
        const reversedHistory = [...product.history].reverse();
        historyLogHtml = `
            <div class="product-history-log">
                <h5>History Log</h5>
                <div class="history-log-container">
                    ${reversedHistory.map(entry => `
                        <div class="history-entry">
                            <span class="timestamp">${entry.timestamp ? entry.timestamp.toLocaleString() : 'Just now'}</span>
                            <span class="action">${entry.action}</span>
                        </div>
                    `).join('')}
                </div>
            </div>`;
    }
    const archiveButtonHtml = product.systemStatus === 'active' ? `<button class="archive-product-btn">Mark as Completed</button>` : `<button class="reactivate-product-btn">Reactivate Task</button>`;
    const priorityButtonHtml = product.systemStatus === 'active' ? `<button class="toggle-priority-btn">${product.isHighPriority ? 'Set Normal Priority' : 'Set High Priority'}</button>` : '';
        
    return `
        <div class="${cardClass}" id="product-${product.id}" data-id="${product.id}">
            <div class="product-header">
                <h3>${product.boatName || 'Unknown Product'} ${statusBadgeHtml}</h3>
                <div>${priorityButtonHtml} ${archiveButtonHtml}</div>
            </div>
            ${timerHtml}
            <p><strong>QR ID:</strong> ${product.qrId || 'Not set'}</p>
            <p><strong>Current Status:</strong> ${lastAction}</p>
            <p><small>Last Updated: ${lastUpdateTime}</small></p>
            ${notesHtml}
            ${historyLogHtml}
        </div>`;
}

function attachEventListenersToCard(productCardElement, productId) {
    const product = allProducts.find(p => p.id === productId);
    if (!product) return;

    productCardElement.querySelector('.save-notes-btn')?.addEventListener('click', async () => {
        const newNotes = productCardElement.querySelector(`#notes-input-${productId}`).value;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Notes updated.`};
        await updateProductInFirestore(productId, { notes: newNotes, history: [...(product.history || []), newHistoryEntry] });
        showAlert("Notes saved successfully!", "Success");
    });

    productCardElement.querySelector('.archive-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to archive "${product.boatName || product.id}"? This will move it to the completed tab.`);
        if (confirmed) {
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Product status changed to Completed (Archived) by Manager` };
            await updateProductInFirestore(productId, { systemStatus: 'archived', history: [...(product.history || []), newHistoryEntry] });
        }
    });

    productCardElement.querySelector('.reactivate-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to reactivate "${product.boatName || product.id}"? It will be moved back to the main dashboard.`);
        if (confirmed) {
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Task Reactivated by Manager` };
            await updateProductInFirestore(productId, { systemStatus: 'active', history: [...(product.history || []), newHistoryEntry] });
        }
    });

    productCardElement.querySelector('.toggle-priority-btn')?.addEventListener('click', async () => {
        const newPriority = !product.isHighPriority;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Priority changed to ${newPriority ? 'High' : 'Normal'}.` };
        await updateProductInFirestore(productId, { isHighPriority: newPriority, history: [...(product.history || []), newHistoryEntry] });
    });
}

function updateAllTimers() {
    const timerElements = document.querySelectorAll('.timer-display');
    timerElements.forEach(timerEl => {
        const productId = timerEl.dataset.productId;
        const product = allProducts.find(p => p.id === productId);
        if (product) {
            const timeElement = timerEl.querySelector('.time');
            const productionStatus = getProductionStatus(product);

            if (productionStatus === 'in-progress') {
                timerEl.classList.add('active');
            } else {
                timerEl.classList.remove('active');
            }
            
            const elapsedTime = calculateElapsedTime(product.history);
            timeElement.textContent = formatElapsedTime(elapsedTime);
        }
    });
}

// --- App Initialization ---
function openTab(targetTabName) {
    if (targetTabName === 'Completed') {
        completedCurrentPage = 1;
    }
    document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove('active'));
    document.querySelectorAll(".tab-button").forEach(tb => tb.classList.remove('active'));
    const activeTabContent = document.getElementById(targetTabName);
    if (activeTabContent) activeTabContent.classList.add('active');
    const activeButton = document.querySelector(`.tab-button[data-tab-target="${targetTabName}"]`);
    if (activeButton) activeButton.classList.add('active');
    
    if (targetTabName === 'Dashboard') {
        applyFilters();
    } else if (targetTabName === 'Completed') {
        applyCompletedFilters();
    }
}

function setupApp() {
    document.getElementById('darkModeToggle')?.addEventListener('click', () => {
        const isDarkMode = document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', isDarkMode);
    });
    document.querySelectorAll('.tab-button').forEach(button => {
        button.addEventListener('click', () => openTab(button.dataset.tabTarget));
    });
    document.getElementById('applyFiltersButton')?.addEventListener('click', applyFilters);
    document.getElementById('searchInput')?.addEventListener('input', applyFilters);
    document.getElementById('categoryFilter')?.addEventListener('change', applyFilters);
    document.getElementById('applyCompletedFiltersButton')?.addEventListener('click', applyCompletedFilters);
    document.getElementById('completedSearchInput')?.addEventListener('input', applyCompletedFilters);
    document.getElementById('completedCategoryFilter')?.addEventListener('change', applyCompletedFilters);
    document.getElementById('exportCsvButton')?.addEventListener('click', () => {
        showAlert("Export functionality not yet implemented.", "Info");
    });
    
    document.getElementById('prevCompletedPage')?.addEventListener('click', () => {
        if (completedCurrentPage > 1) {
            completedCurrentPage--;
            applyCompletedFilters();
        }
    });

    document.getElementById('nextCompletedPage')?.addEventListener('click', () => {
        completedCurrentPage++;
        applyCompletedFilters();
    });
    
    const modal = document.getElementById("taskModal");
    const createTaskBtn = document.getElementById("createNewTaskBtn");
    const closeBtn = document.querySelector(".modal-content .close-button");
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
            history: [{ action: "Task Created by Manager", timestamp: Timestamp.now() }],
            stages: [
                { name: "Welding", status: "pending" },
                { name: "Grinding", status: "pending" },
                { name: "Polishing", status: "pending" },
                { name: "Final Assembly", status: "pending" }
            ]
        };
        const newDocRef = await createNewTaskInFirestore(newTask);
        if (newDocRef) {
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
        window.electronAPI.printLabel({ silent: false, printBackground: true, deviceName: '' });
    });
    
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        const activeTimers = document.querySelectorAll('.timer-display.active .time');
        activeTimers.forEach(timeEl => {
            const timerDisplay = timeEl.parentElement;
            const productId = timerDisplay.dataset.productId;
            const product = allProducts.find(p => p.id === productId);
            if (product) {
                const elapsedTime = calculateElapsedTime(product.history);
                timeEl.textContent = formatElapsedTime(elapsedTime);
            }
        });
    }, 1000);
    
    if(localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
    openTab('Dashboard');
}

document.addEventListener('DOMContentLoaded', setupApp);