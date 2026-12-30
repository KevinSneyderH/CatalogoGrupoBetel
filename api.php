<?php
declare(strict_types=1);

define('BETEL_API', true);

const DATA_DIR        = __DIR__ . '/data';
const CATALOG_JSON    = DATA_DIR . '/catalog.json';
const CATALOG_JS      = DATA_DIR . '/catalog.js';
const CATALOG_BAK     = DATA_DIR . '/catalog.json.bak';
const CATALOG_LOCK    = DATA_DIR . '/.catalog.lock';
const ADMIN_FILE      = DATA_DIR . '/.admin.php';
const RATE_LIMIT_FILE = DATA_DIR . '/.rate_limit.json';
const ASSETS_DIR      = __DIR__ . '/assets';
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_SEC   = 900; // 15 min

// Always prevent CDN/browser caching of API responses
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('X-Content-Type-Options: nosniff');

// Secure session cookie
$isHttps = (
    (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
    (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') ||
    (($_SERVER['SERVER_PORT'] ?? '') === '443')
);

session_name('BETEL_ADMIN_SID');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'secure'   => $isHttps,
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

// ──────────────────────────────
// Helpers
// ──────────────────────────────

function respondJson(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        respondJson(['ok' => false, 'error' => 'Cuerpo JSON inválido.'], 400);
    }
    return $decoded;
}

function isAdminConfigured(): bool {
    return is_file(ADMIN_FILE);
}

function readAdminConfig(): ?array {
    if (!isAdminConfigured()) {
        return null;
    }
    $data = require ADMIN_FILE;
    return is_array($data) ? $data : null;
}

function writeAdminConfig(string $passwordHash, ?string $createdAt = null): void {
    ensureDir(DATA_DIR);
    $now = gmdate('c');
    $created = $createdAt ?? $now;
    $content = "<?php\n"
        . "if (!defined('BETEL_API')) { http_response_code(403); exit; }\n"
        . "return " . var_export([
            'password_hash' => $passwordHash,
            'created_at'    => $created,
            'updated_at'    => $now,
        ], true) . ";\n";

    $tmp = ADMIN_FILE . '.tmp.' . bin2hex(random_bytes(4));
    if (file_put_contents($tmp, $content, LOCK_EX) === false) {
        respondJson(['ok' => false, 'error' => 'No se pudo guardar la configuración de administrador.'], 500);
    }
    @chmod($tmp, 0600);
    if (!rename($tmp, ADMIN_FILE)) {
        @unlink($tmp);
        respondJson(['ok' => false, 'error' => 'No se pudo finalizar la configuración de administrador.'], 500);
    }
}

function getHeaderValue(string $name): string {
    $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    return trim((string)($_SERVER[$serverKey] ?? ''));
}

function requireMethod(string $expected): void {
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') !== strtoupper($expected)) {
        respondJson(['ok' => false, 'error' => 'Método HTTP no permitido.'], 405);
    }
}

function requireAuth(bool $checkCsrf = true): void {
    if (empty($_SESSION['betel_admin']) || $_SESSION['betel_admin'] !== true) {
        respondJson(['ok' => false, 'error' => 'Sesión no válida o expirada. Inicia sesión nuevamente.'], 401);
    }
    if ($checkCsrf) {
        $expected = (string)($_SESSION['csrf'] ?? '');
        $provided = getHeaderValue('X-CSRF-Token');
        if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
            respondJson(['ok' => false, 'error' => 'Token de seguridad inválido. Recarga el panel.'], 403);
        }
    }
}

function ensureDir(string $dir): void {
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        respondJson(['ok' => false, 'error' => 'No se pudo crear el directorio necesario en el servidor.'], 500);
    }
}

