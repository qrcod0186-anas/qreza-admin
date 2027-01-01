package com.anas.qrezaadmin;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Guaranteed Android PDF saving via Storage Access Framework (ACTION_CREATE_DOCUMENT).
 *
 * Security & correctness guarantees:
 * - Zero legacy storage permissions (no READ/WRITE/MANAGE_EXTERNAL_STORAGE).
 * - Never writes to Directory.Cache as the final destination.
 * - Pre-targets the Downloads folder on Android 8.0+ (API 26+) via EXTRA_INITIAL_URI.
 * - Never places PDF binary bytes in savedInstanceState Bundles (two-step chunked write).
 * - Verifies PDF magic bytes ("%PDF-"), exact byte count written, and provider document entry.
 * - Distinguishes explicit user cancellation from errors, and deletes empty/partial files on failure.
 */
@CapacitorPlugin(name = "QrezaPdfSaver")
public class NativePdfSaverPlugin extends Plugin {

    private static final String PDF_MIME_TYPE = "application/pdf";
    private static final String DOWNLOADS_INITIAL_URI =
        "content://com.android.externalstorage.documents/document/primary%3ADownload";
    private static final byte[] PDF_MAGIC = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D }; // "%PDF-"
    private static final long MAX_PDF_BYTES = 128L * 1024L * 1024L; // 128 MiB safety ceiling

    private static final class ActiveWriteSession {
        final Uri uri;
        final OutputStream outputStream;
        final long expectedBytes;
        long bytesWritten = 0L;
        boolean headerChecked = false;
        String initialDisplayName;

        ActiveWriteSession(Uri uri, OutputStream outputStream, long expectedBytes, String initialDisplayName) {
            this.uri = uri;
            this.outputStream = outputStream;
            this.expectedBytes = expectedBytes;
            this.initialDisplayName = initialDisplayName;
        }
    }

    private final Set<String> allowedDestinationUris = ConcurrentHashMap.newKeySet();
    private final Map<String, String> displayNameByUri = new ConcurrentHashMap<>();
    private final Map<String, ActiveWriteSession> sessions = new ConcurrentHashMap<>();

    private String sanitizeFilename(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        trimmed = trimmed.replaceAll("[/\\\\:*?\"<>|\\x00-\\x1F]+", "-");
        trimmed = trimmed.replaceAll("\\s+", " ").trim();
        if (trimmed.isEmpty()) {
            trimmed = "QREZA-Car-Cards.pdf";
        }
        if (!trimmed.toLowerCase().endsWith(".pdf")) {
            trimmed = trimmed + ".pdf";
        }
        return trimmed;
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0 && !cursor.isNull(idx)) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall through to null; caller uses requested filename fallback.
        }
        return null;
    }

    private boolean deleteDocumentQuietly(ContentResolver resolver, Uri uri) {
        try {
            return DocumentsContract.deleteDocument(resolver, uri);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void closeQuietly(OutputStream stream) {
        if (stream == null) return;
        try {
            stream.close();
        } catch (IOException ignored) {
            // Ignore close failure during cleanup.
        }
    }

    @PluginMethod
    public void pickPdfDestination(PluginCall call) {
        String filename = sanitizeFilename(call.getString("filename"));
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(PDF_MIME_TYPE);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, Uri.parse(DOWNLOADS_INITIAL_URI));
        }

        try {
            startActivityForResult(call, intent, "onPickDestinationResult");
        } catch (Exception ex) {
            call.reject("Unable to open Android document save dialog.", ex);
        }
    }

    @ActivityCallback
    private void onPickDestinationResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        if (result == null || result.getResultCode() == Activity.RESULT_CANCELED) {
            JSObject res = new JSObject();
            res.put("status", "canceled");
            res.put("saved", false);
            call.resolve(res);
            return;
        }

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("No destination file was returned by Android.");
            return;
        }

        Uri uri = result.getData().getData();
        String uriStr = uri.toString();
        if (!"content".equalsIgnoreCase(uri.getScheme())) {
            call.reject("Unsupported destination URI scheme.");
            return;
        }

        String displayName = queryDisplayName(getContext().getContentResolver(), uri);
        allowedDestinationUris.add(uriStr);
        if (displayName != null) {
            displayNameByUri.put(uriStr, displayName);
        }

        JSObject res = new JSObject();
        res.put("status", "selected");
        res.put("uri", uriStr);
        if (displayName != null) {
            res.put("displayName", displayName);
        }
        call.resolve(res);
    }

    private OutputStream openDestinationStream(ContentResolver resolver, Uri uri) throws IOException {
        try {
            OutputStream stream = resolver.openOutputStream(uri, "wt");
            if (stream != null) {
                return stream;
            }
        } catch (IllegalArgumentException | UnsupportedOperationException ignored) {
            // Some third-party SAF providers reject "wt"; retry with "w".
        }
        OutputStream fallback = resolver.openOutputStream(uri, "w");
        if (fallback == null) {
            throw new IOException("ContentResolver returned a null OutputStream.");
        }
        return fallback;
    }

    @PluginMethod
    public void beginPdfWrite(PluginCall call) {
        String uriStr = call.getString("uri");
        Double totalBytesRaw = call.getDouble("totalBytes");
        long totalBytes = totalBytesRaw == null ? -1L : Math.round(totalBytesRaw);

        if (uriStr == null || !allowedDestinationUris.contains(uriStr)) {
            call.reject("Invalid or unapproved destination URI.");
            return;
        }
        if (totalBytes <= 0L || totalBytes > MAX_PDF_BYTES) {
            call.reject("Invalid PDF byte length.");
            return;
        }

        Uri uri = Uri.parse(uriStr);
        ContentResolver resolver = getContext().getContentResolver();
        try {
            OutputStream outputStream = openDestinationStream(resolver, uri);
            String sessionId = UUID.randomUUID().toString();
            sessions.put(
                sessionId,
                new ActiveWriteSession(uri, outputStream, totalBytes, displayNameByUri.get(uriStr))
            );
            JSObject res = new JSObject();
            res.put("sessionId", sessionId);
            call.resolve(res);
        } catch (Exception ex) {
            allowedDestinationUris.remove(uriStr);
            displayNameByUri.remove(uriStr);
            deleteDocumentQuietly(resolver, uri);
            call.reject("Failed to open destination PDF stream: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void writePdfChunk(PluginCall call) {
        String sessionId = call.getString("sessionId");
        String base64Data = call.getString("data");

        if (sessionId == null || base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing sessionId or chunk data.");
            return;
        }

        ActiveWriteSession session = sessions.get(sessionId);
        if (session == null) {
            call.reject("PDF write session not found or already closed.");
            return;
        }

        try {
            byte[] decoded = Base64.decode(base64Data, Base64.DEFAULT);
            if (decoded.length == 0) {
                throw new IOException("Decoded PDF chunk is empty.");
            }
            if (!session.headerChecked) {
                if (decoded.length < PDF_MAGIC.length) {
                    throw new IOException("PDF header is too short.");
                }
                for (int i = 0; i < PDF_MAGIC.length; i++) {
                    if (decoded[i] != PDF_MAGIC[i]) {
                        throw new IOException("Destination data is not a valid PDF document.");
                    }
                }
                session.headerChecked = true;
            }
            if (session.bytesWritten + decoded.length > session.expectedBytes) {
                throw new IOException("PDF chunk exceeds declared byte length.");
            }

            session.outputStream.write(decoded);
            session.bytesWritten += decoded.length;

            JSObject res = new JSObject();
            res.put("bytesWritten", session.bytesWritten);
            call.resolve(res);
        } catch (Exception ex) {
            cleanupFailedSession(sessionId, session);
            call.reject("Failed to write PDF chunk: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void commitPdfWrite(PluginCall call) {
        String sessionId = call.getString("sessionId");
        if (sessionId == null) {
            call.reject("Missing sessionId.");
            return;
        }

        ActiveWriteSession session = sessions.remove(sessionId);
        if (session == null) {
            call.reject("PDF write session not found or already closed.");
            return;
        }

        String uriStr = session.uri.toString();
        ContentResolver resolver = getContext().getContentResolver();
        try {
            session.outputStream.flush();
            session.outputStream.close();

            if (session.bytesWritten != session.expectedBytes || session.bytesWritten <= 0L) {
                throw new IOException("Incomplete PDF write detected.");
            }

            // Verify document exists and inspect actual saved display name & size.
            boolean rowExists = false;
            String verifiedDisplayName = session.initialDisplayName;
            long verifiedSize = -1L;

            try (
                Cursor cursor = resolver.query(
                    session.uri,
                    new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE },
                    null,
                    null,
                    null
                )
            ) {
                if (cursor != null && cursor.moveToFirst()) {
                    rowExists = true;
                    int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                        String name = cursor.getString(nameIdx);
                        if (name != null && !name.trim().isEmpty()) {
                            verifiedDisplayName = name.trim();
                        }
                    }
                    int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        verifiedSize = cursor.getLong(sizeIdx);
                    }
                }
            }

            if (!rowExists) {
                throw new IOException("Saved PDF could not be verified in the destination provider.");
            }
            if (verifiedSize > 0L && verifiedSize < session.expectedBytes) {
                throw new IOException("Saved PDF file size is smaller than expected.");
            }

            allowedDestinationUris.remove(uriStr);
            displayNameByUri.remove(uriStr);

            JSObject res = new JSObject();
            res.put("saved", true);
            res.put("status", "saved");
            res.put("uri", uriStr);
            res.put("bytesWritten", session.bytesWritten);
            if (verifiedSize >= 0L) {
                res.put("verifiedSize", verifiedSize);
            }
            if (verifiedDisplayName != null) {
                res.put("displayName", verifiedDisplayName);
            }
            call.resolve(res);
        } catch (Exception ex) {
            closeQuietly(session.outputStream);
            allowedDestinationUris.remove(uriStr);
            displayNameByUri.remove(uriStr);
            deleteDocumentQuietly(resolver, session.uri);
            call.reject("Failed to verify saved PDF: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void abortPdfWrite(PluginCall call) {
        String sessionId = call.getString("sessionId");
        String uriStr = call.getString("uri");
        ContentResolver resolver = getContext().getContentResolver();
        boolean deleted = false;

        if (sessionId != null) {
            ActiveWriteSession session = sessions.remove(sessionId);
            if (session != null) {
                closeQuietly(session.outputStream);
                String sessionUri = session.uri.toString();
                allowedDestinationUris.remove(sessionUri);
                displayNameByUri.remove(sessionUri);
                deleted = deleteDocumentQuietly(resolver, session.uri);
            }
        } else if (uriStr != null && allowedDestinationUris.remove(uriStr)) {
            displayNameByUri.remove(uriStr);
            deleted = deleteDocumentQuietly(resolver, Uri.parse(uriStr));
        }

        JSObject res = new JSObject();
        res.put("aborted", true);
        res.put("deletedPartial", deleted);
        call.resolve(res);
    }

    private void cleanupFailedSession(String sessionId, ActiveWriteSession session) {
        sessions.remove(sessionId);
        closeQuietly(session.outputStream);
        String uriStr = session.uri.toString();
        allowedDestinationUris.remove(uriStr);
        displayNameByUri.remove(uriStr);
        deleteDocumentQuietly(getContext().getContentResolver(), session.uri);
    }

    @Override
    protected void handleOnDestroy() {
        ContentResolver resolver = getContext().getContentResolver();
        Set<String> keys = new HashSet<>(sessions.keySet());
        for (String key : keys) {
            ActiveWriteSession session = sessions.remove(key);
            if (session != null) {
                closeQuietly(session.outputStream);
                String uriStr = session.uri.toString();
                allowedDestinationUris.remove(uriStr);
                displayNameByUri.remove(uriStr);
                deleteDocumentQuietly(resolver, session.uri);
            }
        }
        allowedDestinationUris.clear();
        displayNameByUri.clear();
        super.handleOnDestroy();
    }
}
