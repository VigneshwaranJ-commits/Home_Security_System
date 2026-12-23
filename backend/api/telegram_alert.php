<?php
/**
 * Home Security System — Secure Server-Side Telegram Bot Alert & Video Upload Endpoint
 *
 * Endpoints:
 *   GET  -> Check whether server Telegram credentials are configured (never exposes secrets)
 *   POST -> Validate authorized dashboard request, validate & save uploaded video (if any),
 *           prevent duplicate alerts per Event ID, send via Telegram sendVideo / sendMessage,
 *           and apply configurable video retention cleanup.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/config.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$isConfigured = (TELEGRAM_BOT_TOKEN !== '' && TELEGRAM_CHAT_ID !== '');

if ($method === 'GET') {
    hss_json_response([
        'ok'         => true,
        'configured' => $isConfigured,
        'message'    => $isConfigured
            ? 'Telegram Bot credentials are configured on the server.'
            : 'Telegram Bot credentials are not configured on the server. Set HSS_TELEGRAM_BOT_TOKEN and HSS_TELEGRAM_CHAT_ID in server environment variables or .env.',
    ]);
}

if ($method !== 'POST') {
    hss_json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
}

// ----------------------------------------------------------------------------
// AUTHORIZATION & ORIGIN CHECK (Prevent unauthorized external uploads)
// ----------------------------------------------------------------------------
$clientHeader = $_SERVER['HTTP_X_HSS_CLIENT'] ?? '';
if ($clientHeader !== 'ids-dashboard') {
    hss_json_response(['ok' => false, 'message' => 'Unauthorized request origin/client header.'], 403);
}

if (!empty($_SERVER['HTTP_ORIGIN']) && !empty($_SERVER['HTTP_HOST'])) {
    $originHost = (string) parse_url((string) $_SERVER['HTTP_ORIGIN'], PHP_URL_HOST);
    $serverHost = (string) explode(':', (string) $_SERVER['HTTP_HOST'])[0];
    if ($originHost !== '' && $serverHost !== '' && strcasecmp($originHost, $serverHost) !== 0) {
        hss_json_response(['ok' => false, 'message' => 'Cross-origin upload rejected.'], 403);
    }
}

if (!$isConfigured) {
    hss_json_response([
        'ok'         => false,
        'configured' => false,
        'video_sent' => false,
        'message'    => 'Telegram credentials are not configured on the server.',
    ], 503);
}

if (!function_exists('curl_init')) {
    hss_json_response([
        'ok'         => false,
        'configured' => true,
        'video_sent' => false,
        'message'    => 'PHP cURL extension is required for Telegram delivery.',
    ], 500);
}

// ----------------------------------------------------------------------------
// HELPER FUNCTIONS
// ----------------------------------------------------------------------------
function hss_ensure_upload_dir(): bool
{
    if (!is_dir(HSS_UPLOAD_DIR)) {
        return @mkdir(HSS_UPLOAD_DIR, 0750, true);
    }
    return is_writable(HSS_UPLOAD_DIR);
}

function hss_prune_old_videos(): void
{
    if (HSS_VIDEO_RETENTION_MINUTES <= 0 || !is_dir(HSS_UPLOAD_DIR)) {
        return;
    }
    $cutoff = time() - (HSS_VIDEO_RETENTION_MINUTES * 60);
    foreach (glob(HSS_UPLOAD_DIR . DIRECTORY_SEPARATOR . 'evt_*.*') ?: [] as $file) {
        if (is_file($file) && @filemtime($file) < $cutoff) {
            @unlink($file);
        }
    }
}

function hss_is_duplicate_event(string $eventId): bool
{
    if ($eventId === '' || str_starts_with($eventId, 'TEST-')) {
        return false;
    }
    $ledgerPath = HSS_UPLOAD_DIR . DIRECTORY_SEPARATOR . '.sent_events.json';
    if (!is_file($ledgerPath)) {
        return false;
    }
    $raw = @file_get_contents($ledgerPath);
    $data = json_decode($raw ?: '[]', true);
    return is_array($data) && isset($data[$eventId]);
}

function hss_mark_event_sent(string $eventId): void
{
    if ($eventId === '' || str_starts_with($eventId, 'TEST-')) {
        return;
    }
    if (!hss_ensure_upload_dir()) {
        return;
    }
    $ledgerPath = HSS_UPLOAD_DIR . DIRECTORY_SEPARATOR . '.sent_events.json';
    $fp = @fopen($ledgerPath, 'c+');
    if (!$fp) {
        return;
    }
    if (flock($fp, LOCK_EX)) {
        $raw = stream_get_contents($fp);
        $data = json_decode($raw ?: '[]', true);
        if (!is_array($data)) {
            $data = [];
        }
        $data[$eventId] = time();
        // Keep last 500 delivered event IDs
        if (count($data) > 500) {
            asort($data);
            $data = array_slice($data, -500, null, true);
        }
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($data));
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
}

function hss_validate_and_save_video(array $fileInfo, string $eventId): array
{
    $errCode = (int) ($fileInfo['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($errCode !== UPLOAD_ERR_OK) {
        return ['ok' => false, 'message' => 'Uploaded video stream was incomplete or failed upload validation.'];
    }

    $tmpName = (string) ($fileInfo['tmp_name'] ?? '');
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        return ['ok' => false, 'message' => 'Invalid uploaded video file.'];
    }

    $size = (int) ($fileInfo['size'] ?? 0);
    if ($size <= 512) {
        return ['ok' => false, 'message' => 'Recorded video file is empty or too small.'];
    }
    if ($size > HSS_MAX_VIDEO_BYTES) {
        return ['ok' => false, 'message' => 'Recorded video exceeds the 25 MB upload limit.'];
    }

    // Validate extension + binary video magic header (WebM EBML or MP4 ftyp)
    $origName = (string) ($fileInfo['name'] ?? 'intrusion.webm');
    $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
    $clientMime = strtolower(trim(explode(';', (string) ($fileInfo['type'] ?? ''))[0]));

    $fh = @fopen($tmpName, 'rb');
    $header = $fh ? (string) fread($fh, 16) : '';
    if ($fh) {
        fclose($fh);
    }

    $isWebmMagic = strlen($header) >= 4 && substr($header, 0, 4) === "\x1A\x45\xDF\xA3";
    $isMp4Magic  = strlen($header) >= 8 && substr($header, 4, 4) === 'ftyp';

    if (!$isWebmMagic && !$isMp4Magic) {
        return ['ok' => false, 'message' => 'Rejected file: invalid WebM/MP4 binary video signature.'];
    }

    if ($isMp4Magic) {
        $safeExt = 'mp4';
        $safeMime = 'video/mp4';
    } else {
        $safeExt = ($ext === 'mp4' && $clientMime === 'video/mp4') ? 'mp4' : 'webm';
        $safeMime = 'video/webm';
    }

    if (function_exists('finfo_open')) {
        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo) {
            $detectedMime = strtolower((string) @finfo_file($finfo, $tmpName));
            $allowedMimes = ['video/webm', 'video/mp4', 'video/x-matroska', 'application/octet-stream'];
            if ($detectedMime !== '' && !in_array($detectedMime, $allowedMimes, true)) {
                return ['ok' => false, 'message' => 'Rejected file: unsupported video MIME type.'];
            }
        }
    }

    if (!hss_ensure_upload_dir()) {
        return ['ok' => false, 'message' => 'Server video staging directory is unavailable.'];
    }

    $safeEvent = preg_replace('/[^A-Za-z0-9_-]/', '', $eventId) ?: 'EVT';
    $randHex = bin2hex(random_bytes(4));
    $uniqueName = sprintf('evt_%s_%s_%s.%s', $safeEvent, date('Ymd_His'), $randHex, $safeExt);
    $destPath = HSS_UPLOAD_DIR . DIRECTORY_SEPARATOR . $uniqueName;

    if (!@move_uploaded_file($tmpName, $destPath)) {
        return ['ok' => false, 'message' => 'Failed to stage uploaded video safely on server.'];
    }

    return [
        'ok'       => true,
        'path'     => $destPath,
        'filename' => $uniqueName,
        'mime'     => $safeMime,
        'size'     => $size,
    ];
}

function hss_call_telegram(string $method, array $fields, bool $isMultipart = false): array
{
    $url = 'https://api.telegram.org/bot' . TELEGRAM_BOT_TOKEN . '/' . $method;
    $ch = curl_init();

    $opts = [
        CURLOPT_URL            => $url,
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => 45,
        CURLOPT_POSTFIELDS     => $isMultipart ? $fields : http_build_query($fields),
    ];

    if (defined('CURLSSLOPT_NATIVE_CA')) {
        $opts[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
    }

    curl_setopt_array($ch, $opts);
    $responseBody = curl_exec($ch);
    $curlErr = curl_error($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);

    if ($responseBody === false || $httpCode < 200 || $httpCode >= 300) {
        $safeErr = preg_replace('/bot[0-9A-Za-z:_-]+/', 'bot[REDACTED]', $curlErr ?: ('HTTP ' . $httpCode));
        $apiDesc = '';
        if (is_string($responseBody) && $responseBody !== '') {
            $errJson = json_decode($responseBody, true);
            if (is_array($errJson) && !empty($errJson['description'])) {
                $apiDesc = ' (' . $errJson['description'] . ')';
            }
        }
        return ['ok' => false, 'message' => 'Telegram API error: ' . $safeErr . $apiDesc];
    }

    $decoded = json_decode((string) $responseBody, true);
    if (!is_array($decoded) || empty($decoded['ok'])) {
        $desc = is_array($decoded) && !empty($decoded['description']) ? $decoded['description'] : 'Rejected by Telegram API.';
        return ['ok' => false, 'message' => 'Telegram error: ' . $desc];
    }

    return ['ok' => true, 'result' => $decoded['result'] ?? []];
}

// ----------------------------------------------------------------------------
// PARSE REQUEST PAYLOAD
// ----------------------------------------------------------------------------
$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
$payload = [];
if (stripos($contentType, 'application/json') !== false) {
    $decodedBody = json_decode(file_get_contents('php://input') ?: '', true);
    if (is_array($decodedBody)) {
        $payload = $decodedBody;
    }
} else {
    $payload = $_POST;
}

$action  = strtolower(trim((string) ($payload['action'] ?? 'intrusion')));
$eventId = trim((string) ($payload['event_id'] ?? ''));
$message = trim((string) ($payload['message'] ?? ''));

if ($action === 'test') {
    if ($message === '') {
        $message = "🔔 HOME SECURITY TEST ALERT\n\n"
            . "Telegram Bot connection verified.\n"
            . "📅 Date: " . date('d-m-Y') . "\n"
            . "🕒 Time: " . date('h:i:s A') . " IST\n"
            . "🏠 System: Home Security System\n"
            . "🔌 Device: Arduino UNO";
    }

    $res = hss_call_telegram('sendMessage', [
        'chat_id' => TELEGRAM_CHAT_ID,
        'text'    => $message,
    ]);

    if (!$res['ok']) {
        hss_json_response([
            'ok'         => false,
            'configured' => true,
            'mode'       => 'test',
            'message'    => $res['message'],
        ], 502);
    }

    hss_json_response([
        'ok'         => true,
        'configured' => true,
        'mode'       => 'test',
        'message'    => 'Test Telegram notification delivered successfully.',
    ]);
}

// ----------------------------------------------------------------------------
// INTRUSION ALERT + OPTIONAL RECORDED VIDEO
// ----------------------------------------------------------------------------
if ($eventId === '') {
    $eventId = 'EVT-' . date('Ymd-His');
}

if (hss_is_duplicate_event($eventId)) {
    hss_json_response([
        'ok'         => false,
        'configured' => true,
        'duplicate'  => true,
        'video_sent' => false,
        'message'    => 'Duplicate Telegram notification blocked for Event ID ' . $eventId . '.',
    ], 409);
}

if ($message === '') {
    $message = "🚨 HOME SECURITY ALERT\n\n"
        . "INTRUSION DETECTED!\n\n"
        . "📅 Date: " . date('d-m-Y') . "\n"
        . "🕒 Time: " . date('h:i:s A') . " IST\n\n"
        . "🏠 System: Home Security System\n"
        . "🔌 Device: Arduino UNO\n"
        . "📡 Sensor: IR Obstacle Sensor\n"
        . "⚠️ Status: Unauthorized movement detected.\n\n"
        . "Event ID: " . $eventId;
}

hss_prune_old_videos();

$hasUpload = isset($_FILES['video']) && is_array($_FILES['video']) && ((int) ($_FILES['video']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);

if ($hasUpload) {
    $saved = hss_validate_and_save_video($_FILES['video'], $eventId);
    if (!$saved['ok']) {
        // Video upload invalid/corrupt -> still attempt text-only alert so intrusion is never missed
        $fallback = hss_call_telegram('sendMessage', [
            'chat_id' => TELEGRAM_CHAT_ID,
            'text'    => $message . "\n\n⚠️ Video Notice: " . $saved['message'],
        ]);

        if ($fallback['ok']) {
            hss_mark_event_sent($eventId);
        }

        hss_json_response([
            'ok'                 => false,
            'configured'         => true,
            'video_sent'         => false,
            'text_fallback_sent' => $fallback['ok'],
            'event_id'           => $eventId,
            'message'            => $saved['message'],
        ], 422);
    }

    // Telegram caption limit is 1024 characters
    $caption = function_exists('mb_substr') ? mb_substr($message, 0, 1024, 'UTF-8') : substr($message, 0, 1024);

    $cfile = new CURLFile($saved['path'], $saved['mime'], $saved['filename']);
    $videoRes = hss_call_telegram('sendVideo', [
        'chat_id'            => TELEGRAM_CHAT_ID,
        'caption'            => $caption,
        'video'              => $cfile,
        'supports_streaming' => 'true',
    ], true);

    if (HSS_VIDEO_RETENTION_MINUTES === 0 || !$videoRes['ok']) {
        @unlink($saved['path']);
    }

    if (!$videoRes['ok']) {
        // Fallback text alert so homeowner receives immediate notification even if sendVideo failed
        $fallback = hss_call_telegram('sendMessage', [
            'chat_id' => TELEGRAM_CHAT_ID,
            'text'    => $message . "\n\n⚠️ Video delivery failed; text alert dispatched.",
        ]);
        if ($fallback['ok']) {
            hss_mark_event_sent($eventId);
        }

        hss_json_response([
            'ok'                 => false,
            'configured'         => true,
            'video_sent'         => false,
            'text_fallback_sent' => $fallback['ok'],
            'event_id'           => $eventId,
            'message'            => $videoRes['message'],
        ], 502);
    }

    hss_mark_event_sent($eventId);

    hss_json_response([
        'ok'         => true,
        'configured' => true,
        'video_sent' => true,
        'event_id'   => $eventId,
        'filename'   => $saved['filename'],
        'retained'   => HSS_VIDEO_RETENTION_MINUTES > 0,
        'message'    => 'Telegram intrusion alert and recorded video delivered successfully.',
    ]);
}

// Text-only intrusion alert (when camera is off, denied, or unavailable)
$textRes = hss_call_telegram('sendMessage', [
    'chat_id' => TELEGRAM_CHAT_ID,
    'text'    => $message,
]);

if (!$textRes['ok']) {
    hss_json_response([
        'ok'         => false,
        'configured' => true,
        'video_sent' => false,
        'event_id'   => $eventId,
        'message'    => $textRes['message'],
    ], 502);
}

hss_mark_event_sent($eventId);

hss_json_response([
    'ok'         => true,
    'configured' => true,
    'video_sent' => false,
    'event_id'   => $eventId,
    'message'    => 'Telegram intrusion alert sent (text-only; no video recorded).',
]);