function getClientIp(): string {
    $ip = trim((string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    return $ip !== '' ? $ip : 'unknown';
}

function loadRateLimits(): array {
    if (!is_file(RATE_LIMIT_FILE)) {
        return [];
    }
    $raw = @file_get_contents(RATE_LIMIT_FILE);
    $data = $raw ? json_decode($raw, true) : null;
    return is_array($data) ? $data : [];
}

function saveRateLimits(array $data): void {
    ensureDir(DATA_DIR);
    $tmp = RATE_LIMIT_FILE . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode($data), LOCK_EX) !== false) {
        @chmod($tmp, 0600);
        @rename($tmp, RATE_LIMIT_FILE);
    }
}

function checkRateLimit(): void {
    $ip = getClientIp();
    $now = time();
    $limits = loadRateLimits();
    $attempts = array_values(array_filter(
        is_array($limits[$ip] ?? null) ? $limits[$ip] : [],
        static fn($ts) => is_int($ts) && ($now - $ts) < LOGIN_WINDOW_SEC
    ));
    if (count($attempts) >= LOGIN_MAX_ATTEMPTS) {
        respondJson([
            'ok'    => false,
            'error' => 'Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentar.',
        ], 429);
    }
}

function recordLoginFailure(): void {
    $ip = getClientIp();
    $now = time();
    $limits = loadRateLimits();
    $attempts = array_values(array_filter(
        is_array($limits[$ip] ?? null) ? $limits[$ip] : [],
        static fn($ts) => is_int($ts) && ($now - $ts) < LOGIN_WINDOW_SEC
    ));
    $attempts[] = $now;
    $limits[$ip] = $attempts;
    saveRateLimits($limits);
}

function clearLoginFailures(): void {
    $ip = getClientIp();
    $limits = loadRateLimits();
    if (isset($limits[$ip])) {
        unset($limits[$ip]);
        saveRateLimits($limits);
    }
}

function loadCatalog(): array {
    if (!is_file(CATALOG_JSON)) {
        return [
            'config'  => ['nombre' => 'GRUPO EMPRESARIAL BETEL', 'slogan' => 'Catálogo Comercial'],
            'banners' => ['', ''],
            'marcas'  => [],
        ];
    }
    $raw = file_get_contents(CATALOG_JSON);
    $data = $raw !== false ? json_decode($raw, true) : null;
    if (!is_array($data)) {
        respondJson(['ok' => false, 'error' => 'No se pudo leer data/catalog.json.'], 500);
    }
    $data['config']  = is_array($data['config'] ?? null) ? $data['config'] : ['nombre' => 'GRUPO EMPRESARIAL BETEL', 'slogan' => 'Catálogo Comercial'];
    $data['banners'] = is_array($data['banners'] ?? null) ? array_values($data['banners']) : ['', ''];
    $data['marcas']  = is_array($data['marcas'] ?? null) ? array_values($data['marcas']) : [];
    return $data;
}

function saveCatalogLocked(callable $mutator): array {
    ensureDir(DATA_DIR);
    $lockFp = fopen(CATALOG_LOCK, 'c+');
    if (!$lockFp) {
        respondJson(['ok' => false, 'error' => 'No se pudo abrir el bloqueo del catálogo.'], 500);
    }
    try {
        if (!flock($lockFp, LOCK_EX)) {
            respondJson(['ok' => false, 'error' => 'No se pudo bloquear el catálogo para escritura.'], 500);
        }

        $catalog = loadCatalog();
        $result = $mutator($catalog);

        $json = json_encode($catalog, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            respondJson(['ok' => false, 'error' => 'Error al codificar el catálogo en JSON.'], 500);
        }

        if (is_file(CATALOG_JSON)) {
            @copy(CATALOG_JSON, CATALOG_BAK);
        }

        $tmpJson = CATALOG_JSON . '.tmp.' . bin2hex(random_bytes(4));
        if (file_put_contents($tmpJson, $json . "\n", LOCK_EX) === false || !rename($tmpJson, CATALOG_JSON)) {
            @unlink($tmpJson);
            respondJson(['ok' => false, 'error' => 'No se pudo escribir data/catalog.json.'], 500);
        }

        $tmpJs = CATALOG_JS . '.tmp.' . bin2hex(random_bytes(4));
        if (file_put_contents($tmpJs, "window.BETEL_CATALOG = {$json};\n", LOCK_EX) !== false) {
            @rename($tmpJs, CATALOG_JS);
        } else {
            @unlink($tmpJs);
        }

        return ['catalog' => $catalog, 'result' => $result];
    } finally {
        flock($lockFp, LOCK_UN);
        fclose($lockFp);
    }
}

