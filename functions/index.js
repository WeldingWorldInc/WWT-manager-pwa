// Import for Firebase, email, CSV, and system utilities
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const imaps = require("imap-simple");
const { simpleParser } = require("mailparser");
const fetch = require("node-fetch");
const { Parser } = require("json2csv");
const os = require("os");
const path = require("path");
const fs = require("fs");

// Initialize Firebase Admin SDK
if (admin.apps.length === 0) {
    admin.initializeApp();
}
const db = admin.firestore();
const storage = admin.storage().bucket();

//======================================================================================
//  SECTION 1: Task Creation from Shopify Webhook
//======================================================================================

/**
 * This is the public URL that Shopify will send messages to.
 */
exports.createTaskFromShopify = functions.https.onRequest(async (req, res) => {
    try {
        console.log("=== WEBHOOK REQUEST RECEIVED ===");
        console.log("Method:", req.method);
        
        // Set CORS headers
        res.set('Access-Control-Allow-Origin', '*');
        res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
            return res.status(204).send('');
        }

        if (req.method !== "POST") {
            console.warn("Method Not Allowed:", req.method);
            return res.status(405).send("Method Not Allowed");
        }

        const orderData = req.body;
        console.log("Order data received:", JSON.stringify(orderData, null, 2));

        // Basic validation
        if (!orderData) {
            console.error("No order data received");
            return res.status(400).send("No order data");
        }

        if (!orderData.line_items || !Array.isArray(orderData.line_items) || orderData.line_items.length === 0) {
            console.error("Invalid or missing line_items");
            return res.status(400).send("Invalid line_items");
        }

        console.log("Starting database transaction...");

        await db.runTransaction(async (transaction) => {
            const layoutDocRef = db.doc("dashboardSettings/mainLayout");
            const layoutDoc = await transaction.get(layoutDocRef);
            const currentTaskOrder = layoutDoc.exists ? (layoutDoc.data().taskOrder || []) : [];
            
            const lineItem = orderData.line_items[0];
            const customerName = orderData.customer ? 
                `${orderData.customer.first_name || ''} ${orderData.customer.last_name || ''}`.trim() : 
                'Unknown Customer';

            const newTask = {
                boatName: lineItem.title || "New Automated Order",
                category: lineItem.vendor || "Uncategorized",
                notes: `Order #${orderData.order_number || 'Unknown'}. Customer: ${customerName}`,
                qrId: `AUTO-${orderData.order_number || Date.now()}`,
                systemStatus: "active",
                isHighPriority: false,
                lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
                history: [{
                    action: `Task Created Automatically from ${lineItem.vendor || 'Unknown Source'}`,
                    timestamp: new Date(), 
                    worker: "Automation"
                }],
                stages: ["Folding", "Welding 'MIG'", "Welding 'TIG'", "Painting/Checking"],
                currentStageIndex: 0,
                isTaskFinished: false,
                taskStatus: 'pending',
                currentWorker: 'None',
                source: lineItem.vendor === "Email Order" ? 'auto-email' : 'auto-shopify'
            };

            console.log("Creating new task:", JSON.stringify(newTask, null, 2));

            const tasksCollectionRef = db.collection("manufacturingTasks");
            const newTaskRef = tasksCollectionRef.doc();
            
            transaction.set(newTaskRef, newTask);
            
            const newOrder = [newTaskRef.id, ...currentTaskOrder];
            transaction.set(layoutDocRef, { taskOrder: newOrder }, { merge: true });
            
            console.log("Transaction completed successfully");
        });

        console.log(`Successfully created task for order #${orderData.order_number}`);
        res.status(200).json({ 
            success: true, 
            message: "Task created successfully",
            orderId: orderData.order_number 
        });

    } catch (error) {
        console.error("Error in createTaskFromShopify:", error);
        console.error("Error stack:", error.stack);
        res.status(500).json({ 
            error: "Internal Server Error", 
            message: error.message 
        });
    }
});

//======================================================================================
//  SECTION 2: "Mail Robot" to Create Tasks from Emails
//======================================================================================

/**
 * This is the "Mail Robot" function using Gen 1 syntax.
 */
