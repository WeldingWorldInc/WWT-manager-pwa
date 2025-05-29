// renderer.js

// Firebase App SDKs - Using CDN URLS
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    getFirestore, 
    collection, 
    doc, 
    addDoc, 
    updateDoc, 
    onSnapshot, 
    query, 
    Timestamp,
    enableIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// --- Global Variables & Constants ---
const TASK_COLLECTION = 'manufacturingTasks';
let products = []; // Local cache of products, kept in sync with Firestore
let stageTimers = {}; // For active stage timers

let db; // Firestore database instance
let auth; // Firebase auth instance
let currentUserId = null; // Current authenticated user's ID
let unsubscribeProducts = null; // To detach Firestore listener

// --- Firebase Configuration ---
// Ensure these are your actual Firebase project configuration values.
const firebaseConfig = {
  apiKey: "AIzaSyAcCrY0xezlHpj2pMDbMnvwK_SPQWrXEas", // Replace with your actual key
  authDomain: "worker-manager-communication.firebaseapp.com", // Replace with yours
  projectId: "worker-manager-communication", // Replace with yours
  storageBucket: "worker-manager-communication.firebasestorage.app", // As you confirmed
  messagingSenderId: "817176426099", // Replace with yours
  appId: "1:817176426099:web:691126f186edf2a2459c06", // Replace with yours
  measurementId: "G-KZ1VPQ85BC" // Replace with yours (Optional)
};

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id'; // For Firestore paths

// Initialize Firebase
const firebaseApp = initializeApp(firebaseConfig);
db = getFirestore(firebaseApp);
auth = getAuth(firebaseApp);

// --- Function Definitions (Defined globally in this module's scope) ---

function showAlert(message, title = 'Alert', type = 'info') {
    const customAlertModalElement = document.getElementById('customAlertModal'); 
    const customAlertTitleElement = document.getElementById('customAlertTitle');
    const customAlertMessageElement = document.getElementById('customAlertMessage');

    if (window.electronAPI && window.electronAPI.showAlert) {
        window.electronAPI.showAlert({ message, title, type });
    } else {
        if (customAlertTitleElement) customAlertTitleElement.textContent = title;
        if (customAlertMessageElement) customAlertMessageElement.textContent = message;
        if (customAlertModalElement) customAlertModalElement.style.display = 'block';
        console.log(`Fallback Alert (${title}): ${message}`);
    }
}

async function showConfirm(message, title = 'Confirm') {
    if (window.electronAPI && window.electronAPI.showConfirmDialog) {
        return await window.electronAPI.showConfirmDialog({ message, title });
    } else {
        return confirm(message); 
    }
}

const productCategoriesStages = {
    "Tanks": ["Cutting", "Rolling", "Welding", "Testing", "Painting", "Assembly"],
    "Brackets": ["Material Prep", "Cutting", "Bending", "Drilling", "Deburring", "Finishing"],
    "Leaning Post": ["Frame Cutting", "Frame Welding", "Cushion Crafting", "Upholstery", "Assembly", "Quality Check"]
};
const sampleWorkers = ['Alice', 'Bob', 'Charlie', 'Dana', 'Eve'];

const setupRandomStages = (category, workerPool) => {
    const stagesConfig = productCategoriesStages[category];
    if (!stagesConfig) { 
        console.error(`Unknown category for random stages: ${category}`);
        return { stages: [], currentStageIndex: 0, overallProgress: 0 };
    }
    const totalStages = stagesConfig.length;
    let completedCount = Math.floor(Math.random() * (totalStages + 1));
    let stages = [];
    let currentStageIdx = 0;
    let isOneInProgress = false;

    for (let i = 0; i < totalStages; i++) {
        let status = 'pending';
        let worker = '';
        let elapsedTime = 0;
        let startTime = null;

        if (i < completedCount) {
            status = 'completed';
            worker = workerPool[Math.floor(Math.random() * workerPool.length)];
            elapsedTime = Math.floor(Math.random() * 7200) + 3600;
        } else if (i === completedCount && completedCount < totalStages && Math.random() > 0.3) {
            status = 'in-progress';
            worker = workerPool[Math.floor(Math.random() * workerPool.length)];
            startTime = Date.now() - Math.floor(Math.random() * 3600000);
            isOneInProgress = true;
        }
        stages.push({
            name: stagesConfig[i], status, worker, elapsedTime,
            startTime: startTime ? new Date(startTime) : null, history: []
        });
    }

    if (completedCount === totalStages && totalStages > 0) {
        currentStageIdx = totalStages - 1;
    } else if (isOneInProgress) {
        currentStageIdx = stages.findIndex(s => s.status === 'in-progress');
        if (currentStageIdx === -1) { 
             currentStageIdx = completedCount < totalStages ? completedCount : Math.max(0, totalStages - 1) ;
        }
    } else if (completedCount < totalStages) {
        currentStageIdx = completedCount;
    } else { 
        currentStageIdx = Math.max(0, totalStages - 1);
    }
    const overallProgress = totalStages > 0 ? (stages.filter(s => s.status === 'completed').length / totalStages) * 100 : 0;
    return { stages, currentStageIndex: currentStageIdx, overallProgress };
};

