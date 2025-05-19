document.addEventListener('DOMContentLoaded', () => {
    console.log("SCRIPT START: DOM fully loaded and parsed. Initializing script...");

    const productCategoriesStages = {
        "Tanks": ["Cutting", "Rolling", "Welding", "Testing", "Painting", "Assembly"],
        "Brackets": ["Material Prep", "Cutting", "Bending", "Drilling", "Deburring", "Finishing"],
        "Leaning Post": ["Frame Cutting", "Frame Welding", "Cushion Crafting", "Upholstery", "Assembly", "Quality Check"]
    };

    // Helper for randomizing new product stages
    const setupRandomStages = (category, workerPool) => {
        const stagesConfig = productCategoriesStages[category];
        const totalStages = stagesConfig.length;
        let completedCount = Math.floor(Math.random() * (totalStages +1)); 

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
                currentStageIdx = i;
            }
            stages.push({ name: stagesConfig[i], status, worker, elapsedTime, startTime, history: [] });
        }
        
        if (completedCount === totalStages && totalStages > 0) { 
            currentStageIdx = totalStages -1;
        } else if (!isOneInProgress && completedCount < totalStages) { 
            currentStageIdx = completedCount;
        } else if (!isOneInProgress && completedCount === totalStages) { 
            currentStageIdx = Math.max(0, totalStages -1);
        }

        const overallProgress = totalStages > 0 ? (stages.filter(s => s.status === 'completed').length / totalStages) * 100 : 0;
        return { stages, currentStageIndex: currentStageIdx, overallProgress };
    };

    const sampleWorkers = ['Alice', 'Bob', 'Charlie', 'Dana', 'Eve'];

    let initialSampleProducts = [
        {
            id: 'prod_bravo_active_done', name: 'QB123 Fuel Tank DeepImpact', category: 'Tanks', systemStatus: 'active',
            stages: productCategoriesStages["Tanks"].map((sn) => ({ name: sn, status: 'completed', worker: 'FinishBot Prime', elapsedTime: Math.floor(Math.random()*3600)+1800, history:[] })),
            currentStageIndex: 5, overallProgress: 100, isHighPriority: false, notes: 'All stages reported complete. Ready for manager archival.',
            history: [{timestamp:new Date().toISOString(), action: "Product Completed, Active"}]
        },
        {
            id: 'prod_alpha_active_inprogress', name: 'QB456 Engine Bracket Grady-White', category: 'Brackets', systemStatus: 'active',
            stages: productCategoriesStages["Brackets"].map((sn, i) => ({ name: sn, status: i<2?'completed':(i===2?'in-progress':'pending'), worker:i<2?'Auto':(i===2?'John':''), startTime: i===2?(Date.now()-9000000):null, elapsedTime:i<2? (3600*1.5) :0, history:[] })),
            currentStageIndex: 2, overallProgress: (2/productCategoriesStages["Brackets"].length)*100, isHighPriority: true, notes: 'Engine Bracket QB456 currently in Bending stage with John.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_qb456_active_pending', name: 'QB789 Leaning Post Blackfin', category: 'Leaning Post', systemStatus: 'active',
            stages: productCategoriesStages["Leaning Post"].map(sn => ({ name: sn, status: 'pending', worker:'', elapsedTime:0, history:[]})),
            currentStageIndex: 0, overallProgress: 0, isHighPriority: false, notes: 'Leaning Post QB789. High priority production start needed.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_sr280', name: 'QB280 SeaRay Sundancer Arch', category: 'Brackets', systemStatus: 'active',
            ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: false, notes: 'New arch bracket for SeaRay 280.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_bw170', name: 'QB170 Boston Whaler Montauk Rail', category: 'Leaning Post', systemStatus: 'active',
            ...setupRandomStages('Leaning Post', sampleWorkers), isHighPriority: false, notes: 'Custom railing for BW Montauk 170.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_gw232', name: 'QB232 Grady-White Freedom Water Tank', category: 'Tanks', systemStatus: 'active',
            ...setupRandomStages('Tanks', sampleWorkers), isHighPriority: false, notes: 'Fresh water tank for Grady-White Freedom 232.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_bm500', name: 'QB500 Bertram Sportfish Hardtop Support', category: 'Brackets', systemStatus: 'active',
            ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: true, notes: 'Urgent: Hardtop support for Bertram 500.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_vk60c', name: 'QB601 Viking Convertible Bait Tank', category: 'Tanks', systemStatus: 'active',
            ...setupRandomStages('Tanks', sampleWorkers), isHighPriority: false, notes: 'Live bait tank for Viking 60 Convertible.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_cat42', name: 'QB042 Catalina Cruiser Stern Seat', category: 'Leaning Post', systemStatus: 'active',
            ...setupRandomStages('Leaning Post', sampleWorkers), isHighPriority: false, notes: 'Stern seat assembly for Catalina 42.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        },
        {
            id: 'prod_new_hatgt70', name: 'QB700 Hatteras GT Tower Components', category: 'Brackets', systemStatus: 'active',
            ...setupRandomStages('Brackets', sampleWorkers), isHighPriority: false, notes: 'Component brackets for Hatteras GT70 tower.',
            history: [{timestamp:new Date().toISOString(), action: "Product Registered"}]
        }
    ];

    let products = [];
    let stageTimers = {};

    const editModal = document.getElementById('editModal');
    const modalCloseButton = document.getElementById('modalCloseButton');
    const saveModalChangesButton = document.getElementById('saveModalChangesButton');

    function loadProducts() {
        const storedProductsString = localStorage.getItem('manufacturingProducts');
        let defaultProducts = JSON.parse(JSON.stringify(initialSampleProducts)); 
        
        defaultProducts.forEach(product => {
            if (product.stages) {
                product.stages.forEach(stage => {
                    if (stage.status === 'in-progress' && typeof stage.startTime === 'number' && stage.startTime > Date.now() - 3*3600*1000 ) { 
                    } else if (stage.status === 'in-progress' && (!stage.startTime || typeof stage.startTime !== 'number' )) {
                        stage.startTime = Date.now() - Math.floor(Math.random() * 1800000); 
                    }
                });
                const completedStages = product.stages.filter(s => s.status === 'completed').length;
                product.overallProgress = product.stages.length > 0 ? (completedStages / product.stages.length) * 100 : 0;
                 if (product.overallProgress === 100 && product.stages.length > 0) {
                    product.currentStageIndex = product.stages.length -1;
                } else {
                    const firstInProgress = product.stages.findIndex(s => s.status === 'in-progress');
                    if (firstInProgress !== -1) {
                        product.currentStageIndex = firstInProgress;
                    } else {
                        const firstPending = product.stages.findIndex(s => s.status === 'pending');
                        product.currentStageIndex = firstPending !== -1 ? firstPending : (product.stages.length > 0 ? product.stages.length -1 : 0);
                    }
                }
            }
        });

        products = defaultProducts;

        if (storedProductsString) {
            try {
                const parsed = JSON.parse(storedProductsString);
                if (Array.isArray(parsed) && parsed.every(p => typeof p === 'object' && p !== null && 'id' in p)) {
                    if (parsed.length > 0) {
                        products = parsed.map(p => ({...p, notes: p.notes || ''}));
                        console.log("Successfully loaded and parsed products from localStorage. Count:", products.length);
                    } else {
                        console.log("localStorage data is empty. Using initial sample products.");
                    }
                } else {
                     console.log("localStorage data is invalid. Using initial sample products.");
                }
            } catch (e) {
                console.error("Error parsing products from localStorage, using initial samples:", e);
            }
        }  else {
            console.log("No products found in localStorage. Using initial sample products.");
        }

        products.forEach(p => {
            if (!p.history) p.history = [];
            if (!p.systemStatus) p.systemStatus = 'active';
            if (p.systemStatus === 'cancelled_error') p.systemStatus = 'archived';
            if (typeof p.notes === 'undefined') p.notes = '';
            if (!Array.isArray(p.stages)) {
                if (p.category && productCategoriesStages[p.category]) {
                    console.warn(`Product ${p.id} (${p.name}) 'stages' was missing. Initializing from category definition.`);
                    p.stages = productCategoriesStages[p.category].map(stageName => ({
                        name: stageName, status: 'pending', worker: '', startTime: null, elapsedTime: 0, currentSessionElapsedTime: 0, isPaused: false, history: []
                    }));
                } else {
                    console.warn(`Product ${p.id} (${p.name}) 'stages' was not an array and category unknown. Initializing to empty.`);
                    p.stages = [];
                }
            }

            p.stages.forEach((stage, index) => {
                if (!stage.history) stage.history = [];
                if (stage.status === 'in-progress' && stage.startTime && !stage.isPaused && p.systemStatus === 'active') {
                    if (typeof stage.startTime === 'string') {
                        const parsedTime = Date.parse(stage.startTime);
                        stage.startTime = !isNaN(parsedTime) ? parsedTime : (Date.now() - (stage.elapsedTime ? stage.elapsedTime * 1000 : Math.floor(Math.random() * 1800000)));
                    }
                    const newCurrentSessionElapsedTime = (Date.now() - stage.startTime) / 1000;
                    stage.currentSessionElapsedTime = newCurrentSessionElapsedTime > 0 ? newCurrentSessionElapsedTime : 0;
                    startStageTimerInterval(p.id, index);
                } else if (stage.status === 'in-progress' && stage.isPaused && p.systemStatus === 'active') {
                    stage.currentSessionElapsedTime = 0;
                }
                 if (typeof stage.elapsedTime !== 'number' || isNaN(stage.elapsedTime)) {
                    stage.elapsedTime = 0;
                }
            });
             calculateOverallProgress(p);
        });
        renderAll();
    }

    function saveProducts() {
        localStorage.setItem('manufacturingProducts', JSON.stringify(products));
    }

    function loadDarkModePreference() {
        const isDarkMode = localStorage.getItem('darkMode') === 'true';
        document.body.classList.toggle('dark-mode', isDarkMode);
    }

    function saveDarkModePreference(isDarkMode) {
        localStorage.setItem('darkMode', isDarkMode);
    }

    window.openTab = function(targetTabName) {
        console.log("Opening tab:", targetTabName);
        document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove('active'));
        document.querySelectorAll(".tab-button").forEach(tb => tb.classList.remove('active'));
        const activeTabContent = document.getElementById(targetTabName);
        if (activeTabContent) activeTabContent.classList.add('active');
        const activeButton = document.querySelector(`.tab-button[data-tab-target="${targetTabName}"]`);
        if (activeButton) activeButton.classList.add('active');

        if (targetTabName === 'Dashboard') {
            renderDashboard();
        } else if (targetTabName === 'Completed') {
            renderCompletedProducts();
        }
    }

    function addProduct(name, category, isHighPriority, notes, idFromBackend = null, stagesFromBackend = null) {
        if (!name || !category) { console.error("Product Name and Category are required."); return null; }
        const newProduct = {
            id: idFromBackend || ('prod_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5)),
            name: name, category: category, systemStatus: 'active',
            stages: stagesFromBackend || (productCategoriesStages[category] ? productCategoriesStages[category].map(stageName => ({
                name: stageName, status: 'pending', worker: '', startTime: null, elapsedTime: 0, currentSessionElapsedTime: 0, isPaused: false, history: []
            })) : []),
            currentStageIndex: 0, overallProgress: 0, isHighPriority: isHighPriority || false,
            notes: notes || '',
            history: [{ timestamp: new Date().toISOString(), action: `Product registered. Priority: ${isHighPriority ? 'High' : 'Normal'}. Notes: ${notes || 'None'}`}]
        };
        const existingProductIndex = products.findIndex(p => p.id === newProduct.id);
        if (existingProductIndex === -1) { products.push(newProduct); addLog(newProduct.id, `Product "${name}" registered.`); }
        else { products[existingProductIndex] = { ...products[existingProductIndex], ...newProduct }; addLog(newProduct.id, `Product "${name}" data updated.`); }
        saveProducts(); renderAll(); return newProduct;
    }

    window.updateProductFromBackend = function(productId, updates) {
        const productIndex = products.findIndex(p => p.id === productId);
        if (productIndex > -1) {
            const { deadline, ...restOfUpdates } = updates;
            const updatedProduct = { ...products[productIndex], ...restOfUpdates };
            if (!updatedProduct.systemStatus || updatedProduct.systemStatus === 'cancelled_error') updatedProduct.systemStatus = 'active';
            if (restOfUpdates.stages && products[productIndex].stages) {
                updatedProduct.stages = products[productIndex].stages.map(es => { const nd = restOfUpdates.stages.find(us => us.name === es.name); return nd ? {...es, ...nd} : es; });
            }
            products[productIndex] = updatedProduct;
            updatedProduct.stages.forEach((stage, index) => {
                if (stage.status === 'in-progress' && !stageTimers[`${productId}_${index}`] && updatedProduct.systemStatus === 'active') {
                    if (!stage.startTime || stage.isPaused) stage.startTime = Date.now();
                    stage.isPaused = false; startStageTimerInterval(productId, index);
                } else if (stage.status !== 'in-progress' && stageTimers[`${productId}_${index}`]) {
                    clearInterval(stageTimers[`${productId}_${index}`]); delete stageTimers[`${productId}_${index}`];
                    if(stage.status === 'completed' && stage.startTime){ const se = (Date.now() - stage.startTime) / 1000; stage.elapsedTime = (stage.elapsedTime || 0) + se; stage.currentSessionElapsedTime = 0; stage.startTime = null; }
                }
            });
            addLog(productId, `Product data updated from backend.`); saveProducts(); renderAll();
        } else {
            const { deadline, ...newProductData } = updates;
            addProduct(newProductData.name, newProductData.category, newProductData.isHighPriority, newProductData.notes, productId, newProductData.stages);
        }
    };

    window.saveProductNotes = function(productId) {
        console.log("SAVE NOTES: Button clicked for product ID:", productId);
        const productIndex = products.findIndex(p => p.id === productId);
        if (productIndex === -1) {
            console.error("SAVE NOTES: Product not found for ID:", productId);
            alert("Error: Product not found.");
            return;
        }
        const notesTextarea = document.getElementById(`notes-input-${productId}`);
        if (notesTextarea) {
            const newNotes = notesTextarea.value.trim();
            console.log(`Current product notes in array for ${productId}: '${products[productIndex].notes}'`);
            console.log(`New notes from textarea for ${productId}: '${newNotes}'`);

            if (products[productIndex].notes !== newNotes) {
                products[productIndex].notes = newNotes;
                addLog(productId, `Notes updated: "${newNotes.substring(0, 30)}${newNotes.length > 30 ? '...' : ''}"`);
                saveProducts();
                console.log(`Product notes updated in array to: '${products[productIndex].notes}'`);
                const tempStored = JSON.parse(localStorage.getItem('manufacturingProducts'));
                const tempProd = tempStored.find(p => p.id === productId);
                console.log(`Notes in localStorage for ${productId} after save: '${tempProd ? tempProd.notes : 'NOT FOUND'}'`);
                alert("Notes saved successfully!");
                renderAll();
            } else {
                console.log("SAVE NOTES: No changes to save in notes for product:", productId);
            }
        } else {
            console.error("SAVE NOTES: Textarea not found for ID:", `notes-input-${productId}`);
            alert("Error: Could not save notes (textarea missing).");
        }
    };

    window.archiveProduct = function(productId) {
        console.log(`ARCHIVE/COMPLETE: Attempting to complete product ID: ${productId}`);
        const productIndex = products.findIndex(p => p.id === productId);
        if (productIndex > -1) {
            const notesTextarea = document.getElementById(`notes-input-${productId}`);
            if (notesTextarea) {
                const currentTextareaNotes = notesTextarea.value.trim();
                if (products[productIndex].notes !== currentTextareaNotes){
                    console.log(`ARCHIVE/COMPLETE: Auto-saving notes for ${productId}. Old: "${products[productIndex].notes}", New: "${currentTextareaNotes}"`);
                    products[productIndex].notes = currentTextareaNotes;
                } else {
                    console.log(`ARCHIVE/COMPLETE: Notes for ${productId} were already up-to-date ("${products[productIndex].notes}").`);
                }
            } else {
                console.warn(`ARCHIVE/COMPLETE: Notes textarea for ${productId} not found!`);
            }

            const confirmationMessage = `Are you sure you want to mark product "${products[productIndex].name}" as COMPLETE? This will move it to the completed section.`;
            if (confirm(confirmationMessage)) {
                products[productIndex].systemStatus = 'archived'; // 'archived' status moves it to the "Completed" tab
                console.log(`ARCHIVE/COMPLETE: Product ${productId} systemStatus set to 'archived'. Final Notes: "${products[productIndex].notes}"`);

                products[productIndex].stages.forEach((stage, idx) => {
                    if (stageTimers[`${products[productIndex].id}_${idx}`]) {
                        clearInterval(stageTimers[`${products[productIndex].id}_${idx}`]);
                        delete stageTimers[`${products[productIndex].id}_${idx}`];
                        if (stage.status === 'in-progress' && !stage.isPaused && stage.startTime) {
                            const sessionElapsedTime = (Date.now() - stage.startTime) / 1000;
                            stage.elapsedTime = (stage.elapsedTime || 0) + sessionElapsedTime;
                            stage.currentSessionElapsedTime = 0;
                        }
                    }
                    stage.isPaused = true; // Ensure timer logic stops
                    if(stage.status !== 'completed') { // Optionally mark all stages as completed if not already
                        // stage.status = 'completed'; 
                        // addLog(productId, `Stage "${stage.name}" auto-completed during product completion.`);
                    }
                });
                addLog(productId, `Product status changed to COMPLETED (Archived). Final Notes: "${products[productIndex].notes ? products[productIndex].notes.substring(0,30) : 'N/A'}"`);
                saveProducts();
                renderAll();
            } else {
                console.log(`ARCHIVE/COMPLETE: Action cancelled by user for ${productId}.`);
            }
        } else {
            console.error(`ARCHIVE/COMPLETE: Product with ID ${productId} not found.`);
        }
    };

    window.togglePriority = function(productId) {
        const productIndex = products.findIndex(p => p.id === productId);
        if (productIndex > -1 && products[productIndex].systemStatus === 'active') {
            products[productIndex].isHighPriority = !products[productIndex].isHighPriority;
            addLog(productId, `Priority changed to ${products[productIndex].isHighPriority ? 'High' : 'Normal'}.`);
            saveProducts(); renderAll();
        }
    };

    window.startStage = function(productId, stageIndex) {
        const productIdx = products.findIndex(p => p.id === productId);
        if (productIdx === -1 || !products[productIdx].stages[stageIndex] || products[productIdx].systemStatus !== 'active') return;
        const stage = products[productIdx].stages[stageIndex];
        if (stage.status === 'completed') return;
        stage.status = 'in-progress'; stage.startTime = stage.startTime || Date.now(); stage.isPaused = false;
        products[productIdx].currentStageIndex = stageIndex;
        addLog(productId, `Stage "${stage.name}" reported as started.`); startStageTimerInterval(productId, stageIndex);
        saveProducts(); renderAll();
    };
    window.completeStage = function(productId, stageIndex) {
        const productIdx = products.findIndex(p => p.id === productId);
        if (productIdx === -1 || !products[productIdx].stages[stageIndex] || products[productIdx].systemStatus !== 'active') return;
        const stage = products[productIdx].stages[stageIndex];
        clearInterval(stageTimers[`${productId}_${stageIndex}`]); delete stageTimers[`${productId}_${stageIndex}`];
        if (stage.startTime && (stage.status === 'in-progress' && !stage.isPaused) ) { const se = (Date.now() - stage.startTime) / 1000; stage.elapsedTime = (stage.elapsedTime || 0) + se; }
        stage.currentSessionElapsedTime = 0; stage.status = 'completed'; stage.isPaused = false; stage.startTime = null;
        addLog(productId, `Stage "${stage.name}" reported as completed. Total time: ${formatTime(stage.elapsedTime)}.`);
        calculateOverallProgress(products[productIdx]);
        if (stageIndex === products[productIdx].stages.length - 1) addLog(productId, `Product "${products[productIdx].name}" reported as fully completed.`);
        else if (products[productIdx].currentStageIndex === stageIndex) products[productIdx].currentStageIndex = stageIndex + 1;
        saveProducts(); renderAll();
    };
    window.pauseStage = function(productId, stageIndex, silent = false) {
        const productIdx = products.findIndex(p => p.id === productId);
        if (productIdx === -1 || !products[productIdx].stages[stageIndex] || products[productIdx].systemStatus !== 'active') return;
        const stage = products[productIdx].stages[stageIndex];
        if (stage.status === 'in-progress' && !stage.isPaused) {
            clearInterval(stageTimers[`${productId}_${stageIndex}`]); delete stageTimers[`${productId}_${stageIndex}`];
            if (stage.startTime) { const se = (Date.now() - stage.startTime) / 1000; stage.elapsedTime = (stage.elapsedTime || 0) + se; }
            stage.currentSessionElapsedTime = 0; stage.isPaused = true; stage.startTime = null;
            if(!silent) addLog(productId, `Stage "${stage.name}" reported as paused.`);
            saveProducts(); renderAll();
        }
    };
    window.resumeStage = function(productId, stageIndex) {
        const productIdx = products.findIndex(p => p.id === productId);
        if (productIdx === -1 || !products[productIdx].stages[stageIndex] || products[productIdx].systemStatus !== 'active') return;
        const stage = products[productIdx].stages[stageIndex];
        if (stage.status === 'in-progress' && stage.isPaused) {
            stage.startTime = Date.now(); stage.isPaused = false;
            startStageTimerInterval(productId, stageIndex);
            addLog(productId, `Stage "${stage.name}" reported as resumed.`);
            saveProducts(); renderAll();
        }
    };
    function assignWorker(productId, stageIndex, workerName) {
        const productIdx = products.findIndex(p => p.id === productId);
        if (productIdx > -1 && products[productIdx].stages[stageIndex] && products[productIdx].systemStatus === 'active') {
            products[productIdx].stages[stageIndex].worker = workerName;
            addLog(productId, `Worker "${workerName}" assigned to stage "${products[productIdx].stages[stageIndex].name}".`);
            saveProducts(); renderAll();
        }
    }

    function startStageTimerInterval(productId, stageIndex) {
        const timerKey = `${productId}_${stageIndex}`;
        if (stageTimers[timerKey]) clearInterval(stageTimers[timerKey]);
        const product = products.find(p => p.id === productId);
        if (!product || !product.stages[stageIndex] || product.systemStatus !== 'active') {
            if (stageTimers[timerKey]) clearInterval(stageTimers[timerKey]);
            delete stageTimers[timerKey];
            return;
        }
        const stage = product.stages[stageIndex];
        stageTimers[timerKey] = setInterval(() => {
            const timerElement = document.getElementById(`timer-${productId}-${stageIndex}`);
            if (stage.status === 'in-progress' && !stage.isPaused && stage.startTime && product.systemStatus === 'active') {
                const currentTime = Date.now();
                const sessionElapsedTime = (currentTime - stage.startTime) / 1000;
                stage.currentSessionElapsedTime = sessionElapsedTime;
                if (timerElement) {
                    timerElement.textContent = formatTime((stage.elapsedTime || 0) + stage.currentSessionElapsedTime);
                    timerElement.classList.add('active');
                }
            } else {
                clearInterval(stageTimers[timerKey]);
                delete stageTimers[timerKey];
                if (timerElement) {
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
        if (!product.stages || product.stages.length === 0) {
            product.overallProgress = 0;
            return;
        }
        const completedStages = product.stages.filter(s => s.status === 'completed').length;
        product.overallProgress = (completedStages / product.stages.length) * 100;
    }

    function renderAll() {
        console.log("RENDERALL: Called. Products count:", products.length);
        renderDashboard();
        renderCompletedProducts();
    }

    function renderFilteredProducts(filteredProducts) {
        const allProductsView = document.getElementById('allProductsView');
        if (!allProductsView) {
             console.error("RENDERFILTERED: 'allProductsView' element not found!");
            return;
        }
        if (filteredProducts.length === 0) {
            const anyActiveProducts = products.some(p => p.systemStatus === 'active');
            if (anyActiveProducts) {
                 allProductsView.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">No active products match the current filter.</p>`;
            } else {
                 allProductsView.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">No active products to display.</p>`;
            }
        } else {
            allProductsView.innerHTML = filteredProducts.map(product => createProductCard(product)).join('');
        }
    }

    function renderCompletedProducts(searchTermParam = null, categoryFilterParam = null) {
        const gridElement = document.getElementById('completedProductGrid');
        if (!gridElement) {
            console.error("RENDERCOMPLETED: 'completedProductGrid' element not found!");
            return;
        }
        const searchInput = document.getElementById('completedSearchInput');
        const categoryInput = document.getElementById('completedCategoryFilter');

        const searchTerm = searchTermParam !== null ? searchTermParam : (searchInput ? searchInput.value.toLowerCase() : "");
        const categoryFilter = categoryFilterParam !== null ? categoryFilterParam : (categoryInput ? categoryInput.value : "");

        let completedItems = products.filter(p => p.systemStatus === 'archived');

        if (categoryFilter) {
            completedItems = completedItems.filter(p => p.category === categoryFilter);
        }
        if (searchTerm) {
            completedItems = completedItems.filter(p =>
                p.name.toLowerCase().includes(searchTerm) ||
                (typeof p.id === 'string' && p.id.toLowerCase().includes(searchTerm))
            );
        }
        if (completedItems.length === 0) {
            gridElement.innerHTML = `<p style="text-align:center; color: var(--secondary-color);">No completed products found.</p>`;
        } else {
            gridElement.innerHTML = completedItems.map(product => createProductCard(product)).join('');
        }
    }

    function createProductCard(product) {
        calculateOverallProgress(product); 
        const allStagesCompleted = product.stages.every(s => s.status === 'completed');
        let cardClass = "product-card";

        if (product.systemStatus !== 'archived') {
            if (product.category === 'Tanks') {
                cardClass += " category-tanks";
            } else if (product.category === 'Brackets') {
                cardClass += " category-brackets";
            } else if (product.category === 'Leaning Post') {
                cardClass += " category-leaning-post";
            }
        }

        if (product.isHighPriority && product.systemStatus === 'active') cardClass += " high-priority";
        if (allStagesCompleted && product.systemStatus === 'active') cardClass += " product-all-stages-completed";
        if (product.systemStatus === 'archived') cardClass += " product-archived";

        let creationTimeDisplay = '';
        const idParts = product.id.split('_');
        if (idParts.length >= 2 && idParts[0] === 'prod' && !isNaN(idParts[1]) && idParts[1].length > 6) { 
            const timestamp = parseInt(idParts[1]);
            const date = new Date(timestamp);
             if (!isNaN(date.valueOf())) { 
                let hours = date.getHours(); const minutes = date.getMinutes(); const ampm = hours >= 12 ? 'PM' : 'AM';
                hours = hours % 12; hours = hours ? hours : 12;
                const minutesStr = minutes < 10 ? '0' + minutes : minutes; const hoursStr = hours < 10 ? '0' + hours : hours;
                creationTimeDisplay = `(${hoursStr}:${minutesStr} ${ampm})`;
            } else {
                 creationTimeDisplay = `(ID: ${product.id.length > 10 ? product.id.slice(-10) : product.id})`;
            }
        } else {
            creationTimeDisplay = `(ID: ${product.id.length > 10 ? product.id.slice(-10) : product.id})`;
        }

        const historyHtml = `
            <div class="product-history">
                <h5>Activity Log:</h5>
                ${(product.history || []).slice().reverse().map(entry => `<div><small>${new Date(entry.timestamp).toLocaleString()}: ${entry.action.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</small></div>`).join('')}
            </div>`;

        const notesHtml = `
            <div class="product-notes">
                <h5>Notes:</h5>
                <textarea id="notes-input-${product.id}" placeholder="Enter notes here...">${product.notes || ''}</textarea>
                <button onclick="saveProductNotes('${product.id}')">Save Notes</button>
            </div>
        `;

        const stageDisplayHtml = product.stages.map((stage, index) => `
            <div class="stage ${product.currentStageIndex === index && stage.status !== 'completed' && !allStagesCompleted && product.systemStatus === 'active' ? 'current' : ''}">
                <span class="status-dot ${stage.status}"></span>
                <span class="stage-name">${stage.name}</span>
                <span class="stage-worker">${stage.worker || 'N/A'}</span>
                <span class="stage-timer ${stage.status === 'in-progress' && !stage.isPaused && product.systemStatus === 'active' ? 'active' : ''}" id="timer-${product.id}-${index}">
                    ${formatTime((stage.elapsedTime || 0) + (stage.currentSessionElapsedTime || 0))}
                </span>
                <div class="stage-actions">
                    ${product.systemStatus === 'active' ? `<button class="secondary" title="Edit Worker" onclick="openEditModal('${product.id}', ${index})">⚙️</button>` : ''}
                </div>
            </div>
        `).join('');

        let actionButtonHtml = '';
        if (product.systemStatus === 'active') {
            // Changed button text from "Archive" to "Complete"
            actionButtonHtml = `<button class="secondary" onclick="archiveProduct('${product.id}')">Complete</button>`;
        } else {
             actionButtonHtml = `<span style="color: var(--secondary-color); font-style: italic; font-size: 0.9em;">Status: Archived</span>`;
        }

        return `
            <div class="${cardClass}" id="product-${product.id}">
                <div class="product-header">
                    <h3>${product.name.replace(/</g, "&lt;").replace(/>/g, "&gt;")} <small>${creationTimeDisplay}</small></h3>
                    <div class="product-actions">
                         ${product.systemStatus === 'active' ? `<button class="secondary" onclick="togglePriority('${product.id}')">${product.isHighPriority ? 'Low Priority' : 'Normal Priority'}</button>` : ''}
                         ${actionButtonHtml}
                    </div>
                </div>
                <div class="overall-progress">
                    <div class="overall-progress-bar" style="width: ${product.overallProgress}%;">
                        ${Math.round(product.overallProgress)}%
                    </div>
                </div>
                <div class="stages">
                    ${stageDisplayHtml}
                </div>
                ${notesHtml}
                ${historyHtml}
            </div>
        `;
    }

    function renderDashboard() {
        const statsElement = document.getElementById('dashboardStats');
        if (!statsElement) return;
        const totalActiveInSystem = products.filter(p => p.systemStatus === 'active').length;
        const inProgressActiveInSystem = products.filter(p =>
            p.systemStatus === 'active' &&
            !p.stages.every(s => s.status === 'completed') &&
            p.stages.some(s => s.status === 'in-progress' || s.status === 'pending')
        ).length;
        const completedButStillActiveInSystem = products.filter(p => p.systemStatus === 'active' && p.stages.every(s => s.status === 'completed')).length;
        const totalArchivedInSystem = products.filter(p => p.systemStatus === 'archived').length;

        statsElement.innerHTML = `
            <div class="stat-card"><h4>Total Active</h4><p>${totalActiveInSystem}</p></div>
            <div class="stat-card"><h4>In Progress (Active)</h4><p>${inProgressActiveInSystem}</p></div>
            <div class="stat-card"><h4>Completed (Still Active)</h4><p>${completedButStillActiveInSystem}</p></div>
            <div class="stat-card"><h4>Archived (Completed)</h4><p>${totalArchivedInSystem}</p></div>
        `;
         applyFilters();
    }

    window.openEditModal = function(productId, stageIndex) {
        const product = products.find(p => p.id === productId);
        if (!product || !product.stages[stageIndex] || product.systemStatus !== 'active') return;
        const stage = product.stages[stageIndex];
        document.getElementById('modalProductId').value = productId;
        document.getElementById('modalStageIndex').value = stageIndex;
        document.getElementById('modalTitle').textContent = `Edit Stage: ${stage.name}`;
        document.getElementById('modalWorkerName').value = stage.worker || '';
        if(editModal) editModal.style.display = 'block';
    }

    function closeModal() {
        if(editModal) editModal.style.display = 'none';
    }

    if (modalCloseButton) modalCloseButton.onclick = closeModal;
    if (saveModalChangesButton) saveModalChangesButton.onclick = () => {
        const productId = document.getElementById('modalProductId').value;
        const stageIndex = parseInt(document.getElementById('modalStageIndex').value);
        const workerName = document.getElementById('modalWorkerName').value.trim();
        const product = products.find(p => p.id === productId);
        if (product && product.stages[stageIndex] && product.systemStatus === 'active') {
            if (product.stages[stageIndex].worker !== workerName) {
                 assignWorker(productId, stageIndex, workerName);
            }
        }
        closeModal();
    };

    function applyFilters() {
        const searchInput = document.getElementById('searchInput');
        const categoryFilterSelect = document.getElementById('categoryFilter');
        const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
        const categoryFilter = categoryFilterSelect ? categoryFilterSelect.value : "";

        let filtered = products.filter(p => p.systemStatus === 'active');

        if (categoryFilter) {
            filtered = filtered.filter(p => p.category === categoryFilter);
        }
        if (searchTerm) {
            filtered = filtered.filter(p =>
                p.name.toLowerCase().includes(searchTerm) ||
                (typeof p.id === 'string' && p.id.toLowerCase().includes(searchTerm))
            );
        }

        filtered.sort((a, b) => {
            if (a.isHighPriority && !b.isHighPriority) {
                return -1;
            }
            if (!a.isHighPriority && b.isHighPriority) {
                return 1;
            }
            if (a.id < b.id) {
                return -1;
            }
            if (a.id > b.id) {
                return 1;
            }
            return 0;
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

    function addLog(productId, action) {
        const product = products.find(p => p.id === productId);
        if (product) {
            if (!product.history) product.history = [];
             product.history.push({ timestamp: new Date().toISOString(), action: action });
             if (product.history.length > 20) product.history.shift();
        }
    }

    function findDateInProductHistory(productHistory, actionPatternStart) {
        let timestamp = null;
        if (!productHistory || productHistory.length === 0) {
            return 'N/A';
        }

        const entry = productHistory.find(item => {
            const pattern = actionPatternStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('%s', '.*?');
            const regex = new RegExp(pattern, 'i');
            return regex.test(item.action);
        });

        if (entry) {
            timestamp = entry.timestamp;
        }
        return timestamp ? new Date(timestamp).toLocaleDateString() : 'N/A';
    }

    function exportToCsv(filename, dataToExport) {
        if (dataToExport.length === 0) {
            alert("No data to export.");
            return;
        }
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
                        product.id,
                        `"${product.name.replace(/"/g, '""')}"`,
                        product.category,
                        stage.name,
                        `"${(stage.worker || 'N/A').replace(/"/g, '""')}"`,
                        stage.status,
                        elapsedTimeHours,
                        stageStartDate,
                        stageCompletionDate,
                        product.systemStatus || 'active',
                        product.overallProgress.toFixed(2),
                        `"${(product.notes || '').replace(/"/g, '""').replace(/\n/g, " ")}"`,
                    ];
                    csvRows.push(row.join(','));
                }
            } else {
                const row = [
                    product.id,
                    `"${product.name.replace(/"/g, '""')}"`,
                    product.category,
                    'N/A', 'N/A', 'N/A', 'N/A', 'N/A', 'N/A',
                    product.systemStatus || 'active',
                    product.overallProgress.toFixed(2),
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
        } else {
            alert("CSV export not supported by your browser.");
        }
    }

    const exportButton = document.getElementById('exportCsvButton');
    if (exportButton) exportButton.addEventListener('click', () => {
        exportToCsv('manufacturing_tracker_data.csv', products);
    });

    const darkModeButton = document.getElementById('darkModeToggle');
    if (darkModeButton) darkModeButton.addEventListener('click', () => {
        const isDarkMode = document.body.classList.toggle('dark-mode');
        saveDarkModePreference(isDarkMode);
    });

    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.addEventListener('input', applyFilters);
    const categoryFilterSelect = document.getElementById('categoryFilter');
    if (categoryFilterSelect) categoryFilterSelect.addEventListener('change', applyFilters);
    const applyFiltersButton = document.getElementById('applyFiltersButton');
    if(applyFiltersButton) applyFiltersButton.addEventListener('click', applyFilters);

    const completedSearchInput = document.getElementById('completedSearchInput');
    if (completedSearchInput) completedSearchInput.addEventListener('input', applyCompletedFilters);
    const completedCategoryFilterSelect = document.getElementById('completedCategoryFilter');
    if (completedCategoryFilterSelect) completedCategoryFilterSelect.addEventListener('change', applyCompletedFilters);
    const applyCompletedFiltersButton = document.getElementById('applyCompletedFiltersButton');
    if (applyCompletedFiltersButton) applyCompletedFiltersButton.addEventListener('click', applyCompletedFilters);

    document.querySelectorAll('.tab-button').forEach(button => {
        button.addEventListener('click', () => {
            const targetTabName = button.dataset.tabTarget;
            openTab(targetTabName);
        });
    });

    console.log("SCRIPT END: About to call loadDarkModePreference, loadProducts, openTab('Dashboard').");
    loadDarkModePreference();
    loadProducts();
    openTab('Dashboard');
    console.log("SCRIPT END: Initial setup complete.");

    window.onclick = function(event) {
        if (event.target == editModal && editModal) {
            closeModal();
        }
    }
});