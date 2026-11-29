/**
 * The render layer the camera limits drawing sits on. The editor's camera
 * sees it; a capture's camera does not, so no thumbnail or opening-view image
 * carries it. On its own, so the capture code that names it does not pull the
 * drawing into the viewer's main chunk.
 */
export const CAMERA_LIMITS_LAYER = 30