// initialSampleProducts is defined here but NOT automatically loaded into Firestore.
// It's for a potential "seed database" function if you choose to implement one.
const initialSampleProducts = [ 
    {
        id: 'prod_bravo_active_done', name: 'QB123 Fuel Tank DeepImpact', category: 'Tanks', systemStatus: 'active',
        stages: productCategoriesStages["Tanks"].map((sn) => ({ name: sn, status: 'completed', worker: 'FinishBot Prime', elapsedTime: Math.floor(Math.random()*3600)+1800, history:[], startTime: null })),
        currentStageIndex: 5, overallProgress: 100, isHighPriority: false, notes: 'All stages reported complete. Ready for manager archival.',
        history: [{timestamp: new Date(), action: "Product Completed, Active"}]
    },
    {
        id: 'prod_alpha_active_inprogress', name: 'QB456 Engine Bracket Grady-White', category: 'Brackets', systemStatus: 'active',
        stages: productCategoriesStages["Brackets"].map((sn, i) => ({ name: sn, status: i<2?'completed':(i===2?'in-progress':'pending'), worker:i<2?'Auto':(i===2?'John':''), startTime: i===2? new Date(Date.now()-9000000):null, elapsedTime:i<2? (3600*1.5) :0, history:[] })),
        currentStageIndex: 2, overallProgress: (2/(productCategoriesStages["Brackets"]?.length || 1))*100, isHighPriority: true, notes: 'Engine Bracket QB456 currently in Bending stage with John.',
        history: [{timestamp: new Date(), action: "Product Registered"}]
    },
    {
        id: 'prod_qb456_active_pending', name: 'QB789 Leaning Post Blackfin', category: 'Leaning Post', systemStatus: 'active',
        stages: productCategoriesStages["Leaning Post"].map(sn => ({ name: sn, status: 'pending', worker:'', elapsedTime:0, history:[], startTime: null})),
        currentStageIndex: 0, overallProgress: 0, isHighPriority: false, notes: 'Leaning Post QB789. High priority production start needed.',
        history: [{timestamp:new Date(), action: "Product Registered"}]
    },
    { id: 'prod_new_sr280', name: 'QB280 SeaRay Sundancer Arch', category: 'Brackets', systemStatus: 'active', ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: false, notes: 'New arch bracket for SeaRay 280.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_bw170', name: 'QB170 Boston Whaler Montauk Rail', category: 'Leaning Post', systemStatus: 'active', ...setupRandomStages('Leaning Post', sampleWorkers), isHighPriority: false, notes: 'Custom railing for BW Montauk 170.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_gw232', name: 'QB232 Grady-White Freedom Water Tank', category: 'Tanks', systemStatus: 'active', ...setupRandomStages('Tanks', sampleWorkers), isHighPriority: false, notes: 'Fresh water tank for Grady-White Freedom 232.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_bm500', name: 'QB500 Bertram Sportfish Hardtop Support', category: 'Brackets', systemStatus: 'active', ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: true, notes: 'Urgent: Hardtop support for Bertram 500.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_vk60c', name: 'QB601 Viking Convertible Bait Tank', category: 'Tanks', systemStatus: 'active', ...setupRandomStages('Tanks', sampleWorkers), isHighPriority: false, notes: 'Live bait tank for Viking 60 Convertible.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_cat42', name: 'QB042 Catalina Cruiser Stern Seat', category: 'Leaning Post', systemStatus: 'active', ...setupRandomStages('Leaning Post', sampleWorkers), isHighPriority: false, notes: 'Stern seat assembly for Catalina 42.', history: [{timestamp:new Date(), action: "Product Registered"}] },
    { id: 'prod_new_hatgt70', name: 'QB700 Hatteras GT Tower Components', category: 'Brackets', systemStatus: 'active', ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: false, notes: 'Component brackets for Hatteras GT70 tower.', history: [{timestamp:new Date(), action: "Product Registered"}] }
];

async function initialSignIn() {
    const token = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
    if (token) {
        try {
            await signInWithCustomToken(auth, token);
            console.log("Signed in with custom token.");
        } catch (error) {
            console.error("Custom token sign-in failed, trying anonymous:", error);
            await signInAnonymously(auth).catch(e => console.error("Anonymous sign-in failed during fallback:", e));
        }
    } else {
        console.log("No custom token, attempting anonymous sign-in.");
        await signInAnonymously(auth).catch(e => console.error("Anonymous sign-in failed:", e));
    }
}

