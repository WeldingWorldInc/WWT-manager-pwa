// renderer.js

// Using modern ES6 modules to import only the functions we need
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    getFirestore, 
    collection, 
    doc, 
    updateDoc, 
    onSnapshot, 
    query, 
    Timestamp,
    enableIndexedDbPersistence,
    orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// --- Global Variables & Constants ---
const TASK_COLLECTION = 'manufacturingTasks';
let allProducts = [];
let db;
let auth;
let currentUserId = null;
let unsubscribeFromProducts = null;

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

// Initialize Firebase
const firebaseApp = initializeApp(firebaseConfig);
db = getFirestore(firebaseApp);
auth = getAuth(firebaseApp);

// --- Custom Alert/Confirm Dialogs ---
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
        
        enableIndexedDbPersistence(db)
          .catch((err) => {
            if (err.code === 'failed-precondition') {
              console.warn("Firestore: Multiple tabs open, persistence can only be enabled in one tab at a time.");
            } else if (err.code === 'unimplemented') {
              console.warn("Firestore: The current browser does not support all features for persistence.");
            }
          });
        loadProductsFromFirestore();
    } else {
        currentUserId = null;
        if (authUserIdSpan) authUserIdSpan.textContent = "UserID: Not Signed In";
        if (unsubscribeFromProducts) {
            unsubscribeFromProducts();
            unsubscribeFromProducts = null;
        }
        allProducts = []; 
        renderAll();
        signInAnonymously(auth).catch(error => {
            console.error("Anonymous sign-in failed:", error);
            showAlert("Could not connect to the database.", "Authentication Error", "error");
        });
    }
});


// --- Firestore Data Handling ---
function loadProductsFromFirestore() {
    if (!currentUserId || unsubscribeFromProducts) return;

    const productsCollectionRef = collection(db, TASK_COLLECTION);
    const q = query(productsCollectionRef, orderBy("lastUpdatedAt", "desc")); 

    unsubscribeFromProducts = onSnapshot(q, (querySnapshot) => {
        const firestoreProducts = [];
        querySnapshot.forEach((docSnapshot) => {
            const productData = docSnapshot.data();
            
            const processedHistory = (productData.history || []).map(hEntry => ({
                ...hEntry,
                timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : null
            }));

            firestoreProducts.push({ 
                id: docSnapshot.id, 
                ...productData,
                history: processedHistory,
                isHighPriority: productData.isHighPriority || false,
                notes: productData.notes || '',
                systemStatus: productData.systemStatus || 'active',
                category: productData.category || 'Unknown',
                lastUpdatedAt: productData.lastUpdatedAt?.toDate ? productData.lastUpdatedAt.toDate() : null
            });
        });
        allProducts = firestoreProducts;
        renderAll();
    }, (error) => {
        console.error("Error fetching products from Firestore: ", error);
        showAlert("Error loading data. A required database index may be missing. Check the console for a link to create it.", "Database Error", "error");
    });
}

async function updateProductInFirestore(productId, updates) {
    if (!currentUserId) return showAlert("You must be signed in to update products.", "Auth Error", "error");
    
    const productRef = doc(db, TASK_COLLECTION, productId);
    
    const firestoreUpdates = {
        ...updates,
        lastUpdatedAt: Timestamp.now()
    };

    try {
        await updateDoc(productRef, firestoreUpdates);
    } catch (error) {
        console.error("Error updating product in Firestore: ", error);
        showAlert("Failed to update product. Please try again.", "Database Error", "error");
    }
}

// --- UI Rendering Functions ---
function renderAll() {
    renderDashboardStats();
    applyFilters();
    applyCompletedFilters();
}

