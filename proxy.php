<?php

declare(strict_types=1);

/* Evita que avisos o warnings HTML contaminen respuestas JSON o binarias */
ini_set('display_errors', '0');

const MAX_SEARCH_BYTES = 2097152;
const MAX_IMAGE_BYTES = 12582912;

/* Envía una respuesta JSON con el código HTTP indicado y termina la ejecución */
function sendJsonError(int $statusCode, string $message): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function releaseConcurrencyLock($lockHandle): void
{
    if (is_resource($lockHandle)) {
        flock($lockHandle, LOCK_UN);
        fclose($lockHandle);
    }
}

function enforceRateLimitAndConcurrency(string $bucket, int $maxRequestsPerMinute, int $maxConcurrent)
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $ipHash = hash('sha256', $ip . '_' . $bucket);
    $tempDir = sys_get_temp_dir();

    $minuteWindow = (int) floor(time() / 60);
    $rateFile = $tempDir . '/rl_' . $ipHash . '_' . $minuteWindow . '.lock';

    $fpRate = @fopen($rateFile, 'c+');
    if ($fpRate !== false && flock($fpRate, LOCK_EX)) {
        $count = (int) stream_get_contents($fpRate);
        if ($count >= $maxRequestsPerMinute) {
            flock($fpRate, LOCK_UN);
            fclose($fpRate);
            sendJsonError(429, 'Estás pidiendo fondos muy rápido. Espera un minuto e intenta de nuevo.');
        }
        ftruncate($fpRate, 0);
        rewind($fpRate);
        fwrite($fpRate, (string) ($count + 1));
        flock($fpRate, LOCK_UN);
        fclose($fpRate);
    }

    $acquiredSlot = null;
    for ($slot = 1; $slot <= $maxConcurrent; $slot++) {
        $slotFile = $tempDir . '/conc_' . $bucket . '_slot_' . $slot . '.lock';
        $fpSlot = @fopen($slotFile, 'c');
        if ($fpSlot !== false && flock($fpSlot, LOCK_EX | LOCK_NB)) {
            $acquiredSlot = $fpSlot;
            break;
        }
        if ($fpSlot !== false) {
            fclose($fpSlot);
        }
    }

    if ($acquiredSlot === null) {
        sendJsonError(503, 'El servidor está descargando otros fondos ahora mismo. Intenta en unos segundos.');
    }

    return $acquiredSlot;
}

/* Ejecuta una petición GET con cURL hacia Wallhaven validando extensión y timeout */
function fetchRemoteWithCurl(string $url, int $timeoutSeconds, int $maxBytes): array
{
    if (!function_exists('curl_init')) {
        sendJsonError(500, 'Tu servidor local necesita activar la extensión de red de PHP para buscar en Wallhaven.');
    }

    $safeTimeout = max(1, min($timeoutSeconds, 20));
    $safeMaxBytes = max(1024, min($maxBytes, MAX_IMAGE_BYTES));

    $ch = curl_init($url);
    if ($ch === false) {
        sendJsonError(500, 'No pudimos preparar la conexión con Wallhaven ahora mismo.');
    }

    $bodyBuffer = '';
    $sizeExceeded = false;

    $curlOptions = [
        CURLOPT_RETURNTRANSFER  => false,
        CURLOPT_FOLLOWLOCATION  => false,
        CURLOPT_PROTOCOLS       => CURLPROTO_HTTPS,
        CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_TIMEOUT         => $safeTimeout,
        CURLOPT_CONNECTTIMEOUT  => 5,
        CURLOPT_MAXFILESIZE     => $safeMaxBytes,
        CURLOPT_WRITEFUNCTION   => function ($ch, string $chunk) use (&$bodyBuffer, &$sizeExceeded, $safeMaxBytes): int {
            $chunkLen = strlen($chunk);
            if (strlen($bodyBuffer) + $chunkLen > $safeMaxBytes) {
                $sizeExceeded = true;
                return 0;
            }
            $bodyBuffer .= $chunk;
            return $chunkLen;
        },
        CURLOPT_USERAGENT       => 'NightcoreMakerPrototype/1.0',
        CURLOPT_SSL_VERIFYPEER  => true,
        CURLOPT_SSL_VERIFYHOST  => 2
    ];

    if (defined('CURLSSLOPT_NATIVE_CA') && !ini_get('curl.cainfo')) {
        $curlOptions[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
    }

    curl_setopt_array($ch, $curlOptions);

    $executed = curl_exec($ch);
    $statusCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $contentType = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);

    if (PHP_VERSION_ID < 80000) {
        curl_close($ch);
    }
    unset($ch);

    if ($sizeExceeded) {
        sendJsonError(413, 'El archivo de Wallhaven es demasiado pesado para procesarlo.');
    }

    if ($executed === false) {
        sendJsonError(502, 'No logramos conectar con Wallhaven ahora mismo. Revisa tu internet o intenta en un ratito.');
    }

    return [
        'status' => $statusCode,
        'contentType' => $contentType,
        'body' => $bodyBuffer
    ];
}

