const express = require("express");
const bodyParser = require("body-parser");
const { v4: uuidv4 } = require("uuid");
const morgan = require("morgan");
const fs = require("fs");
const path = require("path");
const { runScrape } = require("./scraper");
const AWS = require("aws-sdk");

const app = express();
app.use(bodyParser.json());
app.use(morgan("tiny"));

// CONFIG via env
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.SCRAPER_API_KEY || ""; // required for auth
const S3_BUCKET = process.env.S3_BUCKET || ""; // optional
const S3_REGION = process.env.S3_REGION || "us-east-1";
const USE_S3 = !!S3_BUCKET;

// Setup S3 if configured
let s3;
if (USE_S3) {
  s3 = new AWS.S3({
    region: S3_REGION,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  });
}

// simple in-memory job store (status & metadata). For production use DB.
const JOBS_DIR = path.join(__dirname, "runs");
if (!fs.existsSync(JOBS_DIR)) fs.mkdirSync(JOBS_DIR);

const jobs = {}; // { runId: { status, startedAt, finishedAt, error, s3Key }}

// Health
app.get("/", (req, res) => res.send("OK"));

// Start run
app.post("/runs", async (req, res) => {
  // simple API key check
  const key = req.headers["x-api-key"] || req.body.apiKey;
  if (!API_KEY || key !== API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const li_at = req.body.li_at || process.env.LI_AT;
  if (!li_at) return res.status(400).json({ error: "Missing li_at cookie" });

  const runId = uuidv4();
  jobs[runId] = { status: "pending", startedAt: new Date().toISOString() };

  // spawn background run (don't block the request)
  (async () => {
    try {
      jobs[runId].status = "running";
      const results = await runScrape({ li_at });

      // save results to disk
      const filename = path.join(JOBS_DIR, `${runId}.json`);
      fs.writeFileSync(filename, JSON.stringify(results, null, 2), "utf8");

      // optionally upload to S3
      if (USE_S3) {
        const keyName = `runs/${runId}.json`;
        await s3
          .putObject({
            Bucket: S3_BUCKET,
            Key: keyName,
            Body: JSON.stringify(results),
            ContentType: "application/json",
          })
          .promise();
        jobs[runId].s3Key = keyName;
      }

      jobs[runId].status = "succeeded";
      jobs[runId].finishedAt = new Date().toISOString();
    } catch (err) {
      console.error("Scrape error", err);
      jobs[runId].status = "failed";
      jobs[runId].error = err && err.message ? err.message : String(err);
      jobs[runId].finishedAt = new Date().toISOString();
    }
  })();

  res.json({ runId });
});

// Check status
app.get("/runs/:id", (req, res) => {
  const id = req.params.id;
  const job = jobs[id];
  if (!job) return res.status(404).json({ error: "Run not found" });

  res.json({
    runId: id,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
    s3Key: job.s3Key || null,
  });
});

// Get results
app.get("/runs/:id/results", async (req, res) => {
  const id = req.params.id;
  const job = jobs[id];
  if (!job) return res.status(404).json({ error: "Run not found" });

  if (job.status !== "succeeded") {
    return res
      .status(400)
      .json({ error: `Run not ready. status=${job.status}` });
  }

  if (USE_S3 && job.s3Key) {
    const obj = await s3
      .getObject({ Bucket: S3_BUCKET, Key: job.s3Key })
      .promise();
    const body = obj.Body.toString("utf8");
    return res.type("application/json").send(body);
  }

  const filename = path.join(JOBS_DIR, `${id}.json`);
  if (!fs.existsSync(filename)) {
    return res.status(500).json({ error: "Results missing" });
  }
  const data = fs.readFileSync(filename, "utf8");
  res.type("application/json").send(data);
});

app.listen(PORT, () => {
  console.log(`Server listening on ${PORT}`);
});
