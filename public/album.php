<?php
// Live photo list for the site's gallery (links.googlePhotosAlbum in carver.config.json).
// Re-reads the public Google Photos album at most every 30 minutes and returns
// [{"id","w","h","taken"}] newest first. The site's pages call this from the browser,
// so photos added to the album show up without rebuilding the site.
// The same parsing lives in scripts/album-parse.mjs; keep the two in step.

require_once __DIR__ . '/carver-config.php';
define('ALBUM_URL', CARVER['links']['googlePhotosAlbum'] ?? '');
const CACHE_SECONDS = 1800;
const RETRY_SECONDS = 300; // after a failed read, wait this long before trying Google again

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

// No album in the config: an empty list (the pages then show no album rows).
if (ALBUM_URL === '') {
    header('Cache-Control: public, max-age=300');
    echo '[]';
    exit;
}

$cacheDir = is_writable(dirname(__DIR__)) ? dirname(__DIR__) : __DIR__;
$cacheFile = $cacheDir . '/.lcc-album-cache.json';

function send_list(string $json, int $maxAge): void {
    header('Cache-Control: public, max-age=' . $maxAge);
    echo $json;
    exit;
}

function fetch_album(): ?string {
    $headers = ['User-Agent: Mozilla/5.0', 'Accept-Language: en-US'];
    if (function_exists('curl_init')) {
        $ch = curl_init(ALBUM_URL);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_HTTPHEADER => $headers,
        ]);
        $body = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        return ($body !== false && $code === 200) ? $body : null;
    }
    $ctx = stream_context_create(['http' => ['header' => implode("\r\n", $headers), 'timeout' => 12, 'follow_location' => 1]]);
    $body = @file_get_contents(ALBUM_URL, false, $ctx);
    return $body === false ? null : $body;
}

function parse_album(string $html): array {
    $re = '/\["AF1Qip[\w-]+",\["https:\/\/lh3\.googleusercontent\.com\/pw\/([\w-]+)",(\d+),(\d+),[\s\S]{0,400}?\],(\d{13}),"[^"]*",-?\d+,(\d{13})/';
    if (!preg_match_all($re, $html, $m, PREG_SET_ORDER)) return [];
    $byId = [];
    foreach ($m as $row) {
        if (isset($byId[$row[1]])) continue;
        $byId[$row[1]] = ['id' => $row[1], 'w' => (int)$row[2], 'h' => (int)$row[3], 'taken' => (int)$row[4], 'added' => (int)$row[5]];
    }
    $list = array_values($byId);
    usort($list, fn($a, $b) => ($b['taken'] <=> $a['taken']) ?: ($b['added'] <=> $a['added']));
    return array_map(fn($e) => ['id' => $e['id'], 'w' => $e['w'], 'h' => $e['h'], 'taken' => $e['taken']], $list);
}

$cached = is_readable($cacheFile) ? file_get_contents($cacheFile) : false;
$age = $cached !== false ? time() - filemtime($cacheFile) : PHP_INT_MAX;
if ($cached !== false && $age < CACHE_SECONDS) {
    send_list($cached, 300);
}

$html = fetch_album();
$list = $html !== null ? parse_album($html) : [];
if (count($list) > 0) {
    $json = json_encode($list, JSON_UNESCAPED_SLASHES);
    @file_put_contents($cacheFile, $json, LOCK_EX);
    send_list($json, 300);
}

// Google could not be read: keep serving the last good list, never an empty one.
if ($cached !== false) {
    @touch($cacheFile, time() - CACHE_SECONDS + RETRY_SECONDS);
    send_list($cached, 60);
}
http_response_code(503);
header('Cache-Control: no-store');
echo '[]';
