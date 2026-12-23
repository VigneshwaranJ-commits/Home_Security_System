<?php
/**
 * Home Security System — Intrusion Events REST Endpoint
 * Supports:
 *   GET    -> Retrieve latest events and summary counts from MySQL
 *   POST   -> Insert a verified event using prepared statements
 *   DELETE -> Clear stored events from MySQL
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/config.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = hss_get_pdo();

if ($pdo === null) {
    hss_json_response([
        'ok'         => false,
        'configured' => false,
        'message'    => 'MySQL database is not connected or not configured. Browser localStorage remains active.',
    ], 503);
}

if ($method === 'GET') {
    try {
        $stmt = $pdo->query(
            'SELECT id, event_type, event_timestamp, sensor_status, buzzer_status, led_status, operating_mode, source, description
             FROM intrusion_events
             ORDER BY id DESC
             LIMIT 250'
        );
        $rows = $stmt->fetchAll();

        $countsStmt = $pdo->query(
            "SELECT
                SUM(CASE WHEN event_type = 'INTRUSION_DETECTED' THEN 1 ELSE 0 END) AS total_intrusions,
                SUM(CASE WHEN event_type = 'SYSTEM_SECURE' THEN 1 ELSE 0 END) AS total_secure
             FROM intrusion_events"
        );
        $counts = $countsStmt->fetch() ?: ['total_intrusions' => 0, 'total_secure' => 0];

        hss_json_response([
            'ok'         => true,
            'configured' => true,
            'events'     => $rows,
            'stats'      => [
                'total_intrusions' => (int) ($counts['total_intrusions'] ?? 0),
                'total_secure'     => (int) ($counts['total_secure'] ?? 0),
            ],
        ]);
    } catch (PDOException $e) {
        hss_json_response([
            'ok'      => false,
            'message' => 'Failed to query intrusion_events table.',
        ], 500);
    }
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '', true);

    if (!is_array($data)) {
        hss_json_response(['ok' => false, 'message' => 'Invalid JSON payload.'], 400);
    }

    $eventType     = substr(trim((string) ($data['event_type'] ?? '')), 0, 64);
    $sensorStatus  = substr(trim((string) ($data['sensor_status'] ?? 'UNKNOWN')), 0, 32);
    $buzzerStatus  = substr(trim((string) ($data['buzzer_status'] ?? 'OFF')), 0, 16);
    $ledStatus     = substr(trim((string) ($data['led_status'] ?? 'RED:OFF,GREEN:OFF')), 0, 64);
    $operatingMode = substr(trim((string) ($data['operating_mode'] ?? 'ARMED')), 0, 24);
    $source        = substr(trim((string) ($data['source'] ?? 'HARDWARE')), 0, 24);
    $description   = substr(trim((string) ($data['description'] ?? '')), 0, 255);
    $timestamp     = trim((string) ($data['event_timestamp'] ?? ''));

    if ($eventType === '') {
        hss_json_response(['ok' => false, 'message' => 'event_type is required.'], 422);
    }

    if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $timestamp)) {
        $timestamp = date('Y-m-d H:i:s');
    }

    try {
        $stmt = $pdo->prepare(
            'INSERT INTO intrusion_events
             (event_type, event_timestamp, sensor_status, buzzer_status, led_status, operating_mode, source, description)
             VALUES (:event_type, :event_timestamp, :sensor_status, :buzzer_status, :led_status, :operating_mode, :source, :description)'
        );
        $stmt->execute([
            ':event_type'      => $eventType,
            ':event_timestamp' => $timestamp,
            ':sensor_status'   => $sensorStatus,
            ':buzzer_status'   => $buzzerStatus,
            ':led_status'      => $ledStatus,
            ':operating_mode'  => $operatingMode,
            ':source'          => $source,
            ':description'     => $description,
        ]);

        hss_json_response([
            'ok' => true,
            'id' => (int) $pdo->lastInsertId(),
        ], 201);
    } catch (PDOException $e) {
        hss_json_response(['ok' => false, 'message' => 'Database insert failed.'], 500);
    }
}

if ($method === 'DELETE') {
    try {
        $pdo->exec('TRUNCATE TABLE intrusion_events');
        hss_json_response(['ok' => true, 'message' => 'Database event history cleared.']);
    } catch (PDOException $e) {
        hss_json_response(['ok' => false, 'message' => 'Failed to clear database history.'], 500);
    }
}

hss_json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