async function loadProductsFromFirestore() {
    if (!currentUserId) {
        console.log("No user signed in, cannot load products.");
        return;
    }
    if (unsubscribeProducts) {
        unsubscribeProducts(); 
    }
    const productsCollectionPath = `artifacts/${appId}/public/${TASK_COLLECTION}`;
    const q = query(collection(db, productsCollectionPath)); 
    console.log(`Listening to Firestore collection: ${productsCollectionPath}`);

    unsubscribeProducts = onSnapshot(q, (querySnapshot) => {
        const firestoreProducts = [];
        querySnapshot.forEach((docSnapshot) => {
            const productData = docSnapshot.data();
            const processedStages = (productData.stages || []).map(stage => ({
                ...stage,
                startTime: stage.startTime?.toDate ? stage.startTime.toDate() : null,
                history: (stage.history || []).map(hEntry => ({
                    ...hEntry,
                    timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : (hEntry.timestamp || null)
                }))
            }));
            const processedHistory = (productData.history || []).map(hEntry => ({
                ...hEntry,
                timestamp: hEntry.timestamp?.toDate ? hEntry.timestamp.toDate() : (hEntry.timestamp || null)
            }));

            firestoreProducts.push({ 
                id: docSnapshot.id, 
                ...productData,
                stages: processedStages,
                history: processedHistory,
                isHighPriority: productData.isHighPriority || false,
                notes: productData.notes || '',
                systemStatus: productData.systemStatus || 'active',
                category: productData.category || 'Unknown',
                createdAt: productData.createdAt?.toDate ? productData.createdAt.toDate() : null,
                updatedAt: productData.updatedAt?.toDate ? productData.updatedAt.toDate() : null
            });
        });
        products = firestoreProducts;
        console.log("Products loaded/updated from Firestore:", products.length);
        
        products.forEach(p => {
            calculateOverallProgress(p);
            (p.stages || []).forEach((stage, index) => { 
                if (stage.status === 'in-progress' && stage.startTime && !stage.isPaused && p.systemStatus === 'active') {
                    if (typeof stage.startTime === 'string') { 
                        stage.startTime = new Date(stage.startTime);
                    }
                    if (stage.startTime instanceof Date) {
                        stage.currentSessionElapsedTime = (Date.now() - stage.startTime.getTime()) / 1000;
                        startStageTimerInterval(p.id, index);
                    } else {
                        stage.currentSessionElapsedTime = 0;
                    }
                }
            });
        });
        renderAll();
    }, (error) => {
        console.error("Error fetching products from Firestore: ", error);
        showAlert("Error loading data from the database. Please try again later.", "Database Error", "error");
    });
}

async function updateProductInFirestore(productId, updates) {
    if (!currentUserId) {
        showAlert("You must be signed in to update products.", "Authentication Error", "error");
        return;
    }
    const productsCollectionPath = `artifacts/${appId}/public/${TASK_COLLECTION}`;
    const productRef = doc(db, productsCollectionPath, productId);
    const firestoreUpdates = { ...updates }; 

    if (firestoreUpdates.stages) {
        firestoreUpdates.stages = firestoreUpdates.stages.map(stage => ({
            ...stage,
            startTime: stage.startTime instanceof Date ? Timestamp.fromDate(stage.startTime) : (stage.startTime || null),
            history: (stage.history || []).map(hEntry => ({
                ...hEntry,
                timestamp: hEntry.timestamp instanceof Date ? Timestamp.fromDate(hEntry.timestamp) : (hEntry.timestamp || null)
            }))
        }));
    }
    if (firestoreUpdates.history) {
         firestoreUpdates.history = firestoreUpdates.history.map(hEntry => ({
            ...hEntry,
            timestamp: hEntry.timestamp instanceof Date ? Timestamp.fromDate(hEntry.timestamp) : (hEntry.timestamp || null)
        }));
    }
    firestoreUpdates.updatedAt = Timestamp.now();

    try {
        await updateDoc(productRef, firestoreUpdates);
        console.log("Product updated in Firestore: ", productId);
    } catch (error) {
        console.error("Error updating product in Firestore: ", error);
        showAlert("Failed to update product. Please try again.", "Database Error", "error");
    }
}

function loadDarkModePreference() {
    const isDarkMode = localStorage.getItem('darkMode') === 'true';
    document.body.classList.toggle('dark-mode', isDarkMode);
}
function saveDarkModePreference(isDarkMode) {
    localStorage.setItem('darkMode', isDarkMode);
}

window.openTab = function(targetTabName) {
    document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove('active'));
    document.querySelectorAll(".tab-button").forEach(tb => tb.classList.remove('active'));
    const activeTabContent = document.getElementById(targetTabName);
    if (activeTabContent) activeTabContent.classList.add('active');
    const activeButton = document.querySelector(`.tab-button[data-tab-target="${targetTabName}"]`);
    if (activeButton) activeButton.classList.add('active');
    if (targetTabName === 'Dashboard') renderDashboard();
    else if (targetTabName === 'Completed') renderCompletedProducts();
};

