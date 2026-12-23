import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getAIClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function getSupabaseEnv() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL?.replace(/['"]/g, "").trim() || "";
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY?.replace(/['"]/g, "").trim() || "";
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/['"]/g, "").trim() || "";
  return { supabaseUrl, supabaseAnonKey, supabaseServiceKey };
}

async function verifyCallerAuth(
  req: express.Request
): Promise<{ ok: boolean; status: number; error?: string; userId?: string }> {
  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();

  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("placeholder")) {
    return { ok: true, status: 200 };
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Authentication token required." };
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Authentication token required." };
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return { ok: false, status: 401, error: "Invalid or expired session. Please sign in again." };
    }
    return { ok: true, status: 200, userId: data.user.id };
  } catch {
    return { ok: false, status: 401, error: "Unable to verify session." };
  }
}

async function verifyAdminCaller(req: express.Request): Promise<{ ok: boolean; status: number; error?: string; userId?: string }> {
  const auth = await verifyCallerAuth(req);
  if (!auth.ok || !auth.userId) {
    return { ok: false, status: auth.status || 401, error: auth.error || "Unauthorized" };
  }

  const { supabaseUrl, supabaseAnonKey, supabaseServiceKey } = getSupabaseEnv();
  const keyToUse = supabaseServiceKey || supabaseAnonKey;
  if (!supabaseUrl || !keyToUse) {
    return { ok: false, status: 503, error: "Supabase credentials not configured." };
  }

  try {
    const client = createClient(supabaseUrl, keyToUse, {
      global: supabaseServiceKey
        ? undefined
        : { headers: { Authorization: req.headers.authorization || "" } },
    });
    const { data: profile, error } = await client
      .from("profiles")
      .select("role")
      .eq("id", auth.userId)
      .single();

    if (error || !profile || !["admin", "exam_officer"].includes(profile.role)) {
      return { ok: false, status: 403, error: "Administrator or Exam Officer privilege required." };
    }
    return { ok: true, status: 200, userId: auth.userId };
  } catch {
    return { ok: false, status: 403, error: "Unable to verify role permissions." };
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (req, res) => {
    const { supabaseServiceKey } = getSupabaseEnv();
    res.json({ status: "ok", adminProvisioningConfigured: Boolean(supabaseServiceKey) });
  });

  // Server-side Admin User Provisioning & Password Reset (uses SUPABASE_SERVICE_ROLE_KEY if configured)
  app.get("/api/admin/users/status", async (req, res) => {
    const adminCheck = await verifyAdminCaller(req);
    if (!adminCheck.ok) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }
    const { supabaseServiceKey } = getSupabaseEnv();
    res.json({ configured: Boolean(supabaseServiceKey) });
  });

  app.post("/api/admin/users/create", async (req, res) => {
    const adminCheck = await verifyAdminCaller(req);
    if (!adminCheck.ok) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    const { supabaseUrl, supabaseServiceKey } = getSupabaseEnv();
    if (!supabaseUrl || !supabaseServiceKey) {
      res.status(501).json({
        configured: false,
        error: "SUPABASE_SERVICE_ROLE_KEY is not configured in server secrets.",
      });
      return;
    }

    const { email, password, name, username, role } = req.body || {};
    const allowedRoles = ["admin", "teacher", "cashier", "exam_officer", "parent"];
    if (!email || !password || !name || !allowedRoles.includes(role)) {
      res.status(400).json({ error: "Valid name, email, password, and role are required." });
      return;
    }

    try {
      const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: String(email).trim(),
        password: String(password),
        email_confirm: true,
        user_metadata: {
          name: String(name).trim(),
          username: username ? String(username).trim() : String(email).trim(),
          role,
        },
      });

      if (createError) {
        res.status(400).json({ error: createError.message });
        return;
      }

      if (created.user) {
        await adminClient.from("profiles").upsert({
          id: created.user.id,
          name: String(name).trim(),
          username: username ? String(username).trim() : String(email).trim(),
          email: String(email).trim(),
          role,
        });
      }

      res.json({ user: created.user });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || "Failed to provision account." });
    }
  });

  app.post("/api/admin/users/reset-password", async (req, res) => {
    const adminCheck = await verifyAdminCaller(req);
    if (!adminCheck.ok) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    const { supabaseUrl, supabaseServiceKey } = getSupabaseEnv();
    if (!supabaseUrl || !supabaseServiceKey) {
      res.status(501).json({
        configured: false,
        error: "SUPABASE_SERVICE_ROLE_KEY is not configured in server secrets.",
      });
      return;
    }

    const { userId, newPassword } = req.body || {};
    if (!userId || typeof newPassword !== "string" || newPassword.length < 6) {
      res.status(400).json({ error: "User ID and a new password (min 6 characters) are required." });
      return;
    }

    try {
      const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { error } = await adminClient.auth.admin.updateUserById(String(userId), {
        password: newPassword,
      });

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || "Failed to reset password." });
    }
  });

  app.post("/api/ai/student-insight", async (req, res) => {
    const authCheck = await verifyCallerAuth(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const ai = getAIClient();
    if (!ai) {
      res.status(503).json({
        error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const { name, className, total, average } = req.body || {};
    if (!name || typeof average !== "number") {
      res.status(400).json({ error: "Missing required student performance metrics." });
      return;
    }

    try {
      const prompt = `You are an expert Educational Analyst. Analyze the performance of a top-performing student:
Student Name: ${String(name)}
Class: ${String(className || "N/A")}
Total Aggregate Score: ${Number(total || 0).toFixed(1)}
Average Score: ${Number(average).toFixed(1)}%

Provide a brief (2-3 sentences) professional insight into their academic achievement and potential areas for further enrichment.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              insight: {
                type: "string",
                description: "A brief professional insight into the student's academic performance.",
              },
            },
            required: ["insight"],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "No response received from AI model." });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ insight: parsed.insight });
    } catch (error: any) {
      console.error("Student insight AI error:", error);
      const status = typeof error?.status === "number" ? error.status : 500;
      res.status(status).json({
        error: error?.message || "Failed to generate student performance insight.",
      });
    }
  });

  app.post("/api/ai/study-helper", async (req, res) => {
    const authCheck = await verifyCallerAuth(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const ai = getAIClient();
    if (!ai) {
      res.status(503).json({
        error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question) {
      res.status(400).json({ error: "Please enter a question to ask." });
      return;
    }

    try {
      const prompt = `You are a helpful Study Assistant for secondary school students.
A student has asked the following question: "${question}"

Please provide:
1. A clear and simplified explanation that is easy for a student to understand (markdown supported).
2. 2-3 practical, real-world examples that illustrate the concept.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              answer: {
                type: "string",
                description: "A clear and simplified explanation (markdown supported).",
              },
              examples: {
                type: "array",
                items: { type: "string" },
                description: "2-3 practical real-world examples.",
              },
            },
            required: ["answer", "examples"],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "No response received from AI model." });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        answer: parsed.answer || "",
        examples: Array.isArray(parsed.examples) ? parsed.examples : [],
      });
    } catch (error: any) {
      console.error("Study helper AI error:", error);
      const status = typeof error?.status === "number" ? error.status : 500;
      res.status(status).json({
        error: error?.message || "Failed to generate study explanation.",
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