function slugify(string $value): string {
    $ascii = $value;
    if (function_exists('iconv')) {
        $converted = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $value);
        if (is_string($converted) && $converted !== '') {
            $ascii = $converted;
        }
    }
    $slug = strtolower($ascii);
    $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
    $slug = trim($slug, '-');
    return $slug !== '' ? $slug : 'marca';
}

function uniqueSlug(string $base, array $marcas, ?string $excludeId = null): string {
    $existing = [];
    foreach ($marcas as $m) {
        if ($excludeId !== null && ($m['id'] ?? '') === $excludeId) {
            continue;
        }
        $existing[$m['slug'] ?? ''] = true;
    }
    if (!isset($existing[$base])) {
        return $base;
    }
    $i = 2;
    while (isset($existing["{$base}-{$i}"])) {
        $i++;
    }
    return "{$base}-{$i}";
}

function validateAndSaveUpload(array $file, string $relDir, string $baseName): string {
    $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        $msg = match ($error) {
            UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'La imagen supera el tamaño máximo permitido.',
            UPLOAD_ERR_PARTIAL => 'La subida del archivo quedó incompleta.',
            UPLOAD_ERR_NO_FILE => 'No se seleccionó ningún archivo.',
            default => 'Error al subir la imagen (código ' . $error . ').',
        };
        respondJson(['ok' => false, 'error' => $msg], 400);
    }

    $size = (int)($file['size'] ?? 0);
    if ($size <= 0 || $size > MAX_UPLOAD_BYTES) {
        respondJson(['ok' => false, 'error' => 'La imagen debe pesar entre 1 byte y 15 MB.'], 400);
    }

    $tmpPath = (string)($file['tmp_name'] ?? '');
    if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
        respondJson(['ok' => false, 'error' => 'Archivo subido inválido.'], 400);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($tmpPath);
    $extMap = [
        'image/webp' => 'webp',
        'image/png'  => 'png',
        'image/jpeg' => 'jpg',
    ];
    if (!is_string($mime) || !isset($extMap[$mime])) {
        respondJson(['ok' => false, 'error' => 'Formato no permitido. Usa imágenes WebP, PNG o JPG.'], 400);
    }
    $ext = $extMap[$mime];

    $relDir = trim(str_replace('\\', '/', $relDir), '/');
    if (str_contains($relDir, '..') || !str_starts_with($relDir, 'assets/')) {
        respondJson(['ok' => false, 'error' => 'Ruta de destino inválida.'], 400);
    }

    $absDir = __DIR__ . '/' . $relDir;
    ensureDir($absDir);

    $fileName = $baseName . '.' . $ext;
    $absDest = $absDir . '/' . $fileName;
    if (!move_uploaded_file($tmpPath, $absDest)) {
        respondJson(['ok' => false, 'error' => 'No se pudo guardar la imagen en el servidor.'], 500);
    }
    @chmod($absDest, 0644);

    return $relDir . '/' . $fileName;
}