window.saveProductNotes = async function(productId) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1) { showAlert("Error: Product not found.", "Error", "error"); return; }
    const product = products[productIndex];
    const notesTextarea = document.getElementById(`notes-input-${productId}`);
    if (notesTextarea) {
        const newNotes = notesTextarea.value.trim();
        if ((product.notes || "") !== newNotes) {
            const newHistoryEntry = { timestamp: new Date(), action: `Notes updated: "${newNotes.substring(0, 30)}${newNotes.length > 30 ? '...' : ''}"`};
            const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
            await updateProductInFirestore(productId, { notes: newNotes, history: updatedHistory });
            showAlert("Notes saved successfully!", "Success", "info");
        }
    } else { showAlert("Error: Could not save notes (textarea missing).", "Error", "error"); }
};

window.archiveProduct = async function(productId) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1) return;
    const product = products[productIndex];
    const confirmed = await showConfirm(`Are you sure you want to mark product "${product.name}" as COMPLETE? This will move it to the completed section.`);
    if (confirmed) {
        const updates = { systemStatus: 'archived' };
        const newHistoryEntry = { timestamp: new Date(), action: `Product status changed to COMPLETED (Archived).`};
        updates.history = [...(product.history || []), newHistoryEntry].slice(-20);
        const updatedStages = (product.stages || []).map(stage => { 
            let newElapsedTime = stage.elapsedTime || 0;
            if (stage.status === 'in-progress' && !stage.isPaused && stage.startTime) {
                const startTimeMs = stage.startTime instanceof Date ? stage.startTime.getTime() : (typeof stage.startTime === 'number' ? stage.startTime : Date.parse(stage.startTime));
                if (!isNaN(startTimeMs)) { newElapsedTime += (Date.now() - startTimeMs) / 1000; }
            }
            return { ...stage, elapsedTime: newElapsedTime, currentSessionElapsedTime: 0, isPaused: true, startTime: stage.startTime };
        });
        updates.stages = updatedStages;
        await updateProductInFirestore(productId, updates);
    }
};

window.togglePriority = async function(productId) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || products[productIndex].systemStatus !== 'active') return;
    const product = products[productIndex];
    const newPriority = !product.isHighPriority;
    const newHistoryEntry = { timestamp: new Date(), action: `Priority changed to ${newPriority ? 'High' : 'Normal'}.`};
    const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
    await updateProductInFirestore(productId, { isHighPriority: newPriority, history: updatedHistory });
};

window.startStage = async function(productId, stageIndex) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || !products[productIndex].stages?.[stageIndex] || products[productIndex].systemStatus !== 'active') return; 
    const product = products[productIndex];
    const stage = product.stages[stageIndex];
    if (stage.status === 'completed') return;
    const updatedStages = product.stages.map((s, idx) => 
        (idx === stageIndex) ? { ...s, status: 'in-progress', startTime: new Date(), isPaused: false, currentSessionElapsedTime: 0 } : s
    );
    const newHistoryEntry = { timestamp: new Date(), action: `Stage "${stage.name}" reported as started.`};
    const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
    await updateProductInFirestore(productId, { stages: updatedStages, currentStageIndex: stageIndex, history: updatedHistory });
};

window.completeStage = async function(productId, stageIndex) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || !products[productIndex].stages?.[stageIndex] || products[productIndex].systemStatus !== 'active') return; 
    const product = products[productIndex];
    const stage = product.stages[stageIndex];
    let finalElapsedTime = stage.elapsedTime || 0;
    if (stage.status === 'in-progress' && !stage.isPaused && stage.startTime) {
        const startTimeMs = stage.startTime instanceof Date ? stage.startTime.getTime() : (typeof stage.startTime === 'number' ? stage.startTime : Date.parse(stage.startTime));
        if (!isNaN(startTimeMs)) { finalElapsedTime += (Date.now() - startTimeMs) / 1000; }
    }
    const updatedStages = product.stages.map((s, idx) => 
        (idx === stageIndex) ? { ...s, status: 'completed', elapsedTime: finalElapsedTime, startTime: null, isPaused: false, currentSessionElapsedTime: 0 } : s
    );
    let newCurrentStageIndex = product.currentStageIndex;
    if (product.stages && stageIndex === product.stages.length - 1) { /* Last stage */ } 
    else if (product.currentStageIndex === stageIndex) { newCurrentStageIndex = stageIndex + 1; }
    const newHistoryEntry = { timestamp: new Date(), action: `Stage "${stage.name}" reported as completed. Total time: ${formatTime(finalElapsedTime)}.`};
    const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
    const newOverallProgress = product.stages ? (updatedStages.filter(s=>s.status === 'completed').length / updatedStages.length) * 100 : 0;
    await updateProductInFirestore(productId, { stages: updatedStages, currentStageIndex: newCurrentStageIndex, overallProgress: newOverallProgress, history: updatedHistory });
};

