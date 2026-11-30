// The canonical scanner lives in backend/src/index.js so it shares the
// authenticated API's persistent store and event broadcaster. This file is
// retained for compatibility with older imports; do not create a second DB.
export const scannerModule = "backend/src/index.js";
