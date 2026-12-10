<?php
// Counts page visits for the weekly helper's report (components/VisitPing.tsx sends one small note per page view).
// Private by design: no cookies, and no IP address is ever saved. To count "visitors" for a day, the IP and browser
// name are mixed with a random value that is made new every day and turned into a short code that cannot be turned
// back. Only daily totals are kept, in ../<server.editorDir>/visits/, one small file per day.

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

function done(): void { http_response_code(204); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') done();
$ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
if ($ua === '' || preg_match('/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|scrapy|facebookexternalhit/i', $ua)) done();
// Only the site's own pages may report a visit.
$site = (string)($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '');
if ($site !== '' && $site !== 'same-origin') done();

$in = json_decode((string)file_get_contents('php://input', false, null, 0, 1500), true);
if (!is_array($in)) done();

$path = (string)($in['p'] ?? '');
$path = strtok($path, '?#') ?: '';
if ($path === '' || $path[0] !== '/' || strlen($path) > 120 || !preg_match('#^/[A-Za-z0-9/_.\-]*$#', $path)) done();
if (strpos($path, '/edit') === 0) done();
if (substr($path, -1) !== '/' && strpos(basename($path), '.') === false) $path .= '/';

/** Where the visitor came from, as one of a few plain groups. */
function source_of(string $ref): string {
    $host = strtolower((string)parse_url($ref, PHP_URL_HOST));
    if ($host === '') return 'direct';
    $own = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    if ($host === $own || $host === "www.$own" || "www.$host" === $own) return 'inside';
    if (preg_match('/(^|\.)google\./', $host)) return 'google';
    if (preg_match('/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com|instagram\.com)$/', $host)) return 'facebook';
    if (preg_match('/(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org|brave\.com)$/', $host)) return 'other search';
    if (preg_match('/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/', $host)) return 'ai';
    if (preg_match('/(^|\.)(youtube\.com|youtu\.be)$/', $host)) return 'youtube';
    if (preg_match('/(^|\.)etsy\.com$/', $host)) return 'etsy';
    return 'other sites';
}
$source = source_of((string)($in['r'] ?? ''));

require_once __DIR__ . '/carver-config.php';
$dir = dirname(__DIR__) . '/' . CARVER['server']['editorDir'] . '/visits';
if (!is_dir($dir)) @mkdir($dir, 0700, true);
if (!is_dir($dir) || !is_writable($dir)) done();

$day = (new DateTime('now', new DateTimeZone(CARVER['location']['timezone'] ?? 'America/Chicago')))->format('Y-m-d');
$fh = @fopen("$dir/$day.json", 'c+');
if (!$fh) done();
if (flock($fh, LOCK_EX)) {
    $data = json_decode((string)stream_get_contents($fh), true);
    if (!is_array($data)) $data = ['salt' => bin2hex(random_bytes(16)), 'views' => [], 'from' => [], 'seen' => []];
    if (isset($data['views'][$path]) || count($data['views']) < 300) $data['views'][$path] = (int)($data['views'][$path] ?? 0) + 1;
    // A visit that moves from one page to another inside the site is not a new arrival.
    if ($source !== 'inside') $data['from'][$source] = (int)($data['from'][$source] ?? 0) + 1;
    $who = substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . $ua . '|' . $data['salt']), 0, 12);
    if (count($data['seen']) < 20000) $data['seen'][$who] = 1;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($data, JSON_UNESCAPED_SLASHES));
    fflush($fh);
    flock($fh, LOCK_UN);
}
fclose($fh);
@chmod("$dir/$day.json", 0600);

// Now and then, drop daily files older than about 13 months.
if (random_int(1, 200) === 1) {
    $cut = (new DateTime('-400 days'))->format('Y-m-d');
    foreach (glob("$dir/*.json") ?: [] as $f) if (basename($f, '.json') < $cut) @unlink($f);
}
done();
