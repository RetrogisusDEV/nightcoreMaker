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

/* Ejecuta una petición GET con cURL hacia Wallhaven validando extensión y timeout */
function fetchRemoteWithCurl(string $url, int $timeoutSeconds): array
{
    if (!function_exists('curl_init')) {
        sendJsonError(500, 'Tu servidor local necesita activar la extensión de red de PHP para buscar en Wallhaven.');
    }

    $ch = curl_init($url);
    if ($ch === false) {
        sendJsonError(500, 'No pudimos preparar la conexión con Wallhaven ahora mismo.');
    }

    $curlOptions = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 3,
        CURLOPT_TIMEOUT => $timeoutSeconds,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_USERAGENT => 'NightcoreMakerPrototype/1.0 (+http://localhost)',
        CURLOPT_SSL_VERIFYPEER => true
    ];

    if (defined('CURLSSLOPT_NATIVE_CA') && !ini_get('curl.cainfo')) {
        $curlOptions[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
    }

    curl_setopt_array($ch, $curlOptions);

    $body = curl_exec($ch);
    $curlError = curl_error($ch);
    $statusCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $contentType = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    if (PHP_VERSION_ID < 80000) {
        curl_close($ch);
    }
    unset($ch);

    if ($body === false) {
        sendJsonError(502, 'No logramos conectar con Wallhaven ahora mismo. Revisa tu internet o intenta en un ratito.');
    }

    return [
        'status' => $statusCode,
        'contentType' => $contentType,
        'body' => $body
    ];
}

/* Atiende búsqueda en Wallhaven filtrando únicamente los parámetros permitidos */
function handleSearch(): void
{
    $allowedKeys = ['q', 'categories', 'purity', 'sorting', 'seed', 'page'];
    $params = [];

    foreach ($allowedKeys as $key) {
        if (isset($_GET[$key]) && is_string($_GET[$key])) {
            $value = trim($_GET[$key]);
            if ($value !== '') {
                $params[$key] = $value;
            }
        }
    }

    if (!isset($params['categories'])) {
        $params['categories'] = '010';
    }
    if (!isset($params['purity'])) {
        $params['purity'] = '100';
    }

    $targetUrl = 'https://wallhaven.cc/api/v1/search?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    $result = fetchRemoteWithCurl($targetUrl, 10);

    header('Content-Type: application/json; charset=utf-8');
    http_response_code($result['status'] >= 200 ? $result['status'] : 502);
    echo $result['body'];
    exit;
}

/* Atiende descarga segura de imágenes solo desde dominios oficiales de Wallhaven */
function handleImage(): void
{
    $url = isset($_GET['url']) && is_string($_GET['url']) ? trim($_GET['url']) : '';
    if ($url === '') {
        sendJsonError(400, 'Falta elegir qué fondo quieres descargar.');
    }

    $parts = parse_url($url);
    $scheme = isset($parts['scheme']) ? strtolower($parts['scheme']) : '';
    $host = isset($parts['host']) ? strtolower($parts['host']) : '';
    $allowedHosts = ['w.wallhaven.cc', 'th.wallhaven.cc'];

    if ($scheme !== 'https' || !in_array($host, $allowedHosts, true)) {
        sendJsonError(403, 'Solo permitimos traer fondos oficiales de Wallhaven por seguridad.');
    }

    $result = fetchRemoteWithCurl($url, 15);
    if ($result['status'] < 200 || $result['status'] >= 300) {
        sendJsonError(502, 'Wallhaven no nos dejó bajar esa imagen ahora mismo. Prueba eligiendo otro fondo o sube uno de tu PC.');
    }

    $mime = strtolower(trim(explode(';', $result['contentType'])[0]));
    if (strpos($mime, 'image/') !== 0) {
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
