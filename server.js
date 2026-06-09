// ===== LOAD REQUIRED PACKAGES =====

// dotenv: Reads your secret API key from the .env file
require("dotenv").config();

// express: Creates a web server that handles requests
const express = require("express");

// path: Helps build file paths that work on any OS (Windows, Mac, Linux)
const path = require("path");

// Anthropic: The SDK that lets us talk to Claude AI
const Anthropic = require("@anthropic-ai/sdk");

// ===== CREATE THE APP =====
const app = express();
const PORT = process.env.PORT || 3000; // Use hosting platform's port, or 3000 locally

// ===== MIDDLEWARE =====
// Middleware = code that runs BEFORE your routes handle requests

// This lets the server understand JSON data sent from the frontend
app.use(express.json());

// This serves our frontend files (HTML, CSS, JS) from the "public" folder
// So when someone visits http://localhost:3000, they see index.html
app.use(express.static(path.join(__dirname, "public")));

// ===== CLAUDE AI SETUP =====
// Create a connection to Claude using your API key from .env
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

// ===== API ROUTE: Chat with AI =====
// POST /api/chat — Frontend sends a message, we forward it to Claude
app.post("/api/chat", async function (req, res) {
  try {
    // Get the user's message and leads data from the request body
    const userMessage = req.body.message;
    const leadsData = req.body.leads;

    // Validate: make sure a message was sent
    if (!userMessage) {
      return res.status(400).json({ error: "Message is required" });
    }

    // Build the prompt for Claude
    // We give Claude the leads data so it can answer questions about them
    const systemPrompt =
      "You are a helpful lead management assistant. " +
      "The user has the following leads data:\n\n" +
      JSON.stringify(leadsData, null, 2) + "\n\n" +
      "Answer questions about these leads. Be concise and helpful. " +
      "If asked to summarize, give counts by requirement type and date. " +
      "If asked about specific leads, provide their details. " +
      "Keep responses short and formatted nicely.";

    // Send the message to Claude and wait for a response
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",   // The AI model to use
      max_tokens: 1024,                     // Max length of Claude's reply
      system: systemPrompt,                 // Background instructions for Claude
      messages: [
        {
          role: "user",          // Who is speaking
          content: userMessage   // What they said
        }
      ]
    });

    // Extract Claude's text reply from the response
    const aiReply = response.content[0].text;

    // Send the reply back to the frontend
    res.json({ reply: aiReply });

  } catch (error) {
    // If something goes wrong, log the error and tell the frontend
    console.error("Error calling Claude API:", error.message);
    res.status(500).json({
      error: "Failed to get AI response. Check your API key and try again."
    });
  }
});
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});
// ===== START THE SERVER =====
app.listen(PORT, function () {
  console.log("Server is running at http://localhost:3000");
  console.log("Press Ctrl+C to stop the server");
});
