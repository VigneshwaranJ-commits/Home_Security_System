<?php
/**
 * Home Security System — Server-Side Configuration
 * Loads credentials strictly from server environment variables (or local .env).
 * Never exposes credentials to HTML, CSS, JavaScript, or API responses.
 */

declare(strict_types=1);

date_default_timezone_set('Asia/Kolkata');

function hss_load_dotenv(string $envPath): void
{
    if (!is_file($envPath) || !is_readable($envPath)) {
        return;
    }

    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!is_array($lines)) {
        return;
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $eqPos = strpos($trimmed, '=');
        if ($eqPos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $eqPos));
        $val = trim(substr($trimmed, $eqPos + 1));
        $val = trim($val, "\"'");
        if ($key !== '' && getenv($key) === false && !isset($_ENV[$key])) {
            putenv($key . '=' . $val);
            $_ENV[$key] = $val;
        }
    }
}

hss_load_dotenv(dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . '.env');

function hss_env(string $key, string $default = ''): string
{
    $val = getenv($key);
    if ($val !== false && $val !== '') {
        return $val;
    }
    if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
        return (string) $_ENV[$key];
    }
    if (isset($_SERVER[$key]) && $_SERVER[$key] !== '') {
        return (string) $_SERVER[$key];
    }
    return $default;
}

define('DB_HOST', hss_env('HSS_DB_HOST', '127.0.0.1'));
define('DB_PORT', hss_env('HSS_DB_PORT', '3306'));
define('DB_NAME', hss_env('HSS_DB_NAME', 'home_security_system'));
define('DB_USER', hss_env('HSS_DB_USER', 'root'));
define('DB_PASS', hss_env('HSS_DB_PASS', ''));

define('TELEGRAM_BOT_TOKEN', hss_env('HSS_TELEGRAM_BOT_TOKEN', ''));
define('TELEGRAM_CHAT_ID', hss_env('HSS_TELEGRAM_CHAT_ID', ''));

define('HSS_UPLOAD_DIR', dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads');
define('HSS_MAX_VIDEO_BYTES', 25 * 1024 * 1024); // 25 MB
define('HSS_VIDEO_RETENTION_MINUTES', max(0, (int) hss_env('HSS_VIDEO_RETENTION_MINUTES', '0')));

function hss_get_pdo(): ?PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        DB_HOST,
        DB_PORT,
        DB_NAME
    );

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        return $pdo;
    } catch (PDOException $e) {
        return null;
    }
}

function hss_json_response(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}