window.pauseStage = async function(productId, stageIndex) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || !products[productIndex].stages?.[stageIndex] || products[productIndex].systemStatus !== 'active') return; 
    const product = products[productIndex];
    const stage = product.stages[stageIndex];
    if (stage.status === 'in-progress' && !stage.isPaused) {
        let currentElapsedTime = stage.elapsedTime || 0;
        if (stage.startTime) {
            const startTimeMs = stage.startTime instanceof Date ? stage.startTime.getTime() : (typeof stage.startTime === 'number' ? stage.startTime : Date.parse(stage.startTime));
            if (!isNaN(startTimeMs)) { currentElapsedTime += (Date.now() - startTimeMs) / 1000; }
        }
        const updatedStages = product.stages.map((s, idx) => 
            idx === stageIndex ? { ...s, isPaused: true, elapsedTime: currentElapsedTime, currentSessionElapsedTime: 0, startTime: null } : s
        );
        const newHistoryEntry = { timestamp: new Date(), action: `Stage "${stage.name}" reported as paused.`};
        const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
        await updateProductInFirestore(productId, { stages: updatedStages, history: updatedHistory });
    }
};

window.resumeStage = async function(productId, stageIndex) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || !products[productIndex].stages?.[stageIndex] || products[productIndex].systemStatus !== 'active') return; 
    const product = products[productIndex];
    const stage = product.stages[stageIndex];
    if (stage.status === 'in-progress' && stage.isPaused) {
        const updatedStages = product.stages.map((s, idx) => 
            idx === stageIndex ? { ...s, isPaused: false, startTime: new Date(), currentSessionElapsedTime:0 } : s
        );
        const newHistoryEntry = { timestamp: new Date(), action: `Stage "${stage.name}" reported as resumed.`};
        const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
        await updateProductInFirestore(productId, { stages: updatedStages, history: updatedHistory });
    }
};

async function assignWorkerToStage(productId, stageIndex, workerName) {
    const productIndex = products.findIndex(p => p.id === productId);
    if (productIndex === -1 || !products[productIndex].stages?.[stageIndex] || products[productIndex].systemStatus !== 'active') return; 
    const product = products[productIndex];
    const updatedStages = product.stages.map((s, idx) => 
        idx === stageIndex ? { ...s, worker: workerName } : s
    );
    const newHistoryEntry = { timestamp: new Date(), action: `Worker "${workerName}" assigned to stage "${product.stages[stageIndex].name}".`};
    const updatedHistory = [...(product.history || []), newHistoryEntry].slice(-20);
    await updateProductInFirestore(productId, { stages: updatedStages, history: updatedHistory });
}

function startStageTimerInterval(productId, stageIndex) {
    const timerKey = `${productId}_${stageIndex}`;
    if (stageTimers[timerKey]) clearInterval(stageTimers[timerKey]);
    stageTimers[timerKey] = setInterval(() => {
        const product = products.find(p => p.id === productId);
        const stage = product?.stages?.[stageIndex]; 
        const timerElement = document.getElementById(`timer-${productId}-${stageIndex}`);
        if (stage && stage.status === 'in-progress' && !stage.isPaused && stage.startTime && product.systemStatus === 'active') {
            const startTimeMs = stage.startTime instanceof Date ? stage.startTime.getTime() : (typeof stage.startTime === 'number' ? stage.startTime : Date.parse(stage.startTime));
             if (!isNaN(startTimeMs)) {
                const sessionElapsedTime = (Date.now() - startTimeMs) / 1000;
                const productIndex = products.findIndex(p => p.id === productId);
                if (productIndex !== -1 && products[productIndex].stages?.[stageIndex]) { 
                    products[productIndex].stages[stageIndex].currentSessionElapsedTime = sessionElapsedTime; 
                }
                if (timerElement) {
                    timerElement.textContent = formatTime((stage.elapsedTime || 0) + sessionElapsedTime);
                    timerElement.classList.add('active');
                }
            }
        } else {
            clearInterval(stageTimers[timerKey]);
            delete stageTimers[timerKey];
            if (timerElement && stage) {
                 timerElement.textContent = formatTime(stage.elapsedTime || 0);
                 timerElement.classList.remove('active');
            }
        }
    }, 1000);
}

