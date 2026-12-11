const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const TASKS_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/tasks');
const MAX_TASK_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

function ensureUploadDir() {
  fs.mkdirSync(TASKS_UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    try {
      ensureUploadDir();
      cb(null, TASKS_UPLOAD_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename(_req, file, cb) {
    const extFromMime = ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype] || '';
    const extFromName = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(extFromName) ? extFromName : extFromMime;
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function imageFileFilter(_req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();

  if (!ALLOWED_IMAGE_MIME_TO_EXT[mime] || (ext && !ALLOWED_EXTENSIONS.has(ext))) {
    const err = new Error('Only JPEG, PNG, WEBP, and GIF image files are allowed');
    err.statusCode = 400;
    return cb(err);
  }

  return cb(null, true);
}

const uploadSingle = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: MAX_TASK_IMAGE_BYTES,
    files: 1,
  },
}).single('attachment');

/**
 * Optional multipart image upload middleware for task creation/update.
 * Passes through untouched for application/json requests without attachments.
 */
function handleOptionalTaskAttachment(req, res, next) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  return uploadSingle(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ message: 'Attachment image must be 5MB or smaller' });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ message: 'Unexpected file field; use attachment' });
      }
      return res.status(400).json({ message: err.message });
    }

    if (err.statusCode === 400) {
      return res.status(400).json({ message: err.message });
    }

    return next(err);
  });
}

function removeUploadedFile(filename) {
  if (!filename) return;
  const safeName = path.basename(String(filename));
  const targetPath = path.join(TASKS_UPLOAD_DIR, safeName);
  fs.promises.unlink(targetPath).catch(() => {});
}

module.exports = {
  TASKS_UPLOAD_DIR,
  MAX_TASK_IMAGE_BYTES,
  handleOptionalTaskAttachment,
  removeUploadedFile,
};
