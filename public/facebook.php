<?php
// Newest Facebook posts for the home page's drifting rows.
// Reads the public Facebook Page feed embed at most once an hour and returns
// [{"img","w","h","caption","time","kind"}], one card per picture, newest post first.
// Facebook picture links stop working after a few days, so they must be re-read
// regularly; never copy them into the site. The same parsing is in
// scripts/facebook-parse.mjs; keep the two in step.

require_once __DIR__ . '/carver-config.php';
define('PAGE_URL', CARVER['links']['facebook'] ?? ''); // the carver's Facebook Page (carver.config.json)
const CACHE_SECONDS = 3600;
const RETRY_SECONDS = 300;

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

// No Facebook Page in the config: nothing to read (same answer as a failed read).
if (PAGE_URL === '') {
    http_response_code(404);
    header('Cache-Control: no-store');
    echo '[]';
    exit;
}

$cacheDir = is_writable(dirname(__DIR__)) ? dirname(__DIR__) : __DIR__;
$cacheFile = $cacheDir . '/.lcc-facebook-cache.json';

function send_cards(string $json, int $maxAge): void {
    header('Cache-Control: public, max-age=' . $maxAge);
    echo $json;
    exit;
}

function fetch_feed(): ?string {
    $url = 'https://www.facebook.com/plugins/page.php?' . http_build_query([
        'href' => PAGE_URL, 'tabs' => 'timeline', 'width' => '500', 'height' => '2000',
        'small_header' => 'true', 'hide_cover' => 'true', 'show_facepile' => 'false',
    ]);
    $headers = [
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
        'Accept-Language: en-US,en;q=0.9',
        'Accept: text/html',
    ];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3,
            CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 12, CURLOPT_HTTPHEADER => $headers,
        ]);
        $body = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        return ($body !== false && $code === 200) ? $body : null;
    }
    $ctx = stream_context_create(['http' => ['header' => implode("\r\n", $headers), 'timeout' => 12]]);
    $body = @file_get_contents($url, false, $ctx);
    return $body === false ? null : $body;
}

// Pull the JSON array after "timelinePosts": out of the page.
function extract_posts(string $html): array {
    $key = '"timelinePosts":[';
    $at = strpos($html, $key);
    if ($at === false) return [];
    $start = $at + strlen($key) - 1;
    $depth = 0; $inStr = false; $len = strlen($html);
    for ($i = $start; $i < $len; $i++) {
        $c = $html[$i];
        if ($inStr) {
            if ($c === '\\') { $i++; } elseif ($c === '"') { $inStr = false; }
            continue;
        }
        if ($c === '"') $inStr = true;
        elseif ($c === '[' || $c === '{') $depth++;
        elseif ($c === ']' || $c === '}') { $depth--; if ($depth === 0) break; }
    }
    $posts = json_decode(substr($html, $start, $i - $start + 1), true);
    return is_array($posts) ? $posts : [];
}

function to_cards(array $posts): array {
    usort($posts, fn($a, $b) => ($b['createdTime'] ?? 0) <=> ($a['createdTime'] ?? 0));
    $cards = [];
    foreach ($posts as $p) {
        $caption = trim(preg_replace('/\s+/', ' ', (string)($p['message'] ?? '')));
        $time = (int)($p['createdTime'] ?? 0) * 1000;
        $kind = (string)($p['attachmentType'] ?? '');
        $album = $p['albumPhotoURLs'] ?? null;
        $images = (is_array($album) && count($album) > 0) ? $album : (empty($p['photoURL']) ? [] : [$p['photoURL']]);
        $single = count($images) === 1;
        foreach ($images as $img) {
            if (!is_string($img) || strpos($img, 'https://') !== 0 || !preg_match('#^https://[a-z0-9.-]+\.fbcdn\.net/#', $img)) continue;
            $cards[] = [
                'img' => $img,
                'w' => $single ? (int)($p['photoWidth'] ?? 0) : 0,
                'h' => $single ? (int)($p['photoHeight'] ?? 0) : 0,
                'caption' => $caption,
                'time' => $time,
                'kind' => $kind,
            ];
        }
    }
    return $cards;
}

$cached = is_readable($cacheFile) ? file_get_contents($cacheFile) : false;
$age = $cached !== false ? time() - filemtime($cacheFile) : PHP_INT_MAX;
if ($cached !== false && $age < CACHE_SECONDS) {
    send_cards($cached, 300);
}

$html = fetch_feed();
$cards = $html !== null ? to_cards(extract_posts($html)) : [];
if (count($cards) > 0) {
    $json = json_encode($cards, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    @file_put_contents($cacheFile, $json, LOCK_EX);
    send_cards($json, 300);
}

// Facebook could not be read. A cached list younger than 3 days still has working pictures.
if ($cached !== false && $age < 3 * 86400) {
    @touch($cacheFile, time() - CACHE_SECONDS + RETRY_SECONDS);
    send_cards($cached, 60);
}
http_response_code(503);
header('Cache-Control: no-store');
echo '[]';
