// In functions/index.js
const functions = require("firebase-functions");
const admin = require("firebase-admin");
admin.initializeApp();

const db = admin.firestore();
const LAYOUT_DOC_PATH = 'dashboardSettings/mainLayout'; // The path to your sort order document

// This is the public URL that Shopify will send messages to.
exports.createTaskFromShopify = functions.https.onRequest(async (req, res) => {
  // 1. Check if the request is from Shopify (for basic security)
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  // 2. Get the order data from Shopify's message
  const orderData = req.body;

  try {
    // --- THIS IS THE FIX ---
    // We now use a transaction to perform multiple steps safely.
    await db.runTransaction(async (transaction) => {
      // Step A: Get the current sort order document.
      const layoutDocRef = db.doc(LAYOUT_DOC_PATH);
      const layoutDoc = await transaction.get(layoutDocRef);
      const currentTaskOrder = layoutDoc.exists ? layoutDoc.data().taskOrder || [] : [];

      // Step B: Define the new task object.
      const newTask = {
        boatName: orderData.line_items[0].title || "New Shopify Order",
        category: orderData.line_items[0].vendor || "Uncategorized",
        notes: `Order #${orderData.order_number}. Customer: ${orderData.customer.first_name} ${orderData.customer.last_name}`,
        qrId: `SHOPIFY-${orderData.order_number}`,
        systemStatus: "active",
        isHighPriority: false,
        lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        history: [{
          action: `Task Created Automatically from Shopify Order #${orderData.order_number}`,
          timestamp: new Date(),
          worker: "Automation"
        }],
        stages: ["Folding", "Welding 'MIG'", "Welding 'TIG'", "Painting/Checking"],
        currentStageIndex: 0,
        isTaskFinished: false,
        taskStatus: 'pending',
        currentWorker: 'None',
        source: 'auto-shopify'
      };

      // Step C: Create the new task document.
      const tasksCollectionRef = db.collection("manufacturingTasks");
      const newTaskRef = tasksCollectionRef.doc(); // Create a reference for the new task
      transaction.set(newTaskRef, newTask); // Add the new task within the transaction

      // Step D: Create the new sort order.
      const newOrder = [newTaskRef.id, ...currentTaskOrder];

      // Step E: Update the sort order document.
      transaction.set(layoutDocRef, { taskOrder: newOrder }, { merge: true });
    });

    // 5. Send a "Success" message back to Shopify
    console.log(`Successfully created task for Shopify order #${orderData.order_number}`);
    res.status(200).send("Success");

  } catch (error) {
    console.error("Error creating task from Shopify:", error);
    res.status(500).send("Internal Server Error");
  }
});