exports.checkEmailForNewTasks = functions.pubsub.schedule("every 5 minutes").onRun(async (context) => {
    
    const mailUser = functions.config().mail?.user;
    const mailPassword = functions.config().mail?.password;

    if (!mailUser || !mailPassword) {
        console.error("Email credentials are not set in Firebase config. Please run 'firebase functions:config:set mail.user=... mail.password=...'");
        return null;
    }

    const config = {
        imap: {
            user: mailUser,
            password: mailPassword,
            host: 'imap.gmail.com',
            port: 993,
            tls: true,
            authTimeout: 10000,
            tlsOptions: { rejectUnauthorized: false }
        }
    };

    let connection;
    try {
        console.log("Connecting to IMAP server...");
        connection = await imaps.connect(config);
        console.log("Connection successful. Opening INBOX.");
        await connection.openBox('INBOX');

        const searchCriteria = ['UNSEEN'];
        const fetchOptions = { bodies: [''], markSeen: true };
        const messages = await connection.search(searchCriteria, fetchOptions);
        console.log(`Found ${messages.length} unread emails.`);

        for (const item of messages) {
            const all = item.parts.find(part => part.which === '');
            const parsed = await simpleParser(all.body);
            console.log(`Processing email from: ${parsed.from.text} with subject: ${parsed.subject}`);

            const productName = parsed.subject || "Email Task";
            const orderNumber = `email-${Date.now()}`;
            
            const project_id = process.env.GCLOUD_PROJECT;
            const taskCreationUrl = `https://us-central1-${project_id}.cloudfunctions.net/createTaskFromShopify`;
            
            const fakeShopifyPayload = {
                line_items: [{
                    title: productName,
                    vendor: "Email Order"
                }],
                order_number: orderNumber,
                customer: {
                    first_name: parsed.from.text.split('<')[0].trim(),
                    last_name: ""
                }
            };

            await fetch(taskCreationUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(fakeShopifyPayload)
            });

            console.log(`Successfully triggered task creation for: ${productName}`);
        }
    } catch (error) {
        console.error('Error checking email:', error);
    } finally {
        if (connection) {
            connection.end();
            console.log("IMAP connection closed.");
        }
    }
    return null;
});

//======================================================================================
//  SECTION 3: Monthly CSV Export of All Tasks
//======================================================================================

/**
 * Creates a CSV export of all tasks and saves it to Cloud Storage.
 */
exports.exportTasksToCSV = functions.pubsub
  .schedule("0 2 1 * *") // Runs at 2:00 AM on the 1st day of every month.
  .timeZone("America/New_York") // Set to your local timezone.
  .onRun(async (context) => {
    console.log("Starting monthly task export...");

    const tasksCollectionRef = db.collection("manufacturingTasks");
    const snapshot = await tasksCollectionRef.get();

    if (snapshot.empty) {
      console.log("No tasks found to export.");
      return null;
    }

    const tasksData = [];
    snapshot.forEach((doc) => {
      const task = doc.data();
      tasksData.push({
        id: doc.id,
        boatName: task.boatName,
        category: task.category,
        qrId: task.qrId,
        taskStatus: task.taskStatus,
        currentWorker: task.currentWorker || "N/A",
        currentStageIndex: task.currentStageIndex,
        isTaskFinished: task.isTaskFinished,
        // Convert Firestore Timestamps to a readable date string
        createdAt: task.createdAt ? task.createdAt.toDate().toISOString() : "N/A",
        lastUpdatedAt: task.lastUpdatedAt ? task.lastUpdatedAt.toDate().toISOString() : "N/A",
        // Convert the history array into a JSON string for a single CSV cell
        history: JSON.stringify(task.history),
      });
    });

    // Define the CSV file structure
    const csvFields = [
      "id", "boatName", "category", "qrId", "taskStatus", "currentWorker",
      "currentStageIndex", "isTaskFinished", "createdAt", "lastUpdatedAt", "history",
    ];
    const json2csvParser = new Parser({ fields: csvFields });
    const csv = json2csvParser.parse(tasksData);

    // Create a filename for the monthly export
    const now = new Date();
    const fileName = `monthly-export-${now.getFullYear()}-${now.getMonth() + 1}.csv`;
    const tempFilePath = path.join(os.tmpdir(), fileName);

    // Save the CSV to a temporary file in the Cloud Function's environment
    fs.writeFileSync(tempFilePath, csv);
    console.log(`CSV created at ${tempFilePath}`);

    // Upload the file to Cloud Storage
    const destination = `exports/${fileName}`;
    await storage.upload(tempFilePath, {
      destination: destination,
    });

    console.log(`✅ Successfully exported ${tasksData.length} tasks to ${destination} in Cloud Storage.`);

    // Clean up the temporary file
    fs.unlinkSync(tempFilePath);
    
    return null;
  });