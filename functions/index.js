const functions = require("firebase-functions");
const admin = require("firebase-admin");
admin.initializeApp();

const db = admin.firestore();

// This is the public URL that Shopify will send messages to.
exports.createTaskFromShopify = functions.https.onRequest(async (req, res) => {
  // 1. Check if the request is from Shopify (for basic security)
  //    In a real app, you would add more robust secret key validation.
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  // 2. Get the order data from Shopify's message
  const orderData = req.body;

  try {
    // 3. Create a new task object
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
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        worker: "Automation"
      }],
      stages: ["Folding", "Welding 'MIG'", "Welding 'TIG'", "Painting/Checking"],
      currentStageIndex: 0,
      isTaskFinished: false,
      taskStatus: 'pending',
      currentWorker: 'None',
      // This special field tells our Manager App to print automatically
      source: 'auto-shopify'
    };

    // 4. Save the new task to the database
    await db.collection("manufacturingTasks").add(newTask);

    // 5. Send a "Success" message back to Shopify
    console.log(`Successfully created task for Shopify order #${orderData.order_number}`);
    res.status(200).send("Success");

  } catch (error) {
    console.error("Error creating task from Shopify:", error);
    res.status(500).send("Internal Server Error");
  }
});