/* Atiende búsqueda en Wallhaven filtrando únicamente los parámetros permitidos */
function handleSearch(): void
{
    $concurrencyLock = enforceRateLimitAndConcurrency('wallhaven_search', 30, 5);

    $allowedKeys = ['q', 'categories', 'purity', 'sorting', 'seed', 'page'];
    $params = [];

    foreach ($allowedKeys as $key) {
        if (isset($_GET[$key]) && is_string($_GET[$key])) {
            $value = trim($_GET[$key]);
            if ($value !== '' && strlen($value) <= 120) {
                $params[$key] = $value;
            }
        }
    }

    if (!isset($params['categories']) || !preg_match('/^[01]{3}$/', $params['categories'])) {
        $params['categories'] = '010';
    }
    if (!isset($params['purity']) || !preg_match('/^[01]{3}$/', $params['purity'])) {
        $params['purity'] = '100';
    }
    if (isset($params['page'])) {
        $page = max(1, min((int) $params['page'], 1000));
        $params['page'] = (string) $page;
    }

    $targetUrl = 'https://wallhaven.cc?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    $result = fetchRemoteWithCurl($targetUrl, 10, MAX_SEARCH_BYTES);

    releaseConcurrencyLock($concurrencyLock);

    header('Content-Type: application/json; charset=utf-8');
    http_response_code($result['status'] >= 200 ? $result['status'] : 502);
    echo $result['body'];
    exit;
}

/* Atiende descarga segura de imágenes solo desde dominios oficiales de Wallhaven */
function handleImage(): void
{
    $concurrencyLock = enforceRateLimitAndConcurrency('wallhaven_img', 15, 3);

    $rawUrl = isset($_GET['url']) && is_string($_GET['url']) ? trim($_GET['url']) : '';
    if ($rawUrl === '' || strlen($rawUrl) > 512) {
        releaseConcurrencyLock($concurrencyLock);
        sendJsonError(400, 'Falta elegir qué fondo quieres descargar o el enlace es inválido.');
    }

    $parts = parse_url($rawUrl);
    if (
        $parts === false ||
        isset($parts['user'], $parts['pass'], $parts['port'], $parts['fragment']) ||
        !isset($parts['scheme'], $parts['host'], $parts['path'])
    ) {
        releaseConcurrencyLock($concurrencyLock);
        sendJsonError(403, 'Formato de enlace no permitido por seguridad.');
    }

    $scheme = strtolower($parts['scheme']);
    $host = strtolower($parts['host']);
    $path = $parts['path'];
    $allowedHosts = ['w.wallhaven.cc', 'th.wallhaven.cc'];

    if (
        $scheme !== 'https' ||
        !in_array($host, $allowedHosts, true) ||
        !preg_match('#^/(full|lg|orig|small)/[a-z0-9]{2}/(wallhaven-)?[a-z0-9]+\.(jpg|jpeg|png|webp)$#i', $path)
    ) {
        releaseConcurrencyLock($concurrencyLock);
        sendJsonError(403, 'Solo permitimos traer fondos oficiales de Wallhaven por seguridad.');
    }

    $cleanUrl = 'https://' . $host . $path;
    $result = fetchRemoteWithCurl($cleanUrl, 15, MAX_IMAGE_BYTES);

    releaseConcurrencyLock($concurrencyLock);

    if ($result['status'] < 200 || $result['status'] >= 300) {
        sendJsonError(502, 'Wallhaven no nos dejó bajar esa imagen ahora mismo. Prueba eligiendo otro fondo o sube uno de tu PC.');
    }

    $mime = strtolower(trim(explode(';', $result['contentType'])[0]));
    $allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!in_array($mime, $allowedMimes, true)) {
        sendJsonError(502, 'Ese enlace no devolvió una imagen válida. Prueba con otro fondo.');
    }

    header('Access-Control-Allow-Origin: *');
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=3600');
    echo $result['body'];
    exit;
}

/* Enruta la petición entrante según el parámetro action */
$action = isset($_GET['action']) && is_string($_GET['action']) ? $_GET['action'] : '';

if ($action === 'search') {
    handleSearch();
} elseif ($action === 'image') {
    handleImage();
} else {
    sendJsonError(400, 'Pedido no reconocido. Prueba recargando la página.');
}