function formatTime(totalSeconds) {
    if (isNaN(totalSeconds) || totalSeconds < 0) totalSeconds = 0;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function calculateOverallProgress(product) {
    if (!product.stages || product.stages.length === 0) { product.overallProgress = 0; return; }
    const completedStages = product.stages.filter(s => s.status === 'completed').length;
    product.overallProgress = (completedStages / product.stages.length) * 100;
}

function renderAll() {
    renderDashboard();
    renderCompletedProducts();
}

function renderFilteredProducts(filteredAndSortedProducts) {
    const allProductsView = document.getElementById('allProductsView');
    if (!allProductsView) return;
    if (filteredAndSortedProducts.length === 0) {
        const anyActive = products.some(p => p.systemStatus === 'active');
        allProductsView.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">${anyActive ? 'No active products match the current filter.' : 'No active products to display.'}</p>`;
    } else {
        allProductsView.innerHTML = filteredAndSortedProducts.map(product => createProductCard(product)).join('');
    }
}

function renderCompletedProducts(searchTermParam = null, categoryFilterParam = null) {
    const gridElement = document.getElementById('completedProductGrid');
    if (!gridElement) return;
    const searchInput = document.getElementById('completedSearchInput');
    const categoryInput = document.getElementById('completedCategoryFilter');
    const searchTerm = searchTermParam !== null ? searchTermParam : (searchInput ? searchInput.value.toLowerCase() : "");
    const categoryFilter = categoryFilterParam !== null ? categoryFilterParam : (categoryInput ? categoryInput.value : "");
    let completedItems = products.filter(p => p.systemStatus === 'archived');
    if (categoryFilter) completedItems = completedItems.filter(p => p.category === categoryFilter);
    if (searchTerm) {
        completedItems = completedItems.filter(p =>
            p.name.toLowerCase().includes(searchTerm) ||
            (typeof p.id === 'string' && p.id.toLowerCase().includes(searchTerm))
        );
    }
    completedItems.sort((a,b) => {
        const dateA = a.updatedAt?.toDate ? a.updatedAt.toDate() : (a.updatedAt instanceof Date ? a.updatedAt : 0);
        const dateB = b.updatedAt?.toDate ? b.updatedAt.toDate() : (b.updatedAt instanceof Date ? b.updatedAt : 0);
        return (dateB || 0) - (dateA || 0);
    });
    if (completedItems.length === 0) {
        gridElement.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">No completed products found.</p>`;
    } else {
        gridElement.innerHTML = completedItems.map(product => createProductCard(product)).join('');
    }
}

function createProductCard(product) {
    calculateOverallProgress(product);
    const allStagesCompleted = (product.stages || []).every(s => s.status === 'completed'); 
    let cardClass = "product-card";
    if (product.systemStatus !== 'archived') {
        if (product.category === 'Tanks') cardClass += " category-tanks";
        else if (product.category === 'Brackets') cardClass += " category-brackets";
        else if (product.category === 'Leaning Post') cardClass += " category-leaning-post";
    }
    if (product.isHighPriority && product.systemStatus === 'active') cardClass += " high-priority";
    if (allStagesCompleted && product.systemStatus === 'active') cardClass += " product-all-stages-completed";
    if (product.systemStatus === 'archived') cardClass += " product-archived";
    let creationTimeDisplay = '';
    const createdAtDate = product.createdAt?.toDate ? product.createdAt.toDate() : (product.createdAt instanceof Date ? product.createdAt : null);
    if (createdAtDate) {
        let hours = createdAtDate.getHours(); const minutes = createdAtDate.getMinutes(); const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12; hours = hours ? hours : 12;
        const minutesStr = minutes < 10 ? '0' + minutes : minutes; const hoursStr = hours < 10 ? '0' + hours : hours;
        creationTimeDisplay = `(${hoursStr}:${minutesStr} ${ampm})`;
    } else { creationTimeDisplay = `(ID: ${product.id.length > 10 ? product.id.slice(-10) : product.id})`; }
    const historyHtml = `<div class="product-history"><h5>Activity Log:</h5>${(product.history || []).slice().reverse().map(entry => { const entryDate = entry.timestamp instanceof Date ? entry.timestamp : (entry.timestamp?.toDate ? entry.timestamp.toDate() : null); const displayTimestamp = entryDate ? entryDate.toLocaleString() : 'Processing...'; return `<div><small>${displayTimestamp}: ${String(entry.action || '').replace(/</g, "&lt;").replace(/>/g, "&gt;")}</small></div>`; }).join('')}</div>`;
    const notesHtml = `<div class="product-notes"><h5>Notes:</h5><textarea id="notes-input-${product.id}" placeholder="Enter notes here...">${product.notes || ''}</textarea><button onclick="saveProductNotes('${product.id}')">Save Notes</button></div>`;
    const stageDisplayHtml = (product.stages || []).map((stage, index) => `<div class="stage ${product.currentStageIndex === index && stage.status !== 'completed' && !allStagesCompleted && product.systemStatus === 'active' ? 'current' : ''}"><span class="status-dot ${stage.status}"></span><span class="stage-name">${stage.name}</span><span class="stage-worker">${stage.worker || 'N/A'}</span><span class="stage-timer ${stage.status === 'in-progress' && !stage.isPaused && product.systemStatus === 'active' ? 'active' : ''}" id="timer-${product.id}-${index}">${formatTime((stage.elapsedTime || 0) + (stage.currentSessionElapsedTime || 0))}</span><div class="stage-actions">${product.systemStatus === 'active' ? `<button class="secondary" title="Edit Worker" onclick="openEditModal('${product.id}', ${index})">⚙️</button>` : ''}</div></div>`).join('');
    let actionButtonHtml = '';
    if (product.systemStatus === 'active') { actionButtonHtml = `<button class="secondary" onclick="archiveProduct('${product.id}')">Complete</button>`; } 
    else { actionButtonHtml = `<span style="color: var(--secondary-color); font-style: italic; font-size: 0.9em;">Status: Archived</span>`; }
    return `<div class="${cardClass}" id="product-${product.id}"><div class="product-header"><h3>${product.name.replace(/</g, "&lt;").replace(/>/g, "&gt;")} <small>${creationTimeDisplay}</small></h3><div class="product-actions">${product.systemStatus === 'active' ? `<button class="secondary" onclick="togglePriority('${product.id}')">${product.isHighPriority ? 'Low Priority' : 'Normal Priority'}</button>` : ''} ${actionButtonHtml}</div></div><div class="overall-progress"><div class="overall-progress-bar" style="width: ${product.overallProgress}%;"> ${Math.round(product.overallProgress)}%</div></div><div class="stages">${stageDisplayHtml}</div>${notesHtml}${historyHtml}</div>`;
}

function renderDashboard() {
    const statsElement = document.getElementById('dashboardStats');
    if (!statsElement) return;
    const totalActive = products.filter(p => p.systemStatus === 'active').length;
    const inProgressActive = products.filter(p => p.systemStatus === 'active' && (p.stages || []).some(s => s.status === 'in-progress' || s.status === 'pending') && !(p.stages || []).every(s => s.status === 'completed')).length; 
    const completedButActive = products.filter(p => p.systemStatus === 'active' && (p.stages || []).every(s => s.status === 'completed') && (p.stages || []).length > 0).length; 
    const totalArchived = products.filter(p => p.systemStatus === 'archived').length;
    statsElement.innerHTML = `<div class="stat-card"><h4>Total Active</h4><p>${totalActive}</p></div><div class="stat-card"><h4>In Progress (Active)</h4><p>${inProgressActive}</p></div><div class="stat-card"><h4>Completed (Needs Archival)</h4><p>${completedButActive}</p></div><div class="stat-card"><h4>Archived (Completed)</h4><p>${totalArchived}</p></div>`;
    applyFilters();
}

window.openEditModal = function(productId, stageIndex) {
    const product = products.find(p => p.id === productId);
    if (!product || !product.stages?.[stageIndex] || product.systemStatus !== 'active') return;
    const stage = product.stages[stageIndex];
    const editModalElem = document.getElementById('editModal'); 
    if (editModalElem) {
        document.getElementById('modalProductId').value = productId;
        document.getElementById('modalStageIndex').value = stageIndex;
        document.getElementById('modalTitle').textContent = `Edit Stage: ${stage.name}`;
        document.getElementById('modalWorkerName').value = stage.worker || '';
        editModalElem.style.display = 'block';
    }
};
function closeModalView() { 
    const editModalElem = document.getElementById('editModal'); 
    if(editModalElem) editModalElem.style.display = 'none';
}

function applyFilters() {
    const searchInput = document.getElementById('searchInput');
    const categoryFilterSelect = document.getElementById('categoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";
    let filtered = products.filter(p => p.systemStatus === 'active');
    if (categoryFilter) filtered = filtered.filter(p => p.category === categoryFilter);
    if (searchTerm) {
        filtered = filtered.filter(p =>
            p.name.toLowerCase().includes(searchTerm) ||
            (typeof p.id === 'string' && p.id.toLowerCase().includes(searchTerm))
        );
    }
    filtered.sort((a, b) => {
        if (a.isHighPriority && !b.isHighPriority) return -1;
        if (!a.isHighPriority && b.isHighPriority) return 1;
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : (a.createdAt instanceof Date ? a.createdAt : 0);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : (b.createdAt instanceof Date ? b.createdAt : 0);
        if (dateA && dateB) { 
             if (dateB.getTime() !== dateA.getTime()) return dateB.getTime() - dateA.getTime(); 
        } else if (dateA) { return -1; } 
          else if (dateB) { return 1; }  
        return a.id.localeCompare(b.id); 
    });
    renderFilteredProducts(filtered);
}

function applyCompletedFilters() {
    const searchInput = document.getElementById('completedSearchInput');
    const categoryFilterSelect = document.getElementById('completedCategoryFilter');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";
    renderCompletedProducts(searchTerm, categoryFilter);
}

function findDateInProductHistory(productHistory, actionPatternStart) {
    let timestamp = null;
    if (!productHistory || productHistory.length === 0) return 'N/A';
    const entry = productHistory.find(item => {
        const pattern = actionPatternStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('%s', '.*?');
        const regex = new RegExp(pattern, 'i');
        return regex.test(item.action);
    });
    if (entry && entry.timestamp) {
        const dateObj = entry.timestamp instanceof Date ? entry.timestamp : (entry.timestamp.toDate ? entry.timestamp.toDate() : null);
        if (dateObj) return dateObj.toLocaleDateString();
    }
    return 'N/A';
}

function exportToCsv(filename, dataToExport) {
    if (dataToExport.length === 0) { showAlert("No data to export.", "Export Info", "info"); return; }
    const csvRows = [];
    const headers = [
        'ProductID', 'ProductName', 'ProductCategory',
        'StageName', 'StageWorker', 'StageStatus', 'StageElapsedTime_Hours',
        'StageStartDate', 'StageCompletionDate',
        'SystemStatus', 'OverallProgressPercent', 'ProductNotes'
    ];
    csvRows.push(headers.join(','));
    for (const product of dataToExport) {
        if (product.stages && product.stages.length > 0) {
            for (const stage of product.stages) {
                const stageStartDate = findDateInProductHistory(product.history, `Stage "${stage.name}" reported as started`);
                const stageCompletionDate = findDateInProductHistory(product.history, `Stage "${stage.name}" reported as completed`);
                const elapsedTimeHours = ((stage.elapsedTime || 0) / 3600).toFixed(1);
                const row = [
                    product.id, `"${product.name.replace(/"/g, '""')}"`, product.category,
                    stage.name, `"${(stage.worker || 'N/A').replace(/"/g, '""')}"`, stage.status, elapsedTimeHours,
                    stageStartDate, stageCompletionDate,
                    product.systemStatus || 'active', product.overallProgress.toFixed(2),
                    `"${(product.notes || '').replace(/"/g, '""').replace(/\n/g, " ")}"`,
                ];
                csvRows.push(row.join(','));
            }
        } else {
            const row = [
                product.id, `"${product.name.replace(/"/g, '""')}"`, product.category,
                'N/A', 'N/A', 'N/A', 'N/A', 'N/A', 'N/A',
                product.systemStatus || 'active', product.overallProgress.toFixed(2),
                `"${(product.notes || '').replace(/"/g, '""').replace(/\n/g, " ")}"`,
            ];
            csvRows.push(row.join(','));
        }
    }
    const csvString = csvRows.join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } else { showAlert("CSV export not supported by your browser.", "Export Error", "error"); }
}

async function initializeAppLogic() {
    console.log("Renderer: Initializing app logic...");
    loadDarkModePreference();
    await initialSignIn(); 
    openTab('Dashboard');
    console.log("Renderer: App logic initialization complete.");
}

// --- Main script execution after DOM is loaded ---
document.addEventListener('DOMContentLoaded', () => {
    console.log("Renderer: DOMContentLoaded event fired.");

    // Get references to DOM elements needed for event listeners attached here
    const modalCloseButtonElement = document.getElementById('modalCloseButton');
    const saveModalChangesButtonElement = document.getElementById('saveModalChangesButton');
    const customAlertCloseButtonElement = document.getElementById('customAlertCloseButton');
    const customAlertOkButtonElement = document.getElementById('customAlertOkButton');
    
    // Attach event listeners that need the DOM to be ready
    if (customAlertCloseButtonElement) {
        customAlertCloseButtonElement.onclick = () => { 
            const customAlertModalElement = document.getElementById('customAlertModal'); 
            if (customAlertModalElement) customAlertModalElement.style.display = 'none'; 
        };
    }
    if (customAlertOkButtonElement) {
        customAlertOkButtonElement.onclick = () => { 
            const customAlertModalElement = document.getElementById('customAlertModal'); 
            if (customAlertModalElement) customAlertModalElement.style.display = 'none'; 
        };
    }
    if (modalCloseButtonElement) modalCloseButtonElement.onclick = closeModalView;
    if (saveModalChangesButtonElement) saveModalChangesButtonElement.onclick = async () => {
        const productId = document.getElementById('modalProductId').value;
        const stageIndex = parseInt(document.getElementById('modalStageIndex').value);
        const workerName = document.getElementById('modalWorkerName').value.trim();
        await assignWorkerToStage(productId, stageIndex, workerName);
        closeModalView();
    };

    document.getElementById('darkModeToggle')?.addEventListener('click', () => {
        const isDarkMode = document.body.classList.toggle('dark-mode');
        saveDarkModePreference(isDarkMode);
    });

    document.querySelectorAll('.tab-button').forEach(button => {
        button.addEventListener('click', () => {
            const targetTabName = button.dataset.tabTarget;
            window.openTab(targetTabName);
        });
    });
    
    document.getElementById('searchInput')?.addEventListener('input', applyFilters);
    document.getElementById('categoryFilter')?.addEventListener('change', applyFilters);
    document.getElementById('applyFiltersButton')?.addEventListener('click', applyFilters);

    document.getElementById('completedSearchInput')?.addEventListener('input', applyCompletedFilters);
    document.getElementById('completedCategoryFilter')?.addEventListener('change', applyCompletedFilters);
    document.getElementById('applyCompletedFiltersButton')?.addEventListener('click', applyCompletedFilters);
    
    document.getElementById('exportCsvButton')?.addEventListener('click', () => {
        exportToCsv('manufacturing_tracker_data.csv', products);
    });

    console.log("Renderer: About to call initializeAppLogic.");
    initializeAppLogic();

    // Global click listener for modals
    window.onclick = function(event) {
        // console.log("Global click detected. Target:", event.target); 
        const editModalElem = document.getElementById('editModal'); 
        const customAlertModalElem = document.getElementById('customAlertModal'); 

        if (editModalElem && event.target === editModalElem) { 
            closeModalView(); 
        }
        if (customAlertModalElem && event.target === customAlertModalElem) {
            if (customAlertModalElem) { 
                customAlertModalElem.style.display = 'none';
            }
        }
    }; // This is the closing brace for window.onclick
}); // This is the closing brace for DOMContentLoaded listener.
