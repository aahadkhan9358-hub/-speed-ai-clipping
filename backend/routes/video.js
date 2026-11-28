
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const router = express.Router();
const runFFmpeg = promisify(execFile);

const ffmpegPath = require("ffmpeg-static");

const uploadDir = "/tmp/speed-ai-uploads";
const outputDir = "/tmp/speed-ai-clips";

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const name = Date.now() + "-" +
      Math.round(Math.random() * 1000000) +
      path.extname(file.originalname).toLowerCase();
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error("Only video files are allowed"));
    }
  }
});

router.get("/status", (req, res) => {
  res.json({
    success: true,
    message: "SPEED Video API is ready"
  });
});

router.post("/upload", upload.single("video"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: "Please upload a video"
    });
  }

  res.json({
    success: true,
    message: "Video uploaded successfully",
    fileName: req.file.filename,
    status: "uploaded"
  });
});

router.post("/generate", async (req, res) => {
  try {
    const { fileName, duration } = req.body;

    if (!fileName || path.basename(fileName) !== fileName) {
      return res.status(400).json({
        success: false,
        message: "Invalid video file"
      });
    }

    const seconds = Number(duration);

    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 120) {
      return res.status(400).json({
        success: false,
        message: "Duration must be between 1 and 120 seconds"
      });
    }

    const inputPath = path.join(uploadDir, fileName);

    if (!fs.existsSync(inputPath)) {
      return res.status(404).json({
        success: false,
        message: "Uploaded video not found. Please upload again."
      });
    }

    const outputName = "clip-" + Date.now() + ".mp4";
    const outputPath = path.join(outputDir, outputName);

    await runFFmpeg(ffmpegPath, [
      "-y",
      "-i", inputPath,
      "-t", String(seconds),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-c:a", "aac",
      "-movflags", "+faststart",
      outputPath
    ], { timeout: 120000 });

    res.json({
      success: true,
      message: "Video clip created successfully",
      status: "completed",
      downloadUrl: "/api/video/download/" + outputName
    });

  } catch (error) {
    console.error("Video processing error:", error.message);

    res.status(500).json({
      success: false,
      message: "Video processing failed",
      error: error.message
    });
  }
});

router.get("/download/:fileName", (req, res) => {
  const fileName = req.params.fileName;

  if (path.basename(fileName) !== fileName) {
    return res.status(400).json({
      success: false,
      message: "Invalid file name"
    });
  }

  const filePath = path.join(outputDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      success: false,
      message: "Clip not found"
    });
  }

  res.download(filePath);
});

module.exports = router;
           
