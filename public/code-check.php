<?php
// GET /code-check.php?code=GIFT-AB3K9Q -> {"ok":true,"kind":"gift","value":100} or {"ok":false}
// Lets the sign and carving forms show what a thank-you code or gift certificate takes off before ordering.
// Only says what the code is worth right now; using it happens in order.php / carve-order.php.
// Limited to 30 checks an hour per visitor so codes can't be guessed.

require __DIR__ . '/site-common.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

$code = normalize_code(is_string($_GET['code'] ?? null) ? substr($_GET['code'], 0, 30) : '');
$dir = private_dir();
if ($code === '' || $dir === null) {
    echo json_encode(['ok' => false]);
    exit;
}
$ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')[0]);
$rateFile = $dir . '/rate-code-' . substr(hash('sha256', $ip . 'lcc'), 0, 16) . '.txt';
$recent = array_filter(is_readable($rateFile) ? array_map('intval', file($rateFile, FILE_IGNORE_NEW_LINES)) : [], fn($t) => $t > time() - 3600);
if (count($recent) >= 30) {
    http_response_code(429);
    echo json_encode(['ok' => false, 'error' => 'Too many tries. Please call or text ' . SITE_PHONE . '.']);
    exit;
}
$recent[] = time();
@file_put_contents($rateFile, implode("\n", $recent));

$v = code_value($dir, $code);
echo json_encode($v ? ['ok' => true, 'code' => $code, 'kind' => $v['kind'], 'value' => $v['cents'] / 100] : ['ok' => false]);