function safeUnlinkAsset(?string $relPath): void {
    if (!is_string($relPath) || $relPath === '') {
        return;
    }
    $clean = ltrim(str_replace('\\', '/', $relPath), '/');
    if (str_contains($clean, '..')) {
        return;
    }
    $allowedPrefix = (
        str_starts_with($clean, 'assets/banners/') ||
        str_starts_with($clean, 'assets/logos/') ||
        str_starts_with($clean, 'assets/marcas/')
    );
    if (!$allowedPrefix) {
        return;
    }

    $assetsReal = realpath(ASSETS_DIR);
    $targetReal = realpath(__DIR__ . '/' . $clean);
    if ($assetsReal === false || $targetReal === false) {
        return;
    }
    $prefix = rtrim($assetsReal, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
    if (str_starts_with($targetReal, $prefix) && is_file($targetReal)) {
        @unlink($targetReal);
    }
}

function normalizeColor(string $color): string {
    $c = trim($color);
    return preg_match('/^#[0-9a-fA-F]{6}$/', $c) ? strtolower($c) : '#0b3178';
}

function cleanDisplayName(string $name, string $fallback): string {
    $clean = trim(strip_tags($name));
    $clean = preg_replace('/\s+/', ' ', $clean) ?? '';
    return $clean !== '' ? mb_substr($clean, 0, 120, 'UTF-8') : $fallback;
}

function findMarcaIndex(array $marcas, string $id): int {
    foreach ($marcas as $idx => $m) {
        if ((string)($m['id'] ?? '') === $id) {
            return $idx;
        }
    }
    return -1;
}

function normalizeUploadedFilesArray(array $filesField): array {
    if (!isset($filesField['name'])) {
        return [];
    }
    if (!is_array($filesField['name'])) {
        return [$filesField];
    }
    $list = [];
    $count = count($filesField['name']);
    for ($i = 0; $i < $count; $i++) {
        $list[] = [
            'name'     => $filesField['name'][$i] ?? '',
            'type'     => $filesField['type'][$i] ?? '',
            'tmp_name' => $filesField['tmp_name'][$i] ?? '',
            'error'    => $filesField['error'][$i] ?? UPLOAD_ERR_NO_FILE,
            'size'     => $filesField['size'][$i] ?? 0,
        ];
    }
    return $list;
}

function removeDirIfEmpty(string $absDir): void {
    $assetsReal = realpath(ASSETS_DIR . '/marcas');
    $dirReal = realpath($absDir);
    if ($assetsReal === false || $dirReal === false) {
        return;
    }
    $prefix = rtrim($assetsReal, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
    if (!str_starts_with($dirReal, $prefix) || !is_dir($dirReal)) {
        return;
    }
    $items = @scandir($dirReal);
    if (is_array($items) && count(array_diff($items, ['.', '..'])) === 0) {
        @rmdir($dirReal);
    }
}

// ──────────────────────────────
// Router
// ──────────────────────────────

$action = trim((string)($_GET['action'] ?? $_POST['action'] ?? ''));

switch ($action) {
    case 'catalog':
        requireMethod('GET');
        respondJson(loadCatalog());

    case 'auth_status':
        requireMethod('GET');
        $authed = !empty($_SESSION['betel_admin']) && $_SESSION['betel_admin'] === true;
        if ($authed && empty($_SESSION['csrf'])) {
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
        }
        respondJson([
            'ok'            => true,
            'needs_setup'   => !isAdminConfigured(),
            'authenticated' => $authed,
            'csrf'          => $authed ? $_SESSION['csrf'] : null,
        ]);

    case 'setup':
        requireMethod('POST');
        if (isAdminConfigured()) {
            respondJson(['ok' => false, 'error' => 'La contraseña de administrador ya está configurada.'], 409);
        }
        $body = getJsonBody();
        $password = (string)($body['password'] ?? '');
        $confirm  = (string)($body['confirm'] ?? '');
        if (mb_strlen($password, 'UTF-8') < 6) {
            respondJson(['ok' => false, 'error' => 'La contraseña debe tener al menos 6 caracteres.'], 400);
        }
        if ($password !== $confirm) {
            respondJson(['ok' => false, 'error' => 'Las contraseñas no coinciden.'], 400);
        }
        $hash = password_hash($password, PASSWORD_DEFAULT);
        writeAdminConfig($hash);
        session_regenerate_id(true);
        $_SESSION['betel_admin'] = true;
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        respondJson(['ok' => true, 'csrf' => $_SESSION['csrf']]);

    case 'login':
        requireMethod('POST');
        if (!isAdminConfigured()) {
            respondJson(['ok' => false, 'error' => 'Primero debes configurar la contraseña de administrador.'], 400);
        }
        checkRateLimit();
        $body = getJsonBody();
        $password = (string)($body['password'] ?? '');
        $admin = readAdminConfig();
        $hash = (string)($admin['password_hash'] ?? '');
        if ($password === '' || $hash === '' || !password_verify($password, $hash)) {
            recordLoginFailure();
            respondJson(['ok' => false, 'error' => 'Contraseña incorrecta.'], 401);
        }
        clearLoginFailures();
        session_regenerate_id(true);
        $_SESSION['betel_admin'] = true;
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        respondJson(['ok' => true, 'csrf' => $_SESSION['csrf']]);

    case 'logout':
        requireMethod('POST');
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
        respondJson(['ok' => true]);

    case 'change_password':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $current = (string)($body['current_password'] ?? '');
        $newPass = (string)($body['new_password'] ?? '');
        $confirm = (string)($body['confirm'] ?? '');
        $admin = readAdminConfig();
        if (!$admin || !password_verify($current, (string)($admin['password_hash'] ?? ''))) {
            respondJson(['ok' => false, 'error' => 'La contraseña actual es incorrecta.'], 400);
        }
        if (mb_strlen($newPass, 'UTF-8') < 6) {
            respondJson(['ok' => false, 'error' => 'La nueva contraseña debe tener al menos 6 caracteres.'], 400);
        }
        if ($newPass !== $confirm) {
            respondJson(['ok' => false, 'error' => 'La confirmación no coincide con la nueva contraseña.'], 400);
        }
        writeAdminConfig(password_hash($newPass, PASSWORD_DEFAULT), (string)($admin['created_at'] ?? null));
        respondJson(['ok' => true]);

    case 'update_config':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $nombre = cleanDisplayName((string)($body['nombre'] ?? ''), 'GRUPO EMPRESARIAL BETEL');
        $slogan = cleanDisplayName((string)($body['slogan'] ?? ''), 'Catálogo Comercial');
        $saved = saveCatalogLocked(static function (array &$catalog) use ($nombre, $slogan): void {
            $catalog['config'] = [
                'nombre' => $nombre,
                'slogan' => $slogan,
            ];
        });
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'update_banner':
        requireMethod('POST');
        requireAuth(true);
        $idx = isset($_POST['index']) ? (int)$_POST['index'] : -1;
        if ($idx !== 0 && $idx !== 1) {
            respondJson(['ok' => false, 'error' => 'Índice de banner inválido.'], 400);
        }
        if (!isset($_FILES['file'])) {
            respondJson(['ok' => false, 'error' => 'No se recibió la imagen del banner.'], 400);
        }
        $ts = time();
        $rand = bin2hex(random_bytes(2));
        $newPath = validateAndSaveUpload($_FILES['file'], 'assets/banners', 'banner-' . ($idx + 1) . "-{$ts}-{$rand}");
        $oldPath = null;
        $saved = saveCatalogLocked(static function (array &$catalog) use ($idx, $newPath, &$oldPath): void {
            $oldPath = $catalog['banners'][$idx] ?? null;
            $catalog['banners'][$idx] = $newPath;
        });
        if ($oldPath && $oldPath !== $newPath) {
            safeUnlinkAsset($oldPath);
        }
        respondJson(['ok' => true, 'banner' => $newPath, 'catalog' => $saved['catalog']]);

    case 'save_marca':
        requireMethod('POST');
        requireAuth(true);
        $id     = trim((string)($_POST['id'] ?? ''));
        $nombre = cleanDisplayName((string)($_POST['nombre'] ?? ''), '');
        if ($nombre === '') {
            respondJson(['ok' => false, 'error' => 'El nombre de la marca es obligatorio.'], 400);
        }
        $color  = normalizeColor((string)($_POST['color'] ?? '#0b3178'));
        $desc   = trim(strip_tags((string)($_POST['desc'] ?? '')));
        if ($desc === '') {
            $desc = "Catálogo comercial de {$nombre}";
        } else {
            $desc = mb_substr($desc, 0, 300, 'UTF-8');
        }
        $removeLogo = (string)($_POST['remove_logo'] ?? '') === '1';

        $newLogoPath = null;
        $hasNewLogo = isset($_FILES['logo']) && ((int)($_FILES['logo']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);

        $oldLogoToDelete = null;
        $savedMarca = null;

        $saved = saveCatalogLocked(static function (array &$catalog) use (
            $id, $nombre, $color, $desc, $removeLogo, $hasNewLogo, &$newLogoPath, &$oldLogoToDelete, &$savedMarca
        ): void {
            if ($id !== '') {
                $idx = findMarcaIndex($catalog['marcas'], $id);
                if ($idx < 0) {
                    respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
                }
                $m = $catalog['marcas'][$idx];
                $m['nombre'] = $nombre;
                $m['color']  = $color;
                $m['desc']   = $desc;

                if ($hasNewLogo) {
                    $base = ($m['slug'] ?: slugify($nombre)) . '-' . time() . '-' . bin2hex(random_bytes(2));
                    $newLogoPath = validateAndSaveUpload($_FILES['logo'], 'assets/logos', $base);
                    if (!empty($m['logo']) && $m['logo'] !== $newLogoPath) {
                        $oldLogoToDelete = (string)$m['logo'];
                    }
                    $m['logo'] = $newLogoPath;
                } elseif ($removeLogo && !empty($m['logo'])) {
                    $oldLogoToDelete = (string)$m['logo'];
                    $m['logo'] = null;
                }

                $catalog['marcas'][$idx] = $m;
                $savedMarca = $m;
            } else {
                $slug = uniqueSlug(slugify($nombre), $catalog['marcas']);
                $newId = 'm' . base_convert((string)time(), 10, 36) . bin2hex(random_bytes(2));
                $logoPath = null;
                if ($hasNewLogo) {
                    $base = $slug . '-' . time() . '-' . bin2hex(random_bytes(2));
                    $logoPath = validateAndSaveUpload($_FILES['logo'], 'assets/logos', $base);
                }
                $m = [
                    'id'     => $newId,
                    'slug'   => $slug,
                    'nombre' => $nombre,
                    'color'  => $color,
                    'desc'   => $desc,
                    'logo'   => $logoPath,
                    'media'  => [],
                ];
                $catalog['marcas'][] = $m;
                $savedMarca = $m;
            }
        });

        if ($oldLogoToDelete) {
            safeUnlinkAsset($oldLogoToDelete);
        }
        respondJson(['ok' => true, 'marca' => $savedMarca, 'catalog' => $saved['catalog']]);

    case 'delete_marca':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $id = trim((string)($body['id'] ?? ''));
        if ($id === '') {
            respondJson(['ok' => false, 'error' => 'Falta el ID de la marca.'], 400);
        }
        $filesToDelete = [];
        $dirToCheck = null;
        $saved = saveCatalogLocked(static function (array &$catalog) use ($id, &$filesToDelete, &$dirToCheck): void {
            $idx = findMarcaIndex($catalog['marcas'], $id);
            if ($idx < 0) {
                respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
            }
            $m = $catalog['marcas'][$idx];
            if (!empty($m['logo'])) {
                $filesToDelete[] = (string)$m['logo'];
            }
            foreach (($m['media'] ?? []) as $item) {
                if (!empty($item['src'])) {
                    $filesToDelete[] = (string)$item['src'];
                }
            }
            if (!empty($m['slug'])) {
                $dirToCheck = ASSETS_DIR . '/marcas/' . $m['slug'];
            }
            array_splice($catalog['marcas'], $idx, 1);
        });
        foreach ($filesToDelete as $f) {
            safeUnlinkAsset($f);
        }
        if ($dirToCheck) {
            removeDirIfEmpty($dirToCheck);
        }
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'reorder_marcas':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $ids = $body['ids'] ?? null;
        if (!is_array($ids)) {
            respondJson(['ok' => false, 'error' => 'Lista de orden inválida.'], 400);
        }
        $saved = saveCatalogLocked(static function (array &$catalog) use ($ids): void {
            $byId = [];
            foreach ($catalog['marcas'] as $m) {
                $byId[(string)$m['id']] = $m;
            }
            $ordered = [];
            foreach ($ids as $id) {
                $key = (string)$id;
                if (isset($byId[$key])) {
                    $ordered[] = $byId[$key];
                    unset($byId[$key]);
                }
            }
            foreach ($byId as $remaining) {
                $ordered[] = $remaining;
            }
            $catalog['marcas'] = $ordered;
        });
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'upload_media':
        requireMethod('POST');
        requireAuth(true);
        $marcaId = trim((string)($_POST['marca_id'] ?? ''));
        if ($marcaId === '') {
            respondJson(['ok' => false, 'error' => 'Falta el ID de la marca.'], 400);
        }
        $files = isset($_FILES['files']) ? normalizeUploadedFilesArray($_FILES['files']) : [];
        if (empty($files)) {
            respondJson(['ok' => false, 'error' => 'No se recibieron imágenes para subir.'], 400);
        }

        $catalogSnapshot = loadCatalog();
        $checkIdx = findMarcaIndex($catalogSnapshot['marcas'], $marcaId);
        if ($checkIdx < 0) {
            respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
        }
        $slug = (string)($catalogSnapshot['marcas'][$checkIdx]['slug'] ?: 'marca');

        $added = [];
        foreach ($files as $file) {
            if ((int)($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
                continue;
            }
            $base = 'hoja-' . time() . '-' . bin2hex(random_bytes(3));
            $src = validateAndSaveUpload($file, "assets/marcas/{$slug}", $base);
            $origName = pathinfo((string)($file['name'] ?? 'Hoja'), PATHINFO_FILENAME);
            $label = cleanDisplayName(str_replace(['_', '-'], ' ', $origName), 'Hoja de catálogo');
            $added[] = ['src' => $src, 'nombre' => $label];
        }
        if (empty($added)) {
            respondJson(['ok' => false, 'error' => 'No se subió ninguna imagen válida.'], 400);
        }

        $saved = saveCatalogLocked(static function (array &$catalog) use ($marcaId, $added): void {
            $idx = findMarcaIndex($catalog['marcas'], $marcaId);
            if ($idx < 0) {
                respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
            }
            $media = is_array($catalog['marcas'][$idx]['media'] ?? null) ? $catalog['marcas'][$idx]['media'] : [];
            foreach ($added as $item) {
                $media[] = $item;
            }
            $catalog['marcas'][$idx]['media'] = $media;
        });
        respondJson(['ok' => true, 'added' => $added, 'catalog' => $saved['catalog']]);

    case 'replace_media':
        requireMethod('POST');
        requireAuth(true);
        $marcaId = trim((string)($_POST['marca_id'] ?? ''));
        $index = isset($_POST['index']) ? (int)$_POST['index'] : -1;
        if ($marcaId === '' || $index < 0 || !isset($_FILES['file'])) {
            respondJson(['ok' => false, 'error' => 'Parámetros incompletos para reemplazar la hoja.'], 400);
        }

        $catalogSnapshot = loadCatalog();
        $checkIdx = findMarcaIndex($catalogSnapshot['marcas'], $marcaId);
        if ($checkIdx < 0) {
            respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
        }
        $slug = (string)($catalogSnapshot['marcas'][$checkIdx]['slug'] ?: 'marca');
        $base = 'hoja-' . time() . '-' . bin2hex(random_bytes(3));
        $newSrc = validateAndSaveUpload($_FILES['file'], "assets/marcas/{$slug}", $base);
        $origName = pathinfo((string)($_FILES['file']['name'] ?? 'Hoja'), PATHINFO_FILENAME);
        $label = cleanDisplayName(str_replace(['_', '-'], ' ', $origName), 'Hoja de catálogo');

        $oldSrc = null;
        $saved = saveCatalogLocked(static function (array &$catalog) use ($marcaId, $index, $newSrc, $label, &$oldSrc): void {
            $mIdx = findMarcaIndex($catalog['marcas'], $marcaId);
            if ($mIdx < 0 || !isset($catalog['marcas'][$mIdx]['media'][$index])) {
                safeUnlinkAsset($newSrc);
                respondJson(['ok' => false, 'error' => 'No se encontró la hoja indicada.'], 404);
            }
            $oldSrc = $catalog['marcas'][$mIdx]['media'][$index]['src'] ?? null;
            $catalog['marcas'][$mIdx]['media'][$index] = [
                'src'    => $newSrc,
                'nombre' => $label,
            ];
        });
        if ($oldSrc && $oldSrc !== $newSrc) {
            safeUnlinkAsset($oldSrc);
        }
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'delete_media':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $marcaId = trim((string)($body['marca_id'] ?? ''));
        $index = isset($body['index']) ? (int)$body['index'] : -1;
        if ($marcaId === '' || $index < 0) {
            respondJson(['ok' => false, 'error' => 'Parámetros inválidos.'], 400);
        }
        $oldSrc = null;
        $saved = saveCatalogLocked(static function (array &$catalog) use ($marcaId, $index, &$oldSrc): void {
            $mIdx = findMarcaIndex($catalog['marcas'], $marcaId);
            if ($mIdx < 0 || !isset($catalog['marcas'][$mIdx]['media'][$index])) {
                respondJson(['ok' => false, 'error' => 'No se encontró la hoja indicada.'], 404);
            }
            $oldSrc = $catalog['marcas'][$mIdx]['media'][$index]['src'] ?? null;
            array_splice($catalog['marcas'][$mIdx]['media'], $index, 1);
        });
        if ($oldSrc) {
            safeUnlinkAsset($oldSrc);
        }
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'reorder_media':
        requireMethod('POST');
        requireAuth(true);
        $body = getJsonBody();
        $marcaId = trim((string)($body['marca_id'] ?? ''));
        if ($marcaId === '') {
            respondJson(['ok' => false, 'error' => 'Falta el ID de la marca.'], 400);
        }
        $saved = saveCatalogLocked(static function (array &$catalog) use ($marcaId, $body): void {
            $mIdx = findMarcaIndex($catalog['marcas'], $marcaId);
            if ($mIdx < 0) {
                respondJson(['ok' => false, 'error' => 'No se encontró la marca solicitada.'], 404);
            }
            $media = array_values($catalog['marcas'][$mIdx]['media'] ?? []);
            $count = count($media);

            if (isset($body['from'], $body['to'])) {
                $from = (int)$body['from'];
                $to = (int)$body['to'];
                if ($from >= 0 && $from < $count && $to >= 0 && $to < $count && $from !== $to) {
                    $moved = array_splice($media, $from, 1)[0];
                    array_splice($media, $to, 0, [$moved]);
                }
                $catalog['marcas'][$mIdx]['media'] = $media;
                return;
            }

            if (is_array($body['order'] ?? null)) {
                $ordered = [];
                $used = [];
                foreach ($body['order'] as $rawI) {
                    $i = (int)$rawI;
                    if ($i >= 0 && $i < $count && !isset($used[$i])) {
                        $ordered[] = $media[$i];
                        $used[$i] = true;
                    }
                }
                for ($i = 0; $i < $count; $i++) {
                    if (!isset($used[$i])) {
                        $ordered[] = $media[$i];
                    }
                }
                $catalog['marcas'][$mIdx]['media'] = $ordered;
            }
        });
        respondJson(['ok' => true, 'catalog' => $saved['catalog']]);

    case 'export_backup':
        requireMethod('GET');
        requireAuth(false);
        $catalog = loadCatalog();
        $date = date('Y-m-d');
        header('Content-Type: application/json; charset=utf-8');
        header("Content-Disposition: attachment; filename=\"betel_catalog_backup_{$date}.json\"");
        echo json_encode($catalog, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;

    default:
        respondJson(['ok' => false, 'error' => 'Acción no reconocida.'], 404);
}