function renderDashboardStats() {
    const statsElement = document.getElementById('dashboardStats');
    if (!statsElement) return;

    const totalActive = allProducts.filter(p => {
        if (p.systemStatus !== 'active') return false;
        const lastAction = (p.history && p.history.length > 0) ? p.history[p.history.length - 1].action.toLowerCase() : "";
        return lastAction.includes('started') || lastAction.includes('resumed') || lastAction.includes('paused');
    }).length;

    const totalArchived = allProducts.filter(p => p.systemStatus === 'archived').length;
    
    statsElement.innerHTML = `
        <div class="stat-card"><h4>Total Active</h4><p>${totalActive}</p></div>
        <div class="stat-card"><h4>Total Completed</h4><p>${totalArchived}</p></div>
    `;
}

function applyFilters() {
    const searchInput = document.getElementById('searchInput');
    const categoryFilterSelect = document.getElementById('categoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";
    
    // --- THIS IS THE CORRECTED LOGIC ---
    // Show cards for tasks that are active AND have been started by a worker.
    let filtered = allProducts.filter(p => {
        // Condition 1: The task must have a systemStatus of 'active'.
        if (p.systemStatus !== 'active') {
            return false;
        }
        // Condition 2: The last action in its history must indicate it's in progress.
        const lastAction = (p.history && p.history.length > 0)
            ? p.history[p.history.length - 1].action.toLowerCase()
            : "";
        return lastAction.includes('started') || lastAction.includes('resumed') || lastAction.includes('paused') || lastAction.includes('finished');
    });
    // --- END OF CORRECTION ---

    if (categoryFilter) filtered = filtered.filter(p => p.category === categoryFilter);
    if (searchTerm) {
        filtered = filtered.filter(p =>
            (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) ||
            (p.qrId && p.qrId.toLowerCase().includes(searchTerm))
        );
    }
    
    filtered.sort((a, b) => (b.isHighPriority - a.isHighPriority) || ((b.lastUpdatedAt?.getTime() || 0) - (a.lastUpdatedAt?.getTime() || 0)));
    renderProductGrid(filtered, 'allProductsView');
}

function applyCompletedFilters() {
    const searchInput = document.getElementById('completedSearchInput');
    const categoryFilterSelect = document.getElementById('completedCategoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";

    let filtered = allProducts.filter(p => p.systemStatus === 'archived');
    if (categoryFilter) filtered = filtered.filter(p => p.category === categoryFilter);
    if (searchTerm) {
        filtered = filtered.filter(p =>
            (p.boatName && p.boatName.toLowerCase().includes(searchTerm)) ||
            (p.qrId && p.qrId.toLowerCase().includes(searchTerm))
        );
    }
    
    filtered.sort((a, b) => ((b.lastUpdatedAt?.getTime() || 0) - (a.lastUpdatedAt?.getTime() || 0)));
    renderProductGrid(filtered, 'completedProductGrid');
}

function renderProductGrid(productsToRender, gridId) {
    const gridElement = document.getElementById(gridId);
    if (!gridElement) return;

    if (productsToRender.length === 0) {
        gridElement.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">No active products to display.</p>`;
        return;
    }
    
    gridElement.innerHTML = productsToRender.map(p => createProductCard(p)).join('');
    
    productsToRender.forEach(product => {
        const cardElement = document.getElementById(`product-${product.id}`);
        if (cardElement) {
            attachEventListenersToCard(cardElement, product.id);
        }
    });
}

function createProductCard(product) {
    let cardClass = "product-card";
    if (product.category === 'Tanks') cardClass += " category-tanks";
    else if (product.category === 'Brackets') cardClass += " category-brackets";
    else if (product.category === 'Leaning Post') cardClass += " category-leaning-post";
    
    if (product.isHighPriority && product.systemStatus === 'active') cardClass += " high-priority";
    if (product.systemStatus === 'archived') cardClass += " product-archived";
    
    const lastAction = (product.history && product.history.length > 0) 
        ? product.history[product.history.length - 1].action 
        : "No Status";

    const lastUpdateTime = product.lastUpdatedAt 
        ? product.lastUpdatedAt.toLocaleString() 
        : "N/A";

    const notesHtml = `
        <div class="product-notes">
            <h5>Notes:</h5>
            <textarea id="notes-input-${product.id}">${product.notes || ''}</textarea>
            <button class="save-notes-btn">Save Notes</button>
        </div>`;

    const archiveButtonHtml = product.systemStatus === 'active' 
        ? `<button class="archive-product-btn">Mark as Completed</button>`
        : `<span class="archived-text">Archived</span>`;

    const priorityButtonHtml = product.systemStatus === 'active'
        ? `<button class="toggle-priority-btn">${product.isHighPriority ? 'Set Normal Priority' : 'Set High Priority'}</button>`
        : '';
        
    return `
        <div class="${cardClass}" id="product-${product.id}">
            <div class="product-header">
                <h3>${product.boatName || product.name || 'Unknown Product'}</h3>
                <div>${priorityButtonHtml} ${archiveButtonHtml}</div>
            </div>
            <p><strong>QR ID:</strong> ${product.qrId || 'Not set'}</p>
            <p><strong>Current Status:</strong> ${lastAction}</p>
            <p><small>Last Updated: ${lastUpdateTime}</small></p>
            ${notesHtml}
        </div>`;
}

function attachEventListenersToCard(productCardElement, productId) {
    const product = allProducts.find(p => p.id === productId);
    if (!product) return;

    productCardElement.querySelector('.save-notes-btn')?.addEventListener('click', async () => {
        const newNotes = productCardElement.querySelector('textarea').value;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Notes updated.`};
        await updateProductInFirestore(productId, {
            notes: newNotes,
            history: [...(product.history || []), newHistoryEntry]
        });
        showAlert("Notes saved successfully!", "Success");
    });

    productCardElement.querySelector('.archive-product-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm(`Are you sure you want to archive "${product.name || product.id}"?`);
        if (confirmed) {
            const newHistoryEntry = { timestamp: Timestamp.now(), action: `Product status changed to Completed (Archived)` };
            await updateProductInFirestore(productId, {
                systemStatus: 'archived',
                history: [...(product.history || []), newHistoryEntry]
            });
        }
    });

    productCardElement.querySelector('.toggle-priority-btn')?.addEventListener('click', async () => {
        const newPriority = !product.isHighPriority;
        const newHistoryEntry = { timestamp: Timestamp.now(), action: `Priority changed to ${newPriority ? 'High' : 'Normal'}.` };
        await updateProductInFirestore(productId, {
            isHighPriority: newPriority,
            history: [...(product.history || []), newHistoryEntry]
        });
    });
}

// --- App Initialization ---
function openTab(targetTabName) {
    document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove('active'));
    document.querySelectorAll(".tab-button").forEach(tb => tb.classList.remove('active'));
    const activeTabContent = document.getElementById(targetTabName);
    if (activeTabContent) activeTabContent.classList.add('active');
    const activeButton = document.querySelector(`.tab-button[data-tab-target="${targetTabName}"]`);
    if (activeButton) activeButton.classList.add('active');
    
    if (targetTabName === 'Dashboard') applyFilters();
    else if (targetTabName === 'Completed') applyCompletedFilters();
}

function setupApp() { // Renamed from initializeApp to avoid conflicts
    // Attach main event listeners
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
    
    const customAlertCloseButton = document.getElementById('customAlertCloseButton');
    const customAlertOkButton = document.getElementById('customAlertOkButton');
    
    if(customAlertCloseButton) customAlertCloseButton.onclick = () => document.getElementById('customAlertModal').style.display = 'none';
    if(customAlertOkButton) customAlertOkButton.onclick = () => document.getElementById('customAlertModal').style.display = 'none';

    // Load initial state
    if(localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
    openTab('Dashboard');
}

// Run initialization when the DOM is ready
document.addEventListener('DOMContentLoaded', setupApp);