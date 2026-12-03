<?php

declare(strict_types=1);

/* Evita que avisos o warnings HTML contaminen respuestas JSON o binarias */
ini_set('display_errors', '0');

/* Envía una respuesta JSON con el código HTTP indicado y termina la ejecución */
function sendJsonError(int $statusCode, string $message): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

/* Ejecuta una petición GET segura con cURL */
function fetchRemoteWithCurl(string $url, int $timeoutSeconds, int $maxBytes): array
{
    if (!function_exists('curl_init')) {
        sendJsonError(500, 'Tu servidor local necesita activar la extensión de red de PHP para buscar en Wallhaven.');
    }

    // Asegura un límite superior razonable para el timeout
    $safeTimeout = max(1, min($timeoutSeconds, 20));
    $safeMaxBytes = max(1024, min($maxBytes, 50 * 1024 * 1024)); // Tope absoluto de 50 MB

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
                return 0; // Aborta la descarga inmediatamente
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

/* Atiende búsqueda en Wallhaven filtrando parámetros y longitudes */
function handleSearch(): void
{
    $allowedKeys = ['q', 'categories', 'purity', 'sorting', 'seed', 'page'];
    $params = [];

    foreach ($allowedKeys as $key) {
        if (isset($_GET[$key]) && is_string($_GET[$key])) {
            $value = trim($_GET[$key]);
            // Limita la longitud de cada parámetro a 120 caracteres para evitar payloads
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
        $page = max(1, min((int)$params['page'], 1000));
        $params['page'] = (string)$page;
    }

    // URL base fija y codificada de forma segura (sin entrada directa del usuario en el host)
    $targetUrl = 'https://wallhaven.cc/api/v1/search?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    
    // Límite de 2 MB para respuestas JSON
    $result = fetchRemoteWithCurl($targetUrl, 10, 2 * 1024 * 1024);

    header('Content-Type: application/json; charset=utf-8');
    http_response_code($result['status'] >= 200 ? $result['status'] : 502);
    echo $result['body'];
    exit;
}

/* Atiende descarga segura de imágenes solo desde dominios oficiales de Wallhaven (CWE-918) */
function handleImage(): void
{
    $rawUrl = isset($_GET['url']) && is_string($_GET['url']) ? trim($_GET['url']) : '';
    if ($rawUrl === '' || strlen($rawUrl) > 512) {
        sendJsonError(400, 'Falta elegir qué fondo quieres descargar o el enlace es inválido.');
    }

    // Validación estricta de estructura URL
    $parts = parse_url($rawUrl);
    if (
        $parts === false ||
        isset($parts['user'], $parts['pass'], $parts['port'], $parts['fragment']) ||
        !isset($parts['scheme'], $parts['host'], $parts['path'])
    ) {
        sendJsonError(403, 'Formato de enlace no permitido por seguridad.');
    }

    $scheme = strtolower($parts['scheme']);
    $host = strtolower($parts['host']);
    $path = $parts['path'];
    $allowedHosts = ['w.wallhaven.cc', 'th.wallhaven.cc'];

    // Validar esquema HTTPS
    if (
        $scheme !== 'https' ||
        !in_array($host, $allowedHosts, true) ||
        !preg_match('#^/(full|lg|orig|small)/[a-z0-9]{2}/(wallhaven-)?[a-z0-9]+\.(jpg|jpeg|png|webp)$#i', $path)
    ) {
        sendJsonError(403, 'Solo permitimos traer fondos oficiales de Wallhaven por seguridad.');
    }

    // Reconstrucción limpia de la URL
    $cleanUrl = 'https://' . $host . $path;

    // Límite de 20 MB para imágenes
    $result = fetchRemoteWithCurl($cleanUrl, 15, 20 * 1024 * 1024);
    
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
